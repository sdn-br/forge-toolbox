import { describe, expect, it, vi } from 'vitest';
import { createBus } from '../src/content/core/events';
import { FoestatsStore } from '../src/content/stores/foestats';
import type { FetchLike } from '../src/persistence/foestats/api';
import { foestatsRequests } from '../src/persistence/foestats/client';
import { CLAIM_TIMEOUT } from '../src/persistence/foestats/worker';
import { scoredbRequests } from '../src/persistence/scoredb/client';
import { RETRY_AFTER } from '../src/shared/foestats';
import { playerId, worldId } from '../src/shared/ids';
import { testDb } from './helpers/battle-db';

const world = worldId('de20');
const player = playerId(4711);
const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute).getTime();

/** the `data` of a player snapshot as foestats sends it, numbers partly as strings */
type Snapshot = Record<string, unknown>;

const snapshot = (date: string, points: number, pointsChange: number, battles: number, battlesChange: number) => ({
  rank: '1234',
  points,
  points_change: String(pointsChange),
  points_change_percent: '0.4',
  battles: String(battles),
  battles_change: battlesChange,
  era: 'SpaceAgeMars',
  guild_id: '77',
  guild_name: 'Gilde',
  is_active: 1,
  data_date: date,
});

/**
 * foestats with the given snapshot for every player; `down` makes it fail with 503, `missing` answers 404 like for a
 * player it does not know, `status` answers that status instead (401, 429)
 */
function fakeFoestats(data: Snapshot) {
  const state: { data: Snapshot; down: boolean; missing: boolean; status?: number } = {
    data,
    down: false,
    missing: false,
  };
  const fetch = vi.fn<FetchLike>(async () => {
    if (state.missing) return { ok: false, status: 404, text: async () => '{"error":"Player not found"}' };
    if (state.down) return { ok: false, status: 503, text: async () => '' };
    if (state.status !== undefined) return { ok: false, status: state.status, text: async () => '' };
    const body = JSON.stringify({ success: true, data: state.data });
    return { ok: true, status: 200, text: async () => body };
  });
  return { state, fetch };
}

function setup(data: Snapshot, start = at(22, 9)) {
  const clock = { now: start };
  const foestats = fakeFoestats(data);
  const pages = vi.fn<FetchLike>(async () => ({ ok: true, status: 200, text: async () => PAGE }));
  /** the key the user stored, a made-up one; the service worker reads it at each request */
  const key: { value: string | undefined } = { value: 'fdb_test' };
  const db = testDb({
    now: () => clock.now,
    // the service worker makes both requests, foestats with the key
    fetchPage: (url, init) =>
      url.startsWith('https://api.forge-db.com/') ? foestats.fetch(url, init) : pages(url, init),
    apiKey: async () => key.value,
  });
  const bus = createBus();
  const updated: number[] = [];
  bus.on('foestats.updated', ({ player }) => updated.push(player));
  /** a store as one tab of the game has it; the requests go out from the service worker, the database is shared */
  const requests = { foestats: foestatsRequests(db.call), scoredb: scoredbRequests(db.call) };
  const tab = () => new FoestatsStore(createBus(), world, db.foestats, requests);
  const store = new FoestatsStore(bus, world, db.foestats, requests);
  const values = () => store.get(player)?.days.map((d) => [d.date, d.points, d.battles]);
  return { ...foestats, key, pages, clock, db, store, tab, updated, values };
}

/** a ScoreDB player page with two days of points and battles, made up */
const PAGE = `<html><head><title>Someone - DE20</title></head><body>
<div id="playerPoints" data-labels="Someone,Other" data-startdate="2026_10_22" data-counters="1300|1200,9000|8000"></div>
<div id="playerBattles" data-labels="Battles" data-startdate="2026_10_22" data-counters="12|10"></div>
</body></html>`;

const day22 = snapshot('2026-10-22', 1200, 50, 70, 3);

describe('foestats store', () => {
  it('keeps the snapshot day and the day before worked out from the changes, and tells the views', async () => {
    const { store, fetch, updated, values } = setup(day22);
    await store.view(player);
    expect(values()).toEqual([
      ['2026-10-21', 1150, 67],
      ['2026-10-22', 1200, 70],
    ]);
    expect(store.get(player)?.days.map((d) => d.active)).toEqual([undefined, true]);
    expect(store.get(player)?.unreachable).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    // once when the request starts, once with the answer
    expect(updated).toEqual([player, player]);
  });

  it('shows loading only while there is no record yet, and tells the views once when it refreshes', async () => {
    const { store, clock, updated } = setup(day22);
    const loading: boolean[] = [];
    store.view(player).catch(() => undefined);
    loading.push(store.get(player)?.loading ?? false);
    await store.view(player);
    expect(loading).toEqual([true]);
    updated.length = 0;
    clock.now = at(23, 9);
    const refresh = store.view(player);
    expect(store.get(player)?.loading).toBe(false);
    await refresh;
    expect(updated).toEqual([player]);
  });

  it('keeps only the snapshot day when a change is missing', async () => {
    const { store, values } = setup({ ...day22, battles_change: null });
    await store.view(player);
    expect(values()).toEqual([['2026-10-22', 1200, 70]]);
  });

  it('keeps foestats saying the player is inactive', async () => {
    const { store } = setup({ ...day22, is_active: 0 });
    await store.view(player);
    expect(store.get(player)?.days.at(-1)?.active).toBe(false);
  });

  it('builds up the history from one snapshot a day', async () => {
    const { store, state, clock, values } = setup(day22);
    await store.view(player);
    clock.now = at(24, 9);
    state.data = snapshot('2026-10-24', 1300, 0, 75, 0);
    await store.view(player);
    expect(values()).toEqual([
      ['2026-10-21', 1150, 67],
      ['2026-10-22', 1200, 70],
      ['2026-10-23', 1300, 75],
      ['2026-10-24', 1300, 75],
    ]);
  });

  it('does not overwrite a snapshot day with a worked out value', async () => {
    const { store, state, clock, values } = setup(day22);
    await store.view(player);
    clock.now = at(23, 9);
    // the changes do not add up with the day before, the snapshot of the 22nd stays
    state.data = snapshot('2026-10-23', 1260, 100, 72, 5);
    await store.view(player);
    expect(values()).toEqual([
      ['2026-10-21', 1150, 67],
      ['2026-10-22', 1200, 70],
      ['2026-10-23', 1260, 72],
    ]);
    expect(store.get(player)?.days.find((d) => d.date === '2026-10-22')?.active).toBe(true);
  });

  it('lets a snapshot day replace a worked out value of the same day', async () => {
    const { store, state, clock, values } = setup(snapshot('2026-10-23', 1260, 100, 72, 5));
    clock.now = at(23, 9);
    await store.view(player);
    expect(values()).toEqual([
      ['2026-10-22', 1160, 67],
      ['2026-10-23', 1260, 72],
    ]);
    // a late snapshot of the 22nd, e.g. foestats was a day behind before
    clock.now = at(24, 9);
    state.data = day22;
    await store.view(player);
    expect(values()).toEqual([
      ['2026-10-21', 1150, 67],
      ['2026-10-22', 1200, 70],
      ['2026-10-23', 1260, 72],
    ]);
  });

  it('counts a snapshot without day, points or battles as a player foestats does not know', async () => {
    const { store } = setup({ ...day22, data_date: null });
    await store.view(player);
    expect(store.get(player)).toEqual({ days: [], unreachable: false, unknown: true, loading: false });
  });

  it('asks about a player foestats does not know again on the next foestats day only', async () => {
    const { store, state, fetch, clock } = setup(day22);
    state.missing = true;
    await store.view(player);
    expect(store.get(player)).toEqual({ days: [], unreachable: false, unknown: true, loading: false });

    clock.now = at(23, 5, 39);
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.get(player)?.unknown).toBe(true);

    state.missing = false;
    clock.now = at(23, 5, 40);
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(store.get(player)?.unknown).toBe(false);
  });

  it('asks ScoreDB the same day about a player foestats does not know, and tells its state', async () => {
    const { store, state, fetch, pages, values } = setup(day22);
    state.missing = true;
    await store.view(player, 'foestats');
    expect(store.get(player)?.unknown).toBe(true);
    await store.view(player, 'scoredb');
    expect(pages).toHaveBeenCalledTimes(1);
    expect(store.get(player)).toMatchObject({ unreachable: false, unknown: false, loading: false });
    expect(values()).toEqual([
      ['2026-10-21', 1200, 10],
      ['2026-10-22', 1300, 12],
    ]);
    // back at foestats the days of the day count, foestats is not asked again
    await store.view(player, 'foestats');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.get(player)?.unknown).toBe(false);
  });

  it('asks foestats the same day about a player ScoreDB does not know', async () => {
    const { store, fetch, pages } = setup(day22);
    pages.mockResolvedValue({ ok: false, status: 500, text: async () => '<title>Error</title>' });
    await store.view(player, 'scoredb');
    expect(store.get(player)?.unknown).toBe(true);
    await store.view(player, 'foestats');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.get(player)).toMatchObject({ unknown: false, days: [{}, {}] });
  });

  it('asks no site again the day one of them told the days, and shows those days', async () => {
    const { store, fetch, pages, values } = setup(day22);
    await store.view(player, 'foestats');
    await store.view(player, 'scoredb');
    expect(pages).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.get(player)).toMatchObject({ unreachable: false, unknown: false, loading: false });
    expect(values()).toEqual([
      ['2026-10-21', 1150, 67],
      ['2026-10-22', 1200, 70],
    ]);
  });

  it('shows the state of the site asked now: unreachable at foestats is no state of ScoreDB', async () => {
    const { store, state, pages } = setup(day22);
    state.down = true;
    await store.view(player, 'foestats');
    expect(store.get(player)?.unreachable).toBe(true);
    let answer = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    pages.mockImplementation(async () => {
      await answered;
      return { ok: true, status: 200, text: async () => PAGE };
    });
    const pending = store.view(player, 'scoredb');
    await vi.waitFor(() => expect(pages).toHaveBeenCalled());
    // nothing known yet: loading, not the failure of the other site
    expect(store.get(player)).toMatchObject({ loading: true, unreachable: false });
    answer();
    await pending;
    expect(store.get(player)).toMatchObject({ loading: false, unreachable: false, days: [{}, {}] });
  });

  it('keeps the site in the record of a request, older records have none', async () => {
    const { db, store, state } = setup(day22);
    state.missing = true;
    await store.view(player, 'foestats');
    expect(await db.db.foestatsFetches.get([world, player])).toMatchObject({ unknown: true, source: 'foestats' });
  });

  it('asks at once about a player whose failed request an older version kept', async () => {
    const { db, store, fetch, clock } = setup(day22);
    await db.db.foestatsFetches.put({ world, player, day: '2026-10-22', at: clock.now, ok: false });
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.get(player)).toMatchObject({ unreachable: false, unknown: false, days: [{}, {}] });
  });

  it('keeps what was known on show, not loading, while foestats is asked again', async () => {
    const { store, state, clock } = setup(day22);
    await store.view(player);
    clock.now = at(23, 9);
    state.data = snapshot('2026-10-23', 1210, 10, 70, 0);
    const pending = store.view(player);
    expect(store.get(player)).toMatchObject({ loading: false, days: [{ date: '2026-10-21' }, { date: '2026-10-22' }] });
    await pending;
    expect(store.get(player)?.loading).toBe(false);
    expect(store.get(player)?.days).toHaveLength(3);
  });

  it('asks once per day and reads the stored days on the next view', async () => {
    const { store, fetch, clock, values } = setup(day22);
    await store.view(player);
    clock.now = at(22, 23);
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(values()).toHaveLength(2);
  });

  it('remembers the last request in the database, so a new page does not ask again', async () => {
    const { store, fetch, tab, clock } = setup(day22);
    await store.view(player);
    const reopened = tab();
    clock.now = at(22, 12);
    await reopened.view(player);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(reopened.get(player)?.days).toHaveLength(2);
  });

  it('waits for the daily update at 05:40 before asking for the next day', async () => {
    const { store, fetch, clock } = setup(day22);
    await store.view(player);
    clock.now = at(23, 5, 39);
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(1);
    clock.now = at(23, 5, 40);
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('marks foestats unreachable, keeps the known days and tries again only after a while', async () => {
    const { store, state, fetch, clock, values } = setup(day22);
    await store.view(player);
    state.down = true;
    clock.now = at(23, 8);
    await store.view(player);
    expect(store.get(player)?.unreachable).toBe(true);
    expect(values()).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(2);

    clock.now += RETRY_AFTER - 1;
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(store.get(player)?.unreachable).toBe(true);

    state.down = false;
    clock.now += 1;
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(store.get(player)?.unreachable).toBe(false);
  });

  it('holds back every player while foestats was unreachable a short while ago', async () => {
    const { store, state, fetch, clock } = setup(day22);
    const other = playerId(4712);
    state.down = true;
    await store.view(player);
    clock.now += RETRY_AFTER - 1;
    await store.view(other);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.get(other)).toEqual({ days: [], unreachable: true, unknown: false, loading: false });

    state.down = false;
    clock.now += 1;
    await store.view(other);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(store.get(other)?.unreachable).toBe(false);
  });

  it('asks every player again as soon as foestats answers', async () => {
    const { db, store, fetch } = setup(day22);
    const [a, b] = [playerId(1), playerId(2)];
    // two requests out at the same time, the first is refused, the second answered
    expect(await db.foestats.claim(world, a)).toMatchObject({ fetch: true });
    expect(await db.foestats.claim(world, b)).toMatchObject({ fetch: true });
    expect(await db.foestats.store(world, a, 'unreachable')).toEqual({ unreachable: true, unknown: false });
    expect(await db.foestats.claim(world, player)).toEqual({ fetch: false, unreachable: true, unknown: false });
    expect(await db.foestats.store(world, b, 'unknown')).toEqual({ unreachable: false, unknown: true });
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await db.foestats.claim(world, a)).toEqual({ fetch: true, unreachable: false, unknown: false });
  });

  it('asks only once when two views open the same player together', async () => {
    const { store, fetch } = setup(day22);
    await Promise.all([store.view(player), store.view(player)]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('asks only once when two tabs view the same player together', async () => {
    const { store, tab, fetch } = setup(day22);
    const other = tab();
    await Promise.all([store.view(player), other.view(player)]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('frees a claimed request that was never stored after a while', async () => {
    const { db, store, fetch, clock } = setup(day22);
    // a tab claimed the request and closed before it stored the answer
    expect(await db.foestats.claim(world, player)).toEqual({ fetch: true, unreachable: false, unknown: false });
    await store.view(player);
    expect(fetch).not.toHaveBeenCalled();
    clock.now += CLAIM_TIMEOUT;
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('foestats store with the key of the user', () => {
  it('asks from the service worker with the stored key as bearer and without cookies', async () => {
    const { store, fetch } = setup(day22);
    await store.view(player);
    expect(fetch).toHaveBeenCalledWith(
      'https://api.forge-db.com/api/players/de/de20/4711',
      expect.objectContaining({
        credentials: 'omit',
        headers: expect.objectContaining({ authorization: 'Bearer fdb_test' }),
      }),
    );
  });

  it('sends nothing without a key, tells it missing, and asks the next view the same day once a key is stored', async () => {
    const { store, fetch, key, values } = setup(day22);
    key.value = undefined;
    await store.view(player);
    expect(fetch).not.toHaveBeenCalled();
    expect(store.get(player)).toMatchObject({ problem: 'noKey', days: [], loading: false });

    key.value = 'fdb_test';
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.get(player)?.problem).toBeUndefined();
    expect(values()).toHaveLength(2);
  });

  it('tells a refused key, and asks the next view the same day after the key was fixed', async () => {
    const { store, fetch, state, values } = setup(day22);
    state.status = 401;
    await store.view(player);
    expect(store.get(player)).toMatchObject({ problem: 'keyInvalid', unreachable: false, unknown: false });

    state.status = undefined;
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(store.get(player)?.problem).toBeUndefined();
    expect(values()).toHaveLength(2);
  });

  it('holds foestats back for the rest of the foestats day once the limit is reached, ScoreDB not', async () => {
    const { store, fetch, state, clock, pages } = setup(day22);
    state.status = 429;
    await store.view(player);
    expect(store.get(player)?.problem).toBe('limit');

    await store.view(playerId(4712));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(store.get(playerId(4712))?.problem).toBe('limit');
    await store.view(playerId(4712), 'scoredb');
    expect(pages).toHaveBeenCalledTimes(1);

    // the next foestats day starts at 05:40
    state.status = undefined;
    clock.now = at(23, 5, 39);
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(1);
    clock.now = at(23, 5, 40);
    await store.view(player);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(store.get(player)?.problem).toBeUndefined();
  });
});
