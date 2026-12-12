// What the player cockpit shows: the rows of the tab "Suche" and the head of a player tab, from the stores.
import type { BuildingDefId, EraId, PlayerId, WorldId } from '../../../shared/ids';
import type { KnownGreatBuilding, Player, Relations } from '../../../shared/model';
import { compareText, formatAgeShort, formatNumber, formatWhen, t, textFilter } from '../../core/texts';
import { passesReach, type ReachFilter, reasonsOf } from '../../domain/reach';
import type { FlagKind } from '../../stores/players';
import { type ProgressVm, progressVm } from '../../ui/fp-bar';
import { plainText } from '../../ui/markdown';
import { type RowWindow, rowsIn, rowWindow } from '../../ui/windowed-rows';
import type { PvpWeek } from './pvp-week';
import { type CockpitTabs, SEARCH } from './tabs';

/** rows of the search the window shows; the box is not resizable, so a fixed count like the PvP box */
export const SEARCH_ROWS = 15;

/** what the viewer chose in the tab "Suche", kept while the page is open */
export interface SearchUi {
  /** a part of the name or of the guild name, any case */
  text: string;
  relation: ReachFilter;
  /** the first row of the window */
  top: number;
}

export interface SearchRowVm {
  id: PlayerId;
  name: string;
  guild?: string;
  relations: Relations;
  friendInvited: boolean;
  /** the note as plain text, empty without one */
  note: string;
  seen: string;
  /** drawn dimmed, but listed (decision 21) */
  ignored: boolean;
}

export interface SearchVm {
  text: string;
  relation: ReachFilter;
  rows: SearchRowVm[];
  window: RowWindow;
  /** players the filter lets through */
  count: number;
  empty?: 'none' | 'noMatch';
}

export interface SearchInput {
  ui: SearchUi;
  world: WorldId;
  players: Player[];
  /** the session player, who is not listed */
  me?: PlayerId;
  note: (id: PlayerId) => string | undefined;
  now: number;
}

/** the players of the world the filter lets through, by name: the text in the name or the guild, a relation switched on */
export function searchPlayers(input: Omit<SearchInput, 'now' | 'note'>): Player[] {
  const matches = textFilter(input.ui.text);
  return input.players
    .filter((p) => p.world === input.world && p.id !== input.me)
    .filter((p) => matches(p.name) || (p.guild !== undefined && matches(p.guild.name)))
    .filter((p) => passesReach(reasonsOf(p.relations, p.friendInvited), input.ui.relation))
    .sort((a, b) => compareText(a.name, b.name) || a.id - b.id);
}

export function searchViewModel(input: SearchInput): SearchVm {
  const found = searchPlayers(input);
  const window = rowWindow(input.ui.top, found.length, SEARCH_ROWS);
  const anyone = input.players.some((p) => p.world === input.world && p.id !== input.me);
  return {
    text: input.ui.text,
    relation: input.ui.relation,
    rows: rowsIn(found, window).map((p) => ({
      id: p.id,
      name: p.name,
      ...(p.guild && { guild: p.guild.name }),
      relations: p.relations,
      friendInvited: p.friendInvited === true,
      note: plainText(input.note(p.id) ?? ''),
      seen: formatWhen(p.seenAt, input.now),
      ignored: p.ignored === true,
    })),
    window,
    count: found.length,
    ...(found.length === 0 && { empty: anyone ? ('noMatch' as const) : ('none' as const) }),
  };
}

/** the five marks of a player, in their three groups */
export const MARK_GROUPS: FlagKind[][] = [['marked', 'ignored'], ['plunderWorthy', 'noAttack'], ['arenaNoAttack']];

export interface HeadVm {
  id: PlayerId;
  name: string;
  /** the player's page at foestats or ScoreDB */
  url: string;
  guild?: { name: string; url: string };
  era?: string;
  /** missing for a player the store does not know */
  relations?: Relations;
  friendInvited: boolean;
  score?: string;
  rank?: string;
  /** the marks, each on or off; missing for a player the store does not know, who cannot be marked */
  marks?: Record<FlagKind, boolean>;
}

export interface HeadInput {
  id: PlayerId;
  /** the name the opening box gave, for a player the store does not know by name */
  name: string;
  player?: Player;
  playerUrl: (id: PlayerId) => string;
  guildUrl: (player: Player) => string;
  eraName: (era: EraId) => string;
}

/** the head of a player tab: what is known, at least name and id from the box that opened it (decision 20) */
export function headViewModel(input: HeadInput): HeadVm {
  const p = input.player;
  return {
    id: input.id,
    name: p?.name || input.name || String(input.id),
    url: input.playerUrl(input.id),
    ...(p?.guild && { guild: { name: p.guild.name, url: input.guildUrl(p) } }),
    ...(p?.era && { era: input.eraName(p.era) }),
    ...(p && { relations: p.relations }),
    friendInvited: p?.friendInvited === true,
    ...(p?.score !== undefined && { score: t('players.score', { score: formatNumber(p.score) }) }),
    ...(p?.rank !== undefined && { rank: t('players.rank', { rank: formatNumber(p.rank) }) }),
    ...(p && {
      marks: Object.fromEntries(MARK_GROUPS.flat().map((kind) => [kind, p[kind] === true])) as Record<
        FlagKind,
        boolean
      >,
    }),
  };
}

export interface TabVm {
  key: PlayerId | typeof SEARCH;
  label: string;
  active: boolean;
}

/** the tab bar: the search first, then the player tabs left to right, each by the store's name or the one it holds */
export const tabsViewModel = (tabs: CockpitTabs, name: (id: PlayerId) => string | undefined): TabVm[] => [
  { key: SEARCH, label: t('players.tab.search'), active: tabs.active === SEARCH },
  ...tabs.open.map((tab) => ({
    key: tab.id,
    label: name(tab.id) || tab.name || String(tab.id),
    active: tabs.active === tab.id,
  })),
];

/** the sub tabs below the head of a player tab (decision 8); a new player tab starts on the overview (decision 13) */
export const SUB_TABS = ['overview', 'fight', 'gbs'] as const;
export type SubTab = (typeof SUB_TABS)[number];

export interface GbRowVm extends ProgressVm {
  name: string;
  level: number;
  /** "Platz 3" while the own place in this level is known, else empty */
  place: string;
  /** "vor 3 Std." since it was last seen */
  seen: string;
}

export interface GbsInput {
  buildings: KnownGreatBuilding[];
  name: (def: BuildingDefId) => string;
  now: number;
}

/** the known great buildings of the player, the highest level first, then by name (decision 17) */
export const gbsViewModel = ({ buildings, name, now }: GbsInput): GbRowVm[] =>
  buildings
    .map((b) => ({
      name: name(b.def),
      level: b.level,
      ...progressVm(b.invested, b.required),
      place: b.contribution ? t('players.gbs.rank', { rank: b.contribution.rank }) : '',
      seen: t('investments.ago', { duration: formatAgeShort(now - b.seenAt) }),
    }))
    .sort((a, b) => b.level - a.level || compareText(a.name, b.name));

/** the three lines of the short statistic, each with its two counts or the one count */
export interface WeekVm {
  mine: [string, string];
  his: [string, string];
  plunders: string;
}

export const weekViewModel = (w: PvpWeek): WeekVm => ({
  mine: [t('players.week.won', { count: w.won }), t('players.week.lost', { count: w.lost })],
  his: [t('players.week.repelled', { count: w.repelled }), t('players.week.broken', { count: w.broken })],
  plunders: formatNumber(w.plunders),
});
