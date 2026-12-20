// The player cockpit "Spieler": one box with all that is stored about a player (Nutzer, 2026-12-06). The fixed tab
// "Suche" lists every known player of the world, each opened player gets a tab with a fixed head. A player name in any
// box opens the player here (`ctx.open('players', …)`), a city visit opens nothing by itself.
import { sourceGuildUrl, sourcePlayerUrl } from '../../../shared/activity-source';
import type { PlayerId } from '../../../shared/ids';
import type { Feature } from '../../core/feature';
import { t } from '../../core/texts';
import { ALL_REACH } from '../../domain/reach';
import { icons } from '../../ui/icons';
import { clampTop } from '../../ui/windowed-rows';
import { COCKPIT_GROUP, COCKPIT_SETTING, onPlayerLinksChange } from '../shared/cockpit';
import { linkSite } from '../shared/settings';
import { playerTabs } from './player-tab';
import { playersCss } from './styles';
import { type CockpitTabs, closeTab, openPlayer, restoreTabs, SEARCH, saveTabs, showTab } from './tabs';
import { type PlayersActions, playersView } from './view';
import { headViewModel, SEARCH_ROWS, type SearchUi, searchPlayers, searchViewModel, tabsViewModel } from './view-model';

/** view choice: the open player tabs of this world (the profile's view choices are per world and player) */
export const TABS_PREF = 'players.tabs';
/** the menu entry and the settings group show it */
const ICON = icons.players;
const WIDTH = 400;

export const playersFeature: Feature = {
  id: 'players',
  setup(ctx) {
    ctx.settings.registerGroup(COCKPIT_GROUP, ICON);
    const enabled = ctx.settings.register(COCKPIT_SETTING);
    const known = (id: PlayerId) => {
      const p = ctx.players.get(id);
      return p !== undefined && p.world === ctx.world;
    };
    let tabs: CockpitTabs = restoreTabs(ctx.ui.pref(TABS_PREF), known);
    const search: SearchUi = { text: '', relation: ALL_REACH, top: 0 };

    const setTabs = (next: CockpitTabs) => {
      if (next.active !== tabs.active) subTabs.switched();
      for (const tab of tabs.open) if (!next.open.some((n) => n.id === tab.id)) subTabs.forget(tab.id);
      tabs = next;
      ctx.ui.savePref(TABS_PREF, saveTabs(tabs));
      box.update();
    };

    const playerName = (id: PlayerId) => (known(id) ? ctx.players.get(id)?.name : undefined);

    const render = () => {
      const bar = tabsViewModel(tabs, playerName);
      const active = tabs.active;
      if (active === SEARCH)
        return playersView(
          bar,
          {
            kind: 'search',
            vm: searchViewModel({
              ui: search,
              world: ctx.world,
              players: ctx.players.list(),
              me: ctx.session.current?.playerId,
              note: (id) => ctx.notes.playerPage(id)?.text,
              now: Date.now(),
            }),
          },
          actions,
        );
      const player = known(active) ? ctx.players.get(active) : undefined;
      const site = linkSite(ctx.settings);
      const head = headViewModel({
        id: active,
        name: tabs.open.find((tab) => tab.id === active)?.name ?? '',
        player,
        playerUrl: (id) => sourcePlayerUrl(site, ctx.world, id),
        guildUrl: (p) => (p.guild ? sourceGuildUrl(site, ctx.world, p.guild.id) : ''),
        eraName: (era) => ctx.catalog.eraName(era),
      });
      return playersView(bar, { kind: 'player', vm: head, sub: subTabs.render(active, head.name) }, actions);
    };

    const box = ctx.createBox({
      id: 'players',
      title: () => t('players.title'),
      // fixed width, the height follows the content up to the default cap (decision 19)
      width: WIDTH,
      css: playersCss,
      settings: COCKPIT_GROUP,
      render,
    });

    const actions: PlayersActions = {
      tab: (key) => setTabs(showTab(tabs, key)),
      close: (id) => setTabs(closeTab(tabs, id)),
      open: (id, name) => setTabs(openPlayer(tabs, id, name)),
      search: (text) => {
        Object.assign(search, { text, top: 0 });
        box.update();
      },
      relation: (relation) => {
        Object.assign(search, { relation, top: 0 });
        box.update();
      },
      scroll: (rows) => {
        const count = searchPlayers({
          ui: search,
          world: ctx.world,
          players: ctx.players.list(),
          me: ctx.session.current?.playerId,
        }).length;
        search.top = clampTop(search.top + rows, count, SEARCH_ROWS);
        box.update();
      },
      // the store keeps the pairs exclusive (star and ignore, plunder and no attack); its event redraws
      flag: (id, kind, value) => {
        ctx.players.setFlag(id, kind, value);
      },
      sub: (id, key) => subTabs.pick(id, key),
      pvp: (name) => ctx.open('pvp', name),
      investments: (tab, name) => ctx.open('investments', tab, name),
    };
    const subTabs = playerTabs(
      ctx,
      () => (tabs.active === SEARCH ? undefined : tabs.active),
      () => box.isOpen,
      () => box.update(),
    );

    // a name in any box: open the box if closed, show the player's tab or add one (decision 12)
    ctx.registerOpen('players', (id, name) => {
      if (!enabled.get()) return;
      // a closed box draws nothing on the update, it draws when it opens
      setTabs(openPlayer(tabs, id, name));
      if (!box.isOpen) box.open();
    });

    enabled.onChange(() => {
      if (!enabled.get()) box.close();
      ctx.menu.update();
    });
    // names, guilds, relations, marks and the time last seen come live from the player store, notes from theirs
    ctx.bus.on('player.updated', () => box.update());
    ctx.bus.on('note.changed', () => box.update());
    onPlayerLinksChange(ctx.settings, () => box.update());
    ctx.menu.add({
      id: 'players',
      icon: ICON,
      label: () => t('menu.players'),
      hidden: () => !enabled.get(),
      action: () => box.toggle(),
    });
  },
};
