import { describe, expect, it } from 'vitest';
import type { Footprint } from '../src/content/domain/city-grid';
import {
  buildingProducts,
  type ProductSources,
  productBuildings,
  productInfo,
} from '../src/content/features/shared/building-products';
import type { Product, Yield } from '../src/content/model/city';
import { type EraId, eraId } from '../src/shared/ids';

const ERAS = ['StoneAge', 'BronzeAge', 'IronAge'];
const GOODS: Record<string, string> = { wine: 'BronzeAge', stone: 'BronzeAge', iron: 'IronAge', cloth: 'IronAge' };
const sources: ProductSources = {
  eraByLevel: (level) => ERAS[level] as EraId | undefined,
  eraIndex: (era) => (ERAS.includes(era) ? ERAS.indexOf(era) : undefined),
  eraName: (era) => ({ BronzeAge: 'Bronzezeit', IronAge: 'Eisenzeit' })[era as string] ?? era,
  goodsOfEra: (era) => Object.keys(GOODS).filter((g) => GOODS[g] === era),
  goodEraName: (id) => ({ BronzeAge: 'Bronzezeit', IronAge: 'Eisenzeit' })[GOODS[id] ?? ''],
  resourceName: (id) => ({ wine: 'Wein', stone: 'Stein', iron: 'Eisen', cloth: 'Stoff' })[id],
  unitType: (id) => (id === 'soldier' ? { id, name: 'Soldat', era: eraId('IronAge') } : undefined),
  imageUrl: (path) => `cdn${path}`,
};

interface Sample {
  product?: Product;
  can?: Yield[];
  level?: number;
  category?: string;
}
let next = 1;
const building = ({ product, can = [], level, category = 'special' }: Sample) =>
  ({
    building: { id: next++, category, level, state: product ? { kind: 'finished', product } : { kind: 'idle' } },
    def: { yieldsByEra: { AllAge: can } },
  }) as unknown as Footprint;

const search = (samples: Sample[], onlyActive = false) => {
  next = 1;
  const all = buildingProducts(samples.map(building), eraId('IronAge'), sources, onlyActive);
  return Object.fromEntries(all.map((p) => [p.name, productInfo(p)]));
};
const can = (id: string, change: Partial<Yield> = {}): Yield => ({ kind: 'resource', id, ...change });

describe('products of the city', () => {
  it('sums what runs and counts apart what a building only could make or makes by chance', () => {
    const samples: Sample[] = [
      { product: { resources: { medals: 100 } }, can: [can('medals')] },
      { product: { resources: { medals: 20 } } },
      { can: [can('medals')] },
      { can: [can('medals', { chance: true })] },
    ];
    expect(search(samples)).toEqual({ Medaillen: '3 Gebäude · 120 · 1 nicht aktiv · 1 mit Chance' });
    expect(search(samples, true)).toEqual({ Medaillen: '2 Gebäude · 120' });
  });

  it('selects every building of a product once, however certain', () => {
    next = 1;
    const buildings = [
      { product: { resources: { medals: 1 } }, can: [can('medals', { chance: true })] },
      { can: [can('medals', { chance: true })] },
    ].map(building);
    const [p] = buildingProducts(buildings, eraId('IronAge'), sources, false);
    expect(p && productBuildings(p)).toEqual([1, 2]);
    expect(p?.icon).toBe('cdn/shared/icons/medals.png');
  });

  it('counts a good for all goods, its era and itself', () => {
    expect(search([{ product: { resources: { wine: 5, iron: 2 } } }])).toEqual({
      'Güter (alle)': '1 Gebäude · 7',
      'Güter: Bronzezeit': '1 Gebäude · 5',
      Wein: '1 Gebäude · 5',
      'Güter: Eisenzeit': '1 Gebäude · 2',
      Eisen: '1 Gebäude · 2',
    });
  });

  it('keeps guild goods and guild power apart from the own goods', () => {
    expect(search([{ product: { resources: {}, guildGoods: { iron: 16, clan_power: 460 } } }])).toEqual({
      'Gildengüter (alle)': '1 Gebäude · 16',
      'Gildengüter: Eisenzeit': '1 Gebäude · 16',
      Gildenmacht: '1 Gebäude · 460',
    });
  });

  it('takes goods of an age for the era of the building, a random one only by chance', () => {
    const one = '1 Gebäude · 1 nicht aktiv';
    expect(search([{ can: [can('random_good_of_previous_age')] }])).toEqual({
      'Güter (alle)': one,
      'Güter: Bronzezeit': one,
      Wein: '1 mit Chance',
      Stein: '1 mit Chance',
    });
    // an older building keeps its era; the level of a great building is none
    const eraOf = (s: Sample) => Object.keys(search([{ ...s, can: [can('all_goods_of_age')] }]))[1];
    expect(eraOf({ level: 1 })).toBe('Güter: Bronzezeit');
    expect(eraOf({ level: 1, category: 'greatBuilding' })).toBe('Güter: Eisenzeit');
    expect(Object.keys(search([{ can: [can('all_BronzeAge')] }]))[1]).toBe('Güter: Bronzezeit');
  });

  it('groups units like goods, and items with fragments apart from the whole', () => {
    const rewards: Yield[] = [
      { kind: 'unit', id: 'soldier', amount: 3 },
      { kind: 'unit', id: '*', amount: 5 },
      { kind: 'item', id: 'rush', name: 'Beschleuniger', amount: 4, fragment: true },
      { kind: 'item', id: 'kit', name: 'Kit', amount: 1 },
    ];
    expect(search([{ product: { resources: {}, rewards } }])).toEqual({
      'Einheiten (alle)': '1 Gebäude · 8',
      'Einheiten: Eisenzeit': '1 Gebäude · 3',
      Soldat: '1 Gebäude · 3',
      'Gegenstände (alle)': '1 Gebäude · 5',
      'Fragmente: Beschleuniger': '1 Gebäude · 4',
      Kit: '1 Gebäude · 1',
    });
  });
});
