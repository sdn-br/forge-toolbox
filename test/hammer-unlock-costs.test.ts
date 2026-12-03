import { describe, expect, it } from 'vitest';
import { buildFile, parseUnlockCosts } from '../scripts/hammer-unlock-costs.mjs';

// a short sample in the layout of the source: two buildings with costs (one without gold blueprints), one with all 0
const SAMPLE = `
const GreatBuildings = {
    Levels: {
        'X_Test_One': { //One
            'FPCosts': [10, 20, 30],
            'UnlockCosts': {
                'Goods': [0, 5, 6],
                'Coins': [0, 100, 200],
                'Supplies': [0, 100, 200],
                'Medals': [0, 50, 60],
                'CopperBlueprints': [1, 0, 2],
                'GoldBlueprints': [0, 0, 1],
            },
        },
        'X_Test_Two': { //Two, no gold
            'FPCosts': [1, 2, 3],
            'UnlockCosts': {
                'CopperBlueprints': [0, 1, 1],
            },
        },
        'X_Test_Zero': { //Zero
            'FPCosts': [1, 2, 3],
            'UnlockCosts': {
                'Goods': [0, 0, 0],
                'CopperBlueprints': [0, 0, 0],
            },
        },
    },
    GreatBuildingsData: [
        { 'ID': 'X_Test_Other' },
    ],
};`;

describe('the parser of the Hammer unlock costs', () => {
  it('reads the lists of each building, only those the text has', () => {
    const parsed = parseUnlockCosts(SAMPLE);
    expect([...parsed.keys()]).toEqual(['X_Test_One', 'X_Test_Two', 'X_Test_Zero']);
    expect(parsed.get('X_Test_One')).toEqual({
      goods: [0, 5, 6],
      money: [0, 100, 200],
      supplies: [0, 100, 200],
      medals: [0, 50, 60],
      copper: [1, 0, 2],
      gold: [0, 0, 1],
    });
    expect(parsed.get('X_Test_Two')).toEqual({ copper: [0, 1, 1] });
  });

  it('takes a missing list as zeros and leaves out a building whose lists are all 0', () => {
    const { file, read, skipped } = buildFile(parseUnlockCosts(SAMPLE), 'test@abc');
    expect(file.source).toBe('test@abc');
    expect(file.buildings).toEqual({ X_Test_One: '1', X_Test_Two: '2' });
    expect(file.tables['2']).toEqual({
      goods: [0, 0, 0],
      money: [0, 0, 0],
      supplies: [0, 0, 0],
      medals: [0, 0, 0],
      copper: [0, 1, 1],
      gold: [0, 0, 0],
    });
    expect(read.map((r) => [r.id, r.levels])).toEqual([
      ['X_Test_One', 3],
      ['X_Test_Two', 3],
    ]);
    expect(skipped).toEqual([{ id: 'X_Test_Zero', reason: 'all lists are 0' }]);
  });

  it('stores identical tables once and skips a building whose lists differ in length', () => {
    const text = SAMPLE.replace("'X_Test_Zero'", "'X_Test_Same'")
      .replace("'Goods': [0, 0, 0],\n                'CopperBlueprints': [0, 0, 0],", "'CopperBlueprints': [0, 1, 1],")
      .replace("'Coins': [0, 100, 200]", "'Coins': [0, 100]");
    const { file, skipped } = buildFile(parseUnlockCosts(text), 'test@abc');
    expect(skipped.map((s) => s.id)).toEqual(['X_Test_One']);
    expect(file.buildings).toEqual({ X_Test_Same: '1', X_Test_Two: '1' });
  });
});
