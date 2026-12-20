// What is recorded about one player (battles, plunders, attacks on the own city, the city shield), loaded from the
// stores while a box shows that player: the visited city in Besuchte Stadt, the player tab in the player cockpit.
import type { PlayerId } from '../../../shared/ids';
import type {
  Battle,
  CityShield,
  FoughtBattle,
  IncomingAttack,
  IncomingTotals,
  Plunder,
  PlunderTotals,
} from '../../../shared/model';
import type { FeatureContext } from '../../core/feature';
import { logError } from '../../core/log';

/** What is recorded about the player; each part only once it is loaded for this player. */
export interface PlayerRecord {
  /** may be an inferred battle */
  lastBattle?: Battle;
  /** the last fought battle, which measured the defending army */
  lastFought?: FoughtBattle;
  plunders?: { last?: Plunder; totals: PlunderTotals };
  incoming?: { last?: IncomingAttack; totals: IncomingTotals };
  shield?: CityShield;
}

type Part = keyof PlayerRecord;

interface Loader<K extends Part> {
  load(owner: PlayerId): Promise<PlayerRecord[K]>;
  failed: string;
  /** calls `reload` with the players whose records of this kind changed */
  onRecorded(reload: (players: readonly PlayerId[]) => void): void;
}

type Loaders = { [K in Part]: Loader<K> };

/** The record of the player shown, with how many loads of each part were started for them. */
interface Visit {
  owner: PlayerId;
  record: PlayerRecord;
  requests: { [K in Part]?: number };
  /** parts whose records changed while nobody looked; they load once `sync` runs */
  stale: Set<Part>;
}

/**
 * Loads only while `active()` (the box is open), so a closed box costs no requests; `sync` loads what a closed box
 * skipped, when the box opens or shows another player. Keeps the parts of the player `subject()` names now, so a part of
 * a player no longer shown never shows, not even when its response comes in after the switch. Each part counts its
 * loads: a response older than the last one applied is dropped, so a slow older answer never overwrites a newer one.
 * `invalidate` loads every part of the player anew, as a new visit of the same city does.
 */
export interface PlayerRecordLoader {
  current(owner: PlayerId): PlayerRecord;
  sync(owner: PlayerId): void;
  invalidate(owner: PlayerId): void;
}

export function playerRecord(
  ctx: FeatureContext,
  subject: () => PlayerId | undefined,
  onChange: () => void,
  active: () => boolean,
): PlayerRecordLoader {
  const loaders: Loaders = {
    lastBattle: {
      load: (owner) => ctx.battles.latest(owner),
      failed: 'loading the last battle failed',
      // a plunder can add or remove an inferred battle
      onRecorded: (reload) => {
        ctx.bus.on('battle.recorded', ({ opponents }) => reload(opponents));
        ctx.bus.on('plunder.recorded', ({ opponents }) => reload(opponents));
      },
    },
    lastFought: {
      load: (owner) => ctx.battles.latestFought(owner),
      failed: 'loading the last fought battle failed',
      onRecorded: (reload) => ctx.bus.on('battle.recorded', ({ opponents }) => reload(opponents)),
    },
    plunders: {
      load: async (owner) => {
        const [last, totals] = await Promise.all([ctx.plunders.latest(owner), ctx.plunders.totals([owner])]);
        return { last, totals };
      },
      failed: 'loading plunders failed',
      onRecorded: (reload) => ctx.bus.on('plunder.recorded', ({ opponents }) => reload(opponents)),
    },
    incoming: {
      load: async (owner) => {
        const [last, totals] = await Promise.all([
          ctx.incoming.latest(owner),
          ctx.incoming.totals({ opponents: [owner] }),
        ]);
        return { last, totals };
      },
      failed: 'loading attacks on the own city failed',
      onRecorded: (reload) => ctx.bus.on('incoming.recorded', ({ opponents }) => reload(opponents)),
    },
    shield: {
      load: (owner) => ctx.shields.active(owner),
      failed: 'loading the city shield failed',
      onRecorded: (reload) => ctx.bus.on('shield.recorded', ({ players }) => reload(players)),
    },
  };
  let visit: Visit | undefined;

  const visitOf = (owner: PlayerId): Visit => {
    if (visit?.owner !== owner) visit = { owner, record: {}, requests: {}, stale: new Set() };
    return visit;
  };

  const load = <K extends Part>(key: K, owner: PlayerId) => {
    const loader: Loader<K> = loaders[key];
    const started = visitOf(owner);
    started.stale.delete(key);
    const nr = (started.requests[key] ?? 0) + 1;
    started.requests[key] = nr;
    return loader
      .load(owner)
      .then((value) => {
        if (visit !== started || subject() !== owner || started.requests[key] !== nr) return;
        started.record[key] = value;
        onChange();
      })
      .catch((error) => logError(loader.failed, error));
  };

  const keys = Object.keys(loaders) as Part[];
  // loads the parts not asked for yet in this visit and those that changed meanwhile
  const sync = (owner: PlayerId) => {
    const current = visitOf(owner);
    for (const key of keys) if (current.requests[key] === undefined || current.stale.has(key)) load(key, owner);
  };

  const invalidate = (owner: PlayerId) => {
    for (const key of keys) visitOf(owner).stale.add(key);
    if (active()) sync(owner);
  };
  for (const key of keys) {
    loaders[key].onRecorded((players) => {
      const owner = subject();
      if (owner === undefined || !players.includes(owner)) return;
      if (active()) load(key, owner);
      else visitOf(owner).stale.add(key);
    });
  }

  return {
    sync,
    invalidate,
    current: (owner) => (visit?.owner === owner ? { ...visit.record } : {}),
  };
}
