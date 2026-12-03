// Whether the stock of the player covers the cost of unlocking great building levels. Pure. The coins, supplies, medals
// and the five goods of the era come from the resource bag, the blueprint sets from what the game last said about the
// building. Either may be unknown, which is not the same as 0: nothing is called covered that cannot be checked.

import type { BlueprintSets } from '../stores/blueprints';
import type { UnlockCost } from './gb-unlock-cost';

/** What the player holds. A missing part is unknown. */
export interface UnlockStock {
  /** the names of the five goods of the era of the building, empty while they are not loaded */
  goodNames: string[];
  resources?: {
    money: number;
    supplies: number;
    medals: number;
    /** the five goods with what the player holds of each */
    goods: { name: string; amount: number }[];
  };
  sets?: BlueprintSets;
}

/** How much of each part is missing; 0 where it is covered or cannot be told. */
export interface UnlockShort {
  money: number;
  supplies: number;
  medals: number;
  /** only the goods that fall short, with the missing amount */
  goods: { name: string; amount: number }[];
  copperSets: number;
  goldSets: number;
}

/** ok: all covered; short: at least one known part falls short; unknown: nothing known falls short, but a part is unknown */
export type UnlockState = 'ok' | 'short' | 'unknown';

export interface UnlockCheck {
  state: UnlockState;
  short: UnlockShort;
}

/** the costs of several levels as one */
export function sumUnlockCosts(costs: UnlockCost[]): UnlockCost {
  const sum = (field: keyof UnlockCost) => costs.reduce((total, c) => total + c[field], 0);
  return {
    money: sum('money'),
    supplies: sum('supplies'),
    medals: sum('medals'),
    goodsEach: sum('goodsEach'),
    copperSets: sum('copperSets'),
    goldSets: sum('goldSets'),
  };
}

const missing = (cost: number, held: number) => Math.max(0, cost - held);

export function checkUnlock(cost: UnlockCost, stock: UnlockStock): UnlockCheck {
  const { resources, sets } = stock;
  const short: UnlockShort = {
    money: resources ? missing(cost.money, resources.money) : 0,
    supplies: resources ? missing(cost.supplies, resources.supplies) : 0,
    medals: resources ? missing(cost.medals, resources.medals) : 0,
    goods: (resources?.goods ?? []).flatMap((g) =>
      g.amount < cost.goodsEach ? [{ name: g.name, amount: cost.goodsEach - g.amount }] : [],
    ),
    copperSets: sets ? missing(cost.copperSets, sets.copper) : 0,
    goldSets: sets ? missing(cost.goldSets, sets.gold) : 0,
  };
  const falls =
    short.money + short.supplies + short.medals + short.goods.length + short.copperSets + short.goldSets > 0;
  const setsUnknown = !sets && cost.copperSets + cost.goldSets > 0;
  return { state: falls ? 'short' : !resources || setsUnknown ? 'unknown' : 'ok', short };
}
