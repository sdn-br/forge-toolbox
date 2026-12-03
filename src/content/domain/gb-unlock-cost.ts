// What it costs to unlock a level of a great building (Freischaltkosten): the level a great building reaches past its
// `maxLevel` must be unlocked first. Pure. The file shipped with the toolbox (src/content/data/gb-unlock-costs.json,
// the number lists of Forge Hammer, written by scripts/hammer-unlock-costs.mjs) has the costs per type and level; what
// the game itself sent for a level wins over it (see UnlockCostStore). Nothing is computed beyond the file: a level it
// does not list is unknown, which is not the same as costing nothing.

/** The cost of unlocking one level. `goodsEach` is the amount of each of the five goods of the era of the building. */
export interface UnlockCost {
  money: number;
  supplies: number;
  medals: number;
  goodsEach: number;
  /** sets of copper blueprints (one each of the nine pieces) */
  copperSets: number;
  /** sets of gold blueprints */
  goldSets: number;
}

/** One table of the file: per field the cost of each level, index j is level j + 1 (as in the source). */
export interface UnlockTable {
  goods: readonly number[];
  money: readonly number[];
  supplies: readonly number[];
  medals: readonly number[];
  copper: readonly number[];
  gold: readonly number[];
}

/** The file of shipped costs: tables stored once, `buildings` names the table of each great building type (game id). */
export interface UnlockCostFile {
  source: string;
  tables: Readonly<Record<string, UnlockTable>>;
  buildings: Readonly<Record<string, string>>;
}

/** The cost of a level as the shipped file gives it; undefined when the type or the level is not in the file. */
export function shippedUnlockCost(file: UnlockCostFile, type: string, level: number): UnlockCost | undefined {
  if (!Number.isInteger(level) || level < 1) return undefined;
  const table = file.tables[file.buildings[type] ?? ''];
  if (!table) return undefined;
  const at = (list: readonly number[]) => list[level - 1];
  const cost = {
    money: at(table.money),
    supplies: at(table.supplies),
    medals: at(table.medals),
    goodsEach: at(table.goods),
    copperSets: at(table.copper),
    goldSets: at(table.gold),
  };
  // the lists have the same length, one missing value means the file ends before this level
  return Object.values(cost).some((n) => n === undefined) ? undefined : (cost as UnlockCost);
}

/** The cost of a level for a view: `cost` is what counts, `shipped` the file value beside it when the game said otherwise. */
export interface LevelUnlockCost {
  cost: UnlockCost;
  shipped?: UnlockCost;
}

const sameCost = (a: UnlockCost, b: UnlockCost): boolean =>
  a.money === b.money &&
  a.supplies === b.supplies &&
  a.medals === b.medals &&
  a.goodsEach === b.goodsEach &&
  a.copperSets === b.copperSets &&
  a.goldSets === b.goldSets;

/**
 * What the game sent for the level wins over the shipped value. When both exist and differ in any field the shipped one
 * comes along as `shipped`, so a view can mark the row; equal values carry none. Neither known gives undefined.
 */
export function combineUnlockCost(
  observed: UnlockCost | undefined,
  shipped: UnlockCost | undefined,
): LevelUnlockCost | undefined {
  if (!observed) return shipped && { cost: shipped };
  if (shipped && !sameCost(observed, shipped)) return { cost: observed, shipped };
  return { cost: observed };
}
