import type { Call } from '../../content/core/rpc';
import type { FoestatsPersistence, FoestatsRequests } from '../../content/stores/foestats';
import type { WorldId } from '../../shared/ids';
import type { FoestatsKeyCheck } from '../../shared/model';

/** Persistence through the service worker, which owns the database and the rules of asking foestats or ScoreDB. */
export function foestatsPersistence(call: Call): FoestatsPersistence {
  return {
    claim: (world, player, source) => call('foestats.claim', { world, player, ...(source && { source }) }),
    store: (world, player, outcome, source) =>
      call('foestats.store', { world, player, outcome, ...(source && { source }) }),
    history: (world, player) => call('foestats.history', { world, player }),
  };
}

/** The requests to foestats, made by the service worker with the key of the user; the content script never sends it. */
export function foestatsRequests(call: Call): FoestatsRequests {
  return {
    player: (world, player) => call('foestats.player', { world, player }),
  };
}

/** The check of the stored key, made by the service worker. */
export const foestatsKeyCheck =
  (call: Call) =>
  (world: WorldId): Promise<FoestatsKeyCheck> =>
    call('foestats.checkKey', { world });
