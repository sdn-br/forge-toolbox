// The one selection of buildings in the own city. The building search, the search of the city map and clicks in the
// city map are views on it, and the arrows in the game show exactly it. Kept in memory only: a reload starts empty.
import type { BuildingDefId } from '../../shared/ids';
import { MAX_MARKERS } from '../../shared/marker-protocol';
import { type Footprint, footprints, nameOf } from '../domain/city-grid';
import type { BuildingDef } from '../model/catalog';
import type { City } from '../model/city';
import type { ToolboxBus } from './events';
import { type Markers, spotOf } from './markers';

/** the marking the selection sets in `Markers` */
export const SELECTION = 'selection';

/** a product picked in the search, shown as one label */
export interface SelectedProduct {
  name: string;
  /** URL of the game's image */
  icon?: string;
}

export class OwnSelection {
  /** selected one by one or by name */
  private single = new Set<number>();
  /** the picked products by name with the buildings that had them at the pick; a building may be in several */
  private byProduct = new Map<string, { product: SelectedProduct; ids: Set<number> }>();
  /** `single` and the buildings of all picked products */
  private selected = new Set<number>();
  /** the spots the arrows were set on last, at most MAX_MARKERS of the selection; setting the same again is skipped */
  private spots: ReturnType<typeof spotOf>[] = [];
  /** the footprints of `buildings()`, kept until the city or the catalog change; every render and key asks for them */
  private footprints?: Footprint[];

  constructor(
    private bus: ToolboxBus,
    private cities: { own(): City | undefined },
    private catalog: { get(id: BuildingDefId): BuildingDef | undefined },
    private markers: Markers,
  ) {
    // buildings that left the own city drop out; sizes and places may have changed. Registered before the features,
    // so their redraws on these events already see fresh footprints.
    bus.on('city.ownChanged', () => this.refresh());
    bus.on('catalog.updated', () => this.refresh());
    // the page removed arrows: the viewer dismissed them, or the game view changed
    bus.on('markers.changed', () => this.arrowsChanged());
  }

  /** the buildings on the grid of the own city, in the order the city lists them; shared, so not to be changed */
  buildings(): Footprint[] {
    const city = this.cities.own();
    this.footprints ??= city ? footprints(city.buildings.values(), (id) => this.catalog.get(id)) : [];
    return this.footprints;
  }

  ids(): ReadonlySet<number> {
    return this.selected;
  }

  /** the buildings selected one by one or by name, without those only a product selects */
  singleIds(): ReadonlySet<number> {
    return this.single;
  }

  /** the picked products, each with the number of its buildings */
  products(): { product: SelectedProduct; count: number }[] {
    return [...this.byProduct.values()].map(({ product, ids }) => ({ product, count: ids.size }));
  }

  /** adds the buildings of a product; picking it again adds those that make it since */
  addProduct(product: SelectedProduct, ids: Iterable<number>): void {
    const all = new Set([...(this.byProduct.get(product.name)?.ids ?? []), ...ids]);
    if (all.size === 0) return;
    this.byProduct.set(product.name, { product, ids: all });
    this.changed(this.buildings());
  }

  /** its buildings stay selected where a name or another product selects them too */
  removeProduct(name: string): void {
    if (this.byProduct.delete(name)) this.changed(this.buildings());
  }

  /** adds all buildings of this name; picking never removes */
  addName(name: string): void {
    this.editName(name, (id) => this.single.add(id));
  }

  /** a building of this name stays selected where a product selects it too */
  removeName(name: string): void {
    this.editName(name, (id) => this.single.delete(id));
  }

  /** adds the building, or removes it when it is selected */
  toggle(id: number): void {
    const grid = this.buildings();
    if (!onGrid(grid, id)) return;
    if (this.selected.has(id)) this.drop([id]);
    else this.single.add(id);
    this.changed(grid);
  }

  /** the selection becomes only this building; when it already is only this building, it becomes empty */
  selectOnly(id: number): void {
    const grid = this.buildings();
    if (!onGrid(grid, id)) return;
    const alone = this.selected.size === 1 && this.selected.has(id);
    this.empty();
    if (!alone) this.single.add(id);
    // never a no-op: from empty the building is added, from anything else the set loses or swaps a member
    this.changed(grid);
  }

  clear(): void {
    if (this.selected.size === 0) return;
    this.empty();
    this.changed(this.buildings());
  }

  private editName(name: string, edit: (id: number) => unknown) {
    const grid = this.buildings();
    const before = this.single.size;
    for (const f of grid) if (nameOf(f) === name) edit(f.building.id);
    // an edit only adds or only removes, so the size tells whether the selection changed
    if (this.single.size !== before) this.changed(grid);
  }

  /** takes the buildings out of every way they are selected; a product without buildings goes */
  private drop(ids: Iterable<number>) {
    for (const id of ids) {
      this.single.delete(id);
      for (const [name, p] of this.byProduct) if (p.ids.delete(id) && p.ids.size === 0) this.byProduct.delete(name);
    }
    this.unite();
  }

  private empty() {
    this.single.clear();
    this.byProduct.clear();
    this.unite();
  }

  private unite() {
    this.selected = new Set(this.single);
    for (const p of this.byProduct.values()) for (const id of p.ids) this.selected.add(id);
  }

  private changed(grid: Footprint[]) {
    this.unite();
    this.sync(grid);
    this.bus.emit('selection.changed', {});
  }

  private refresh() {
    this.footprints = undefined;
    // nothing selected, no arrows: nothing to drop or to show, the common case on every city update
    if (this.selected.size === 0 && this.spots.length === 0) return;
    const grid = this.buildings();
    const present = new Set(grid.map((f) => f.building.id));
    const gone = [...this.selected].filter((id) => !present.has(id));
    if (gone.length) this.drop(gone);
    this.sync(grid);
    if (gone.length) this.bus.emit('selection.changed', {});
  }

  /** the arrows show the selection; beyond MAX_MARKERS buildings no more arrows */
  private sync(grid: Footprint[]) {
    const spots = grid
      .filter((f) => this.selected.has(f.building.id))
      .slice(0, MAX_MARKERS)
      .map(spotOf);
    if (JSON.stringify(spots) === JSON.stringify(this.spots)) return;
    this.spots = spots;
    // the change this causes in `Markers` finds the arrows as set, so it removes nothing from the selection
    this.markers.set(SELECTION, 'own', spots);
  }

  private arrowsChanged() {
    if (this.spots.length === 0) return;
    const marking = this.markers.of(SELECTION);
    const standing = new Set(marking?.city === 'own' ? marking.spots.map((s) => s.id) : []);
    const removed = this.spots.map((s) => s.id).filter((id) => !standing.has(id));
    if (removed.length === 0) return;
    // no arrow left: the ✕ in the game took them all, also the selected buildings beyond the arrows
    if (standing.size === 0) this.empty();
    else this.drop(removed);
    this.sync(this.buildings());
    this.bus.emit('selection.changed', {});
  }
}

const onGrid = (grid: Footprint[], id: number) => grid.some((f) => f.building.id === id);
