// foestats.com: links to its pages and the place of a world in its unofficial API (api.forge-db.com).
import type { DataSource } from './activity-source';
import type { GuildId, PlayerId, WorldId } from './ids';
import type { FoestatsFetch } from './model';

/**
 * Where a game world lives at foestats: `<server>/<world>`.
 *
 * ASSUMPTION, not yet checked in the browser: the world is the game's world id as the toolbox knows it (`de20`) and
 * the server is its language prefix (`de`). Every foestats link and API call goes through here, so a wrong guess is
 * fixed in this one place.
 */
export function foestatsWorld(world: WorldId): { server: string; world: string } {
  const id = world.toLowerCase();
  return { server: /^[a-z]+/.exec(id)?.[0] ?? id, world: id };
}

const path = (world: WorldId) => {
  const w = foestatsWorld(world);
  return `${w.server}/${w.world}`;
};

export const foestatsPlayerUrl = (world: WorldId, player: PlayerId) =>
  `https://foestats.com/${path(world)}/players/${player}`;

export const foestatsGuildUrl = (world: WorldId, guild: GuildId) =>
  `https://foestats.com/${path(world)}/guilds/${guild}`;

/**
 * The chrome.storage.local key of the foestats API key the user entered (Nutzer, 2026-12-03): global, one key for all
 * worlds and players, outside the settings of a profile (`settings:<world>:<player>`), so no backup carries it. The
 * content script writes it, the service worker reads it for its requests; an empty string is no key.
 */
export const FOESTATS_API_KEY = 'foestats.apiKey';

/**
 * foestats takes its daily snapshot early in the morning; from this local time on, today's data counts. ScoreDB is
 * asked by the same day.
 *
 * debt: when ScoreDB updates is unknown, it gets the 05:40 of foestats. Ceiling: a player is asked at most once per
 * day, so an update of ScoreDB after the first view of the day shows only on the next day. Upgrade: compare the
 * newest day of its pages (`data-startdate`) with the time of the requests and give ScoreDB its own update time.
 */
const UPDATE_MINUTE = 5 * 60 + 40;
/** after foestats was unreachable, it is asked again about any player no sooner than this */
export const RETRY_AFTER = 30 * 60_000;

const pad = (n: number) => String(n).padStart(2, '0');

/** The local day of the newest foestats data at `now`, `YYYY-MM-DD`: before 05:40 that is still yesterday. */
export function foestatsDay(now: number): string {
  const d = new Date(now);
  if (d.getHours() * 60 + d.getMinutes() < UPDATE_MINUTE) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * At most once per player and foestats day, also when the site does not know the player. Days told by one site stand
 * for both, a player unknown to one site is still asked at the other (`source`) the same day. A record of a failure
 * from an older version is due at once: a site being unreachable is no longer kept per player.
 */
export function fetchDue(last: FoestatsFetch | undefined, now: number, source: DataSource = 'foestats'): boolean {
  if (!last?.ok || last.day < foestatsDay(now)) return true;
  return last.unknown === true && (last.source ?? 'foestats') !== source;
}
