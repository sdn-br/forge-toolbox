// The player cockpit as the other boxes see it: whether it is switched on, and how a player name opens it. A box never
// imports the cockpit feature; it opens the cockpit through the shell (`ctx.open('players', …)`).
import type { PlayerId } from '../../../shared/ids';
import type { FeatureContext } from '../../core/feature';
import { type Settings, toggleDef } from '../../core/settings';
import { LINK_SETTING } from './settings';

declare module '../../core/shell' {
  interface OpenableBoxes {
    /** a player name in any box opens the player in the cockpit; the name stands in while the store knows no player */
    players: [player: PlayerId, name: string];
  }
}

/** the settings group of the cockpit, with the icon of its menu entry */
export const COCKPIT_GROUP = 'players.title';

/**
 * The switch of the cockpit (Nutzer, 2026-12-06, decision 18): on, a player name opens the player in the box "Spieler"
 * and a small icon beside it opens the external page; off, the name is the external link as before and the box and its
 * menu entry are gone.
 */
export const COCKPIT_SETTING = toggleDef({
  key: 'players.cockpit',
  group: COCKPIT_GROUP,
  label: 'players.cockpitSetting',
  hint: 'players.cockpitHint',
  default: true,
});

/** whether the cockpit is on; off while the setting is not registered, as in tests without the feature */
export const cockpitOn = (settings: Settings): boolean =>
  settings.defs.includes(COCKPIT_SETTING) && settings.of(COCKPIT_SETTING).get();

/** what opens a player in the cockpit from a name, undefined while the cockpit is off; read anew on every call */
export type PlayerOpener = (id: PlayerId, name: string) => (() => void) | undefined;

export const playerOpener =
  (ctx: Pick<FeatureContext, 'settings' | 'open'>): PlayerOpener =>
  (id, name) =>
    cockpitOn(ctx.settings) ? () => ctx.open('players', id, name) : undefined;

/** calls `fn` when what a player name links to changes: the site of the links or the cockpit switch */
export const onPlayerLinksChange = (settings: Settings, fn: () => void): (() => void) =>
  settings.onChange((key) => {
    if (key === LINK_SETTING.key || key === COCKPIT_SETTING.key) fn();
  });
