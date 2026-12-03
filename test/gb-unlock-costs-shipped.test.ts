import { describe, expect, it } from 'vitest';
import shipped from '../src/content/data/gb-unlock-costs.json';

const FIELDS = ['goods', 'money', 'supplies', 'medals', 'copper', 'gold'] as const;
const file: {
  source: string;
  tables: Record<string, Record<(typeof FIELDS)[number], number[]>>;
  buildings: Record<string, string>;
} = shipped;

/** the cost of reaching `level` of a type as the file lists it */
const at = (type: string, level: number) => {
  const table = file.tables[file.buildings[type] ?? ''];
  return FIELDS.map((f) => table?.[f][level - 1]);
};

describe('the shipped unlock costs', () => {
  it('name their source and keep every table in the shape of the script', () => {
    expect(file.source).toMatch(/^outoftheline\/forge-hammer@[0-9a-f]{40}$/);
    expect(Object.keys(file.tables).length).toBeGreaterThan(0);
    for (const [name, table] of Object.entries(file.tables)) {
      expect(Object.keys(table), name).toEqual([...FIELDS]);
      // the lists of one table have the same length, from level 1 on
      const length = table.goods.length;
      expect(length, name).toBeGreaterThan(0);
      for (const f of FIELDS) {
        expect(table[f], `${name} ${f}`).toHaveLength(length);
        for (const n of table[f]) expect(Number.isInteger(n) && n >= 0, `${name} ${f}`).toBe(true);
      }
    }
  });

  it('name an existing table for every building, and store no table twice or unused', () => {
    expect(Object.keys(file.buildings).length).toBeGreaterThan(0);
    for (const [type, name] of Object.entries(file.buildings)) {
      expect(type).toMatch(/^X_\w+$/);
      expect(file.tables[name], type).toBeDefined();
    }
    const used = new Set(Object.values(file.buildings));
    expect(Object.keys(file.tables).sort()).toEqual([...used].sort());
    const texts = Object.values(file.tables).map((t) => JSON.stringify(t));
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('hold the unlock costs checked in the game (Arche level 145, Siphon level 11, 2026-11-30 and 2026-12-03)', () => {
    // [goods each, money, supplies, medals, copper sets, gold sets]
    expect(at('X_FutureEra_Landmark1', 145)).toEqual([2116, 2501429, 2501429, 1250692, 3, 2]);
    expect(at('X_StellarAgeDiscovery_Landmark1', 11)).toEqual([275, 97200, 97200, 97200, 1, 0]);
  });

  it('store the identical tables of the Arche and the Zeusstatue once', () => {
    expect(file.buildings.X_FutureEra_Landmark1).toBe(file.buildings.X_BronzeAge_Landmark2);
  });
});
