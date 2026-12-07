// The tabs of the player cockpit: the fixed tab "Suche" and one tab per opened player (Nutzer, 2026-12-06, decisions
// 3, 10, 22, 24, 25). At most five player tabs; opening a sixth closes the one viewed least recently. A new tab goes
// to the right. Only the open tabs are remembered, per world, as a view choice; what a tab shows comes from the stores.
import { type PlayerId, playerId } from '../../../shared/ids';

export const MAX_PLAYER_TABS = 5;

/** the key of the fixed tab */
export const SEARCH = 'search';

export interface PlayerTab {
  id: PlayerId;
  /** the name the opening box gave; stands in while the player store knows no name, empty after a reload */
  name: string;
  /** when the tab was last viewed, as a count: larger is later */
  viewed: number;
}

export interface CockpitTabs {
  /** the player tabs, left to right */
  open: PlayerTab[];
  active: PlayerId | typeof SEARCH;
  /** the count of the last view */
  clock: number;
}

export const NO_TABS: CockpitTabs = { open: [], active: SEARCH, clock: 0 };

/** shows a tab; viewing a player tab counts as its last view */
export function showTab(tabs: CockpitTabs, key: PlayerId | typeof SEARCH): CockpitTabs {
  if (key === SEARCH) return { ...tabs, active: SEARCH };
  if (!tabs.open.some((tab) => tab.id === key)) return tabs;
  const clock = tabs.clock + 1;
  return {
    open: tabs.open.map((tab) => (tab.id === key ? { ...tab, viewed: clock } : tab)),
    active: key,
    clock,
  };
}

/**
 * Opens a player: shows their tab when it is open, else appends one on the right and shows it. With all five open, the
 * one viewed least recently closes first. A known name replaces the one the tab holds.
 */
export function openPlayer(tabs: CockpitTabs, id: PlayerId, name: string): CockpitTabs {
  let open = tabs.open.map((tab) => (tab.id === id && name ? { ...tab, name } : tab));
  if (!open.some((tab) => tab.id === id)) {
    if (open.length >= MAX_PLAYER_TABS) {
      const oldest = open.reduce((a, b) => (b.viewed < a.viewed ? b : a));
      open = open.filter((tab) => tab !== oldest);
    }
    open = [...open, { id, name, viewed: 0 }];
  }
  return showTab({ ...tabs, open }, id);
}

/** closes a player tab; when it was shown, the rightmost tab left shows, else the search */
export function closeTab(tabs: CockpitTabs, id: PlayerId): CockpitTabs {
  const open = tabs.open.filter((tab) => tab.id !== id);
  if (tabs.active !== id) return { ...tabs, open };
  const next = open.at(-1);
  return next ? showTab({ ...tabs, open }, next.id) : { ...tabs, open, active: SEARCH };
}

/** the view choice: the open tabs with their last view, and the tab shown */
export const saveTabs = (tabs: CockpitTabs): string =>
  JSON.stringify({ open: tabs.open.map(({ id, viewed }) => ({ id, viewed })), active: tabs.active });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The remembered tabs, each player the store does not know dropped without a word (decision 24); a tab shown that was
 * dropped leaves the search shown. Anything unreadable reads as no tabs.
 */
export function restoreTabs(saved: string | undefined, known: (id: PlayerId) => boolean): CockpitTabs {
  let parsed: unknown;
  try {
    parsed = JSON.parse(saved ?? 'null');
  } catch {
    return NO_TABS;
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.open)) return NO_TABS;
  const open: PlayerTab[] = [];
  for (const entry of parsed.open) {
    if (!isRecord(entry) || typeof entry.id !== 'number' || !Number.isInteger(entry.id)) continue;
    const id = playerId(entry.id);
    if (!known(id) || open.some((tab) => tab.id === id)) continue;
    open.push({ id, name: '', viewed: typeof entry.viewed === 'number' ? entry.viewed : 0 });
  }
  const kept = open.slice(-MAX_PLAYER_TABS);
  const active = kept.find((tab) => tab.id === parsed.active)?.id ?? SEARCH;
  return { open: kept, active, clock: Math.max(0, ...kept.map((tab) => tab.viewed)) };
}
