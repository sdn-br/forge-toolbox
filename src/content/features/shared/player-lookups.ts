// What the features that show other players look up about them (name, pages at foestats or ScoreDB, guild, relations, star and eye, the PvP marks),
// and the actions on a player: star, eye and the PvP marks.
import { sourceGuildUrl, sourcePlayerUrl } from '../../../shared/activity-source';
import type { PlayerId } from '../../../shared/ids';
import type { Relations } from '../../../shared/model';
import type { FeatureContext } from '../../core/feature';
import type { OwnerLookups } from '../../ui/owner-line';
import { playerOpener } from './cockpit';
import { linkSite } from './settings';

export interface PlayerLookups extends OwnerLookups {
  /** the player's name; undefined for a player the store does not know */
  playerName(id: PlayerId): string | undefined;
  /** undefined for a player the player store does not know */
  relations(id: PlayerId): Relations | undefined;
  /** whether the session player's friend invitation to the player is still open; false for an unknown player */
  friendInvited(id: PlayerId): boolean;
}

/** the lookups of the PvP features, with the two PvP marks the great building features do not use */
export interface PvpPlayerLookups extends PlayerLookups {
  /** whether the player is good to plunder; undefined for a player the store does not know */
  plunderWorthy(id: PlayerId): boolean | undefined;
  /** whether the player is not to be attacked; undefined for a player the store does not know */
  noAttack(id: PlayerId): boolean | undefined;
  /** whether the player is not to be attacked in the arena; undefined for a player the store does not know */
  arenaNoAttack(id: PlayerId): boolean | undefined;
}

/** the lookups read the stores on each call, so one set serves every redraw */
export const playerLookups = (ctx: FeatureContext): PvpPlayerLookups => ({
  playerName: (id) => ctx.players.get(id)?.name,
  // names link to the site chosen in the setting "Abfrage", foestats when none is asked
  playerUrl: (id) => sourcePlayerUrl(linkSite(ctx.settings), ctx.world, id),
  // while the cockpit is on, a name opens the player there and the icon beside it the page above
  playerOpen: playerOpener(ctx),
  playerGuild: (id) => {
    const guild = ctx.players.get(id)?.guild;
    return guild && { name: guild.name, url: sourceGuildUrl(linkSite(ctx.settings), ctx.world, guild.id) };
  },
  relations: (id) => ctx.players.get(id)?.relations,
  friendInvited: (id) => ctx.players.get(id)?.friendInvited === true,
  playerMarked: (id) => ctx.players.flag(id, 'marked'),
  ownerIgnored: (id) => ctx.players.flag(id, 'ignored'),
  plunderWorthy: (id) => ctx.players.flag(id, 'plunderWorthy'),
  noAttack: (id) => ctx.players.flag(id, 'noAttack'),
  arenaNoAttack: (id) => ctx.players.flag(id, 'arenaNoAttack'),
});

/** what a row with a player does with their star and eye */
export interface PlayerRowActions {
  /** puts the star on a player or takes it away */
  markPlayer(player: PlayerId, marked: boolean): void;
  /** ignores a player or releases them */
  ignorePlayer(player: PlayerId, ignored: boolean): void;
}

/** the actions of the PvP features, with the two PvP marks */
export interface PvpRowActions extends PlayerRowActions {
  /** marks a player as good to plunder or takes it away */
  plunderPlayer(player: PlayerId, plunderWorthy: boolean): void;
  /** marks a player as not to attack or takes it away */
  noAttackPlayer(player: PlayerId, noAttack: boolean): void;
  /** marks a player as not to attack in the arena or takes it away */
  arenaNoAttackPlayer(player: PlayerId, arenaNoAttack: boolean): void;
}

export const playerRowActions = (ctx: FeatureContext): PvpRowActions => ({
  markPlayer: (player, marked) => ctx.players.setFlag(player, 'marked', marked),
  ignorePlayer: (player, ignored) => ctx.players.setFlag(player, 'ignored', ignored),
  plunderPlayer: (player, value) => ctx.players.setFlag(player, 'plunderWorthy', value),
  noAttackPlayer: (player, value) => ctx.players.setFlag(player, 'noAttack', value),
  arenaNoAttackPlayer: (player, value) => ctx.players.setFlag(player, 'arenaNoAttack', value),
});
