// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { foestatsFeature } from '../src/content/features/foestats';
import { settingsFeature } from '../src/content/features/settings-feature';
import { FOESTATS_SETTING } from '../src/content/features/shared/settings';
import type { FetchLike } from '../src/persistence/foestats/api';
import { FOESTATS_API_KEY } from '../src/shared/foestats';
import { eraId, playerId, worldId } from '../src/shared/ids';
import { featureContext } from './helpers/feature-context';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** a ScoreDB player page with two days of points and battles, made up */
const PAGE = `<html><head><title>Someone - DE20</title></head><body>
<div id="playerPoints" data-labels="Someone,Other" data-startdate="2026_10_22" data-counters="1300|1200,9000|8000"></div>
<div id="playerBattles" data-labels="Battles" data-startdate="2026_10_22" data-counters="12|10"></div>
</body></html>`;

/** the feature with foestats asked by default here, as these tests were written for it; ScoreDB through `pages` */
async function setup(source: 'foestats' | 'scoredb' | 'none' = 'foestats') {
  const fetch = vi.fn<FetchLike>(async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ success: true, data: { points: 1, battles: 1, data_date: '2026-10-22' } }),
  }));
  const pages = vi.fn<FetchLike>(async () => ({ ok: true, status: 200, text: async () => PAGE }));
  const env = featureContext({ fetch, pages });
  foestatsFeature.setup(env.ctx);
  settingsFeature.setup(env.ctx);
  await env.ctx.settings.of(FOESTATS_SETTING).set(source);
  const visit = (owner: number) =>
    env.ctx.cities.setVisited({
      world: worldId('de20'),
      owner: playerId(owner),
      era: eraId('IronAge'),
      map: 'main',
      takenAt: 0,
      buildings: new Map(),
      visit: { neighbor: true, friend: false, guildMember: false },
    });
  const asked = () => [...new Set(fetch.mock.calls.map(([url]) => url.split('/')[7]))];
  return { ...env, fetch, pages, visit, asked };
}

describe('foestats feature', () => {
  it('asks about the player of a visited city', async () => {
    const { ctx, visit, asked } = await setup();
    visit(42);
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(42))?.loading).toBe(false));
    expect(asked()).toEqual(['42']);
  });

  it('asks about the owner of a foreign great building only', async () => {
    const { ctx, asked } = await setup();
    ctx.bus.emit('greatBuilding.opened', { owner: playerId(7), entityId: 1, own: true });
    ctx.bus.emit('greatBuilding.opened', { owner: playerId(8), entityId: 2, own: false });
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(8))?.loading).toBe(false));
    expect(asked()).toEqual(['8']);
  });

  it('asks about the owner of a great building list, unless it came quietly', async () => {
    const { ctx, asked } = await setup();
    const list = (owner: number, quiet: boolean) =>
      ctx.bus.emit('greatBuildings.listed', { owner: playerId(owner), entityIds: [], at: 0, quiet });
    list(9, true);
    list(10, false);
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(10))?.loading).toBe(false));
    expect(asked()).toEqual(['10']);
    expect(ctx.foestats.get(playerId(9))).toBeUndefined();
  });

  it('asks no other player while foestats was unreachable a short while ago', async () => {
    const { ctx, visit, fetch } = await setup();
    fetch.mockResolvedValue({ ok: false, status: 503, text: async () => '' });
    visit(42);
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(42))?.loading).toBe(false));
    visit(43);
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(43))?.loading).toBe(false));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(ctx.foestats.get(playerId(43))?.unreachable).toBe(true);
  });

  it('asks nothing while no site is chosen', async () => {
    const { ctx, visit, fetch, pages } = await setup('none');
    visit(42);
    ctx.bus.emit('greatBuilding.opened', { owner: playerId(8), entityId: 2, own: false });
    await tick();
    await tick();
    expect(fetch).not.toHaveBeenCalled();
    expect(pages).not.toHaveBeenCalled();
    expect(ctx.foestats.get(playerId(42))).toBeUndefined();
  });

  it('asks ScoreDB through the service worker when it is chosen, and keeps its days', async () => {
    const { ctx, visit, fetch, pages } = await setup('scoredb');
    visit(42);
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(42))?.loading).toBe(false));
    expect(fetch).not.toHaveBeenCalled();
    expect(pages.mock.calls.map(([url, init]) => [url, init.credentials])).toEqual([
      ['https://foe.scoredb.io/DE20/Player/42', 'omit'],
    ]);
    expect(ctx.foestats.get(playerId(42))?.days.map((d) => [d.date, d.points, d.battles])).toEqual([
      ['2026-10-21', 1200, 10],
      ['2026-10-22', 1300, 12],
    ]);
  });

  it('holds back only the site that was unreachable, so the other one is asked at once', async () => {
    const { ctx, visit, fetch, pages } = await setup();
    fetch.mockResolvedValue({ ok: false, status: 503, text: async () => '' });
    visit(42);
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(42))?.loading).toBe(false));
    await ctx.settings.of(FOESTATS_SETTING).set('scoredb');
    visit(43);
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(43))?.loading).toBe(false));
    // 42 is viewed again on the switch, 43 by its visit
    await vi.waitFor(() => expect(pages).toHaveBeenCalledTimes(2));
    expect(ctx.foestats.get(playerId(43))).toMatchObject({ unreachable: false, unknown: false });
  });

  it('views the shown players again when the site changes, the claim decides whether to ask', async () => {
    const { ctx, visit, fetch, pages } = await setup();
    fetch.mockResolvedValue({ ok: false, status: 503, text: async () => '' });
    visit(42);
    ctx.bus.emit('greatBuilding.opened', { owner: playerId(8), entityId: 2, own: false });
    ctx.bus.emit('greatBuildings.listed', { owner: playerId(10), entityIds: [], at: 0, quiet: false });
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(10))?.loading).toBe(false));
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(8))?.loading).toBe(false));
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(42))?.loading).toBe(false));
    expect(ctx.foestats.get(playerId(42))?.unreachable).toBe(true);

    await ctx.settings.of(FOESTATS_SETTING).set('scoredb');
    await vi.waitFor(() => expect(pages).toHaveBeenCalledTimes(3));
    const asked = pages.mock.calls.map(([url]) => url.split('/').at(-1)).sort();
    expect(asked).toEqual(['10', '42', '8']);
    await vi.waitFor(() =>
      expect(ctx.foestats.get(playerId(42))).toMatchObject({ loading: false, unreachable: false }),
    );
    expect(ctx.foestats.get(playerId(42))?.days).toHaveLength(2);

    // the days of the day stand for both sites: back at foestats nobody is asked
    fetch.mockClear();
    await ctx.settings.of(FOESTATS_SETTING).set('foestats');
    await tick();
    await tick();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('views nobody again when the site changes to none, and forgets an own great building', async () => {
    const { ctx, fetch, pages } = await setup();
    ctx.bus.emit('greatBuilding.opened', { owner: playerId(8), entityId: 2, own: false });
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(8))?.loading).toBe(false));
    ctx.bus.emit('greatBuilding.opened', { owner: playerId(7), entityId: 1, own: true });
    await ctx.settings.of(FOESTATS_SETTING).set('none');
    await ctx.settings.of(FOESTATS_SETTING).set('scoredb');
    await tick();
    await tick();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(pages).not.toHaveBeenCalled();
  });

  it('reads a toggle stored by an older version: off is no request, on stays foestats', async () => {
    const off = featureContext({ storage: {} });
    await off.ctx.settings.replace({ 'foestats.fetch': false });
    foestatsFeature.setup(off.ctx);
    expect(off.ctx.settings.of(FOESTATS_SETTING).get()).toBe('none');
    const on = featureContext();
    await on.ctx.settings.replace({ 'foestats.fetch': true });
    foestatsFeature.setup(on.ctx);
    expect(on.ctx.settings.of(FOESTATS_SETTING).get()).toBe('foestats');
    const fresh = featureContext({ storage: {} });
    foestatsFeature.setup(fresh.ctx);
    expect(fresh.ctx.settings.of(FOESTATS_SETTING).get()).toBe('scoredb');
  });

  it('offers the choice of the site with a hint on what is sent', async () => {
    const { boxes, ctx } = await setup();
    ctx.open('settings', 'foestats.group');
    const text = boxes.get('settings')?.text ?? '';
    expect(text).toContain('Aktivität');
    expect(text).toContain('Abfrage');
    for (const label of ['Keine Abfrage', 'foestats.com', 'scoredb.io']) expect(text).toContain(label);
    expect(text).toContain('Fragt die gewählte Seite (foestats.com oder scoredb.io) einmal am Tag');
  });
});

describe('foestats key in the settings', () => {
  /** foestats answers the check of the key with `status`, a player with a snapshot */
  async function keySetup(status: number, source: 'foestats' | 'scoredb' = 'foestats') {
    const env = await setup(source);
    env.fetch.mockImplementation(async (url) =>
      url.includes('/api/worlds/')
        ? { ok: status >= 200 && status < 300, status, text: async () => '{}' }
        : { ok: true, status: 200, text: async () => JSON.stringify({ success: true, data: {} }) },
    );
    env.ctx.open('settings', 'foestats.group');
    const box = env.boxes.get('settings');
    if (!box) throw new Error('no settings box');
    const field = () => box.root.querySelector<HTMLInputElement>('input[name="foestats-key"]');
    // the field reads the stored key once it is drawn
    if (source === 'foestats') await vi.waitFor(() => expect(field()?.value).toBe('fdb_test'));
    const checks = () => env.fetch.mock.calls.filter(([url]) => url.includes('/api/worlds/'));
    const enter = (key: string) => {
      const input = field();
      if (!input) throw new Error('no key field');
      input.value = key;
      input.dispatchEvent(new Event('change'));
    };
    return { ...env, box, field, checks, enter };
  }

  it('shows the field only while foestats.com is asked, masked', async () => {
    const { ctx, box, field } = await keySetup(200, 'scoredb');
    expect(field()).toBeNull();
    await ctx.settings.of(FOESTATS_SETTING).set('foestats');
    await vi.waitFor(() => expect(field()?.type).toBe('password'));
    expect(box.text).toContain('API-Schlüssel');
    await ctx.settings.of(FOESTATS_SETTING).set('none');
    expect(field()).toBeNull();
  });

  it.each([
    [200, 'gültig', 'good'],
    [401, 'ungültig', 'bad'],
    [403, 'ungültig', 'bad'],
    [429, 'Tageslimit erreicht', 'bad'],
    [503, 'nicht erreichbar', 'bad'],
  ])('checks a committed key once and shows the result of %i: %s', async (status, result, mark) => {
    const { box, checks, enter, fetch, global } = await keySetup(status);
    // the check waits until released, so the hourglass can be seen
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const answer = fetch.getMockImplementation();
    fetch.mockImplementation(async (url, init) => {
      if (url.includes('/api/worlds/')) await gate;
      if (!answer) throw new Error('no answer');
      return answer(url, init);
    });
    enter('fdb_other');
    const checking = () => box.root.querySelector<HTMLElement>('label .key-status[data-status="checking"]');
    await vi.waitFor(() => expect(checking()?.getAttribute('aria-label')).toBe('wird geprüft …'));
    expect(checking()?.querySelector('svg')).not.toBeNull();
    expect(checking()?.textContent?.trim()).toBe('');
    release();
    // a mark in the field's line, the words in its tooltip
    const shown = () => box.root.querySelector<HTMLElement>('label .key-status[data-status]');
    await vi.waitFor(() => expect(shown()?.getAttribute('aria-label')).toBe(result));
    expect(shown()?.classList.contains(mark)).toBe(true);
    expect(shown()?.querySelector('svg')).not.toBeNull();
    expect(shown()?.textContent?.trim()).toBe('');
    expect(box.root.querySelector('[data-status="checking"]')).toBeNull();
    expect(checks()).toHaveLength(1);
    expect(checks()[0]?.[0]).toBe('https://api.forge-db.com/api/worlds/de');
    expect(checks()[0]?.[1].headers).toMatchObject({ authorization: 'Bearer fdb_other' });
    expect(await global.get(FOESTATS_API_KEY)).toBe('fdb_other');
  });

  it('checks nothing for an emptied field and asks without a key nowhere', async () => {
    const { ctx, checks, enter, fetch, visit } = await keySetup(200);
    enter('');
    visit(42);
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(42))?.loading).toBe(false));
    expect(checks()).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
    expect(ctx.foestats.get(playerId(42))?.problem).toBe('noKey');
  });

  it('views the shown players again once a key is entered', async () => {
    const { ctx, enter, fetch, visit } = await keySetup(200);
    enter('');
    visit(42);
    await vi.waitFor(() => expect(ctx.foestats.get(playerId(42))?.problem).toBe('noKey'));
    enter('fdb_test');
    await vi.waitFor(() => expect(fetch.mock.calls.some(([url]) => url.endsWith('/players/de/de20/42'))).toBe(true));
  });
});
