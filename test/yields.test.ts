import { describe, expect, it } from 'vitest';
import { toBuildingDef } from '../src/content/game/building-defs';
import { classicYields, optionYields, rewardYields } from '../src/content/game/yields';

const resources = (r: Record<string, number>) => ({ resources: r, __class__: 'Resources' });
const fragment = {
  type: 'consumable',
  subType: 'fragment',
  amount: 4,
  id: 'fragment#rush#4',
  name: "4 'Beschleuniger'- Fragmente",
  assembledReward: { type: 'consumable', id: 'rush', name: 'Beschleuniger' },
};
const unit = (id: string, amount: number) => ({ type: 'unit', subType: id, amount, unit: { unitTypeId: id } });

describe('yields of a reward', () => {
  it('names a fragment by the whole item', () => {
    expect(rewardYields(fragment)).toEqual([
      { kind: 'item', id: 'rush', name: 'Beschleuniger', amount: 4, fragment: true },
    ]);
  });

  it('leaves the amount out of a name, but no other number', () => {
    const name = (name: string, amount: number) => rewardYields({ type: 'blueprint', id: 'x', name, amount })[0]?.name;
    expect(name('15 Kupfer Blaupausen', 15)).toBe('Kupfer Blaupausen');
    expect(name('8 Std. Münzen-Beschleuniger', 1)).toBe('8 Std. Münzen-Beschleuniger');
  });

  it('reads resources, units and all parts of a set', () => {
    const medals = { type: 'resource', subType: 'medals', amount: 150 };
    expect(rewardYields({ type: 'set', rewards: [medals, unit('rogue', 2)] })).toEqual([
      { kind: 'resource', id: 'medals', amount: 150 },
      { kind: 'unit', id: 'rogue', amount: 2 },
    ]);
  });

  it('takes a chest of units as units for sure, each type by chance', () => {
    const chest = { type: 'chest', possible_rewards: [{ reward: unit('a', 5) }, { reward: unit('b', 5) }] };
    expect(rewardYields(chest)).toEqual([
      { kind: 'unit', id: '*', amount: 5 },
      { kind: 'unit', id: 'a', amount: 5, chance: true },
      { kind: 'unit', id: 'b', amount: 5, chance: true },
    ]);
  });
});

describe('yields of a production', () => {
  it('reads the options of a generic building with guild goods, units and random products', () => {
    const products = [
      { type: 'resources', playerResources: resources({ strategy_points: 7 }) },
      { type: 'guildResources', guildResources: resources({ gas: 16 }) },
      { type: 'unit', unitTypeId: 'rogue', amount: 25 },
      { type: 'random', products: [{ dropChance: 0.1, product: { playerResources: resources({ medals: 2 }) } }] },
    ];
    expect(optionYields(products)).toEqual([
      { kind: 'resource', id: 'strategy_points', amount: 7 },
      { kind: 'guild', id: 'gas', amount: 16 },
      { kind: 'unit', id: 'rogue', amount: 25 },
      { kind: 'resource', id: 'medals', amount: 2, chance: true },
    ]);
  });

  it('reads the list a great building wraps its products in', () => {
    const goods = { name: 'clan_goods', goods: [{ good_id: 'nanites', value: 1845 }] };
    expect(classicYields({ products: [goods], __class__: 'CityEntityGreatBuildingProducts' })).toEqual([
      { kind: 'guild', id: 'nanites', amount: 1845 },
    ]);
  });

  it('takes the units of Alcatraz as any units', () => {
    const p = { __class__: 'CityEntityMilitaryProduct', name: 'penal_unit', amount: 45 };
    expect(classicYields(p)).toEqual([{ kind: 'unit', id: '*', amount: 45 }]);
  });
});

describe('what a definition can produce', () => {
  it('collects all options of a generic building per era, also what needs motivation, rewards from the lookup', () => {
    const product = (r: Record<string, number>) => ({ type: 'resources', playerResources: resources(r) });
    const def = toBuildingDef({
      id: 'W_MultiAge_X',
      __class__: 'GenericCityEntity',
      components: {
        AllAge: { lookup: { rewards: { 'fragment#rush#4': fragment } } },
        IronAge: {
          production: {
            options: [
              { products: [product({ supplies: 10 })] },
              {
                products: [
                  product({ supplies: 90 }),
                  { ...product({ medals: 3 }), onlyWhenMotivated: true },
                  { type: 'genericReward', reward: { id: 'fragment#rush#4' } },
                ],
              },
            ],
          },
        },
      },
    });
    expect(def?.yieldsByEra).toEqual({
      IronAge: [
        { kind: 'resource', id: 'supplies' },
        { kind: 'resource', id: 'medals' },
        { kind: 'item', id: 'rush', name: 'Beschleuniger', fragment: true },
      ],
    });
  });

  it('reads products, level values and abilities of a classic building', () => {
    const def = toBuildingDef({
      id: 'R_MultiAge_X',
      type: 'residential',
      available_products: [{ product: resources({ wire: 5 }) }, { product: resources({ wire: 10 }) }],
      entity_levels: [
        { era: 'StoneAge' },
        {
          era: 'IronAge',
          produced_money: 800,
          production_values: [{ type: 'supplies', value: 10 }, { type: 'medals' }],
        },
      ],
      abilities: [
        { __class__: 'AddResourcesAbility', additionalResources: { AllAge: resources({ strategy_points: 3 }) } },
        {
          __class__: 'AddResourcesToGuildTreasuryAbility',
          additionalResources: { StoneAge: resources({ clan_power: 0 }), IronAge: resources({ clan_power: 130 }) },
        },
      ],
    });
    expect(def?.yieldsByEra.AllAge).toEqual([
      { kind: 'resource', id: 'wire' },
      { kind: 'resource', id: 'strategy_points' },
    ]);
    expect(def?.yieldsByEra.IronAge).toEqual([
      { kind: 'resource', id: 'money' },
      { kind: 'resource', id: 'supplies' },
      { kind: 'guild', id: 'clan_power' },
    ]);
  });
});
