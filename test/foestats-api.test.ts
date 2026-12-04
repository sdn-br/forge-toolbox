import { describe, expect, it, vi } from 'vitest';
import {
  checkFoestatsKey,
  type FetchLike,
  foestatsPlayer,
  parsePlayer,
  toFoestatsOutcome,
} from '../src/persistence/foestats/api';
import { playerId, worldId } from '../src/shared/ids';

describe('parsePlayer', () => {
  it('reads numbers and numeric strings', () => {
    expect(
      parsePlayer({
        success: true,
        data: {
          rank: '12',
          points: 1234567,
          points_change: '-50',
          points_change_percent: '0.5',
          battles: '800',
          battles_change: 3,
          era: 'SpaceAgeMars',
          guild_name: 'Gilde',
          guild_id: '77',
          is_active: 1,
          data_date: '2026-10-22',
        },
      }),
    ).toEqual({
      rank: 12,
      points: 1234567,
      pointsChange: -50,
      battles: 800,
      battlesChange: 3,
      era: 'SpaceAgeMars',
      guild: { id: 77, name: 'Gilde' },
      active: true,
      date: '2026-10-22',
    });
  });

  it('leaves out what is missing or not a number', () => {
    expect(parsePlayer({ success: true, data: { points: 'viel', battles: null, guild_name: 'G' } })).toEqual({});
  });

  it('gives nothing for a failed or broken answer', () => {
    expect(parsePlayer({ success: false, data: { points: 1 } })).toBeUndefined();
    expect(parsePlayer({ success: true })).toBeUndefined();
    expect(parsePlayer('<html>')).toBeUndefined();
    expect(parsePlayer(null)).toBeUndefined();
  });
});

const response = (status: number, body: string) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => body,
});

describe('foestatsPlayer', () => {
  const world = worldId('de20');
  const player = playerId(4711);
  /** a made-up key, never a real one */
  const KEY = 'fdb_test';
  const answer = (status: number, body = '') => vi.fn<FetchLike>(async () => response(status, body));

  it('asks the snapshot with the stored key as bearer, without cookies, and tells it in the domain model', async () => {
    const data = { data_date: '2026-10-22', points: 5, battles: 7 };
    const fetch = answer(200, JSON.stringify({ success: true, data }));
    expect(await foestatsPlayer(fetch, KEY, world, player)).toEqual({
      days: [{ world, player, date: '2026-10-22', points: 5, battles: 7 }],
    });
    expect(fetch.mock.calls[0]?.[0]).toBe('https://api.forge-db.com/api/players/de/de20/4711');
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({
      credentials: 'omit',
      cache: 'no-store',
      headers: { authorization: 'Bearer fdb_test' },
    });
  });

  it('sends nothing without a key and tells the key missing', async () => {
    const fetch = answer(200);
    expect(await foestatsPlayer(fetch, undefined, world, player)).toBe('noKey');
    expect(await foestatsPlayer(fetch, '', world, player)).toBe('noKey');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('tells a refused key as invalid and a reached limit', async () => {
    expect(await foestatsPlayer(answer(401), KEY, world, player)).toBe('keyInvalid');
    expect(await foestatsPlayer(answer(403, '<html>Forbidden</html>'), KEY, world, player)).toBe('keyInvalid');
    expect(await foestatsPlayer(answer(429), KEY, world, player)).toBe('limit');
  });

  it('tells a player foestats does not know', async () => {
    expect(await foestatsPlayer(answer(404, '{"error":"Player not found"}'), KEY, world, player)).toBe('unknown');
  });

  it('tells foestats unreachable instead of failing', async () => {
    expect(await foestatsPlayer(answer(503), KEY, world, player)).toBe('unreachable');
    expect(await foestatsPlayer(answer(200, '<html>'), KEY, world, player)).toBe('unreachable');
    const offline = vi.fn<FetchLike>(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await foestatsPlayer(offline, KEY, world, player)).toBe('unreachable');
  });
});

describe('checkFoestatsKey', () => {
  const KEY = 'fdb_test';
  const answer = (status: number) => vi.fn<FetchLike>(async () => response(status, '{}'));

  // the API allows caching for 30 minutes and varies by encoding only: from the browser cache any key answered 200
  it('asks the worlds of the region of the world with the key as bearer, without cookies, past the cache', async () => {
    const fetch = answer(200);
    expect(await checkFoestatsKey(fetch, KEY, worldId('de20'))).toBe('valid');
    expect(fetch).toHaveBeenCalledWith(
      'https://api.forge-db.com/api/worlds/de',
      expect.objectContaining({
        credentials: 'omit',
        cache: 'no-store',
        headers: expect.objectContaining({ authorization: 'Bearer fdb_test' }),
      }),
    );
  });

  it('tells invalid, limit and unreachable, and sends nothing without a key', async () => {
    expect(await checkFoestatsKey(answer(401), KEY, worldId('de20'))).toBe('invalid');
    expect(await checkFoestatsKey(answer(403), KEY, worldId('de20'))).toBe('invalid');
    expect(await checkFoestatsKey(answer(429), KEY, worldId('de20'))).toBe('limit');
    expect(await checkFoestatsKey(answer(500), KEY, worldId('de20'))).toBe('unreachable');
    expect(await checkFoestatsKey(answer(404), KEY, worldId('de20'))).toBe('unreachable');
    const offline = vi.fn<FetchLike>(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await checkFoestatsKey(offline, KEY, worldId('de20'))).toBe('unreachable');
    const unused = answer(200);
    expect(await checkFoestatsKey(unused, undefined, worldId('de20'))).toBe('noKey');
    expect(unused).not.toHaveBeenCalled();
  });
});

describe('toFoestatsOutcome', () => {
  const [w, p] = [worldId('de20'), playerId(4711)];

  it('tells the snapshot day and the day before, worked out from the changes', () => {
    const snapshot = {
      date: '2026-10-22',
      points: 1000,
      pointsChange: 50,
      battles: 20,
      battlesChange: 2,
      active: true,
    };
    expect(toFoestatsOutcome(w, p, { snapshot })).toEqual({
      days: [{ world: w, player: p, date: '2026-10-22', points: 1000, battles: 20, active: true }],
      before: { world: w, player: p, date: '2026-10-21', points: 950, battles: 18 },
    });
  });

  it('tells only the snapshot day when a change is missing', () => {
    const snapshot = { date: '2026-10-22', points: 1000, battles: 20, battlesChange: 2 };
    expect(toFoestatsOutcome(w, p, { snapshot })).toEqual({
      days: [{ world: w, player: p, date: '2026-10-22', points: 1000, battles: 20 }],
    });
  });

  it('counts a snapshot without its day, points or battles as unknown', () => {
    expect(toFoestatsOutcome(w, p, { snapshot: { date: '2026-10-22', points: 1 } })).toBe('unknown');
    expect(toFoestatsOutcome(w, p, { snapshot: { points: 1, battles: 1 } })).toBe('unknown');
  });

  it('passes unknown and unreachable on', () => {
    expect(toFoestatsOutcome(w, p, 'unknown')).toBe('unknown');
    expect(toFoestatsOutcome(w, p, 'unreachable')).toBe('unreachable');
  });
});
