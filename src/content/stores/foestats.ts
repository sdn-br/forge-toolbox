import type { DataSource } from '../../shared/activity-source';
import type { PlayerId, WorldId } from '../../shared/ids';
import type { FoestatsDay, FoestatsOutcome, FoestatsProblem, FoestatsState } from '../../shared/model';
import { singleFlight } from '../../shared/single-flight';
import type { ToolboxBus } from '../core/events';
import { logError } from '../core/log';

export interface FoestatsPersistence {
  /** whether to ask the site (foestats when missing) now; `fetch: true` reserves the request until `store` */
  claim(world: WorldId, player: PlayerId, source?: DataSource): Promise<{ fetch: boolean } & FoestatsState>;
  /** what a claimed request to the site came to, in the domain model */
  store(world: WorldId, player: PlayerId, outcome: FoestatsOutcome, source?: DataSource): Promise<FoestatsState>;
  /** the known days of the player, oldest first */
  history(world: WorldId, player: PlayerId): Promise<FoestatsDay[]>;
}

export interface FoestatsRecord {
  /** oldest first */
  days: FoestatsDay[];
  /** the site did not answer the last time it was asked, about any player */
  unreachable: boolean;
  /** the site does not know the player */
  unknown: boolean;
  /** a view is bringing the days up to date; until then `days` is what was known before, maybe nothing */
  loading: boolean;
  /** why foestats cannot deliver now: no key, the key refused, the daily limit reached */
  problem?: FoestatsProblem;
}

/** the requests the store makes to one site, both through the service worker */
export interface FoestatsRequests {
  /** what the site says about the player, in the domain model; never fails, a missing answer is `'unreachable'` */
  player(world: WorldId, player: PlayerId): Promise<FoestatsOutcome>;
}

/**
 * Days of players at foestats or ScoreDB, kept in the database. A view of a player asks the service worker whether a
 * request is due (at most once a day), asks the site chosen at the time of the view, hands the outcome to the service
 * worker to keep its days, then reads the days from the database. The history grows from these answers.
 */
export class FoestatsStore {
  private records = new Map<PlayerId, FoestatsRecord>();

  constructor(
    private bus: ToolboxBus,
    private world: WorldId,
    private persistence: FoestatsPersistence,
    private requests: Record<DataSource, FoestatsRequests>,
  ) {}

  /** what is known about the player after the last `view` */
  get(player: PlayerId): FoestatsRecord | undefined {
    return this.records.get(player);
  }

  /**
   * The days stored about a player no view asked about this page load, read without asking any site (the player
   * cockpit, which is no view that asks). Nothing is kept for a player without stored days; a player with a record
   * keeps it.
   */
  async stored(player: PlayerId): Promise<void> {
    if (this.records.has(player)) return;
    const days = await this.persistence.history(this.world, player);
    if (this.records.has(player) || days.length === 0) return;
    this.records.set(player, { days, unreachable: false, unknown: false, loading: false });
    this.bus.emit('foestats.updated', { player });
  }

  /**
   * a view shows the player: bring the days up to date from `source` and read them; a second view of a player running
   * waits for the first
   */
  view = singleFlight((player: PlayerId, source: DataSource = 'foestats') => this.update(player, source));

  private async update(player: PlayerId, source: DataSource): Promise<void> {
    // what is known stays on show while it is brought up to date; only a player without a record is loading
    if (!this.records.has(player)) {
      this.records.set(player, { days: [], unreachable: false, unknown: false, loading: true });
      this.bus.emit('foestats.updated', { player });
    }
    try {
      const { fetch, ...claimed } = await this.persistence.claim(this.world, player, source);
      let state = claimed;
      if (fetch) {
        // without days to show, the state of another site would read as one of this site: loading until it answers
        const known = this.records.get(player);
        if (known && known.days.length === 0 && !known.loading) {
          this.records.set(player, { ...known, ...claimed, loading: true });
          this.bus.emit('foestats.updated', { player });
        }
        // the request never fails, a missing answer is 'unreachable', a missing key 'noKey'
        const outcome = await this.requests[source].player(this.world, player);
        state = await this.persistence.store(this.world, player, outcome, source);
      }
      const days = await this.persistence.history(this.world, player);
      this.records.set(player, { days, ...state, loading: false });
    } catch (error) {
      logError('loading foestats data failed', error);
      const record = this.records.get(player);
      if (record) this.records.set(player, { ...record, loading: false });
    }
    this.bus.emit('foestats.updated', { player });
  }
}
