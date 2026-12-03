// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { Ingestion } from '../src/content/core/ingestion';
import { createGbOwnShareFeature } from '../src/content/features/gb-own-share';
import { createGbPowerLevelFeature } from '../src/content/features/gb-power-level';
import { UNLOCK_COSTS } from '../src/content/features/shared/settings';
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

  /** the cell of the block under the head of a resource (its aria-label) in the row of that label */
  const blockCell = (t: ReturnType<typeof setup>, resource: string, rowLabel: string) => {
    const block = t.power.root.querySelector('.unlock-block');
    const heads = [...(block?.querySelectorAll('tr:first-child th') ?? [])];
    const at = heads.findIndex((th) => th.getAttribute('aria-label') === resource);
    const tr = [...(block?.querySelectorAll('tr') ?? [])].find((r) => r.querySelector('td')?.textContent === rowLabel);
    return tr?.querySelectorAll('td')[at];
  };

  it('puts the block between the head and the table, one column per resource, named by the range', async () => {
    const t = setup();
    t.send(unlock.unlockCosts as Entry, unlock.inventory as Entry);
    t.stock({ nanoparticles: 6000 });
    await t.open();
    const block = t.power.root.querySelector('.unlock-block') as Element;
    const table = t.power.root.querySelector('table.power-level') as Element;
    const levels = t.power.root.querySelector('.gb-levels') as Element;
    expect(levels.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(block.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // nothing of the block is left under the sums, and it is outside the scrolling rows
    expect(t.power.root.querySelectorAll('.unlock-block')).toHaveLength(1);
    expect(block.closest('.power-win')).toBeNull();
    const heads = [...block.querySelectorAll('tr:first-child th')];
    expect(heads[0]?.textContent).toBe('145 bis 147');
    expect(heads.slice(1).map((th) => th.getAttribute('aria-label'))).toEqual([
      'Kupfer-Sätze',
      'Gold-Sätze',
      ...GOODS.map(NAME),
      'Münzen',
      'Vorräte',
      'Medaillen',
    ]);
    expect([...block.querySelectorAll('tr')].slice(1).map((r) => r.querySelector('td')?.textContent)).toEqual([
      'Benötigt',
      'Vorhanden',
      'Fehlt',
    ]);
  });

  it('shows needed, held and missing, short numbers from a million on, a check where covered', async () => {
    const t = setup();
    t.send(unlock.unlockCosts as Entry, unlock.inventory as Entry);
    t.stock({ nanoparticles: 6000 });
    await t.open();
    const text = (resource: string, row: string) => blockCell(t, resource, row)?.textContent?.trim();
    // 145 (game) + 146 + 147 (file)
    expect(text('Münzen', 'Benötigt')).toBe('8,6 Mio.');
    expect(text('Münzen', 'Vorhanden')).toBe('9,0 Mrd.');
    expect(text('Medaillen', 'Benötigt')).toBe('4,4 Mio.');
    expect(text('Medaillen', 'Vorhanden')).toBe('2,0 Mio.');
    expect(text('Medaillen', 'Fehlt')).toBe('2,4 Mio.');
    expect(text(NAME('algae'), 'Benötigt')).toBe('6.616');
    expect(text(NAME('algae'), 'Vorhanden')).toBe('5.000');
    expect(text(NAME('algae'), 'Fehlt')).toBe('1.616');
    expect(text(NAME('nanoparticles'), 'Fehlt')).toBe('616');
    expect(text('Gold-Sätze', 'Benötigt')).toBe('8');
    expect(text('Gold-Sätze', 'Fehlt')).toBe('3');
    expect(blockCell(t, 'Gold-Sätze', 'Fehlt')?.classList.contains('short')).toBe(true);
    // covered: the check icon in green, no number
    const covered = blockCell(t, 'Münzen', 'Fehlt');
    expect(covered?.textContent?.trim()).toBe('');
    expect(covered?.querySelector('svg')).not.toBeNull();
    expect(covered?.classList.contains('covered')).toBe(true);
    expect(blockCell(t, 'Kupfer-Sätze', 'Fehlt')?.querySelector('svg')).not.toBeNull();
  });

  it('says unknown for a stock it does not know and shows nothing as missing', async () => {
    const t = setup();
    t.send(unlock.unlockCosts as Entry);
    await t.open();
    for (const resource of ['Münzen', 'Kupfer-Sätze', NAME('algae')]) {
      expect(blockCell(t, resource, 'Vorhanden')?.textContent?.trim()).toBe('unbekannt');
      expect(blockCell(t, resource, 'Fehlt')?.textContent?.trim()).toBe('');
      expect(blockCell(t, resource, 'Fehlt')?.querySelector('svg')).toBeNull();
    }
  });

  it('heads a column with the icon of the game and the name as tooltip and label', async () => {
    const t = setup();
    vi.spyOn(t.ctx.assets, 'url').mockImplementation((path) => `https://cdn.test/assets${path}`);
    t.send(unlock.unlockCosts as Entry, unlock.inventory as Entry);
    t.stock();
    await t.open();
    const head = (resource: string) =>
      [...t.power.root.querySelectorAll('.unlock-block th')].find((th) => th.getAttribute('aria-label') === resource);
    expect(head('Münzen')?.querySelector('img')?.getAttribute('src')).toBe(
      'https://cdn.test/assets/shared/icons/money.png',
    );
    expect(head('Kupfer-Sätze')?.querySelector('img')?.getAttribute('src')).toBe(
      'https://cdn.test/assets/shared/icons/blueprint.png',
    );
    expect(head('Gold-Sätze')?.querySelector('img')?.getAttribute('src')).toBe(
      'https://cdn.test/assets/shared/icons/blueprint_gold.png',
    );
    expect(head(NAME('algae'))?.querySelector('img')?.getAttribute('src')).toBe(
      'https://cdn.test/assets/shared/icons/algae.png',
    );
    expect(head('Münzen')?.getAttribute('data-tip')).toBe('Münzen');
    expect(head('Münzen')?.textContent?.trim()).toBe('');
  });

  it('heads a column with a short name while the index gives no URL', async () => {
    const t = setup();
    t.send(unlock.unlockCosts as Entry, unlock.inventory as Entry);
    t.stock();
    await t.open();
    const heads = [...t.power.root.querySelectorAll('.unlock-block th')].slice(1);
    expect(heads.some((th) => th.querySelector('img'))).toBe(false);
    const named = (resource: string) => heads.find((th) => th.getAttribute('aria-label') === resource);
    expect(named('Münzen')?.textContent?.trim()).toBe('Münzen');
    expect(named('Kupfer-Sätze')?.textContent?.trim()).toBe('Kupfer');
    expect(named('Gold-Sätze')?.textContent?.trim()).toBe('Gold');
    expect(named(NAME('algae'))?.textContent?.trim()).toBe(NAME('algae'));
    expect(named('Münzen')?.getAttribute('data-tip')).toBe('Münzen');
  });

  it('has a switch, on by default and kept as a setting, that takes the column and the block away', async () => {
    const t = setup();
    t.send(unlock.unlockCosts as Entry, unlock.inventory as Entry);
    t.stock();
    await t.open();
    const box = () => t.power.root.querySelector('.gb-levels input.unlock-switch') as HTMLInputElement;
    expect(t.ctx.settings.of(UNLOCK_COSTS).get()).toBe(true);
    expect(box().checked).toBe(true);
    expect(box().getAttribute('aria-label')).toBe('Freischaltkosten');
    box().checked = false;
    box().dispatchEvent(new Event('change'));
    await tick();
    expect(t.ctx.settings.of(UNLOCK_COSTS).get()).toBe(false);
    expect(t.ctx.settings.stored()?.[UNLOCK_COSTS.key]).toBe(false);
    expect(box().checked).toBe(false);
    expect(t.power.root.querySelector('.unlock-block')).toBeNull();
    expect(t.power.root.querySelector('th.unlock')).toBeNull();
    expect(t.lock(t.rows()[1])).toBeUndefined();
    // the switch stays while the rest is gone, and on again brings both back
    box().checked = true;
    box().dispatchEvent(new Event('change'));
    await tick();
    expect(t.power.root.querySelector('.unlock-block')).not.toBeNull();
    expect(t.power.root.querySelector('th.unlock')).not.toBeNull();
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
