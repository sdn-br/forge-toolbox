// The player cockpit: the tab bar (search, one tab per player), the search table, and the head and sub tabs of a
// player tab.
import { html, type TemplateResult } from 'lit-html';
import { keyed } from 'lit-html/directives/keyed.js';
import { ref } from 'lit-html/directives/ref.js';
import type { PlayerId } from '../../../shared/ids';
import { t } from '../../core/texts';
import type { ReachFilter } from '../../domain/reach';
import type { FlagKind } from '../../stores/players';
import { type ActivityVm, activityLine } from '../../ui/activity';
import { toggleButton } from '../../ui/buttons';
import { type FightVm, fightView } from '../../ui/fight';
import { progressCell } from '../../ui/fp-bar';
import { headerIcons } from '../../ui/icons';
import { searchField } from '../../ui/inputs';
import { externalLink } from '../../ui/links';
import { externalIcon } from '../../ui/player-link';
import { relationIcons, relationToggles } from '../../ui/relations';
import { tabBar } from '../../ui/tabs';
import { windowedRows } from '../../ui/windowed-rows';
import { SEARCH } from './tabs';
import {
  type GbRowVm,
  type HeadVm,
  MARK_GROUPS,
  type SearchRowVm,
  type SearchVm,
  SUB_TABS,
  type SubTab,
  type TabVm,
  type WeekVm,
} from './view-model';

export interface PlayersActions {
  tab(key: PlayerId | typeof SEARCH): void;
  close(id: PlayerId): void;
  open(id: PlayerId, name: string): void;
  search(text: string): void;
  relation(filter: ReachFilter): void;
  scroll(rows: number): void;
  flag(id: PlayerId, kind: FlagKind, value: boolean): void;
  /** shows a sub tab of a player tab */
  sub(id: PlayerId, key: SubTab): void;
  /** "In PvP zeigen": the PvP box with the name in its name field */
  pvp(name: string): void;
  /** "Mögliche Investitionen", "Meine Investitionen": that tab of the investments, filtered to the name */
  investments(tab: 'mine' | 'possible', name: string): void;
}

/** the button of each mark: its class for the shared look, its icons off and on */
const MARK_LOOK: Record<FlagKind, { cls: string; off: TemplateResult; on: TemplateResult }> = {
  marked: { cls: 'star', off: headerIcons.star, on: headerIcons.starFilled },
  ignored: { cls: 'ignore', off: headerIcons.eyeClosed, on: headerIcons.eyeClosed },
  plunderWorthy: { cls: 'plunder', off: headerIcons.plunderStar, on: headerIcons.plunderStarFilled },
  noAttack: { cls: 'no-attack', off: headerIcons.noAttack, on: headerIcons.noAttackOn },
  arenaNoAttack: { cls: 'no-attack', off: headerIcons.noAttack, on: headerIcons.noAttackOn },
};

/** a player tab: the shortened name (full in the tooltip) and the close icon */
const tabButton = (tab: TabVm, actions: PlayersActions) => {
  if (tab.key === SEARCH)
    return html`<button class=${tab.active ? 'active' : ''} @click=${() => actions.tab(SEARCH)}>${tab.label}</button>`;
  const id = tab.key;
  const close = t('players.closeTab', { name: tab.label });
  return html`<button class=${tab.active ? 'player-tab active' : 'player-tab'} data-tip=${tab.label}
    @click=${() => actions.tab(id)}><span class="tab-label">${tab.label}</span><span class="tab-close" role="button"
    data-tip=${close} aria-label=${close} @click=${(e: Event) => {
      e.stopPropagation();
      actions.close(id);
    }}>${headerIcons.close}</span></button>`;
};

const playerTabBar = (tabs: TabVm[], actions: PlayersActions) =>
  html`<div class="tabs">${tabs.map((tab) => tabButton(tab, actions))}</div>`;

const searchRow = (r: SearchRowVm, actions: PlayersActions) => {
  const icons = relationIcons(r.relations, r.friendInvited);
  return html`<tr class=${r.ignored ? 'muted ignored' : ''} data-tip=${r.ignored ? t('players.ignored') : ''}>
    <td class="pl-name"><a href="#" @click=${(e: Event) => {
      e.preventDefault();
      actions.open(r.id, r.name);
    }}>${r.name}</a></td>
    <td class="pl-guild">${r.guild ?? ''}</td>
    <td class="pl-rel"><span class="rel-icons">${icons}</span></td>
    <td class="pl-note">${
      r.note ? html`<span class="page-mark" data-tip=${r.note} aria-label=${r.note}>${headerIcons.note}</span>` : ''
    }</td>
    <td class="pl-seen">${r.seen}</td>
  </tr>`;
};

const searchTable = (vm: SearchVm, actions: PlayersActions) =>
  windowedRows({
    cls: 'pl-win',
    table: html`<table class="pl-table">
      <thead><tr>
        <th class="pl-name">${t('players.col.name')}</th>
        <th class="pl-guild">${t('players.col.guild')}</th>
        <th class="pl-rel icon-head" data-tip=${t('players.col.relations')} aria-label=${t('players.col.relations')}>${headerIcons.person}</th>
        <th class="pl-note icon-head" data-tip=${t('players.col.note')} aria-label=${t('players.col.note')}>${headerIcons.note}</th>
        <th class="pl-seen">${t('players.col.seen')}</th>
      </tr></thead>
      <tbody>${vm.rows.map((r) => searchRow(r, actions))}</tbody>
    </table>`,
    window: vm.window,
    scroll: actions.scroll,
  });

/** the tab "Suche": the field and the relation toggles stay in one outer template, so typing keeps the focus */
const searchTab = (vm: SearchVm, actions: PlayersActions) => html`<div class="pl-search"><p class="pl-filter">
    ${searchField(vm.text, t('players.search'), actions.search)}
    ${relationToggles('pl-relation-filter', vm.relation, (key) => t(`players.filter.${key}`), actions.relation)}
    <span class="pl-count muted">${vm.empty ? '' : t('players.count', { count: vm.count })}</span>
  </p>
  ${vm.empty ? html`<p class="muted">${t(`players.${vm.empty}`)}</p>` : searchTable(vm, actions)}</div>`;

const markButton = (head: HeadVm, kind: FlagKind, on: boolean, actions: PlayersActions) => {
  const look = MARK_LOOK[kind];
  return toggleButton(look.cls, on, t(`players.mark.${kind}.${on ? 'remove' : 'add'}`), on ? look.on : look.off, () =>
    actions.flag(head.id, kind, !on),
  );
};

/** the fixed head of a player tab (decision 9 as amended by 23) */
const head = (vm: HeadVm, actions: PlayersActions) => {
  const marks = vm.marks;
  const icons = relationIcons(vm.relations, vm.friendInvited);
  return html`<div class="pl-head">
    <p class="pl-head-name"><b>${vm.name}</b>${externalIcon(vm.url)}${
      marks
        ? html`<span class="pl-marks">${MARK_GROUPS.map(
            (group) =>
              html`<span class="pl-mark-group">${group.map((kind) => markButton(vm, kind, marks[kind], actions))}</span>`,
          )}</span>`
        : ''
    }</p>
    <p class="pl-head-line muted">${vm.guild ? externalLink(vm.guild.name, vm.guild.url) : html`<span>${t('players.noGuild')}</span>`}${
      vm.era ? html`<span>${vm.era}</span>` : ''
    }${icons.length > 0 ? html`<span class="rel-icons">${icons}</span>` : ''}${
      vm.score || vm.rank ? html`<span>${[vm.score, vm.rank].filter(Boolean).join(' · ')}</span>` : ''
    }</p>
  </div>`;
};

/** what a sub tab shows, built by the feature */
export type SubContent =
  | {
      sub: 'overview';
      activity?: ActivityVm;
      /** undefined while it is read */
      week?: WeekVm;
      note: TemplateResult;
    }
  | { sub: 'fight'; fight: FightVm; name: string }
  | { sub: 'gbs'; rows: GbRowVm[]; name: string };

/** the sub tab with its tab bar; the content area takes the height measured on the sub tab before (`height`) */
export interface SubVm {
  content: SubContent;
  /** the height of the sub tab shown before, in px; missing until a switch measured one */
  height?: number;
  /** gets the content area on every render, to measure it at the next switch */
  measure(area: Element | undefined): void;
}

const subLabel = (key: SubTab) => t(`players.sub.${key}`);

/** a link in the box that does something instead of leaving the page */
const actionLink = (label: string, action: () => void) =>
  html`<a href="#" class="pl-action" @click=${(e: Event) => {
    e.preventDefault();
    action();
  }}>${label}</a>`;

const overview = (c: Extract<SubContent, { sub: 'overview' }>) => html`
  ${c.activity ? html`<p class="pl-activity">${activityLine(c.activity)}</p>` : ''}
  <h2>${t('players.week.title')}</h2>
  ${
    c.week
      ? html`<div class="pl-week">
          <span>${t('players.week.mine')}</span><span class="good">${c.week.mine[0]}</span><span class="bad">${c.week.mine[1]}</span>
          <span>${t('players.week.his')}</span><span class="good">${c.week.his[0]}</span><span class="bad">${c.week.his[1]}</span>
          <span>${t('players.week.plunders')}</span><span>${c.week.plunders}</span><span></span>
        </div>`
      : html`<p class="muted">${t('players.week.loading')}</p>`
  }
  ${c.note}`;

const gbColumns = () => html`<thead><tr>
  <th>${t('gb.col.name')}</th><th class="num">${t('gb.col.level')}</th><th class="num">${t('gb.col.progress')}</th>
  <th>${t('players.gbs.place')}</th><th class="num">${t('investments.col.seen')}</th></tr></thead>`;

const gbs = (c: Extract<SubContent, { sub: 'gbs' }>, actions: PlayersActions) =>
  html`${
    c.rows.length === 0
      ? html`<p class="muted">${t('sabotage.nothingToShow')}</p>`
      : html`<table class="pl-gbs">${gbColumns()}<tbody>${c.rows.map(
          (r) => html`<tr><td class="pl-gb-name">${r.name}</td><td class="num">${r.level}</td>${progressCell(r)}
          <td>${r.place}</td><td class="num">${r.seen}</td></tr>`,
        )}</tbody></table>`
  }<p class="pl-links">${actionLink(t('players.gbs.possible'), () => actions.investments('possible', c.name))}${actionLink(
    t('players.gbs.mine'),
    () => actions.investments('mine', c.name),
  )}</p>`;

const subContent = (c: SubContent, actions: PlayersActions) =>
  c.sub === 'overview'
    ? overview(c)
    : c.sub === 'fight'
      ? html`${fightView(c.fight)}<p class="pl-links">${actionLink(t('players.showInPvp'), () => actions.pvp(c.name))}</p>`
      : gbs(c, actions);

const sub = (vm: SubVm, id: PlayerId, actions: PlayersActions) => html`
  ${tabBar(SUB_TABS, vm.content.sub, subLabel, (key) => actions.sub(id, key), undefined, 'pl-sub-tabs')}
  ${keyed(
    `${id}-${vm.content.sub}`,
    html`<div class="pl-sub" style=${vm.height ? `height:${vm.height}px` : ''} ${ref(vm.measure)}>${subContent(
      vm.content,
      actions,
    )}</div>`,
  )}`;

export function playersView(
  tabs: TabVm[],
  content: { kind: 'search'; vm: SearchVm } | { kind: 'player'; vm: HeadVm; sub: SubVm },
  actions: PlayersActions,
): TemplateResult {
  return html`${playerTabBar(tabs, actions)}${
    content.kind === 'search'
      ? searchTab(content.vm, actions)
      : html`${head(content.vm, actions)}${sub(content.sub, content.vm.id, actions)}`
  }`;
}
