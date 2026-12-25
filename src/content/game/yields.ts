// What a building yields, from the game's formats: the options of generic buildings (running or in a definition), the
// products, levels and abilities of classic definitions, and the rewards both can carry.
import { ANY_UNIT, type Yield } from '../model/city';
import { isObject, list, num, numbers } from './json';

type Json = Record<string, unknown>;
type Lookup = (rewardId: string) => unknown;

export const objects = (v: unknown): Json[] => list(v).filter(isObject);
const text = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined);

/** the resources above 0 of a `Resources` object; an empty one comes as an array */
function resourceYields(resources: unknown, kind: 'resource' | 'guild'): Yield[] {
  return Object.entries(numbers(isObject(resources) ? resources.resources : undefined))
    .filter(([, amount]) => amount > 0)
    .map(([id, amount]) => ({ kind, id, amount }));
}

const withChance = (yields: Yield[]): Yield[] => yields.map((y) => ({ ...y, chance: true as const }));

/** the amount all have in common, undefined when they differ */
const sameAmount = (yields: Yield[]): number | undefined =>
  yields.every((y) => y.amount === yields[0]?.amount) ? yields[0]?.amount : undefined;

/** "15 Kupfer Blaupausen" → "Kupfer Blaupausen": the name without the amount the game puts in front of some */
function plainName(name: string, amount: number): string {
  const m = /^\+?([\d.]+)x?\s+(.+)$/.exec(name);
  return m && amount > 1 && Number(m[1]?.replaceAll('.', '')) === amount ? (m[2] as string) : name;
}

/**
 * What a `GenericReward` holds (seen 2026-12-25 in the recordings since October): resources and units become such
 * yields, a set all its rewards, a chest each possible one by chance, and everything else is an item. A chest of units
 * only always gives units, just not which.
 */
export function rewardYields(reward: unknown): Yield[] {
  if (!isObject(reward)) return [];
  const amount = num(reward.amount) ?? 1;
  const sub = text(reward.subType);
  switch (reward.type) {
    case 'resource':
    case 'good':
      return sub ? [{ kind: 'resource', id: sub, amount }] : [];
    case 'unit': {
      const id = text(isObject(reward.unit) ? reward.unit.unitTypeId : undefined) ?? sub;
      return id ? [{ kind: 'unit', id, amount }] : [];
    }
    case 'set':
      return objects(reward.rewards).flatMap(rewardYields);
    case 'chest': {
      const possible = objects(reward.possible_rewards).flatMap((p) => rewardYields(p.reward));
      const units = possible.length > 0 && possible.every((y) => y.kind === 'unit');
      const same = units ? sameAmount(possible) : undefined;
      return [
        ...(units ? [{ kind: 'unit' as const, id: ANY_UNIT, ...(same !== undefined && { amount: same }) }] : []),
        ...withChance(possible),
      ];
    }
    default: {
      const whole = isObject(reward.assembledReward) ? reward.assembledReward : undefined;
      const name = text(whole?.name) ?? text(reward.name);
      if (!name) return [];
      return [
        {
          kind: 'item',
          id: text(whole?.id) ?? text(reward.id) ?? name,
          name: whole ? name : plainName(name, amount),
          amount,
          ...(whole && { fragment: true as const }),
        },
      ];
    }
  }
}

/** The products of one option of a generic building. A definition names its rewards by id only, `lookup` finds them. */
export function optionYields(products: unknown, lookup?: Lookup): Yield[] {
  return objects(products).flatMap((p) => {
    switch (p.type) {
      case 'genericReward': {
        const id = text(isObject(p.reward) ? p.reward.id : undefined);
        return rewardYields((id && lookup?.(id)) ?? p.reward);
      }
      case 'random':
        return withChance(objects(p.products).flatMap((e) => optionYields([e.product], lookup)));
      case 'unit': {
        const id = text(p.unitTypeId);
        return id ? [{ kind: 'unit', id, amount: num(p.amount) ?? 1 }] : [];
      }
      default:
        return [...resourceYields(p.playerResources, 'resource'), ...resourceYields(p.guildResources, 'guild')];
    }
  });
}

/** products of great buildings that come without resources in the definition, by their `name` */
const NAMED: Record<string, Yield> = {
  money: { kind: 'resource', id: 'money' },
  supplies: { kind: 'resource', id: 'supplies' },
  medals: { kind: 'resource', id: 'medals' },
  strategy_points: { kind: 'resource', id: 'strategy_points' },
  // which goods a great building picks its random ones from is not in its definition
  random_goods: { kind: 'resource', id: 'random_goods' },
  clan_goods: { kind: 'guild', id: 'all_goods_of_age' },
  clan_power: { kind: 'guild', id: 'clan_power' },
};

/** `penal_unit` of Alcatraz stands for random units */
const unitId = (p: Json): string | undefined =>
  p.name === 'penal_unit' ? ANY_UNIT : (text(p.unit_type_id) ?? text(p.name));

/** One classic product (`current_product` or an entry of `available_products`); a great building wraps a list. */
export function classicYields(product: unknown): Yield[] {
  if (!isObject(product)) return [];
  if (Array.isArray(product.products)) return objects(product.products).flatMap(classicYields);
  if (product.__class__ === 'CityEntityMilitaryProduct') {
    const id = unitId(product);
    const amount = num(product.amount);
    return id ? [{ kind: 'unit', id, ...(amount !== undefined && { amount }) }] : [];
  }
  const goods = objects(product.goods).flatMap((g): Yield[] => {
    const [id, amount] = [text(g.good_id), num(g.value)];
    return id && amount !== undefined ? [{ kind: 'guild', id, amount }] : [];
  });
  const yields = [...goods, ...resourceYields(product.product, 'resource')];
  const named = NAMED[String(product.name)];
  return yields.length === 0 && named ? [named] : yields;
}

/** the yields per era of a definition, each once; amounts are left out, since they depend on the chosen option */
export class YieldsByEra {
  readonly byEra: Record<string, Yield[]> = {};

  add(era: string, yields: Yield[]): void {
    for (const { amount: _, ...y } of yields) {
      this.byEra[era] ??= [];
      const known = this.byEra[era];
      if (!known.some((k) => k.kind === y.kind && k.id === y.id && k.fragment === y.fragment && k.chance === y.chance))
        known.push(y);
    }
  }
}

/** What a classic definition can produce: its products, the values of its levels per era, and its abilities. */
export function addClassicDefinition(out: YieldsByEra, json: Json): void {
  for (const p of objects(json.available_products)) out.add('AllAge', classicYields(p));
  for (const level of objects(json.entity_levels)) {
    const era = text(level.era);
    if (!era) continue;
    const values: Record<string, number> = { money: num(level.produced_money) ?? 0 };
    for (const v of objects(level.production_values)) {
      const type = text(v.type);
      if (type) values[type] = Math.max(values[type] ?? 0, num(v.value) ?? 0);
    }
    out.add(era, resourceYields({ resources: values }, 'resource'));
    const unit = text(level.unit_id);
    if (unit && unit !== '0') out.add(era, [{ kind: 'unit', id: unit }]);
  }
  for (const a of objects(json.abilities)) {
    const kind = a.__class__ === 'AddResourcesToGuildTreasuryAbility' ? 'guild' : 'resource';
    for (const [era, r] of Object.entries(isObject(a.additionalResources) ? a.additionalResources : {}))
      out.add(era, resourceYields(r, kind));
    if (a.__class__ === 'RandomChestRewardAbility')
      for (const [era, r] of Object.entries(isObject(a.rewards) ? a.rewards : {})) out.add(era, rewardYields(r));
  }
}

/** Every option of a generic definition's production in one era. */
export const genericYields = (production: unknown, lookup: Lookup): Yield[] =>
  objects(isObject(production) ? production.options : undefined).flatMap((o) => optionYields(o.products, lookup));
