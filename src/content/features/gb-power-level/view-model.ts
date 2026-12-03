import { BLUEPRINT_COPPER_ICON_PATH, BLUEPRINT_GOLD_ICON_PATH, resourceIconPath } from '../../../shared/cdn-assets';
import type { BuildingDefId } from '../../../shared/ids';
import { clamp } from '../../../shared/math';
import type { ArcBonus } from '../../domain/arc-bonus';
import { type DoubleHarvest, hasDoubleHarvest } from '../../domain/gb-double-harvest';
import { alikeOn, effectiveFactor, effectiveFactors } from '../../domain/gb-factor';
import { type LevelCosts, levelCosts } from '../../domain/gb-level-cost';
import type { OwnShareCalc } from '../../domain/gb-own-share';
import { powerLevelPlan } from '../../domain/gb-power-level';
import { levelTier, rewardTier, tierPlaces } from '../../domain/gb-tier';
import { checkUnlock, sumUnlockCosts, type UnlockCheck, type UnlockStock } from '../../domain/gb-unlock-check';
import type { LevelUnlockCost, UnlockCost } from '../../domain/gb-unlock-cost';
import type { GreatBuildingDef, GreatBuildingTier, TierStart } from '../../model/catalog';
import type { Construction } from '../../model/great-building';
import type { PlaceFactorState } from '../../stores/gb-own-state';
import { type FactorButton, factorButtons } from '../../ui/factor-bar';
import { clampTop, type RowWindow, rowWindow } from '../../ui/windowed-rows';
import { type CopyOptions, copyText } from '../gb-own-share/copy-text';

/** the most levels one table shows */
export const MAX_ROWS = 100;
/** levels the table covers from the first one unless the player says otherwise */
export const DEFAULT_SPAN = 10;
/** level rows in view at once, so the default span shows whole; the rest moves by wheel and buttons */
export const VISIBLE_ROWS = 10;

/** the offset kept inside the rows, so a shorter table or a stale offset never leaves it empty */
export const clampScroll = (top: number, rows: number): number => clampTop(top, rows, VISIBLE_ROWS);

export interface PowerLevelInputs {
  /** the last own construction opened */
  construction?: Construction;
  greatBuildingName(def: BuildingDefId): string | undefined;
  /** era, level costs and production of the building; undefined while its definition is not loaded */
  greatBuilding(def: BuildingDefId): GreatBuildingDef | undefined;
  /** the cost of each level of a building that is not open; without it only the levels the definition lists */
  levelCosts?(def: BuildingDefId, gb: GreatBuildingDef): LevelCosts;
  /** the factor of each place, in percent or the Arc bonus, and where they come from */
  factors: PlaceFactorState;
  factorButtons: number[];
  /** the presets on gold levels; none when missing */
  factorButtonsGold?: number[];
  /**
   * the own Arc bonus, both tiers; each level takes the one of its tier, the button the one of the first level. Missing
   * when the setting leaves the button out.
   */
  arcBonus?: ArcBonus;
  /** the tiers of great building levels; the default ones when missing */
  tiers?: TierStart[];
  secureExisting: boolean;
  trust: boolean;
  /** promised payments by place for the open level, index 0 is place 1 */
  exts: number[];
  oneFpForNoReward: boolean;
  copy: CopyOptions;
  copyPlayer?: string;
  copyBuilding?: string;
  /** what unlocking a level costs; unknown for every level when missing */
  unlockCost?(level: number): LevelUnlockCost | undefined;
  /** what the player holds towards unlocking; nothing known when missing */
  unlockStock?: UnlockStock;
  /** the ids of the five goods of the era of the building, in the order of `unlockStock.goodNames`; for their icons */
  goodIds?: string[];
  /** the switch "Freischaltkosten": the traffic light column and the block show; on when missing */
  showUnlock?: boolean;
  /** the first and the last level of the table; missing ones take the open level and 10 more */
  from?: number;
  to?: number;
  /** index of the first level row in view */
  top?: number;
}

/** what one place pays */
export interface PayCell {
  fp: number;
}

export interface PowerRow {
  /** the construction from `level` to `level + 1` */
  level: number;
  next: number;
  /** the open level, calculated with the real ranking */
  current: boolean;
  /** the owner has not unlocked the level yet */
  locked: boolean;
  /** one per place column; missing where no helper pays (held, full or not offered) and P6, P7 on a copper level */
  places: (PayCell | undefined)[];
  /** what the owner pays himself; on the open level what is still open */
  ownShare: number;
  /** the open level only: what the owner has paid already */
  paid?: number;
  /** missing without a Forge point production or without a value for the level */
  harvest?: DoubleHarvest;
  /** own share minus double harvest */
  net: number;
  /** running total of `net` from the first row */
  sum: number;
  /** the copy text of the Eigenanteil box for this level */
  copy: string;
  /** a locked row with a known unlock cost: all levels from `maxLevel + 1` up to `next` against the stock */
  unlock?: RowUnlock;
}

export interface RowUnlock extends UnlockCheck {
  /** the cost of all levels from the first locked one up to the level this row goes to */
  total: UnlockCost;
  /** the cost of the level of this row as the file says, when the game said something else */
  shipped?: UnlockCost;
}

/** One column of the block: a resource with what the locked levels need, what the player holds and what is missing. */
export interface UnlockColumn {
  kind: 'copper' | 'gold' | 'good' | 'money' | 'supplies' | 'medals';
  /** the name of a good; the other kinds are named by the view */
  name?: string;
  /** the asset path of the icon of the game */
  icon: string;
  needed: number;
  /** undefined while it is unknown */
  stock?: number;
  /** 0 where it is covered or the stock is unknown */
  missing: number;
}

/** The block above the table: the unlock cost over the locked levels of the table, one column per resource. */
export interface UnlockBlock extends UnlockCheck {
  columns: UnlockColumn[];
  /** the first locked level and the last one the cost is known for */
  first: number;
  last: number;
  total: UnlockCost;
  stock: UnlockStock;
}

export type PowerLevelVm =
  | { kind: 'none' }
  | { kind: 'noEntity' }
  | { kind: 'leveled'; name: string; level: number }
  | { kind: 'noDefinition'; name: string }
  | {
      kind: 'table';
      name: string;
      /** the open level of the building */
      current: number;
      /** the level fields as they count: the table runs from the construction at `from` to the one ending at `to` */
      from: number;
      to: number;
      /** the factor of the free field: the one of place 1 */
      factor: number;
      /** sorted by value; active only when all places of the tier hold it */
      factorButtons: FactorButton[];
      /** the tier of the first row: the buttons and the factor fields belong to it */
      tier: GreatBuildingTier;
      factorState: Omit<PlaceFactorState, 'choices'>;
      /** the place columns: 7 when a gold level is in the table, else 5 */
      places: number;
      /** per place column, index 0 is place 1: the factor in effect in percent, and whether it follows the Arc bonus */
      placeFactors: { factor: number; arc: boolean }[];
      /** the building takes part in the double harvest: the column shows */
      harvestColumn: boolean;
      rows: PowerRow[];
      /** the level rows in view */
      window: RowWindow;
      /** the switch "Freischaltkosten" */
      showUnlock: boolean;
      /** the unlock column and block: the switch is on and there is a locked row with a known unlock cost */
      unlock?: UnlockBlock;
      /** the table ends before `to`: nothing is known about the reward of this level */
      endsAt?: number;
      totals: { ownShare: number; harvest: number; net: number };
    };

/** a whole number from a field, within bounds; anything else takes the fallback */
function level(value: number | undefined, fallback: number, min: number, max: number): number {
  const n = value !== undefined && Number.isFinite(value) ? Math.round(value) : fallback;
  return clamp(n, min, max);
}

export function powerLevelViewModel(input: PowerLevelInputs): PowerLevelVm {
  const c = input.construction;
  if (!c) return { kind: 'none' };
  const entity = c.entity;
  if (!entity) return { kind: 'noEntity' };
  const name = input.greatBuildingName(entity.def) ?? entity.def;
  const atMax = entity.level >= entity.maxLevel;
  // the rankings belong to the level they came for; a new level since leaves the real ranking unknown
  if (!atMax && (c.leveled || c.rankingsLevel !== entity.level))
    return { kind: 'leveled', name, level: c.leveled?.level ?? entity.level };
  const gb = input.greatBuilding(entity.def);
  if (!gb) return { kind: 'noDefinition', name };

  const from = level(input.from, entity.level, entity.level, Number.MAX_SAFE_INTEGER);
  const to = level(input.to, from + DEFAULT_SPAN, from + 1, from + MAX_ROWS);
  const { choices, ...factorState } = input.factors;
  // each row takes the Arc bonus and the fixed factors of its tier; buttons and fields show those of the first row
  // the places follow the level a row goes to, Arc bonus and factor the building's level
  const placesAt = (x: number) => tierPlaces(levelTier(gb, x + 1, input.tiers));
  const tierAt = (x: number) => rewardTier(gb, x, input.tiers);
  // a copper level has five places, the factors of places 6 and 7 count on gold levels only
  const factorAt = (x: number) =>
    effectiveFactors(choices.slice(0, placesAt(x)), input.arcBonus?.[tierAt(x)], tierAt(x));
  const tier = tierAt(from);
  const arcBonus = input.arcBonus?.[tier];
  const factors = factorAt(from);
  const harvestColumn = hasDoubleHarvest(entity.def, gb);
  const building = input.copyBuilding ?? name;
  const player = input.copyPlayer ?? '';

  const plan = powerLevelPlan({
    def: entity.def,
    greatBuilding: gb,
    costs: input.levelCosts?.(entity.def, gb) ?? levelCosts(gb.levelCosts),
    level: entity.level,
    maxLevel: entity.maxLevel,
    tiers: input.tiers,
    required: entity.required,
    rankings: c.rankings,
    nextProduction: c.nextProduction,
    from,
    to,
    share: {
      factor: factors,
      secureExisting: input.secureExisting,
      trust: input.trust,
      oneFpForNoReward: input.oneFpForNoReward,
      exts: input.exts,
    },
    factorAt,
  });
  // seven place columns only when a gold level is shown
  const places = Math.max(placesAt(from), ...plan.rows.map((r) => placesAt(r.level)));
  // unlocking is cumulative from the first locked level; a row whose cost, or one before it, is unknown has none
  const stock = input.unlockStock ?? { goodNames: [] };
  const firstLocked = entity.maxLevel + 1;
  const levels: LevelUnlockCost[] = [];
  const unlockAt = (r: { level: number; locked: boolean }): RowUnlock | undefined => {
    if (!r.locked) return undefined;
    for (let l = firstLocked + levels.length; l <= r.level + 1; l++) {
      const cost = input.unlockCost?.(l);
      if (!cost) return undefined;
      levels.push(cost);
    }
    const total = sumUnlockCosts(levels.slice(0, r.level + 2 - firstLocked).map((l) => l.cost));
    const own = levels[r.level - firstLocked + 1];
    return { ...checkUnlock(total, stock), total, ...(own?.shipped && { shipped: own.shipped }) };
  };
  const unlocks = plan.rows.map((r) => (input.showUnlock === false ? undefined : unlockAt(r)));
  const rows = plan.rows.map<PowerRow>((r, i) => ({
    level: r.level,
    next: r.level + 1,
    current: r.open,
    locked: r.locked,
    places: payments(r.calc, places),
    ownShare: r.ownShare,
    ...(r.open && { paid: r.calc.myDeposit }),
    ...(r.harvest && { harvest: r.harvest }),
    net: r.net,
    sum: r.sum,
    copy: copyText(r.calc, input.copy, {
      player,
      building,
      level: r.level,
      factor: factorAt(r.level),
      tier: tierAt(r.level),
    }),
    ...(unlocks[i] && { unlock: unlocks[i] }),
  }));
  const lastUnlock = [...rows].reverse().find((r) => r.unlock);
  const unlock: UnlockBlock | undefined = lastUnlock?.unlock && {
    first: firstLocked,
    last: lastUnlock.next,
    columns: unlockColumns(lastUnlock.unlock.total, stock, input.goodIds ?? []),
    total: lastUnlock.unlock.total,
    state: lastUnlock.unlock.state,
    short: lastUnlock.unlock.short,
    stock,
  };
  return {
    kind: 'table',
    name,
    current: entity.level,
    from,
    to,
    factor: factors[0] ?? 0,
    factorButtons: factorButtons(
      tier === 'gold' ? (input.factorButtonsGold ?? []) : input.factorButtons,
      arcBonus,
      alikeOn(choices, tier),
      input.arcBonus,
      tier,
    ),
    tier,
    factorState,
    places,
    placeFactors: choices.slice(0, places).map((c) => ({
      factor: effectiveFactor(c, arcBonus, tier),
      arc: c.arc && arcBonus !== undefined,
    })),
    harvestColumn,
    showUnlock: input.showUnlock !== false,
    rows,
    ...(unlock && { unlock }),
    window: rowWindow(input.top ?? 0, rows.length, VISIBLE_ROWS),
    ...(plan.endsAt !== undefined && { endsAt: plan.endsAt }),
    totals: plan.totals,
  };
}

/** the columns of the block in order: copper sets, gold sets, the goods of the era, coins, supplies, medals */
function unlockColumns(total: UnlockCost, stock: UnlockStock, goodIds: string[]): UnlockColumn[] {
  const column = (
    kind: UnlockColumn['kind'],
    icon: string,
    needed: number,
    held: number | undefined,
    name?: string,
  ): UnlockColumn => ({
    kind,
    ...(name !== undefined && { name }),
    icon,
    needed,
    ...(held !== undefined && { stock: held }),
    missing: held === undefined ? 0 : Math.max(0, needed - held),
  });
  const { resources, sets } = stock;
  return [
    column('copper', BLUEPRINT_COPPER_ICON_PATH, total.copperSets, sets?.copper),
    column('gold', BLUEPRINT_GOLD_ICON_PATH, total.goldSets, sets?.gold),
    ...goodIds.map((id, i) =>
      column('good', resourceIconPath(id), total.goodsEach, resources?.goods[i]?.amount, stock.goodNames[i] ?? id),
    ),
    column('money', resourceIconPath('money'), total.money, resources?.money),
    column('supplies', resourceIconPath('supplies'), total.supplies, resources?.supplies),
    column('medals', resourceIconPath('medals'), total.medals, resources?.medals),
  ];
}

/** the payment per place as the Eigenanteil box shows under „Einzahlen“: none where a holder keeps the place */
function payments(calc: OwnShareCalc, places: number): (PayCell | undefined)[] {
  return Array.from({ length: places }, (_, i) => {
    const p = calc.places.find((x) => x.rank === i + 1);
    return !p || p.holder || p.full || p.unoffered ? undefined : { fp: p.amount };
  });
}
