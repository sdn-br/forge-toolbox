// What the buildings of the own city produce, grouped for the search: Forge points, goods (all, per era, each), guild
// goods, units and items, each with its buildings. Pure, so synthetic cities test it.
import { resourceIconPath, unitPortraitPath } from '../../../shared/cdn-assets';
import type { EraId } from '../../../shared/ids';
import { formatNumber, t } from '../../core/texts';
import { valuesAt } from '../../domain/assess-city';
import type { Footprint } from '../../domain/city-grid';
import type { UnitType } from '../../model/catalog';
import { ANY_UNIT, type BuildingState, type Yield } from '../../model/city';
import { resourceLabel } from './pvp-format';

export interface BuildingProduct {
  name: string;
  icon?: string;
  /** buildings that make it right now, running or finished */
  active: Set<number>;
  /** what the active ones give together */
  amount: number;
  /** buildings that can make it for sure, but do not right now */
  possible: Set<number>;
  /** buildings that make it only by chance */
  chance: Set<number>;
}

/** the parts of the catalog and the game images the products need */
export interface ProductSources {
  eraByLevel(level: number): EraId | undefined;
  eraIndex(era: EraId): number | undefined;
  eraName(era: EraId): string;
  goodsOfEra(era: EraId): string[];
  goodEraName(id: string): string | undefined;
  resourceName(id: string): string | undefined;
  unitType(id: string): UnitType | undefined;
  imageUrl(path: string): string | undefined;
}

/** ids that stand for goods of the building's era or one next to it */
const GOODS_OF_AGE = /^(all|random)_goods?_of_(previous_|next_)?age$/;
/** goods of a named era, such as `all_OceanicFuture` (seen 2026-12-25 in the recording of 2026-12-03) */
const GOODS_OF_ERA = /^(all|random)_([A-Z]\w+)$/;
/** goods the ids do not name further, such as `random_special_good_up_to_age` */
const SOME_GOODS = /^(random_goods|(random|each|all)_special_goods?_up_to_age)$/;

interface Label {
  name: string;
  /** asset path of the image */
  image?: string;
  /** true: only this one of several, so by chance */
  chance?: boolean;
}

/** goods of one era, or of no known era: all goods, the goods of the era, and for the player's goods each by itself */
function goodLabels(y: Yield, goods: string[], era: string | undefined, from: ProductSources, chance = false): Label[] {
  const guild = y.kind === 'guild';
  const image = goods[0] && resourceIconPath(goods[0]);
  const groups = [t(guild ? 'product.guildGoods' : 'product.goods')];
  if (era) groups.push(t(guild ? 'product.guildGoodsOf' : 'product.goodsOf', { era }));
  return [
    ...groups.map((name) => ({ name, ...(image && { image }) })),
    ...(guild
      ? []
      : goods.map((id) => ({ name: resourceLabel(id, from.resourceName), image: resourceIconPath(id), chance }))),
  ];
}

/** the products a yield counts for: a good counts for all goods, those of its era and itself */
function labelsOf(y: Yield, era: EraId, from: ProductSources): Label[] {
  if (y.kind === 'item') {
    const name = y.name ?? y.id;
    return [{ name: t('product.items') }, { name: y.fragment ? t('product.fragments', { name }) : name }];
  }
  if (y.kind === 'unit') {
    const all = { name: t('product.units') };
    if (y.id === ANY_UNIT) return [all];
    const unit = from.unitType(y.id);
    const group = unit?.era ? t('product.unitsOf', { era: from.eraName(unit.era) }) : t('product.unitsNoEra');
    return [all, { name: group }, { name: unit?.name ?? y.id, image: unitPortraitPath(y.id) }];
  }
  if (y.id === 'clan_power') return [{ name: t('product.guildPower'), image: resourceIconPath(y.id) }];
  const ofAge = GOODS_OF_AGE.exec(y.id);
  if (ofAge) {
    const at = from.eraIndex(era);
    const offset = ofAge[2] === 'previous_' ? -1 : ofAge[2] === 'next_' ? 1 : 0;
    const goodEra = at === undefined ? undefined : from.eraByLevel(at + offset);
    if (!goodEra) return goodLabels(y, [], undefined, from);
    return goodLabels(y, from.goodsOfEra(goodEra), from.eraName(goodEra), from, ofAge[1] === 'random');
  }
  const ofEra = GOODS_OF_ERA.exec(y.id);
  const named = ofEra?.[2] as EraId | undefined;
  if (named && from.eraIndex(named) !== undefined)
    return goodLabels(y, from.goodsOfEra(named), from.eraName(named), from, ofEra?.[1] === 'random');
  if (SOME_GOODS.test(y.id)) return goodLabels(y, [], undefined, from);
  const goodEra = from.goodEraName(y.id);
  if (goodEra) return goodLabels(y, [y.id], goodEra, from);
  return [{ name: resourceLabel(y.id, from.resourceName), image: resourceIconPath(y.id) }];
}

/** the yields of the running or finished production; none in every other state */
function activeYields(state: BuildingState): Yield[] {
  const product = state.kind === 'producing' || state.kind === 'finished' ? state.product : undefined;
  if (!product) return [];
  const of = (kind: 'resource' | 'guild', amounts: Record<string, number> = {}) =>
    Object.entries(amounts).flatMap(([id, amount]) => (amount > 0 ? [{ kind, id, amount }] : []));
  return [...of('resource', product.resources), ...of('guild', product.guildGoods), ...(product.rewards ?? [])];
}

/**
 * The products of the buildings, by name. Each building counts once per product, by what is most certain: it makes the
 * product now, it can make it, or it makes it by chance. `onlyActive` leaves out what a building merely could make.
 */
export function buildingProducts(
  buildings: Iterable<Footprint>,
  cityEra: EraId,
  from: ProductSources,
  onlyActive: boolean,
): BuildingProduct[] {
  const out = new Map<string, BuildingProduct>();
  for (const { building: b, def } of buildings) {
    // a building produces for its own era, its `level`, also a generic one (recording 2026-12-03: buildings of the
    // Arctic Future in a city of the Virtual Future make Arctic goods); the level of a great building is no era
    const own = b.category === 'greatBuilding' || b.level === undefined ? undefined : from.eraByLevel(b.level);
    const era = own ?? cityEra;
    const count = (y: Yield, active: boolean) => {
      for (const { name, image, chance } of labelsOf(y, era, from)) {
        let p = out.get(name);
        if (!p) {
          p = { name, active: new Set(), amount: 0, possible: new Set(), chance: new Set() };
          out.set(name, p);
        }
        p.icon ??= image && from.imageUrl(image);
        if (chance || y.chance) p.chance.add(b.id);
        else if (active) {
          p.active.add(b.id);
          p.amount += y.amount ?? 0;
        } else p.possible.add(b.id);
      }
    };
    for (const y of activeYields(b.state)) count(y, true);
    if (!onlyActive && def) for (const y of valuesAt(def.yieldsByEra, era)) count(y, false);
  }
  for (const p of out.values()) {
    for (const id of p.active) p.possible.delete(id);
    for (const id of [...p.active, ...p.possible]) p.chance.delete(id);
  }
  return [...out.values()];
}

/** every building of the product, however certain */
export const productBuildings = (p: BuildingProduct): number[] => [...p.active, ...p.possible, ...p.chance];

/** "46 Gebäude · 237 · 1 nicht aktiv · 3 mit Chance" */
export function productInfo(p: BuildingProduct): string {
  const sure = p.active.size + p.possible.size;
  const count = (key: 'product.buildings' | 'product.inactive' | 'product.chance', n: number) =>
    n > 0 ? [t(key, { count: formatNumber(n) })] : [];
  return [
    ...count('product.buildings', sure),
    ...(p.amount > 0 ? [formatNumber(p.amount)] : []),
    ...count('product.inactive', p.possible.size),
    ...count('product.chance', p.chance.size),
  ].join(' · ');
}
