import { describe, expect, it } from 'vitest';
import type { LevelCosts } from '../src/content/domain/gb-level-cost';
import { emptyLevel } from '../src/content/domain/gb-level-preview';
import { calculateOwnShare } from '../src/content/domain/gb-own-share';
import type { UnlockStock } from '../src/content/domain/gb-unlock-check';
import type { LevelUnlockCost, UnlockCost } from '../src/content/domain/gb-unlock-cost';
import { DEFAULT_COPY } from '../src/content/features/gb-own-share/copy-text';
import {
  MAX_ROWS,
  type PowerLevelInputs,
  type PowerLevelVm,
  powerLevelViewModel,
} from '../src/content/features/gb-power-level/view-model';
import { toBuildingDef } from '../src/content/game/building-defs';
import type { GreatBuildingDef } from '../src/content/model/catalog';
import type { Construction, RankingRow } from '../src/content/model/great-building';
import type { PlaceFactorState } from '../src/content/stores/gb-own-state';
import type { BuildingDefId, PlayerId } from '../src/shared/ids';
import definitions from './fixtures/gb-definitions.json';

const ROMAN = 'X_EarlyMiddleAge_Landmark1';
const def = (id: string): GreatBuildingDef => {
  const file = definitions.files.find((f) => f.json.id === id);
  const gb = file && toBuildingDef(file.json)?.greatBuilding;
  if (!gb) throw new Error(`no definition ${id}`);
  return gb;
};
const roman = def(ROMAN);
/** the listed levels, the later ones as if from the shipped file: 10 more per level */
const costsOf =
  (gb: GreatBuildingDef): LevelCosts =>
  (level) =>
    gb.levelCosts[level] ?? (gb.levelCosts[9] as number) + 10 * (level - 9);
// the recorded production per level 0 to 10: 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 6

const LEVEL = 3;
/** the seven factors at 90 %, standard */
const factorsOf = (value: number): PlaceFactorState => ({
  choices: Array(7).fill({ value, arc: false }),
  status: 'standard',
  canSave: false,
  canReset: false,
  canAdopt: false,
});
/** what the state module holds for the building, as the box passes it on */
const own = {
  factors: factorsOf(90),
  factorButtons: [80, 90, 100],
  secureExisting: true,
  trust: false,
  exts: [] as number[],
};

/** the open level with the player's 20 on place 2 and a holder with 60 on place 1 */
function rankings(level = LEVEL): RankingRow[] {
  const rows = emptyLevel(roman, level, costsOf(roman)(level)).rankings as RankingRow[];
  return rows.map((r) =>
    r.rank === 1 ? { ...r, name: 'Holder', fp: 60 } : r.rank === 2 ? { ...r, name: 'Ich', self: true, fp: 20 } : r,
  );
}

const construction = (extra: Partial<Construction> = {}, level = LEVEL, maxLevel = 8): Construction => ({
  owner: 1 as PlayerId,
  entityId: 7,
  own: true,
  entity: {
    owner: 1 as PlayerId,
    entityId: 7,
    def: ROMAN as BuildingDefId,
    level,
    maxLevel,
    invested: 80,
    required: emptyLevel(roman, level, costsOf(roman)(level)).required as number,
    connected: true,
  },
  rankings: rankings(level),
  rankingsLevel: level,
  seenAt: 0,
  ...extra,
});

function vm(change: Partial<PowerLevelInputs> = {}): Extract<PowerLevelVm, { kind: 'table' }> {
  const result = powerLevelViewModel({
    construction: construction(),
    greatBuildingName: () => 'Roman',
    greatBuilding: () => roman,
    levelCosts: (_, gb) => costsOf(gb),
    ...own,
    oneFpForNoReward: true,
    copy: DEFAULT_COPY,
    ...change,
  });
  if (result.kind !== 'table') throw new Error(`no table: ${result.kind}`);
  return result;
}

/** the own share the Eigenanteil box would show for these rankings */
const calcOf = (level: number, real: boolean) => {
  const empty = emptyLevel(roman, level, costsOf(roman)(level));
  return calculateOwnShare({
    required: empty.required as number,
    rankings: real ? rankings(level) : (empty.rankings as RankingRow[]),
    factor: 90,
    secureExisting: true,
    trust: false,
    oneFpForNoReward: true,
  });
};

describe('the levels of the table', () => {
  it('runs from the open level 10 levels on, one row per construction', () => {
    const t = vm();
    expect(t).toMatchObject({ current: LEVEL, from: LEVEL, to: LEVEL + 10 });
    expect(t.rows.map((r) => [r.level, r.next])).toEqual(
      Array.from({ length: 10 }, (_, i) => [LEVEL + i, LEVEL + i + 1]),
    );
  });

  it('takes the fields, never before the open level and at most 100 rows', () => {
    expect(vm({ from: 1, to: 6 })).toMatchObject({ from: LEVEL, to: 6 });
    expect(vm({ from: 5, to: 4 })).toMatchObject({ from: 5, to: 6 });
    expect(vm({ from: 5, to: 5000 }).rows).toHaveLength(MAX_ROWS);
  });

  it('marks the levels above the unlocked maximum', () => {
    // maximum 8: the construction 7 to 8 is the last one open
    expect(vm({ to: 12 }).rows.map((r) => r.locked)).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
  });
});

describe('own share per row', () => {
  it('uses the real ranking on the open level: what is still open, with what is paid', () => {
    const [first] = vm().rows;
    const calc = calcOf(LEVEL, true);
    expect(first).toMatchObject({ current: true, ownShare: calc.open, paid: 20 });
    expect(calc.open).not.toBe(calcOf(LEVEL, false).open);
    // place 1 is held, so no helper pays there
    expect(first?.places[0]).toBeUndefined();
    expect(first?.places[2]).toEqual({ fp: expect.any(Number) });
  });

  it('takes later levels as open and empty, nothing paid', () => {
    const later = vm().rows[2];
    expect(later).toMatchObject({ current: false, ownShare: calcOf(LEVEL + 2, false).open });
    expect(later).not.toHaveProperty('paid');
    expect(later?.places.map((p) => p?.fp)).toEqual(
      calcOf(LEVEL + 2, false).places.map((p) => (p.holder || p.full || p.unoffered ? undefined : p.amount)),
    );
  });

  it('follows the factors per place', () => {
    const cheap = vm({ factors: factorsOf(0) });
    expect(cheap.rows[1]?.places[0]?.fp).toBeLessThan(vm().rows[1]?.places[0]?.fp as number);
  });
});

describe('double harvest', () => {
  const harvests = (t: ReturnType<typeof vm>) => t.rows.map((r) => r.harvest);

  it('is exact for the level being built from the open construction', () => {
    const nextProduction = { level: LEVEL, fp: 77 };
    const t = vm({ construction: construction({ nextProduction }) });
    expect(t.rows[0]?.harvest).toEqual({ fp: 77, estimate: false });
    expect(t.rows[1]?.harvest).toEqual({ fp: 3, estimate: false });
  });

  it('has no column for buildings without Forge point production, the Ark or the Temple of Relics', () => {
    const none = def('X_LateMiddleAge_Landmark1');
    const noProduction = vm({ greatBuilding: () => none });
    expect(noProduction.harvestColumn).toBe(false);
    expect(harvests(noProduction).every((h) => h === undefined)).toBe(true);
    for (const id of ['X_FutureEra_Landmark1', 'X_AllAge_Expedition']) {
      const c = construction();
      const excluded = vm({
        construction: {
          ...c,
          entity: { ...(c.entity as NonNullable<Construction['entity']>), def: id as BuildingDefId },
        },
      });
      expect(excluded.harvestColumn).toBe(false);
      expect(harvests(excluded).every((h) => h === undefined)).toBe(true);
    }
  });

  it('shows the net, the running sum and the totals of the plan', () => {
    const t = vm({ construction: construction({}, 4, 20), to: 10 });
    expect(t.rows.map((r) => r.net)).toEqual(t.rows.map((r) => r.ownShare - (r.harvest?.fp ?? 0)));
    expect(t.totals.net).toBe(t.rows.at(-1)?.sum);
    expect(t.totals.harvest).toBe(3 + 3 + 4 + 4 + 5 + 6);
  });
});

describe('the end of the table', () => {
  it('ends at the first level whose cost is unknown', () => {
    // the costs of levels 0 to 5 only
    const t = vm({ levelCosts: () => (level) => (level < 6 ? costsOf(roman)(level) : undefined) });
    expect(t.rows.map((r) => r.level)).toEqual([3, 4, 5]);
    expect(t.endsAt).toBe(6);
  });

  it('has no end note when every level is known', () => {
    expect(vm().endsAt).toBeUndefined();
  });
});

describe('copy text per row', () => {
  it('names the level of its row', () => {
    const t = vm({ copy: { ...DEFAULT_COPY, level: true, mode: 'all' }, copyPlayer: 'Ich', copyBuilding: 'Roman' });
    expect(t.rows.map((r) => r.copy.split(' ')[2])).toEqual(t.rows.map((r) => `${r.level}→${r.next}`));
    expect(t.rows[1]?.copy).toMatch(/^Ich Roman 4→5 P\d\(\d+\)/);
  });

  it('is the text of the Eigenanteil box on the open level', () => {
    const calc = calcOf(LEVEL, true);
    const t = vm({ copy: { ...DEFAULT_COPY, mode: 'all' }, copyPlayer: 'Ich', copyBuilding: 'Roman' });
    const expected = [
      'Ich',
      'Roman',
      ...[...calc.places]
        .reverse()
        .filter((p) => !p.full && p.amount > 0)
        .map((p) => `P${p.rank}(${p.amount})`),
    ];
    expect(t.rows[0]?.copy).toBe(expected.join(' '));
  });
});

describe('what the table cannot show', () => {
  const kind = (change: Partial<PowerLevelInputs>) => powerLevelViewModel({ ...base(), ...change }).kind;
  const base = (): PowerLevelInputs => ({
    construction: construction(),
    greatBuildingName: () => 'Roman',
    greatBuilding: () => roman,
    levelCosts: (_, gb) => costsOf(gb),
    ...own,
    oneFpForNoReward: true,
    copy: DEFAULT_COPY,
  });

  it('says so without a construction, a building or a definition', () => {
    expect(kind({ construction: undefined })).toBe('none');
    expect(kind({ construction: construction({ entity: undefined }) })).toBe('noEntity');
    expect(kind({ greatBuilding: () => undefined })).toBe('noDefinition');
  });

  it('asks to reopen when the building levelled since the rankings came', () => {
    expect(kind({ construction: construction({ leveled: { level: 4 } }) })).toBe('leveled');
    expect(kind({ construction: construction({ rankingsLevel: 2 }) })).toBe('leveled');
  });
});

describe('the Arc bonus by tier', () => {
  it('pays each level at the Arc bonus of the tier of the building, the buttons show the one of the first level', () => {
    const arc: PlaceFactorState = { ...factorsOf(0), choices: Array(7).fill({ value: 0, arc: true }) };
    const gold: GreatBuildingDef = { ...roman, maxTier: 'gold' };
    // gold from 6: the construction from 5 goes to the first gold level, seven places at the copper bonus (seen
    // 2026-11-22); the one from 6 pays the gold bonus
    const tiers = [
      { tier: 'copper' as const, startLevel: 1 },
      { tier: 'gold' as const, startLevel: 6 },
    ];
    const t = vm({ factors: arc, greatBuilding: () => gold, arcBonus: { copper: 90, gold: 200 }, tiers, to: 7 });
    const shareAt = (level: number, factor: number) => {
      const empty = emptyLevel(gold, level, costsOf(gold)(level), tiers);
      return calculateOwnShare({
        required: empty.required as number,
        rankings: empty.rankings as RankingRow[],
        factor,
        secureExisting: true,
        trust: false,
        oneFpForNoReward: true,
      }).open;
    };
    expect(t.rows.map((r) => [r.level, r.ownShare])).toEqual([
      [3, Math.max(0, calcOf(3, true).open)],
      [4, shareAt(4, 90)],
      [5, shareAt(5, 90)],
      [6, shareAt(6, 200)],
    ]);
    expect(t.places).toBe(7);
    expect(shareAt(6, 200)).not.toBe(shareAt(6, 90));
    expect(t.placeFactors[0]).toEqual({ factor: 90, arc: true });
    expect(t.factorButtons.find((b) => b.arc)).toMatchObject({ value: 90, arcBonuses: { copper: 90, gold: 200 } });
  });

  it('pays a fixed factor per tier, the buttons of the first row with their own list', () => {
    const fixed: PlaceFactorState = { ...factorsOf(90), choices: Array(7).fill({ value: 90, arc: false, gold: 15 }) };
    const goldDef: GreatBuildingDef = { ...roman, maxTier: 'gold' };
    const tiers = [
      { tier: 'copper' as const, startLevel: 1 },
      { tier: 'gold' as const, startLevel: 6 },
    ];
    const input = { factors: fixed, greatBuilding: () => goldDef, factorButtonsGold: [10, 15, 20], tiers };
    const shareAt = (level: number, factor: number) => {
      const empty = emptyLevel(goldDef, level, costsOf(goldDef)(level), tiers);
      return calculateOwnShare({
        required: empty.required as number,
        rankings: empty.rankings as RankingRow[],
        factor,
        secureExisting: true,
        trust: false,
        oneFpForNoReward: true,
      }).open;
    };
    const t = vm({ ...input, to: 7 });
    // the rows from 6 are on gold levels: 1,15 instead of 1,9, no carry over; the one from 5 still pays copper
    expect(t.rows.slice(1).map((r) => [r.level, r.ownShare])).toEqual([
      [4, shareAt(4, 90)],
      [5, shareAt(5, 90)],
      [6, shareAt(6, 15)],
    ]);
    expect(t.tier).toBe('copper');
    expect(t.factorButtons.map((b) => b.label)).toEqual(['1,8', '1,9', '2']);
    expect(vm({ ...input, from: 5, to: 7 }).tier).toBe('copper');
    const gold = vm({ ...input, from: 6, to: 7 });
    expect(gold.tier).toBe('gold');
    expect(gold.factorButtons.map((b) => [b.label, b.active])).toEqual([
      ['1,10', false],
      ['1,15', true],
      ['1,20', false],
    ]);
    expect(gold.placeFactors[0]).toEqual({ factor: 15, arc: false });
  });
});

describe('the place columns (Nutzer, 2026-11-05)', () => {
  // costs a hundred times the Roman ones, so that P6 and P7 pay something
  const gold: GreatBuildingDef = { ...roman, maxTier: 'gold', levelCosts: roman.levelCosts.map((c) => c * 100) };
  const tiers = [
    { tier: 'copper' as const, startLevel: 1 },
    { tier: 'gold' as const, startLevel: 6 },
  ];
  const factors: PlaceFactorState = {
    ...factorsOf(90),
    choices: [90, 90, 90, 90, 90, 80, 70].map((value) => ({ value, arc: false, gold: value - 70 })),
  };

  it('are five while the table shows copper levels only, P6 and P7 left out', () => {
    const t = vm({ greatBuilding: () => gold, tiers, factors, to: 5 });
    expect(t.places).toBe(5);
    expect(t.placeFactors).toHaveLength(5);
    expect(t.rows.every((r) => r.places.length === 5)).toBe(true);
  });

  it('are seven when a gold level is in the table, copper rows leave P6 and P7 empty', () => {
    const t = vm({ greatBuilding: () => gold, tiers, factors, to: 7 });
    expect(t.places).toBe(7);
    expect(t.placeFactors.map((p) => p.factor)).toEqual([90, 90, 90, 90, 90, 80, 70]);
    expect(t.rows.map((r) => r.places.length)).toEqual([7, 7, 7, 7]);
    // levels 3 and 4 are copper
    expect(t.rows[1]?.places.slice(5)).toEqual([undefined, undefined]);
    // the gold levels pay P6 and P7 at their own gold factors, 1,10 and 1,00: level 6 costs 38.000, 25 % of it pays
    // 8 and 2 on P6 and P7
    const rewards = emptyLevel(gold, 6, costsOf(gold)(6), tiers).rankings?.map((r) => r.reward?.fp);
    expect(rewards?.slice(5)).toEqual([8, 2]);
    expect(t.rows[3]?.places.slice(5).map((p) => p?.fp)).toEqual([9, 2]);
  });

  it('are seven from a gold first row on', () => {
    expect(vm({ greatBuilding: () => gold, tiers, factors, from: 5, to: 7 }).places).toBe(7);
  });
});

describe('unlocking the locked levels', () => {
  const NAMES = ['A', 'B', 'C', 'D', 'E'];
  const cost = (over: Partial<UnlockCost> = {}): UnlockCost => ({
    money: 100,
    supplies: 100,
    medals: 50,
    goodsEach: 10,
    copperSets: 1,
    goldSets: 0,
    ...over,
  });
  /** every level costs the same, the stock covers exactly one level */
  const everyLevel = (level: number): LevelUnlockCost | undefined => ({ cost: cost({ money: 100 + level }) });
  const rich: UnlockStock = {
    goodNames: NAMES,
    resources: { money: 1e6, supplies: 1e6, medals: 1e6, goods: NAMES.map((name) => ({ name, amount: 1e6 })) },
    sets: { copper: 10, gold: 10 },
  };
  const unlock = (change: Partial<PowerLevelInputs> = {}) =>
    vm({ to: 12, unlockCost: everyLevel, unlockStock: rich, ...change });

  it('has unlock data on the locked rows only, the unlocked ones stay empty', () => {
    // maximum 8: the rows 3 to 7 are unlocked, 8 to 11 are locked
    expect(unlock().rows.map((r) => r.unlock !== undefined)).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
  });

  it('adds the costs of all levels from maxLevel + 1 up to the level of the row', () => {
    const rows = unlock().rows;
    // 8 -> 9 costs level 9; 9 -> 10 adds level 10
    expect(rows[5]?.unlock?.total).toEqual(cost({ money: 109 }));
    expect(rows[6]?.unlock?.total).toEqual(
      cost({ money: 109 + 110, supplies: 200, medals: 100, goodsEach: 20, copperSets: 2 }),
    );
  });

  it('starts at maxLevel + 1 also when the table starts later', () => {
    const rows = unlock({ from: 10, to: 12 }).rows;
    // 10 -> 11 sums the levels 9, 10 and 11
    expect(rows[0]?.unlock?.total.copperSets).toBe(3);
    expect(unlock({ from: 10, to: 12 }).unlock).toMatchObject({ first: 9, last: 12 });
  });

  it('has no column when nothing is locked or no unlock cost is known', () => {
    expect(vm({ to: 8, unlockCost: everyLevel, unlockStock: rich }).unlock).toBeUndefined();
    expect(vm({ to: 12, unlockStock: rich }).unlock).toBeUndefined();
    expect(unlock({ unlockCost: () => undefined }).rows.every((r) => r.unlock === undefined)).toBe(true);
  });

  it('leaves a row empty whose cost is beyond the table, the others stay', () => {
    const table = unlock({ unlockCost: (level) => (level <= 10 ? everyLevel(level) : undefined) });
    expect(table.rows.map((r) => r.unlock !== undefined).slice(5)).toEqual([true, true, false, false]);
    expect(table.unlock).toMatchObject({ first: 9, last: 10 });
    // the end-of-table logic is the one of the rewards, not of the unlock costs
    expect(table.endsAt).toBeUndefined();
  });

  it('is ok while the stock covers the cumulative cost', () => {
    expect(
      unlock()
        .rows.map((r) => r.unlock?.state)
        .slice(5),
    ).toEqual(['ok', 'ok', 'ok', 'ok']);
  });

  it('is short from the row on where the sum exceeds the stock', () => {
    // coins cover two levels (109 + 110 = 219 <= 220), not the third (+ 111)
    const table = unlock({
      unlockStock: { ...rich, resources: { ...(rich.resources as NonNullable<UnlockStock['resources']>), money: 220 } },
    });
    expect(table.rows.map((r) => r.unlock?.state).slice(5)).toEqual(['ok', 'ok', 'short', 'short']);
    expect(table.rows[7]?.unlock?.short.money).toBe(109 + 110 + 111 - 220);
  });

  it('is short by medals, by one good and by the sets', () => {
    const resources = rich.resources as NonNullable<UnlockStock['resources']>;
    const state = (stock: UnlockStock) => unlock({ unlockStock: stock }).rows[5]?.unlock?.state;
    expect(state({ ...rich, resources: { ...resources, medals: 49 } })).toBe('short');
    expect(
      state({
        ...rich,
        resources: { ...resources, goods: NAMES.map((name, i) => ({ name, amount: i === 4 ? 9 : 99 })) },
      }),
    ).toBe('short');
    expect(state({ ...rich, sets: { copper: 0, gold: 10 } })).toBe('short');
  });

  it('is unknown when the sets are unknown and needed, or the resources are unknown', () => {
    const { sets: _, ...noSets } = rich;
    expect(unlock({ unlockStock: noSets }).rows[5]?.unlock?.state).toBe('unknown');
    const { resources: __, ...noResources } = rich;
    expect(unlock({ unlockStock: noResources }).rows[5]?.unlock?.state).toBe('unknown');
    // nothing known is short and no stock at all: still unknown, never ok
    expect(unlock({ unlockStock: { goodNames: NAMES } }).rows[5]?.unlock?.state).toBe('unknown');
  });

  it('is short when a known part falls short although the sets are unknown', () => {
    const { sets: _, ...noSets } = rich;
    const resources = { ...(rich.resources as NonNullable<UnlockStock['resources']>), supplies: 0 };
    expect(unlock({ unlockStock: { ...noSets, resources } }).rows[5]?.unlock?.state).toBe('short');
  });

  it('flags the deviation of the level of the row only when the game said something else than the file', () => {
    const shipped = cost({ money: 1 });
    const table = unlock({
      unlockCost: (level) => (level === 10 ? { cost: cost({ money: 2 }), shipped } : everyLevel(level)),
    });
    expect(table.rows.map((r) => r.unlock?.shipped).slice(5)).toEqual([undefined, shipped, undefined, undefined]);
  });

  it('sums the block over the rows shown, with the stock beside it', () => {
    const table = unlock();
    expect(table.unlock).toMatchObject({
      first: 9,
      last: 12,
      total: cost({ money: 109 + 110 + 111 + 112, supplies: 400, medals: 200, goodsEach: 40, copperSets: 4 }),
      state: 'ok',
      stock: rich,
    });
  });

  describe('the block of the unlock cost', () => {
    const IDS = ['ga', 'gb', 'gc', 'gd', 'ge'];
    const block = (change: Partial<PowerLevelInputs> = {}) => {
      const b = unlock({ goodIds: IDS, ...change }).unlock;
      if (!b) throw new Error('no block');
      return b;
    };

    it('has one column per resource: copper sets, gold sets, the goods of the era, coins, supplies, medals', () => {
      expect(block().columns.map((c) => [c.kind, c.icon, c.needed])).toEqual([
        ['copper', '/shared/icons/blueprint.png', 4],
        ['gold', '/shared/icons/blueprint_gold.png', 0],
        ...IDS.map((id) => ['good', `/shared/icons/${id}.png`, 40]),
        ['money', '/shared/icons/money.png', 109 + 110 + 111 + 112],
        ['supplies', '/shared/icons/supplies.png', 400],
        ['medals', '/shared/icons/medals.png', 200],
      ]);
      expect(
        block()
          .columns.filter((c) => c.kind === 'good')
          .map((c) => c.name),
      ).toEqual(NAMES);
    });

    it('holds the stock and the shortfall of each column; covered has none', () => {
      const resources = rich.resources as NonNullable<UnlockStock['resources']>;
      const goods = resources.goods.map((g, i) => (i === 2 ? { ...g, amount: 15 } : g));
      const columns = block({
        unlockStock: { ...rich, resources: { ...resources, money: 400, goods }, sets: { copper: 1, gold: 0 } },
      }).columns;
      const at = (kind: string, n = 0) => columns.filter((c) => c.kind === kind)[n];
      expect(at('money')).toMatchObject({ stock: 400, missing: 42 });
      expect(at('supplies')).toMatchObject({ stock: 1e6, missing: 0 });
      expect(at('copper')).toMatchObject({ stock: 1, missing: 3 });
      // a gold set cost of 0 is covered by 0
      expect(at('gold')).toMatchObject({ stock: 0, missing: 0 });
      expect(at('good', 2)).toMatchObject({ stock: 15, missing: 25 });
      expect(at('good', 3)).toMatchObject({ stock: 1e6, missing: 0 });
    });

    it('has an unknown stock without a shortfall', () => {
      const columns = block({ unlockStock: { goodNames: NAMES } }).columns;
      expect(columns.every((c) => c.stock === undefined && c.missing === 0)).toBe(true);
      const sets = block({ unlockStock: { ...rich, resources: undefined } }).columns;
      expect(sets.find((c) => c.kind === 'money')?.stock).toBeUndefined();
      expect(sets.find((c) => c.kind === 'copper')?.stock).toBe(10);
    });

    it('has no good columns while the goods of the era are not loaded', () => {
      expect(block({ unlockStock: { goodNames: [] }, goodIds: [] }).columns.map((c) => c.kind)).toEqual([
        'copper',
        'gold',
        'money',
        'supplies',
        'medals',
      ]);
    });

    it('is on by default and gone with the switch off, with the column of the rows', () => {
      expect(unlock().unlock).toBeDefined();
      const off = unlock({ showUnlock: false });
      expect(off.unlock).toBeUndefined();
      expect(off.rows.every((r) => r.unlock === undefined)).toBe(true);
    });
  });
});
