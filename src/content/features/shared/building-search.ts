// The search field of the building search and the city map: names and products of the own city, with the switch that
// limits the products to running and finished productions. Both boxes share the switch.
import { html, type TemplateResult } from 'lit-html';
import type { FeatureContext } from '../../core/feature';
import { t } from '../../core/texts';
import { nameOf } from '../../domain/city-grid';
import { NameSearch } from '../../ui/name-search';
import { buildingProducts, productBuildings, productInfo } from './building-products';

const ONLY_ACTIVE = 'buildingSearch.onlyActive';

export interface BuildingSearch {
  field: NameSearch;
  /** the switch below the field */
  toggle(): TemplateResult;
}

export function buildingSearch(
  ctx: FeatureContext,
  options: { placeholder: () => string; update: () => void; inline?: boolean },
): BuildingSearch {
  const onlyActive = () => ctx.ui.pref(ONLY_ACTIVE) === 'true';
  const products = () => {
    const city = ctx.cities.own();
    if (!city) return [];
    const { catalog } = ctx;
    return buildingProducts(
      ctx.selection.buildings(),
      city.era,
      {
        eraByLevel: (level) => catalog.eraByLevel(level),
        eraIndex: (era) => catalog.eraIndex(era),
        eraName: (era) => catalog.eraName(era),
        goodsOfEra: (era) => catalog.goodsOfEra(era),
        goodEraName: (id) => catalog.goodEraName(id),
        resourceName: (id) => catalog.resourceName(id),
        unitType: (id) => catalog.unitType(id),
        imageUrl: (path) => ctx.assets.url(path),
      },
      onlyActive(),
    );
  };
  const field = new NameSearch({
    ...options,
    names: () => ctx.selection.buildings().map(nameOf),
    onPick: (name) => ctx.selection.addName(name),
    products: () => products().map((p) => ({ name: p.name, info: productInfo(p), ...(p.icon && { icon: p.icon }) })),
    onPickProduct: (name) => {
      const p = products().find((x) => x.name === name);
      if (p) ctx.selection.addProduct({ name, ...(p.icon && { icon: p.icon }) }, productBuildings(p));
    },
  });
  return {
    field,
    toggle: () =>
      html`<label data-tip=${t('product.onlyActiveHint')}><input type="checkbox" .checked=${onlyActive()}
        @change=${(e: Event) => {
          ctx.ui.savePref(ONLY_ACTIVE, String((e.target as HTMLInputElement).checked));
          options.update();
        }} />${t('product.onlyActive')}</label>`,
  };
}
