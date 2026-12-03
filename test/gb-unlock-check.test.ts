import { describe, expect, it } from 'vitest';
import { checkUnlock, sumUnlockCosts, type UnlockStock } from '../src/content/domain/gb-unlock-check';
import type { UnlockCost } from '../src/content/domain/gb-unlock-cost';

const cost = (over: Partial<UnlockCost> = {}): UnlockCost => ({
  money: 100,
  supplies: 100,
  medals: 50,
  goodsEach: 10,
  copperSets: 2,
  goldSets: 1,
  ...over,
});
const NAMES = ['A', 'B', 'C', 'D', 'E'];
/** a stock that covers `cost()` exactly */
const stock = (
  over: Partial<NonNullable<UnlockStock['resources']>> = {},
  sets = { copper: 2, gold: 1 },
): UnlockStock => ({
  goodNames: NAMES,
  resources: { money: 100, supplies: 100, medals: 50, goods: NAMES.map((name) => ({ name, amount: 10 })), ...over },
  sets,
});

describe('the sum of unlock costs', () => {
  it('adds every field, goods per good', () => {
    expect(sumUnlockCosts([cost(), cost({ money: 1, goodsEach: 5, copperSets: 0 })])).toEqual(
      cost({ money: 101, supplies: 200, medals: 100, goodsEach: 15, copperSets: 2, goldSets: 2 }),
    );
  });
});

describe('checking an unlock cost against the stock', () => {
  it('is ok when everything is covered, equal counts too', () => {
    expect(checkUnlock(cost(), stock())).toMatchObject({ state: 'ok' });
  });

  it('is short by coins, supplies, medals, one good or the sets, and says by how much', () => {
    expect(checkUnlock(cost(), stock({ money: 90 }))).toMatchObject({ state: 'short', short: { money: 10 } });
    expect(checkUnlock(cost(), stock({ supplies: 0 }))).toMatchObject({ state: 'short', short: { supplies: 100 } });
    expect(checkUnlock(cost(), stock({ medals: 49 }))).toMatchObject({ state: 'short', short: { medals: 1 } });
    const goods = NAMES.map((name) => ({ name, amount: name === 'C' ? 4 : 10 }));
    expect(checkUnlock(cost(), stock({ goods }))).toMatchObject({
      state: 'short',
      short: { goods: [{ name: 'C', amount: 6 }] },
    });
    expect(checkUnlock(cost(), stock({}, { copper: 1, gold: 1 }))).toMatchObject({
      state: 'short',
      short: { copperSets: 1, goldSets: 0 },
    });
  });

  it('is unknown when nothing known is short and the sets are unknown but needed', () => {
    const { sets: _, ...noSets } = stock();
    expect(checkUnlock(cost(), noSets)).toMatchObject({ state: 'unknown' });
    // no sets needed: the unknown stock does not matter
    expect(checkUnlock(cost({ copperSets: 0, goldSets: 0 }), noSets)).toMatchObject({ state: 'ok' });
  });

  it('is short when something known falls short even though the sets are unknown', () => {
    const { sets: _, ...noSets } = stock({ medals: 0 });
    expect(checkUnlock(cost(), noSets)).toMatchObject({ state: 'short', short: { medals: 50 } });
  });

  it('is unknown when the resources are unknown, short when the sets are known to fall short', () => {
    expect(checkUnlock(cost(), { goodNames: NAMES, sets: { copper: 2, gold: 1 } }).state).toBe('unknown');
    expect(checkUnlock(cost(), { goodNames: NAMES, sets: { copper: 0, gold: 1 } })).toMatchObject({
      state: 'short',
      short: { copperSets: 2 },
    });
  });
});
