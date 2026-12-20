import { describe, expect, it } from 'vitest';
import {
  type CockpitTabs,
  closeTab,
  MAX_PLAYER_TABS,
  NO_TABS,
  openPlayer,
  restoreTabs,
  SEARCH,
  saveTabs,
  showTab,
} from '../src/content/features/players/tabs';
import { type PlayerId, playerId } from '../src/shared/ids';

const p = playerId;
const ids = (tabs: CockpitTabs) => tabs.open.map((tab) => tab.id);
const openAll = (...list: number[]) => list.reduce((tabs, id) => openPlayer(tabs, p(id), `P${id}`), NO_TABS);

describe('player cockpit tabs', () => {
  it('starts on the search and appends a new player tab on the right, showing it', () => {
    expect(NO_TABS.active).toBe(SEARCH);
    const tabs = openAll(1, 2, 3);
    expect(ids(tabs)).toEqual([1, 2, 3]);
    expect(tabs.active).toBe(3);
  });

  it('switches to the open tab of a player instead of opening a second one', () => {
    const tabs = openPlayer(openAll(1, 2, 3), p(1), 'P1');
    expect(ids(tabs)).toEqual([1, 2, 3]);
    expect(tabs.active).toBe(1);
  });

  it(`keeps at most ${MAX_PLAYER_TABS} player tabs and closes the one viewed least recently for a sixth`, () => {
    // 1 was opened first, but viewed again after 2: 2 is the one viewed least recently
    let tabs = openAll(1, 2, 3, 4, 5);
    tabs = showTab(tabs, p(1));
    tabs = showTab(tabs, SEARCH);
    tabs = openPlayer(tabs, p(6), 'P6');
    expect(ids(tabs)).toEqual([1, 3, 4, 5, 6]);
    expect(tabs.active).toBe(6);
    tabs = openPlayer(tabs, p(7), 'P7');
    expect(ids(tabs)).toEqual([1, 4, 5, 6, 7]);
  });

  it('showing the search is no view of a player tab', () => {
    let tabs = openAll(1, 2, 3, 4, 5);
    tabs = showTab(tabs, SEARCH);
    tabs = openPlayer(tabs, p(6), 'P6');
    expect(ids(tabs)).toEqual([2, 3, 4, 5, 6]);
  });

  it('takes a known name for an open tab, keeps the one it holds for an empty one', () => {
    let tabs = openPlayer(NO_TABS, p(1), 'Alt');
    tabs = openPlayer(tabs, p(1), 'Neu');
    expect(tabs.open[0]?.name).toBe('Neu');
    tabs = openPlayer(tabs, p(1), '');
    expect(tabs.open[0]?.name).toBe('Neu');
  });

  it('closing the shown tab shows the rightmost one left, the last one the search', () => {
    let tabs = showTab(openAll(1, 2, 3), p(2));
    tabs = closeTab(tabs, p(2));
    expect(ids(tabs)).toEqual([1, 3]);
    expect(tabs.active).toBe(3);
    tabs = closeTab(tabs, p(1));
    expect(tabs.active).toBe(3);
    tabs = closeTab(tabs, p(3));
    expect(tabs).toMatchObject({ open: [], active: SEARCH });
  });

  it('restores the remembered tabs with their order of views and the tab shown', () => {
    const tabs = showTab(openAll(1, 2, 3), p(2));
    const restored = restoreTabs(saveTabs(tabs), () => true);
    expect(ids(restored)).toEqual([1, 2, 3]);
    expect(restored.active).toBe(2);
    // the order of views goes on: 1 is the one viewed least recently
    const next = openPlayer(openPlayer(openPlayer(restored, p(4), ''), p(5), ''), p(6), '');
    expect(ids(next)).toEqual([2, 3, 4, 5, 6]);
  });

  it('drops a remembered player the store does not know without a word, and shows the search for a dropped one', () => {
    const saved = saveTabs(showTab(openAll(1, 2, 3), p(2)));
    const known = new Set<PlayerId>([p(1), p(3)]);
    const restored = restoreTabs(saved, (id) => known.has(id));
    expect(ids(restored)).toEqual([1, 3]);
    expect(restored.active).toBe(SEARCH);
  });

  it('reads anything unreadable as no tabs and skips broken entries', () => {
    expect(restoreTabs(undefined, () => true)).toEqual(NO_TABS);
    expect(restoreTabs('{', () => true)).toEqual(NO_TABS);
    expect(restoreTabs('[1,2]', () => true)).toEqual(NO_TABS);
    const restored = restoreTabs(
      JSON.stringify({ open: [{ id: 'x' }, { id: 4, viewed: 2 }, { id: 4 }, null], active: 4 }),
      () => true,
    );
    expect(restored).toEqual({ open: [{ id: 4, name: '', viewed: 2 }], active: 4, clock: 2 });
  });
});
