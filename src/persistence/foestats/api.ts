// Client of the unofficial foestats API (api.forge-db.com), used by the service worker with the API key the user entered
// (Nutzer, 2026-12-03). Requests of the service worker without a key got no answer in 2026-11; with a key they go out
// from there like those to ScoreDB; the content script never sends the key.
// The answers are not ours, so everything is read defensively: numbers may come as strings, fields may be missing, and
// a failed or blocked call gives `'unreachable'` instead of an error.
import { foestatsWorld } from '../../shared/foestats';
import type { PlayerId, WorldId } from '../../shared/ids';
import type { FoestatsDay, FoestatsKeyCheck, FoestatsOutcome } from '../../shared/model';
import { DAY_MS } from '../../shared/time';

/** the part of `fetch` the client needs; tests pass their own */
export type FetchLike = (
  url: string,
  init: RequestInit,
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

/** the daily snapshot of a player */
interface FoestatsPlayer {
  rank?: number;
  points?: number;
  pointsChange?: number;
  battles?: number;
  battlesChange?: number;
  era?: string;
  guild?: { id: number; name: string };
  active?: boolean;
  /** the day of the snapshot, `YYYY-MM-DD` */
  date?: string;
}

/**
 * What foestats answered about a player: the snapshot, `'unknown'` when foestats does not know the player (404),
 * `'keyInvalid'` (401, 403), `'limit'` (429), or `'unreachable'` when it did not answer usefully (network error, any
 * other failing status, no snapshot in the body).
 */
type FoestatsAnswer = { snapshot: FoestatsPlayer } | 'unknown' | 'unreachable' | 'keyInvalid' | 'limit';

const API = 'https://api.forge-db.com/api';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function num(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : Number.NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** `YYYY-MM-DD`, also from a full timestamp */
function day(v: unknown): string | undefined {
  return typeof v === 'string' ? /^\d{4}-\d{2}-\d{2}/.exec(v)?.[0] : undefined;
}

/** the `data` of a successful answer */
const data = (json: unknown) => (isRecord(json) && json.success === true ? json.data : undefined);

const defined = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export function parsePlayer(json: unknown): FoestatsPlayer | undefined {
  const d = data(json);
  if (!isRecord(d)) return undefined;
  const guildId = num(d.guild_id);
  const guildName = typeof d.guild_name === 'string' ? d.guild_name : undefined;
  return defined({
    rank: num(d.rank),
    points: num(d.points),
    pointsChange: num(d.points_change),
    battles: num(d.battles),
    battlesChange: num(d.battles_change),
    era: typeof d.era === 'string' ? d.era : undefined,
    guild: guildId !== undefined && guildName !== undefined ? { id: guildId, name: guildName } : undefined,
    active:
      d.is_active === undefined || d.is_active === null ? undefined : d.is_active === true || num(d.is_active) === 1,
    date: day(d.data_date),
  });
}

/** `YYYY-MM-DD` of the calendar day before */
const dayBefore = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);

/**
 * The days a snapshot tells: its own day with points, battles and foestats' status, and the day before, worked out
 * from the changes when both are known. Undefined when the snapshot lacks its day, points or battles: a day with one
 * value would never get the other.
 */
function snapshotDays(
  world: WorldId,
  player: PlayerId,
  s: FoestatsPlayer,
): { days: FoestatsDay[]; before?: FoestatsDay } | undefined {
  const { date, points, battles } = s;
  if (date === undefined || points === undefined || battles === undefined) return undefined;
  const day: FoestatsDay = {
    world,
    player,
    date,
    points,
    battles,
    ...(s.active !== undefined && { active: s.active }),
  };
  if (s.pointsChange === undefined || s.battlesChange === undefined) return { days: [day] };
  const before = {
    world,
    player,
    date: dayBefore(date),
    points: points - s.pointsChange,
    battles: battles - s.battlesChange,
  };
  return { days: [day], before };
}

/** An answer of foestats in the domain model; a snapshot without its day, points or battles tells as little as `'unknown'`. */
export function toFoestatsOutcome(world: WorldId, player: PlayerId, answer: FoestatsAnswer): FoestatsOutcome {
  if (typeof answer === 'string') return answer;
  return snapshotDays(world, player, answer.snapshot) ?? 'unknown';
}

/** a request with the key as bearer and without cookies */
// past the browser cache: the API allows caching for 30 minutes (`cache-control: public, max-age=1800`) and varies by
// encoding only, so a cached answer came back for any other key (seen 2026-12-03 in the check of the key)
const request = (key: string): RequestInit => ({
  credentials: 'omit',
  cache: 'no-store',
  headers: { accept: 'application/json', authorization: `Bearer ${key}` },
});

/** the key refused, or the daily limit of the key reached */
const keyAnswer = (status: number) =>
  status === 401 || status === 403 ? 'keyInvalid' : status === 429 ? 'limit' : undefined;

// the histories (`/points-history`, `/battles-history`) needed a foestats session since 2026-10-28; whether the key
// opens them again is not checked, only the daily snapshot is asked
async function answer(fetch: FetchLike, key: string, world: WorldId, player: PlayerId): Promise<FoestatsAnswer> {
  const w = foestatsWorld(world);
  try {
    const res = await fetch(`${API}/players/${w.server}/${w.world}/${player}`, request(key));
    if (res.status === 404) return 'unknown';
    const refused = keyAnswer(res.status);
    if (refused) return refused;
    if (!res.ok) return 'unreachable';
    const snapshot = parsePlayer(JSON.parse(await res.text()));
    return snapshot ? { snapshot } : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

/** an empty or blank key is no key */
export const usableKey = (key: string | undefined): string | undefined => key?.trim() || undefined;

/**
 * What foestats says about the player with `key`, in the domain model. Without a key nothing is sent: `'noKey'`. Never
 * fails, a missing answer is `'unreachable'`.
 */
export async function foestatsPlayer(
  fetch: FetchLike,
  key: string | undefined,
  world: WorldId,
  player: PlayerId,
): Promise<FoestatsOutcome> {
  const usable = usableKey(key);
  if (!usable) return 'noKey';
  return toFoestatsOutcome(world, player, await answer(fetch, usable, world, player));
}

/**
 * Whether foestats takes `key`: one request to the worlds of the region of `world` (`/api/worlds/us` answered 200 with a
 * valid key on 2026-12-03). The region is the server part of `foestatsWorld`, an assumption like that one. Never fails.
 */
export async function checkFoestatsKey(
  fetch: FetchLike,
  key: string | undefined,
  world: WorldId,
): Promise<FoestatsKeyCheck> {
  const usable = usableKey(key);
  if (!usable) return 'noKey';
  try {
    const res = await fetch(`${API}/worlds/${foestatsWorld(world).server}`, request(usable));
    const refused = keyAnswer(res.status);
    if (refused) return refused === 'keyInvalid' ? 'invalid' : 'limit';
    return res.ok ? 'valid' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}
