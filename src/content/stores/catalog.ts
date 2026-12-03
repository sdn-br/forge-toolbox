import type { BuildingDefId, EraId } from '../../shared/ids';
import type { ToolboxBus } from '../core/events';
import { logError } from '../core/log';
import { DEFAULT_TIERS } from '../domain/gb-tier';
import type { BuildingDef, CityGrid, TierStart, UnitType } from '../model/catalog';

/** the metadata file of one building definition on the CDN; the URL carries the file's hash */
export interface BuildingDefFile {
  id: BuildingDefId;
  url: string;
  json: unknown;
}

/** the cache of definition files in the service worker, and the CDN behind it */
export interface BuildingDefLoader {
  /** every cached definition with the URL it was read from */
  all(): Promise<{ def: BuildingDef; url: string }[]>;
  /** from the cache, else downloaded; undefined when the file cannot be read or holds no definition */
  load(id: BuildingDefId, url: string): Promise<BuildingDef | undefined>;
  /** the buildings of stored plunders, attacks and great buildings whose file the cache lacks, as after an import of old data */
  missing(): Promise<BuildingDefId[]>;
  /** keeps files the game loaded itself, each in place of an older file of its id */
  save(files: BuildingDefFile[]): Promise<void>;
  /** deletes the cached files the current lookup does not list under the same URL */
  prune(current: ReadonlyMap<BuildingDefId, string>): Promise<void>;
}

/** the game often loads the definition of a building it shows itself; this long the catalog waits before a download */
export const LOAD_DELAY = 1000;

/** the game loads its own files at start; the missing files of stored rows wait this long after the lookup */
export const PREFETCH_DELAY = 10_000;

/** downloads at the same time, so a long list does not crowd out the game's own requests */
export const PARALLEL_DOWNLOADS = 4;

/** files the game loaded are written to the cache together, once per this many ms */
const SAVE_DELAY = 50;

/**
 * Definitions of this session: the cache in the service worker at start, then what the game loads (seen 2026-10-19:
 * ~110 at start, the missing ones on each city visit), and what a box asks for by name, downloaded from the CDN.
 */
export class CatalogStore {
  private defs = new Map<BuildingDefId, BuildingDef>();
  private names = new Map<string, string>();
  private eras = new Map<string, string>();
  private goodEras = new Map<string, EraId>();
  private pending: BuildingDefId[] = [];
  private queued = false;

  constructor(
    private bus: ToolboxBus,
    private loader?: BuildingDefLoader,
  ) {}

  /** where each definition's file lies on the CDN, from the game's `building_entity_lookup` */
  private files?: Map<BuildingDefId, string>;
  /** the URL of each file in the cache; a file of the game with the same URL needs no write */
  private cachedUrls = new Map<BuildingDefId, string>();
  /** read from the cache and not yet checked against the lookup */
  private unchecked = new Set<BuildingDefId>();
  /** asked for by `buildingName`, downloaded after the pause */
  private downloads = new Set<BuildingDefId>();
  /** downloaded, on the way or in line in this session, each id once */
  private asked = new Set<BuildingDefId>();
  private downloadQueued = false;
  private line: BuildingDefId[] = [];
  private running = 0;
  private cacheRead = false;
  private prefetched = false;
  private saves = new Map<BuildingDefId, BuildingDefFile>();
  private saveQueued = false;
  private units = new Map<string, UnitType>();
  private gbNames = new Map<BuildingDefId, string>();
  private tiers?: TierStart[];
  private eraOrder: EraId[] = [];
  private grid?: CityGrid;

  /** reads the cache of definition files, before the game's traffic comes in */
  async loadCache(): Promise<void> {
    if (!this.loader) return;
    try {
      await this.readCache(this.loader);
    } finally {
      this.cacheRead = true;
      this.prefetch();
    }
  }

  private async readCache(loader: BuildingDefLoader): Promise<void> {
    const cached = await loader.all();
    for (const { def, url } of cached) {
      // the game may have been quicker
      if (this.defs.has(def.id)) continue;
      this.cachedUrls.set(def.id, url);
      this.unchecked.add(def.id);
      this.add(def);
    }
    // a lookup that came first finds the stale ones now
    if (this.files) this.dropStale(this.files);
    this.pruneCache(loader);
  }

  /** with the cache and the lookup both there, the database loses the files the lookup outdated, as the catalog did */
  private pruneCache(loader: BuildingDefLoader): void {
    if (!this.files) return;
    loader.prune(this.files).catch((error) => logError('pruning the building definition cache failed', error));
  }

  setBuildingFiles(files: Map<BuildingDefId, string>): void {
    this.files = files;
    this.dropStale(files);
    if (this.cacheRead && this.loader) this.pruneCache(this.loader);
    if (this.downloads.size) this.queueDownload();
    this.prefetch();
  }

  /**
   * Once per session, when the cache and the lookup are both there: the buildings of stored rows the cache lacks come
   * from the CDN in the background, so their names are there before a box asks.
   */
  private prefetch(): void {
    if (this.prefetched || !this.cacheRead || !this.files || !this.loader) return;
    this.prefetched = true;
    const loader = this.loader;
    setTimeout(() => {
      loader
        .missing()
        .then((ids) => {
          for (const id of ids) this.enqueue(id);
        })
        .catch((error) => logError('finding the missing building definitions failed', error));
    }, PREFETCH_DELAY);
  }

  /**
   * A cached definition whose file has a new URL (an update of the game changed it) or is no longer listed leaves the
   * catalog; the game or `buildingName` loads the current one.
   */
  private dropStale(files: Map<BuildingDefId, string>): void {
    for (const id of this.unchecked) {
      if (files.get(id) !== this.cachedUrls.get(id)) this.defs.delete(id);
    }
    this.unchecked.clear();
  }

  /** whether the catalog holds this definition from this very file; such a file needs no translation */
  hasFile(id: BuildingDefId, url: string): boolean {
    return this.cachedUrls.get(id) === url && this.defs.has(id);
  }

  /** a definition the game loaded; its file goes to the cache unless it is there already */
  addFromGame(def: BuildingDef, file: BuildingDefFile): void {
    this.unchecked.delete(def.id);
    const known = this.cachedUrls.get(def.id) === file.url;
    // the same URL is the same file: the catalog holds it already and no box needs to hear of it
    if (!known || !this.defs.has(def.id)) this.add(def);
    if (!this.loader || known) return;
    this.cachedUrls.set(def.id, file.url);
    this.saves.set(def.id, file);
    if (this.saveQueued) return;
    this.saveQueued = true;
    setTimeout(() => {
      this.saveQueued = false;
      const files = [...this.saves.values()];
      this.saves.clear();
      this.loader?.save(files).catch((error) => logError('caching building definitions failed', error));
    }, SAVE_DELAY);
  }

  /**
   * The name of a building definition. One the game has not loaded and the cache lacks comes from the CDN after a
   * pause: undefined for now, `catalog.updated` once it is there.
   */
  buildingName(id: BuildingDefId): string | undefined {
    const name = this.defs.get(id)?.name;
    if (name === undefined && this.loader && !this.asked.has(id) && !this.downloads.has(id)) {
      this.downloads.add(id);
      this.queueDownload();
    }
    return name;
  }

  private queueDownload(): void {
    if (this.downloadQueued) return;
    this.downloadQueued = true;
    setTimeout(() => {
      this.downloadQueued = false;
      this.download();
    }, LOAD_DELAY);
  }

  private download(): void {
    // the lookup comes at start; until then the ids wait for it
    if (!this.files) return;
    for (const id of this.downloads) {
      // an id the lookup lacks waits for the next one, so for the next session
      if (!this.files.has(id)) continue;
      this.downloads.delete(id);
      this.enqueue(id);
    }
  }

  private enqueue(id: BuildingDefId): void {
    if (this.asked.has(id) || !this.files?.has(id)) return;
    this.asked.add(id);
    this.line.push(id);
    this.pump();
  }

  // debt: a file that fails is not asked for again in this session. ceiling: a name stays raw after a failed
  // download until reload. upgrade: retry with a pause if failed downloads are seen in the game.
  private pump(): void {
    while (this.running < PARALLEL_DOWNLOADS && this.line.length) {
      const id = this.line.shift() as BuildingDefId;
      const url = this.files?.get(id);
      // the game may have loaded it meanwhile
      if (!url || !this.loader || this.defs.has(id)) continue;
      this.running++;
      this.loader
        .load(id, url)
        .then((def) => {
          if (!def) return;
          // the service worker cached it
          this.cachedUrls.set(id, url);
          if (!this.defs.has(id)) this.add(def);
        })
        .catch((error) => logError(`loading the building definition ${id} failed`, error))
        .finally(() => {
          this.running--;
          this.pump();
        });
    }
  }

  get(id: BuildingDefId): BuildingDef | undefined {
    return this.defs.get(id);
  }

  /** Names of goods and other resources, from the startup data. */
  setResourceNames(names: Record<string, string>): void {
    for (const [id, name] of Object.entries(names)) this.names.set(id, name);
  }

  resourceName(id: string): string | undefined {
    return this.names.get(id);
  }

  /** The era of each good, from the startup data. */
  setGoodEras(eras: Record<string, EraId>): void {
    for (const [id, era] of Object.entries(eras)) this.goodEras.set(id, era);
  }

  /** the goods of an era, in the order of the startup data's `goodsList`; empty while the goods are not loaded */
  goodsOfEra(era: EraId): string[] {
    return [...this.goodEras].filter(([, e]) => e === era).map(([id]) => id);
  }

  /** the name of a good's era, its id while the eras are not loaded; undefined for other resources */
  goodEraName(id: string): string | undefined {
    const era = this.goodEras.get(id);
    return era && this.eraName(era);
  }

  /** Unit types with their names in the game's language, era and class, from the metadata file `unit_types`. */
  setUnitTypes(types: UnitType[]): void {
    for (const u of types) this.units.set(u.id, u);
  }

  unitType(id: string): UnitType | undefined {
    return this.units.get(id);
  }

  /** Display names of great buildings, from the game's lists of them; the definitions may not be loaded. */
  setGreatBuildingNames(names: Record<string, string>): void {
    for (const [id, name] of Object.entries(names)) this.gbNames.set(id as BuildingDefId, name);
  }

  /** the display name of a great building, else the name of its definition, else undefined */
  greatBuildingName(id: BuildingDefId): string | undefined {
    return this.gbNames.get(id) ?? this.defs.get(id)?.name;
  }

  /** all great buildings with this display name; the game names a building only so in some events */
  greatBuildingIdsNamed(name: string): BuildingDefId[] {
    const ids = new Set<BuildingDefId>();
    for (const [id, n] of this.gbNames) if (n === name) ids.add(id);
    for (const def of this.defs.values()) if (def.isGreatBuilding && def.name === name) ids.add(def.id);
    return [...ids];
  }

  /** The tiers of great building levels from the metadata file `great_building_tiers`; the boxes redraw. */
  setGreatBuildingTiers(tiers: TierStart[]): void {
    if (tiers.length === 0) return;
    this.tiers = tiers;
    this.bus.emit('catalog.updated', { defs: [] });
  }

  /** the tiers of great building levels; those of 2026-11-05 while the file is not loaded */
  greatBuildingTiers(): TierStart[] {
    return this.tiers ?? DEFAULT_TIERS;
  }

  /** Eras in game order with their names. The order turns a building level into its era. */
  setEras(eras: { id: EraId; name: string }[]): void {
    this.eraOrder = eras.map((e) => e.id);
    for (const e of eras) this.eras.set(e.id, e.name);
  }

  /** position of an era in game order; undefined while the eras or this era are unknown */
  eraIndex(era: EraId): number | undefined {
    const i = this.eraOrder.indexOf(era);
    return i < 0 ? undefined : i;
  }

  cityGrid(): CityGrid | undefined {
    return this.grid;
  }

  setCityGrid(grid: CityGrid): void {
    this.grid = grid;
    this.bus.emit('catalog.grid', {});
  }

  eraByLevel(level: number): EraId | undefined {
    return this.eraOrder[level];
  }

  eraName(era: EraId): string {
    return this.eras.get(era) ?? era;
  }

  add(def: BuildingDef): void {
    this.defs.set(def.id, def);
    this.pending.push(def.id);
    // definitions arrive one file at a time, listeners hear about them once per batch
    if (this.queued) return;
    this.queued = true;
    setTimeout(() => {
      this.queued = false;
      this.bus.emit('catalog.updated', { defs: this.pending.splice(0) });
    }, 50);
  }
}
