// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Ingestion } from '../src/content/core/ingestion';
import { createGbOwnShareFeature } from '../src/content/features/gb-own-share';
import { createGbPowerLevelFeature } from '../src/content/features/gb-power-level';
import { registerGameHandlers } from '../src/content/game/handlers';
import type { ResourceId } from '../src/content/model/city';
import { eraId } from '../src/shared/ids';
import definitions from './fixtures/gb-definitions.json';
import unlock from './fixtures/gb-unlock.json';
import fixture from './fixtures/great-buildings.json';
import { featureContext } from './helpers/feature-context';

interface Entry {
  requestClass: string;
  requestMethod: string;
  requestData: unknown;
  responseData: unknown;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const NAME = (good: string) => `Gut ${good.slice(0, 4)}`;
const GOODS = ['biogeochemical_data', 'purified_water', 'algae', 'superconductors', 'nanoparticles'];
const costs = {
  X_FutureEra_Landmark1: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [140 + i, 21777 + 1443 * i])),
};

/** the shipped file knows the levels 145 to 147 of the Ark: 145 differs from the game's answer in the coins, 146 and 147 cost more */
const listOf = (at: Record<number, number>) => Array.from({ length: 147 }, (_, i) => at[i + 1] ?? 0);
const FILE = {
  source: 'test',
  tables: {
    '1': {
      goods: listOf({ 145: 2116, 146: 2200, 147: 2300 }),
      money: listOf({ 145: 2500000, 146: 3000000, 147: 3100000 }),
      supplies: listOf({ 145: 2501429, 146: 3000000, 147: 3100000 }),
      medals: listOf({ 145: 1250692, 146: 1500000, 147: 1600000 }),
      copper: listOf({ 145: 3, 146: 3, 147: 3 }),
      gold: listOf({ 145: 2, 146: 3, 147: 3 }),
    },
  },
  buildings: { X_FutureEra_Landmark1: '1' },
};

function setup() {
  const env = featureContext({ levelCosts: costs, unlockCosts: FILE });
  const { ctx } = env;
  const ingestion = new Ingestion();
  registerGameHandlers(ingestion, { ...ctx, now: Date.now });
  createGbOwnShareFeature(async () => {}).setup(ctx);
  createGbPowerLevelFeature(async () => {}).setup(ctx);
  const power = env.boxes.get('gbPowerLevel') as NonNullable<ReturnType<typeof env.boxes.get>>;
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
  // the Ark at level 143 with the levels up to 144 unlocked, as in the recording of the unlock costs
  const startup = (fixture.startup as Entry[]).map((e) =>
    e.requestMethod === 'getData'
      ? {
          ...e,
          responseData: JSON.parse(
            JSON.stringify(e.responseData).replace('"level":135,"max_level":180', '"level":143,"max_level":144'),
          ),
        }
      : e,
  );
  send(...startup);
  for (const f of definitions.files)
    ingestion.accept({ kind: 'meta', url: f.url, response: JSON.stringify(f.json), at: 0 });
  ctx.catalog.setResourceNames(Object.fromEntries(GOODS.map((g) => [g, NAME(g)])));
  ctx.catalog.setGoodEras(Object.fromEntries(GOODS.map((g) => [g, eraId('FutureEra')])));
  const open = async (to = 147) => {
    send(fixture.own as Entry);
    await tick();
    power.box.open();
    const input = power.root.querySelectorAll('input.span')[1] as HTMLInputElement;
    input.value = String(to);
    input.dispatchEvent(new Event('change'));
  };
  const stock = (over: Record<string, number> = {}) =>
    ctx.resources.set({
      money: 9e9,
      supplies: 2.7e9,
      medals: 2000000,
      ...Object.fromEntries(GOODS.map((g) => [g, 5000])),
      ...over,
    } as Record<ResourceId, number>);
  const rows = () => [...power.root.querySelectorAll('table.power-level tbody tr')];
  const lock = (tr: Element | undefined) => tr?.querySelector('td.unlock') ?? undefined;
  return { ...env, power, send, open, stock, rows, lock };
}

describe('Powerleveln: unlocking levels', () => {
  it('shows the traffic light of the locked rows from the stock, as a lock column before the copy button', async () => {
    const t = setup();
    t.send(unlock.unlockCosts as Entry, unlock.inventory as Entry);
    t.stock();
    await t.open();
    // 143, 144, 145 and 146 as constructions; 144 -> 145 is the first locked one
    expect(t.rows()).toHaveLength(4);
    expect(t.lock(t.rows()[0])?.textContent?.trim()).toBe('');
    expect(t.lock(t.rows()[0])?.querySelector('svg')).toBeNull();
    // level 145 as the game said: the stock covers it
    expect(t.lock(t.rows()[1])?.classList.contains('unlock-ok')).toBe(true);
    // 145 and 146 together need 2.75 million medals, the stock has 2 million
    expect(t.lock(t.rows()[2])?.classList.contains('unlock-short')).toBe(true);
    const head = t.power.root.querySelector('table.power-level th.unlock');
    expect(head?.getAttribute('aria-label')).toBe('Freischalten');
    expect(head?.querySelector('svg')).not.toBeNull();
    // the lock column is the last but one
    const cells = [...(t.rows()[1]?.querySelectorAll('td') ?? [])];
    expect(cells[cells.length - 2]?.classList.contains('unlock')).toBe(true);
  });

  it('says what is short in the tooltip and marks the row where the game said something else than the file', async () => {
    const t = setup();
    t.send(unlock.unlockCosts as Entry, unlock.inventory as Entry);
    t.stock();
    await t.open();
    const tip = t.lock(t.rows()[2])?.getAttribute('data-tip') ?? '';
    expect(tip).toContain('Freischalten von 145 bis 146 kostet zusammen');
    expect(tip).toContain('Medaillen 2.750.692');
    expect(tip).toContain('Kupfer 6 Sätze');
    expect(tip).toContain('Gold 5 Sätze');
    for (const name of GOODS) expect(tip).toContain(NAME(name));
    expect(tip).toContain('Es fehlen: Medaillen 750.692');
    // the game said 2.501.429 coins for level 145, the file 2.500.000: the row of 145 carries the mark and the file value
    const own = t.lock(t.rows()[1]);
    expect(own?.classList.contains('estimate')).toBe(true);
    expect(own?.getAttribute('data-tip')).toContain('weicht von der Tabelle ab (Tabelle:');
    expect(t.lock(t.rows()[2])?.classList.contains('estimate')).toBe(false);
  });

  it('shows a question mark while the blueprint stock is unknown and nothing known is short', async () => {
    const t = setup();
    t.send(unlock.unlockCosts as Entry);
    t.stock();
    await t.open();
    const first = t.lock(t.rows()[1]);
    expect(first?.classList.contains('unlock-unknown')).toBe(true);
    expect(first?.getAttribute('data-tip')).toContain(
      'Blaupausen-Bestand unbekannt: im Spiel „Stufe freischalten“ öffnen',
    );
    // short by medals is short, whatever the blueprints are
    expect(t.lock(t.rows()[2])?.classList.contains('unlock-short')).toBe(true);
  });

  it('shows a question mark while the resources are unknown', async () => {
    const t = setup();
    t.send(unlock.unlockCosts as Entry, unlock.inventory as Entry);
    await t.open();
    expect(t.lock(t.rows()[1])?.classList.contains('unlock-unknown')).toBe(true);
  });

  it('sums the block under the table: cost, stock and shortfall over the locked levels', async () => {
    const t = setup();
    t.send(unlock.unlockCosts as Entry, unlock.inventory as Entry);
    t.stock({ nanoparticles: 6000 });
    await t.open();
    const block = t.power.root.querySelector('.unlock-block');
    expect(block?.querySelector('h3')?.textContent).toBe('Freischalten 145 bis 147');
    const line = (name: string) => {
      const tr = [...(block?.querySelectorAll('tr') ?? [])].find((r) => r.querySelector('td')?.textContent === name);
      return [...(tr?.querySelectorAll('td') ?? [])]
        .map((td) => td.textContent)
        .join(' ')
        .trim();
    };
    // 145 (game) + 146 + 147 (file)
    expect(line('Münzen')).toBe('Münzen 8.601.429 9.000.000.000');
    expect(line('Medaillen')).toBe('Medaillen 4.350.692 2.000.000 2.350.692');
    expect(line('Güter')).toBe(
      'Güter je 6.616 5.000 bis 6.000 Gut biog 1.616, Gut puri 1.616, Gut alga 1.616, Gut supe 1.616, Gut nano 616',
    );
    expect(line('Kupfer-Sätze')).toBe('Kupfer-Sätze 9 1.813');
    expect(line('Gold-Sätze')).toBe('Gold-Sätze 8 5 3');
    // the block is part of the fixed footer, not of the scrolling rows
    expect(block?.closest('.power-win')).toBeNull();
  });

  it('has neither column nor block while nothing is locked in the table, and follows the stock', async () => {
    const t = setup();
    t.send(unlock.unlockCosts as Entry, unlock.inventory as Entry);
    t.stock();
    await t.open(144);
    expect(t.power.root.querySelector('th.unlock')).toBeNull();
    expect(t.power.root.querySelector('.unlock-block')).toBeNull();
    await t.open(147);
    expect(t.lock(t.rows()[2])?.classList.contains('unlock-short')).toBe(true);
    // more medals: the third row is covered
    t.stock({ medals: 3000000 });
    expect(t.lock(t.rows()[2])?.classList.contains('unlock-ok')).toBe(true);
    // a new blueprint stock draws again
    t.send({
      ...(unlock.inventory as Entry),
      responseData: { ...unlock.inventory.responseData, blueprints: [] },
    });
    expect(t.lock(t.rows()[2])?.classList.contains('unlock-short')).toBe(true);
  });
});
