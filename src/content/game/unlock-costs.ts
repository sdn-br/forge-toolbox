// Game format → own model for unlocking great building levels: what it costs (`GreatBuildingsService.getUnlockCosts`)
// and which blueprint sets the player holds (`BlueprintService.getGreatBuildingInventoryForGreatBuilding`). Nothing
// outside src/content/game sees the game format.

import { buildingDefId } from '../../shared/ids';
import type { Ingestion } from '../core/ingestion';
import { logInfo } from '../core/log';
import type { UnlockCost } from '../domain/gb-unlock-cost';
import type { BlueprintSets } from '../stores/blueprints';
import type { GameHandlerDeps } from './deps';
import type { GameGreatBuildingBlueprints, GameGreatBuildingUnlockCost } from './game-types';
import { list, num } from './json';

/** the pieces of a tier: 0 to 8, a set is one of each */
const PIECES = 9;
const NOT_GOODS = new Set(['money', 'supplies', 'medals']);

/** An unlock cost answer: the great building, the cost, and whether the five goods were not all the same amount. */
export interface UnlockCostAnswer {
  def: string;
  cost: UnlockCost;
  unequalGoods: boolean;
}

/**
 * The answer of `getUnlockCosts`; null when it names no building or no resources. Every resource besides money, supplies
 * and medals is a good; when they are not all equal the largest is `goodsEach`. A tier the answer does not list costs 0 sets.
 */
export function toUnlockCost(data: unknown): UnlockCostAnswer | null {
  const d = data as GameGreatBuildingUnlockCost | null;
  const resources = d?.resourceCosts?.resources;
  if (!d || typeof d.cityEntityId !== 'string' || d.cityEntityId === '' || !resources || typeof resources !== 'object')
    return null;
  const goods = Object.entries(resources).flatMap(([id, n]) => (NOT_GOODS.has(id) || num(n) === undefined ? [] : [n]));
  const sets = (tier: string) =>
    num(
      list<{ tier?: { value?: string }; blueprintSetAmount?: number }>(d.blueprintCosts).find(
        (b) => b?.tier?.value === tier,
      )?.blueprintSetAmount,
    ) ?? 0;
  return {
    def: d.cityEntityId,
    cost: {
      money: num(resources.money) ?? 0,
      supplies: num(resources.supplies) ?? 0,
      medals: num(resources.medals) ?? 0,
      goodsEach: Math.max(0, ...goods),
      copperSets: sets('copper'),
      goldSets: sets('gold'),
    },
    unequalGoods: goods.some((n) => n !== goods[0]),
  };
}

/**
 * The blueprint sets of `getGreatBuildingInventoryForGreatBuilding`; null when it names no building. Per tier the
 * smallest amount over the pieces 0 to 8 (a missing `piece_number` is piece 0); a missing piece counts 0.
 */
export function toBlueprintSets(data: unknown): { def: string; sets: BlueprintSets } | null {
  const d = data as GameGreatBuildingBlueprints | null;
  if (!d || typeof d.cityentity_id !== 'string' || d.cityentity_id === '') return null;
  const pieces = list<NonNullable<GameGreatBuildingBlueprints['blueprints']>[number] | null>(d.blueprints);
  const sets = (tier: string) => {
    const amounts = Array.from({ length: PIECES }, () => 0);
    for (const b of pieces) {
      const piece = b?.piece_number ?? 0;
      if (b?.tier?.value === tier && Number.isInteger(piece) && piece >= 0 && piece < PIECES)
        amounts[piece] = num(b.amount) ?? 0;
    }
    return Math.min(...amounts);
  };
  return { def: d.cityentity_id, sets: { copper: sets('copper'), gold: sets('gold') } };
}

/** Registers the handlers of the unlock costs and the blueprint stock. */
export function registerUnlockCosts(ingestion: Ingestion, deps: GameHandlerDeps): void {
  const { cities, gbUnlockCosts, blueprints } = deps;

  // The answer names no level (recorded 2026-11-30, request `[cityEntityId]`): it belongs to the level the own building
  // of that type unlocks next, `maxLevel + 1`. Without such a building in the own city it is ignored.
  ingestion.on('GreatBuildingsService', 'getUnlockCosts', ({ data }) => {
    const answer = toUnlockCost(data);
    if (!answer) return;
    const own = [...(cities.own()?.buildings.values() ?? [])].find((b) => b.def === answer.def && b.greatBuilding);
    if (!own?.greatBuilding) return;
    // debt: the largest amount stands for all five goods when the game sends unequal ones. ceiling: an unlock with
    // unequal goods shows the largest for each good. upgrade: such an answer seen in a recording, then keep one amount per good.
    if (answer.unequalGoods) logInfo('unlock costs with unequal goods', { def: answer.def });
    gbUnlockCosts.observe(own.def, own.greatBuilding.maxLevel + 1, answer.cost);
  });

  ingestion.on('BlueprintService', 'getGreatBuildingInventoryForGreatBuilding', ({ data }) => {
    const stock = toBlueprintSets(data);
    if (stock) blueprints.set(buildingDefId(stock.def), stock.sets);
  });
}
