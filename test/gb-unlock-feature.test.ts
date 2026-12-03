import { describe, expect, it } from 'vitest';
import { Ingestion } from '../src/content/core/ingestion';
import { registerGameHandlers } from '../src/content/game/handlers';
import { buildingDefId } from '../src/shared/ids';
import fixture from './fixtures/gb-unlock.json';
import { featureContext } from './helpers/feature-context';

interface Entry {
  requestClass: string;
  requestMethod: string;
  requestData: unknown;
  responseData: unknown;
}

const ARK = buildingDefId('X_FutureEra_Landmark1');

function setup(options: Parameters<typeof featureContext>[0] = {}) {
  const env = featureContext(options);
  const ingestion = new Ingestion();
  registerGameHandlers(ingestion, { ...env.ctx, now: Date.now });
  const send = (...entries: Entry[]) =>
    ingestion.accept({
      kind: 'json',
      url: '/game/json?h=1',
      request: JSON.stringify(
        entries.map(({ requestClass, requestMethod, requestData }) => ({ requestClass, requestMethod, requestData })),
      ),
      response: JSON.stringify(
        entries.map(({ requestClass, requestMethod, responseData }) => ({ requestClass, requestMethod, responseData })),
      ),
      at: 0,
    });
  const events: string[] = [];
  env.ctx.bus.on('gbUnlockCosts.changed', () => events.push('costs'));
  env.ctx.bus.on('gbBlueprints.changed', () => events.push('stock'));
  return { ...env, send, events };
}

/** the answer of the game with other resources, for the cases the recording does not hold */
const answer = (resources: Record<string, number>): Entry => ({
  ...(fixture.unlockCosts as Entry),
  responseData: { ...(fixture.unlockCosts.responseData as object), resourceCosts: { resources } },
});

describe('the unlock costs the game sends', () => {
  it('stores the answer for the own Arche at level maxLevel + 1', () => {
    const { ctx, send, events } = setup();
    send(...(fixture.startup as Entry[]));
    expect(ctx.gbUnlockCosts.cost(ARK, 145, 'gold')).toBeUndefined();
    send(fixture.unlockCosts as Entry);
    // the recorded Arche has max_level 144, so the answer is the cost of level 145
    expect(ctx.gbUnlockCosts.cost(ARK, 145, 'gold')).toEqual({
      cost: { money: 2501429, supplies: 2501429, medals: 1250692, goodsEach: 2116, copperSets: 3, goldSets: 2 },
    });
    expect(ctx.gbUnlockCosts.cost(ARK, 144, 'gold')).toBeUndefined();
    expect(events).toEqual(['costs']);
  });

  it('ignores the answer without an own great building of that type', () => {
    const { ctx, send, events } = setup();
    send(fixture.unlockCosts as Entry);
    expect(ctx.gbUnlockCosts.cost(ARK, 145, 'gold')).toBeUndefined();
    // an own city without the Arche is no different
    send({
      ...(fixture.startup[0] as Entry),
      responseData: { user_data: { player_id: 1000 }, city_map: { gridId: 'main', entities: [] } },
    });
    send(fixture.unlockCosts as Entry);
    expect(ctx.gbUnlockCosts.cost(ARK, 145, 'gold')).toBeUndefined();
    expect(events).toEqual([]);
  });

  it('keeps the largest of unequal goods as the amount of each', () => {
    const { ctx, send } = setup();
    send(...(fixture.startup as Entry[]));
    send(answer({ money: 1, supplies: 2, medals: 3, algae: 7, nanoparticles: 9 }));
    expect(ctx.gbUnlockCosts.cost(ARK, 145, 'gold')?.cost).toMatchObject({ goodsEach: 9, copperSets: 3 });
  });

  it('marks the level when the game says something else than the shipped file', () => {
    const shipped = { goods: [0], money: [5], supplies: [0], medals: [0], copper: [0], gold: [0] };
    const { ctx, send } = setup({
      unlockCosts: { source: 'test', tables: { '1': shipped }, buildings: { [ARK]: '1' } },
    });
    send(...(fixture.startup as Entry[]));
    // level 145 is beyond the one-level file, so nothing to differ from; the shipped level 1 is not touched
    send(fixture.unlockCosts as Entry);
    expect(ctx.gbUnlockCosts.cost(ARK, 145, 'gold')?.shipped).toBeUndefined();
    expect(ctx.gbUnlockCosts.cost(ARK, 1, 'gold')).toEqual({
      cost: { money: 5, supplies: 0, medals: 0, goodsEach: 0, copperSets: 0, goldSets: 0 },
    });
  });
});

describe('the blueprint stock the game sends', () => {
  it('is unknown until the answer came, then the complete sets per tier', () => {
    const { ctx, send, events } = setup();
    expect(ctx.blueprints.sets(ARK)).toBeUndefined();
    send(fixture.inventory as Entry);
    // copper pieces 1891, 1814, 1819, 1941, 1881, 1991, 1890, 1813, 1935; gold 11, 17, 11, 8, 11, 17, 15, 5, 8
    expect(ctx.blueprints.sets(ARK)).toEqual({ copper: 1813, gold: 5 });
    expect(events).toEqual(['stock']);
    // the same stock again changes nothing
    send(fixture.inventory as Entry);
    expect(events).toEqual(['stock']);
  });

  it('counts a missing piece as 0 sets, a tier without pieces too', () => {
    const { ctx, send } = setup();
    const inventory = fixture.inventory.responseData;
    const blueprints = inventory.blueprints.filter((b) => !(b.tier.value === 'copper' && b.piece_number === 4));
    send({ ...(fixture.inventory as Entry), responseData: { ...inventory, blueprints } });
    expect(ctx.blueprints.sets(ARK)).toEqual({ copper: 0, gold: 5 });
    send({ ...(fixture.inventory as Entry), responseData: { ...inventory, blueprints: [] } });
    expect(ctx.blueprints.sets(ARK)).toEqual({ copper: 0, gold: 0 });
  });
});
