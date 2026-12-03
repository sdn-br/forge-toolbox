import { describe, expect, it } from 'vitest';
import { createBus } from '../src/content/core/events';
import {
  combineUnlockCost,
  shippedUnlockCost,
  type UnlockCost,
  type UnlockCostFile,
} from '../src/content/domain/gb-unlock-cost';
import { UnlockCostStore } from '../src/content/stores/unlock-costs';
import { buildingDefId } from '../src/shared/ids';

// a gold building in the file: level 1 free, level 2 costs 5 of each, the file ends after level 2
const FILE: UnlockCostFile = {
  source: 'test',
  tables: {
    '1': { goods: [0, 5], money: [0, 100], supplies: [0, 100], medals: [0, 50], copper: [0, 2], gold: [0, 1] },
  },
  buildings: { X_Test_Gold: '1' },
};
const cost = (over: Partial<UnlockCost> = {}): UnlockCost => ({
  money: 0,
  supplies: 0,
  medals: 0,
  goodsEach: 0,
  copperSets: 0,
  goldSets: 0,
  ...over,
});

describe('the shipped unlock cost of a level', () => {
  it('comes from the file for a type in it, index j being level j + 1', () => {
    expect(shippedUnlockCost(FILE, 'X_Test_Gold', 2)).toEqual(
      cost({ goodsEach: 5, money: 100, supplies: 100, medals: 50, copperSets: 2, goldSets: 1 }),
    );
    expect(shippedUnlockCost(FILE, 'X_Test_Gold', 1)).toEqual(cost());
  });

  it('is unknown beyond the end of the file for a gold type, and for a level that is no level', () => {
    expect(shippedUnlockCost(FILE, 'X_Test_Gold', 3)).toBeUndefined();
    expect(shippedUnlockCost(FILE, 'X_Test_Gold', 0)).toBeUndefined();
    expect(shippedUnlockCost(FILE, 'X_Test_Gold', 1.5)).toBeUndefined();
  });

  it('is unknown at every level for a type that is not in the file', () => {
    for (const level of [1, 10, 11, 200, 201]) expect(shippedUnlockCost(FILE, 'X_Test_Other', level)).toBeUndefined();
  });

  it('tells costing nothing from unknown', () => {
    expect(shippedUnlockCost(FILE, 'X_Test_Gold', 1)).toEqual(cost());
    expect(shippedUnlockCost(FILE, 'X_Test_Gold', 3)).toBeUndefined();
  });
});

describe('the observed unlock cost against the shipped one', () => {
  const shipped = cost({ money: 100, copperSets: 1 });

  it('wins, and carries the shipped value beside it when any field differs', () => {
    const observed = cost({ money: 100, copperSets: 2 });
    expect(combineUnlockCost(observed, shipped)).toEqual({ cost: observed, shipped });
  });

  it('carries no shipped value when both are equal, or when there is none', () => {
    expect(combineUnlockCost({ ...shipped }, shipped)).toEqual({ cost: shipped });
    expect(combineUnlockCost(shipped, undefined)).toEqual({ cost: shipped });
  });

  it('falls back to the shipped value without an observation, and is unknown without both', () => {
    expect(combineUnlockCost(undefined, shipped)).toEqual({ cost: shipped });
    expect(combineUnlockCost(undefined, undefined)).toBeUndefined();
  });
});

describe('the unlock cost store', () => {
  const type = buildingDefId('X_Test_Gold');

  it('answers with the observed level over the file and tells the bus', () => {
    const bus = createBus();
    const heard: string[] = [];
    bus.on('gbUnlockCosts.changed', (e) => heard.push(e.type));
    const store = new UnlockCostStore(bus, FILE);
    expect(store.cost(type, 2)?.shipped).toBeUndefined();
    const observed = cost({ money: 7 });
    store.observe(type, 2, observed);
    expect(store.cost(type, 2)).toMatchObject({ cost: observed, shipped: { money: 100 } });
    // another level is not touched
    expect(store.cost(type, 1)).toEqual({ cost: cost() });
    expect(heard).toEqual([type]);
  });
});
