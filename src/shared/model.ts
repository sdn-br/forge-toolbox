// Domain types that cross the content script / service worker boundary, or the layers of the content script.
import type { RankingRow } from '../content/model/great-building';
import type { DataSource } from './activity-source';
import type { BuildingDefId, EraId, GuildId, PlayerId, WorldId } from './ids';

/** The own player of the game page, as the startup data name it. */
export interface Session {
  world: WorldId;
  playerId: PlayerId;
  name: string;
  era: EraId;
  guild?: GuildRef;
}

/** A city the game can show: the own one, or the city of this visited player. */
export type CityKey = 'own' | PlayerId;

export interface GuildRef {
  id: GuildId;
  name: string;
  flag?: string;
}

export interface Relations {
  neighbor: boolean;
  guildMember: boolean;
  friend: boolean;
}

/** `legacy`: taken over from the old toolbox; `list`: known only from a great building list (id, name, avatar) */
export type PlayerSource =
  | 'socialList'
  | 'visit'
  | 'update'
  | 'ranking'
  | 'gbg'
  | 'event'
  | 'friend'
  | 'legacy'
  | 'list';

/** what the session player may put on a player or a great building: a star, or an ignore */
export type MarkKind = 'marked' | 'ignored';

/** the mark that setting a mark clears, the two exclude each other */
export const OTHER_MARK: Record<MarkKind, MarkKind> = { marked: 'ignored', ignored: 'marked' };

/** what the session player may put on a player for PvP, separate from the great building marks: good to plunder, or not to attack */
export type PvpMarkKind = 'plunderWorthy' | 'noAttack';

/** what the session player may put on a player for the PvP arena, separate from the neighbourhood marks: not to attack */
export type ArenaMarkKind = 'arenaNoAttack';

/** When the session player may attack or plunder this player again, as the game last reported it. */
export interface AttackTimer {
  /** a won battle that is not plundered yet (the game's `canSabotage`) */
  canPlunder: boolean;
  /** until then the player cannot be attacked again; also the end of the plunder window (`next_interaction_in`) */
  nextInteractionAt?: number;
}

/**
 * A player as the game last reported them. The fields a great building list does not carry are missing until a source
 * that carries the whole player reported them.
 */
export interface Player {
  world: WorldId;
  id: PlayerId;
  name: string;
  avatar?: string;
  cityName?: string;
  era?: EraId;
  score?: number;
  rank?: number;
  /**
   * when the game last told `score`: a social list, a visit, the player ranking. Missing on rows stored before
   * 2026-11-14 and on players no such source named yet
   */
  scoreAt?: number;
  active?: boolean;
  guild?: GuildRef;
  relations: Relations;
  /**
   * the session player sent a friend invitation the player has not accepted yet. Display only, never a relation: the
   * player is no friend, stays attackable and counts for no reach. The social list sets and clears it.
   */
  friendInvited?: boolean;
  /** the session player put a star on the player; only the player removes it, never a change of relations */
  marked?: boolean;
  /** the session player ignores the player: their rows are hidden and do not count; removed only by hand, like `marked` */
  ignored?: boolean;
  /**
   * when the session player last set or removed the star or the ignore; the import uses it to pick the newer marks,
   * a row without it counts as oldest
   */
  marksAt?: number;
  /** the session player finds the player good to plunder; separate from `marked`, excludes `noAttack` */
  plunderWorthy?: boolean;
  /** the session player does not want to attack the player (the defense is too strong); excludes `plunderWorthy` */
  noAttack?: boolean;
  /** like `marksAt`, for the two PvP marks only; the import picks them independently of the great building marks */
  pvpMarksAt?: number;
  /**
   * the session player does not want to attack the player in the PvP arena, where the player defends with another army
   * than in the neighbourhood; independent of `noAttack` and `plunderWorthy`, excludes nothing
   */
  arenaNoAttack?: boolean;
  /** like `pvpMarksAt`, for the arena mark only; the import picks it independently of all other marks */
  arenaMarksAt?: number;
  /** missing until a source that carries the timers reported the player */
  attack?: AttackTimer;
  firstSeenAt: number;
  seenAt: number;
  source: PlayerSource;
}

export type BattleResult = 'won' | 'lost' | 'surrendered';

export interface BattleUnit {
  unitTypeId: string;
  startHp: number;
  endHp: number;
}

export interface BattleSide {
  /** raw bonus sums by game type, from the first unit of the side; measured values are derived from these */
  bonuses: Record<string, number>;
  units: BattleUnit[];
}

/** A PvP battle the session player fought as the attacker. */
export interface FoughtBattle {
  world: WorldId;
  battleId: number;
  at: number;
  opponent: PlayerId;
  result: BattleResult;
  auto: boolean;
  rounds: number;
  era: EraId;
  attacker: BattleSide;
  defender: BattleSide;
  /** the `at` of the plunder this won battle allowed; the plunder's key is `[world, opponent, plunderAt]` */
  plunderAt?: number;
}

/**
 * A won battle a plunder proves when no fought battle is stored for it (old data, a battle before the recording
 * started). It took place by the time of the plunder at the latest, so `at` is the plunder's time; units and values
 * are unknown. The battle id is the negative time, like the battles of the old toolbox.
 */
export interface InferredBattle {
  world: WorldId;
  battleId: number;
  at: number;
  opponent: PlayerId;
  result: 'won';
  inferred: true;
  plunderAt: number;
}

/** A PvP battle of the session player as the attacker, fought or inferred from a plunder. */
export type Battle = FoughtBattle | InferredBattle;

export const isFought = (battle: Battle): battle is FoughtBattle => !('inferred' in battle);

/** a battle as the battle list returns it, with its plunder when it has one */
export type BattleWithPlunder = Battle & { plunder?: Plunder };

/** whose rows a read of per-player rows covers */
export interface OpponentScope {
  /** only rows of these players; missing means all */
  opponents?: PlayerId[];
  /** only read while `opponents` is missing: every row but those of these players */
  exceptOpponents?: PlayerId[];
}

/** which battles a battle list or its summary covers */
export interface BattleFilter extends OpponentScope {
  /** only battles with a plunder (`with`) or only those without one (`without`); missing means both */
  plunder?: 'with' | 'without';
}

/** what the battle list counts over all its pages */
export interface BattleSummary {
  battles: number;
  /** inferred battles count as won */
  won: number;
  /** successful plunders */
  plunders: number;
  repelled: number;
  /** Forge points of the successful plunders */
  fp: number;
}

export type PlunderOutcome = 'plundered' | 'repelled';

/** A plunder of the session player in another city, successful or repelled. */
export interface Plunder {
  world: WorldId;
  at: number;
  opponent: PlayerId;
  outcome: PlunderOutcome;
  /** the building in the opponent's city; the game names none for a repelled plunder */
  entityId?: number;
  def?: BuildingDefId;
  /** loot as the game reports it, Double Loot already included; empty when repelled */
  resources: Record<string, number>;
  doubleLoot: boolean;
}

export interface PlunderTotals {
  /** successful plunders */
  count: number;
  repelled: number;
  /** Forge points over all counted successful plunders */
  fp: number;
}

export type IncomingKind = 'battle' | 'plunder';

/** An attack of another player on the session player's city: a battle against its defense or a plunder. */
export interface IncomingAttack {
  world: WorldId;
  kind: IncomingKind;
  /** the game's battle id of a battle, the event id of a plunder */
  key: number;
  at: number;
  attacker: PlayerId;
  /** battle only: whether the own defense held */
  defense?: 'held' | 'broken';
  /** plunder only: the plundered own building */
  def?: BuildingDefId;
}

/** A city shield of another player: until `expiresAt` the city cannot be attacked. */
export interface CityShield {
  world: WorldId;
  player: PlayerId;
  expiresAt: number;
}

export interface IncomingTotals {
  /** battles against the own defense, held ones included */
  battles: number;
  held: number;
  plunders: number;
}

export type ArenaDifficulty = 'easy' | 'medium' | 'hard';

/**
 * A battle of the session player as the attacker in the PvP arena. Kept apart from the neighbourhood battles: it allows
 * no plunder, and its opponent is drawn by the arena, not chosen.
 */
export interface ArenaBattle extends Omit<FoughtBattle, 'plunderAt'> {
  /** the arena points the battle won (positive) or lost (negative) */
  points?: number;
  difficulty?: ArenaDifficulty;
  /** the game's id of the opponent slot the battle was fought against (`opponentSerial`) */
  opponentId?: number;
}

export type ArenaLogKind = 'attack' | 'defense';

/** A line of the arena log the game keeps: an own attack or a defense against another player, with its points. */
export interface ArenaLogEntry {
  world: WorldId;
  at: number;
  opponent: PlayerId;
  kind: ArenaLogKind;
  /** signed: what the line won or lost */
  points: number;
}

/** which lines an arena log list or its summary covers */
export interface ArenaLogFilter extends OpponentScope {
  /** missing means both */
  kind?: ArenaLogKind;
}

/** what the arena log counts over the lines of a filter */
export interface ArenaLogSummary {
  attacks: number;
  /** attacks with points above 0 */
  won: number;
  /** attacks with no points or fewer */
  lost: number;
  defenses: number;
  /** the sum of the points of all lines */
  points: number;
}

/** The arena points of the session player at a time; stored only when they changed. */
export interface ArenaPoints {
  world: WorldId;
  at: number;
  points: number;
}

/** One of the opponents the arena offers right now. */
export interface ArenaOpponent {
  /** the game's id of the slot, changes with every new draw */
  opponentId: number;
  player: PlayerId;
  /** the points a win brings */
  rewardPoints: number;
  difficulty: ArenaDifficulty;
  era: EraId;
  attackBoost: number;
  defenseBoost: number;
}

/** A tab of the notes; the player group is not stored, it always exists. */
export interface NoteGroup {
  world: WorldId;
  id: string;
  name: string;
  sort: number;
}

/** A page of the notes. A player page belongs to the player group, one per player. */
export interface NotePage {
  world: WorldId;
  id: string;
  group: string;
  /** a player page keeps the last known name here, shown only when the player store does not know the player */
  title: string;
  /** Markdown source */
  text: string;
  sort: number;
  updatedAt: number;
  player?: PlayerId;
}

/** The session player's place in a great building of another player. */
export interface OwnContribution {
  rank: number;
  /** own deposit */
  forgePoints: number;
  /** net reward of the place, before the own Arc bonus */
  reward: number;
  /** when it was seen */
  at: number;
}

/**
 * The last known state of a great building of another player, kept for the snipe helper. Written when the session
 * player opens or updates the construction of that building, and from great building lists.
 */
export interface KnownGreatBuilding {
  world: WorldId;
  owner: PlayerId;
  /** the building in the owner's city */
  entityId: number;
  def: BuildingDefId;
  /** from the newer source, the building or a list */
  level: number;
  invested: number;
  required: number;
  /** only from an opened building; a list brings neither */
  maxLevel?: number;
  connected?: boolean;
  /** only from an opened building; missing after a list brought a new level */
  rankings?: RankingRow[];
  /** the level of the building the rankings belong to */
  rankingsLevel?: number;
  /** when the rankings came */
  rankingsAt?: number;
  /**
   * sum of the deposits in the stored rankings when the building was opened, owner included; tells whether the rankings
   * still match the progress (current or stale)
   */
  rankingsInvested?: number;
  /** the session player invested here (own row in the rankings, or the town hall list); such a row is never pruned */
  ownContribution?: boolean;
  /**
   * the session player's place in the current level: from the town hall list or the own row of the rankings of an
   * opened building; gone when a building is seen without the own row or on another level
   */
  contribution?: OwnContribution;
  /** the session player marked the building with a star; such a row is never pruned, and only the player removes it */
  marked?: boolean;
  /** the session player ignores the building; kept and never pruned exactly like `marked` */
  ignored?: boolean;
  /**
   * when the session player last set or removed the star or the ignore; the import uses it to pick the newer marks,
   * a row without it counts as oldest
   */
  marksAt?: number;
  /**
   * start point of the growth in the investments: the progress (`invested`) when the building was last seen open, or
   * from the town hall list for a building never opened, which has no rankings; equals `rankingsInvested` only when both
   * come from an opening whose rankings cover exactly `invested`
   */
  growthBase?: number;
  /**
   * Forge points paid in between the last two sightings of the same level that differed (a list or the open building);
   * stays through sightings that show no change; missing when the level is new or the progress fell
   */
  growth?: number;
  /** `seenAt` of the sighting before the growth, and `growthAt` of the sighting that showed it; missing on entries stored before the span existed */
  growthFrom?: number;
  growthAt?: number;
  /**
   * the prestige tier of the building (game update 2026-11-05: gold for some buildings from level 101); only the ranking
   * window brings it, every other write keeps it
   */
  tier?: GreatBuildingTier;
  /** last seen, in the building or in a list */
  seenAt: number;
}

/** `currentTier.value` of a row of the great building ranking */
export type GreatBuildingTier = 'copper' | 'gold';

/** One day of a player at foestats: the values of its daily snapshot. Past days never change. */
export interface FoestatsDay {
  world: WorldId;
  player: PlayerId;
  /** local day of the snapshot, `YYYY-MM-DD` */
  date: string;
  points?: number;
  battles?: number;
  /** foestats' own status of the player on a snapshot day; not indexed, older rows lack it */
  active?: boolean;
  /** the site whose answer last put the day; not indexed, rows stored before 2026-11-14 lack it */
  source?: DataSource;
}

/**
 * What a request to foestats or ScoreDB came to, as the service worker keeps it: the site did not answer, it does not
 * know the player (or its answer is too thin to tell a day), or the days it reports. `days` are what the site tells
 * (foestats: the snapshot day, ScoreDB: up to 30 days) and replace stored values of the same day; `before` is a day
 * worked out from changes (foestats: the day before the snapshot) and only fills a gap.
 */
/**
 * Why foestats could not be asked or did not deliver, by the key of the user (Nutzer, 2026-12-03): no key stored, the key
 * refused (401, 403), the daily limit reached (429). None of them is kept as an answer about the player.
 */
export type FoestatsProblem = 'noKey' | 'keyInvalid' | 'limit';

export type FoestatsOutcome =
  | 'unreachable'
  | 'unknown'
  | FoestatsProblem
  | { days: FoestatsDay[]; before?: FoestatsDay };

/** The last time foestats was asked about a player. */
export interface FoestatsFetch {
  world: WorldId;
  player: PlayerId;
  /** the foestats day it was asked for, see `foestatsDay` */
  day: string;
  at: number;
  /** foestats answered; false only in records of older versions, which kept a failed request per player */
  ok: boolean;
  /** the site does not know the player; older records lack it */
  unknown?: boolean;
  /** the site asked; older records lack it, they asked foestats */
  source?: DataSource;
}

/** The raw metadata file of one building definition as the service worker caches it; the content side translates it. */
export interface BuildingDefFileData {
  id: string;
  /** on the Inno CDN; it carries the file's hash, so a changed definition has a new URL */
  url: string;
  json: unknown;
}

/** A row of a great building list: the state of one building without its rankings. */
export interface GreatBuildingListRow {
  owner: PlayerId;
  entityId: number;
  def: BuildingDefId;
  level: number;
  invested: number;
  required: number;
  /** the session player's place, when the list names one: an own contribution */
  rank?: number;
  /** own deposit and net reward of that place; the town hall list (getContributions) brings them */
  forgePoints?: number;
  reward?: number;
  /** the prestige tier; only rows of the ranking window bring it */
  tier?: GreatBuildingTier;
}

/** what the views learn about foestats and the player: foestats is unreachable, or it does not know the player */
export interface FoestatsState {
  unreachable: boolean;
  unknown: boolean;
  /** why the site cannot deliver now; missing when nothing stands in the way */
  problem?: FoestatsProblem;
}

/** what the check of a newly entered foestats key came to */
export type FoestatsKeyCheck = 'valid' | 'invalid' | 'limit' | 'unreachable' | 'noKey';

/** One write of the notes: rows to put and keys to delete, applied together. */
export interface NoteChanges {
  groups: NoteGroup[];
  pages: NotePage[];
  deletedGroups: [WorldId, string][];
  deletedPages: [WorldId, string][];
}

/**
 * What an item does, as far as a feature reads it. The game names the kind by the payload class; kinds no feature
 * reads yet are `other` and keep only that class.
 */
export type ItemPayload =
  | { kind: 'forgePoints'; gain: number }
  | { kind: 'building'; def: BuildingDefId; level?: number }
  | { kind: 'boost'; boostType: string; value: number; duration?: number }
  /** a kind the toolbox does not read; `gameClass` is the payload class of the game, e.g. `SelfAidKitPayload` */
  | { kind: 'other'; gameClass: string };

export interface InventoryItem {
  /** the game's id of this stack in the inventory */
  id: number;
  name: string;
  inStock: number;
  /** picture of the item in the game's assets */
  asset?: string;
  payload: ItemPayload;
}
