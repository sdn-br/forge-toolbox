// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { createBus } from '../src/content/core/events';
import { investmentsFeature } from '../src/content/features/investments/index';
import { playersFeature } from '../src/content/features/players/index';
import { countWeek, WEEK_MS } from '../src/content/features/players/pvp-week';
import { pvpFeature } from '../src/content/features/pvp/index';
import type { PlayerObservation } from '../src/content/model/player';
import { FoestatsStore } from '../src/content/stores/foestats';
import { buildingDefId, eraId, playerId, worldId } from '../src/shared/ids';
import type { Battle, FoughtBattle, IncomingAttack, KnownGreatBuilding, Plunder } from '../src/shared/model';
import { featureContext } from './helpers/feature-context';

const world = worldId('de20');
const BERT = playerId(2);
const obs = (id: number, name: string): PlayerObservation => ({
  id: playerId(id),
  name,
  avatar: '',
  cityName: '',
  era: eraId('IronAge'),
  score: 1,
  rank: 1,
  active: true,
  guild: null,
});

const battle = (at: number, result: FoughtBattle['result'] = 'won', id = at): FoughtBattle => ({
  world,
  battleId: id,
  at,
  opponent: BERT,
  result,
  auto: true,
  rounds: 1,
  era: eraId('IronAge'),
  attacker: { bonuses: {}, units: [] },
  defender: { bonuses: {}, units: [] },
});
const plunder = (at: number, outcome: Plunder['outcome'] = 'plundered'): Plunder => ({
  world,
  at,
  opponent: BERT,
  outcome,
  entityId: 350,
  def: buildingDefId('R_IronAge_Residential2'),
  resources: outcome === 'plundered' ? { strategy_points: 4 } : {},
  doubleLoot: false,
});
const attack = (at: number, defense: 'held' | 'broken'): IncomingAttack => ({
  world,
  kind: 'battle',
  key: at,
  at,
  attacker: BERT,
  defense,
});
const gb = (
  entityId: number,
  def: string,
  level: number,
  change: Partial<KnownGreatBuilding> = {},
): KnownGreatBuilding => ({
  world,
  owner: BERT,
  entityId,
  def: buildingDefId(def),
  level,
  invested: 10,
  required: 100,
  seenAt: Date.now(),
  ...change,
});

/** the cockpit with Bert known; `others` start the boxes the links open */
function setup(others = false) {
  const env = featureContext();
  env.ctx.players.apply(world, [obs(2, 'Bert')], 'visit');
  playersFeature.setup(env.ctx);
  if (others) {
    pvpFeature.setup(env.ctx);
    investmentsFeature.setup(env.ctx);
  }
  const box = () => env.boxes.get('players') as NonNullable<ReturnType<typeof env.boxes.get>>;
  const subTabs = () => [...box().root.querySelectorAll('.pl-sub-tabs button')];
  const activeSub = () =>
    subTabs()
      .find((b) => b.classList.contains('active'))
      ?.textContent?.trim();
  const pickSub = (label: string) => (subTabs().find((b) => b.textContent?.trim() === label) as HTMLElement).click();
  const content = () => box().root.querySelector('.pl-sub') as HTMLElement;
  return { ...env, box, subTabs, activeSub, pickSub, content };
}

describe('player cockpit sub tabs', () => {
  it('starts a new player tab on Übersicht and keeps the sub tab of each player tab', () => {
    const { ctx, subTabs, activeSub, pickSub, box } = setup();
    ctx.players.apply(world, [obs(3, 'Anna')], 'visit');
    ctx.open('players', BERT, 'Bert');
    expect(subTabs().map((b) => b.textContent?.trim())).toEqual(['Übersicht', 'Kampf', 'LGs']);
    expect(activeSub()).toBe('Übersicht');
    pickSub('LGs');
    ctx.open('players', playerId(3), 'Anna');
    expect(activeSub()).toBe('Übersicht');
    ctx.open('players', BERT, 'Bert');
    expect(activeSub()).toBe('LGs');
    // the search has no sub tabs
    box().click('Suche');
    expect(subTabs()).toHaveLength(0);
  });

  it('takes the height of the sub tab shown before on a switch, and its own again after another top tab', () => {
    const { ctx, pickSub, content, box } = setup();
    ctx.players.apply(world, [obs(3, 'Anna')], 'visit');
    ctx.open('players', BERT, 'Bert');
    // no layout in the test: the measured height is set by hand
    Object.defineProperty(content(), 'offsetHeight', { value: 321 });
    pickSub('Kampf');
    expect(content().style.height).toBe('321px');
    ctx.open('players', playerId(3), 'Anna');
    expect(content().style.height).toBe('');
    expect(box().text).toContain('Anna');
  });

  describe('Übersicht', () => {
    it('counts the PvP of the last 7 days and shows the note card', async () => {
      const { ctx, box } = setup();
      const now = Date.now();
      // the won battle allowed the plunder; a plunder without one would add an inferred battle
      ctx.battles.record({ ...battle(now - 1000), plunderAt: now - 500 });
      ctx.battles.record(battle(now - 2000, 'lost'));
      ctx.battles.record(battle(now - WEEK_MS - 1000));
      ctx.incoming.record(attack(now - 3000, 'held'));
      ctx.incoming.record(attack(now - 4000, 'broken'));
      ctx.incoming.record(attack(now - 5000, 'broken'));
      ctx.plunders.record(plunder(now - 500));
      ctx.open('players', BERT, 'Bert');
      await vi.waitFor(() => expect(box().root.querySelector('.pl-week')).not.toBeNull());
      const cells = [...(box().root.querySelector('.pl-week') as HTMLElement).children].map((c) => c.textContent);
      expect(cells).toEqual([
        'Deine Kämpfe gegen ihn',
        '1 Siege',
        '1 Niederlagen',
        'Seine Angriffe auf dich',
        '1 abgewehrt',
        '2 verloren',
        'Deine Plünderungen',
        '1',
        '',
      ]);
      expect(box().root.querySelector('.pl-sub section.card h2')?.textContent).toBe('Notiz');
    });

    it('counts inferred battles as won and only battles, not plunders, of the attacks on me', () => {
      const inferred: Battle = {
        world,
        battleId: -1,
        at: 1,
        opponent: BERT,
        result: 'won',
        inferred: true,
        plunderAt: 1,
      };
      expect(
        countWeek(
          [inferred, battle(2, 'surrendered')],
          [attack(1, 'held'), { ...attack(2, 'broken'), kind: 'plunder' }],
          [],
        ),
      ).toEqual({ won: 1, lost: 1, repelled: 1, broken: 0, plunders: 0 });
    });

    it('reads the stored activity days without asking a site, and keeps a record a view brought', async () => {
      const days = [{ world, player: BERT, date: '2026-12-10', points: 5, battles: 1 }];
      const persistence = {
        claim: vi.fn(),
        store: vi.fn(),
        history: vi.fn(async () => days),
      };
      const request = { player: vi.fn() };
      const store = new FoestatsStore(createBus(), world, persistence as never, {
        foestats: request,
        scoredb: request,
      });
      await store.stored(BERT);
      expect(store.get(BERT)).toEqual({ days, unreachable: false, unknown: false, loading: false });
      expect(persistence.claim).not.toHaveBeenCalled();
      expect(request.player).not.toHaveBeenCalled();
      // nothing stored: no record, so the line stays away
      persistence.history.mockResolvedValueOnce([]);
      await store.stored(playerId(3));
      expect(store.get(playerId(3))).toBeUndefined();
    });
  });

  describe('Kampf', () => {
    it('says so when nothing is recorded, and shows the last plunder of the shared Kampf block', async () => {
      const { ctx, box, pickSub } = setup();
      ctx.open('players', BERT, 'Bert');
      pickSub('Kampf');
      await vi.waitFor(() => expect(box().text).toContain('Noch nichts zu diesem Spieler aufgezeichnet.'));
      ctx.plunders.record(plunder(Date.now()));
      await vi.waitFor(() => expect(box().text).toMatch(/Zuletzt heute \d\d:\d\d/));
    });

    it('"In PvP zeigen" opens the PvP box with the name in its name field', () => {
      const { ctx, box, pickSub, boxes } = setup(true);
      ctx.open('players', BERT, 'Bert');
      pickSub('Kampf');
      box().follow('In PvP zeigen');
      const pvp = boxes.get('pvp') as NonNullable<ReturnType<typeof boxes.get>>;
      expect(pvp.box.isOpen).toBe(true);
      expect((pvp.root.querySelector('input[type=search]') as HTMLInputElement).value).toBe('Bert');
    });
  });

  describe('LGs', () => {
    it('lists the known great buildings, the highest level first, with the own place', async () => {
      const { ctx, db, box, pickSub } = setup();
      await db.greatBuildings.put([
        gb(1, 'X_Arch', 80, {
          contribution: { rank: 3, forgePoints: 10, reward: 5, at: 1 },
        }),
        gb(2, 'X_Atomium', 90),
        gb(3, 'X_Zeus', 10),
      ]);
      ctx.open('players', BERT, 'Bert');
      pickSub('LGs');
      await vi.waitFor(() => expect(box().root.querySelectorAll('.pl-gbs tbody tr')).toHaveLength(3));
      const rows = [...box().root.querySelectorAll('.pl-gbs tbody tr')].map((tr) =>
        [...tr.querySelectorAll('td')].slice(0, 4).map((td) => td.textContent?.replace(/\s+/g, ' ').trim()),
      );
      expect(rows.map((r) => r[1])).toEqual(['90', '80', '10']);
      expect(rows[1]?.[3]).toBe('Platz 3');
      expect(rows[0]?.[3]).toBe('');
      expect(rows[0]?.[2]).toBe('10 / 100');
    });

    it('says so without known buildings', async () => {
      const { ctx, box, pickSub } = setup();
      ctx.open('players', BERT, 'Bert');
      pickSub('LGs');
      await vi.waitFor(() => expect(box().text).toContain('Noch nichts zu diesem Spieler aufgezeichnet.'));
    });

    it('the two links open the investments on their tab with the player field set to the name', () => {
      const { ctx, box, pickSub, boxes } = setup(true);
      ctx.open('players', BERT, 'Bert');
      pickSub('LGs');
      box().follow('Mögliche Investitionen');
      const investments = boxes.get('investments') as NonNullable<ReturnType<typeof boxes.get>>;
      expect(investments.box.isOpen).toBe(true);
      expect(investments.root.querySelector('.tabs button.active')?.textContent?.trim()).toBe('Mögliche Investitionen');
      expect(JSON.parse(ctx.ui.pref('investments.filter') ?? '{}').player).toBe('Bert');
      box().follow('Meine Investitionen');
      expect(investments.root.querySelector('.tabs button.active')?.textContent?.trim()).toBe('Meine Investitionen');
      expect(JSON.parse(ctx.ui.pref('investments.mineFilter') ?? '{}').player).toBe('Bert');
    });
  });
});
