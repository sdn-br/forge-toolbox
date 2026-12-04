import type { DataSource } from '../../shared/activity-source';
import type { PlayerId, WorldId } from '../../shared/ids';
import type { FoestatsDay, FoestatsKeyCheck, FoestatsOutcome, FoestatsState } from '../../shared/model';

export interface FoestatsApi {
  /**
   * Whether to ask the site (`source`, foestats when missing) about the player now: not this
   * foestats day yet, and the site was not unreachable a short while ago. A `fetch: true` reserves the request, so
   * another view of the player gets `fetch: false` until it is stored.
   */
  'foestats.claim': {
    arg: { world: WorldId; player: PlayerId; source?: DataSource };
    result: { fetch: boolean } & FoestatsState;
  };
  /**
   * What a claimed request to the site came to. Keeps the reported days, fills a gap with a worked out day and
   * remembers the request per player; an unreachable site is remembered for all players instead.
   */
  'foestats.store': {
    arg: { world: WorldId; player: PlayerId; outcome: FoestatsOutcome; source?: DataSource };
    result: FoestatsState;
  };
  /** the known days of the player, oldest first */
  'foestats.history': { arg: { world: WorldId; player: PlayerId }; result: FoestatsDay[] };
  /**
   * Asks foestats about the player from the service worker, with the API key it reads from chrome.storage.local itself
   * (the content script never sends it), and tells what it came to; the content script hands the outcome to
   * `foestats.store`. Without a key nothing is sent: `'noKey'`. Never fails: a missing answer is `'unreachable'`.
   */
  'foestats.player': { arg: { world: WorldId; player: PlayerId }; result: FoestatsOutcome };
  /** whether foestats takes the stored key: one request, made when the user enters a new key */
  'foestats.checkKey': { arg: { world: WorldId }; result: FoestatsKeyCheck };
}
