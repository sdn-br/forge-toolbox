import { createBus, type ToolboxBus } from '../../src/content/core/events';
import { type KeyValue, memoryKv } from '../../src/content/core/kv';
import { Settings } from '../../src/content/core/settings';
import type { LevelCostFile } from '../../src/content/domain/gb-level-cost';
import type { UnlockCostFile } from '../../src/content/domain/gb-unlock-cost';
import { singleFactor } from '../../src/content/features/shared/settings';
import { buildingDefLoader } from '../../src/content/game/building-def-loader';
import { createStores, type Stores } from '../../src/content/stores';
import { UiState } from '../../src/content/ui/ui-state';
import type { FetchLike } from '../../src/persistence/foestats/api';
import { FOESTATS_API_KEY } from '../../src/shared/foestats';
import { type WorldId, worldId } from '../../src/shared/ids';
import { testDb } from './battle-db';

export interface TestStoresOptions {
  /** the clock of the stores and, through the returned `now`, of the handlers */
  now?: () => number;
  /** the requests of the service worker to foestats; without it foestats is unreachable */
  fetch?: FetchLike;
  /** the foestats key of the user stored at the start; a made-up one by default */
  apiKey?: string;
  /** chrome.storage.local without a profile, where the content script keeps the foestats key and the worker reads it */
  global?: KeyValue;
  /** the requests of the service worker to ScoreDB; without them ScoreDB is unreachable */
  pages?: FetchLike;
  /** stores a test builds itself, for example on persistence it controls; they need the bus, so they come from here */
  /** what the own-share state reads; without them empty ones */
  settings?: Settings;
  ui?: UiState;
  /** the shipped level costs the stores see; without them none, so a test sees only the costs it brings */
  levelCosts?: LevelCostFile;
  /** the shipped unlock costs the stores see; without them none */
  unlockCosts?: UnlockCostFile;
  overrides?: (env: { bus: ToolboxBus; world: WorldId; now: () => number }) => Partial<Stores>;
}

/** The real stores on the real persistence handlers over an in-memory IndexedDB, as `createStores` builds them. */
/** foestats as unreachable, so no test goes out to the network unless it brings its own fetch */
const offline: FetchLike = async () => ({ ok: false, status: 503, text: async () => '' });

export function testStores({
  now = Date.now,
  fetch = offline,
  pages,
  apiKey = 'fdb_test',
  global = memoryKv({ [FOESTATS_API_KEY]: apiKey }),
  settings = new Settings(memoryKv()),
  ui = new UiState(memoryKv()),
  levelCosts = {},
  unlockCosts = { source: '', tables: {}, buildings: {} },
  overrides,
}: TestStoresOptions = {}) {
  // the service worker asks both sites: foestats by its API host, ScoreDB by anything else
  const fetchPage: FetchLike = (url, init) =>
    url.startsWith('https://api.forge-db.com/') ? fetch(url, init) : pages ? pages(url, init) : offline(url, init);
  const db = testDb({ now, fetchPage, apiKey: () => global.get<string>(FOESTATS_API_KEY) });
  const world = worldId('de20');
  const bus = createBus();
  const stores: Stores = {
    ...createStores(
      world,
      bus,
      db.call,
      buildingDefLoader(db.call),
      { prefs: ui, singleFactor: singleFactor(settings) },
      now,
      global,
      levelCosts,
      unlockCosts,
    ),
    ...overrides?.({ bus, world, now }),
  };
  return { db, world, bus, now, stores, global };
}
