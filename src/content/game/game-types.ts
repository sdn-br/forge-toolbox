// The parts of the game format the parsers read. Everything is optional: the game may change it any time.
export interface GameResources {
  resources?: Record<string, number> | unknown[];
}

export interface GameProduct {
  __class__?: string;
  product?: GameResources;
  goods?: { good_id?: string; value?: number }[];
  name?: string;
  amount?: number;
}

export interface GameProductionOption {
  products?: { playerResources?: GameResources; guildResources?: GameResources }[];
}

export interface GameState {
  __class__?: string;
  next_state_transition_at?: number;
  current_product?: GameProduct;
  productionOption?: GameProductionOption;
  is_motivated?: boolean;
  /** set in visited cities, where is_motivated is missing */
  socialInteractionId?: string;
  boosted?: boolean;
  invested_forge_points?: number;
  forge_points_for_level_up?: number;
}

export interface GameCityEntity {
  id?: number;
  player_id?: number;
  cityentity_id?: string;
  type?: string;
  x?: number;
  y?: number;
  connected?: number;
  level?: number;
  max_level?: number;
  state?: GameState;
  /** until 2026-11-05: the passive bonus alone */
  bonus?: GameGreatBuildingBonus;
  /** since 2026-11-05: every bonus, passive and production (`bonusCategory`) */
  bonuses?: GameGreatBuildingBonus[];
}

interface GameGreatBuildingBonus {
  type?: string;
  value?: number;
  amount?: number;
  targetedFeature?: string;
}

/** an unlocked piece of the city grid; the game leaves out coordinates that are 0 */
export interface GameCityMapArea {
  x?: number;
  y?: number;
  width?: number;
  length?: number;
}

export interface GameCityMap {
  gridId?: string;
  entities?: GameCityEntity[];
  /** assumed from the game format, not in a recording yet: the unlocked areas of the grid */
  unlocked_areas?: GameCityMapArea[];
  /** own city: blocks of the grid that cannot be unlocked (assumed) */
  blocked_areas?: { x?: number; y?: number }[];
  /** own city: one entry per expansion not obtained yet */
  tilesets?: GameTileset[];
}

/** An open expansion. Where the price sits is assumed: `requirements.cost.resources`, else `cost.resources`. */
export interface GameTileset {
  type?: string;
  available?: boolean;
  requirements?: { min_era?: string; cost?: GameResources };
  cost?: GameResources;
}

/** a grid of the metadata file `grid-<hash>`: sectors list the top left tiles of their 4 × 4 blocks */
export interface GameGrid {
  id?: string;
  width?: number;
  height?: number;
  sectors?: { type?: { value?: string }; tilePositions?: { x?: number; y?: number }[] }[];
}

interface GameClan {
  id?: number;
  name?: string;
  flag?: string;
}

export interface GamePlayer {
  player_id?: number;
  name?: string;
  avatar?: string;
  city_name?: string;
  era?: string;
  score?: number;
  rank?: number;
  is_active?: boolean;
  clan_id?: number;
  clan?: GameClan;
  is_neighbor?: boolean;
  is_friend?: boolean;
  /** the entry of the social list is an own friend invitation that is not accepted yet; such an entry has no `is_friend` */
  isInvitedFriend?: boolean;
  is_guild_member?: boolean;
  canSabotage?: boolean;
  next_interaction_in?: number;
}

export interface GameUserData {
  player_id?: number;
  user_name?: string;
  era?: string;
  clan_id?: number;
  clan_name?: string;
}

export interface GameStartup {
  user_data?: GameUserData;
  city_map?: GameCityMap;
  goodsList?: { id?: string; name?: string; era?: string }[];
}

export interface GameEra {
  era?: string;
  name?: string;
}

export interface GameSocialList {
  friends?: GamePlayer[];
  guildMembers?: GamePlayer[];
  neighbours?: GamePlayer[];
}

export interface GameVisit {
  other_player?: GamePlayer;
  city_map?: GameCityMap;
  other_player_era?: string;
}

interface GameUnitBonus {
  type?: string;
  value?: number;
}

export interface GameBattleUnit {
  ownerId?: number;
  /** 1 attacker, 2 defender */
  teamFlag?: number;
  unitTypeId?: string;
  startHitpoints?: number;
  /** missing when the unit is dead */
  currentHitpoints?: number;
  bonuses?: GameUnitBonus[];
}

/** BattleRealmState: the state of a running battle, also the whole response of a move */
export interface GameBattleState {
  __class__?: string;
  /** 1 = attacker won */
  winnerBit?: number;
  surrenderBit?: number;
  round?: number;
  unitsOrder?: GameBattleUnit[];
  /** an arena battle's result carries the arena points it won or lost (signed, seen 2026-11-10) */
  ranking_data?: { pvpArenaRankingPoints?: number };
}

/** request data of ArmyUnitManagementService.getArmyInfo (seen: `[{ __class__: 'ArmyContext', battleType: 'pvp' }]`) */
export interface GameArmyContext {
  __class__?: string;
  battleType?: string;
}

export interface GameBattle {
  battleId?: number;
  startTime?: number;
  isAutoBattle?: boolean;
  attackerPlayerId?: number;
  defenderPlayerId?: number;
  /**
   * `pvp` or `pvp_arena` among others. An arena battle names its defender only here: the battle's own
   * `defenderPlayerId` is missing (auto) or -1 (manual start), seen 2026-11-10.
   */
  battleType?: {
    type?: string;
    era?: string;
    defenderPlayerId?: number;
    difficulty?: string;
    opponentSerial?: number;
  };
  state?: GameBattleState;
}

/** response of OtherPlayerService.plunderById */
export interface GamePlunderResult {
  /** known: "success", "repelled" */
  result?: string;
  product?: GameProduct;
}

/** an icon over a building, from CityMapService.showEntityIcons */
export interface GameEntityIcon {
  id?: number;
  type?: string;
}

/** an entry of the event history (OtherPlayerService.getEventsPaginated) or a live one (newEvent) */
export interface GameEvent {
  id?: number;
  /** the player the event happened to; missing in some guild events */
  player_id?: number;
  /** German text relative to today, see event-date.ts */
  date?: string;
  /** known: "battle", "social_interaction", "friend_tavern_sat_down", "friend_request", "clan_member_joined" */
  type?: string;
  /** social_interaction only; known: "motivate", "polish" */
  interaction_type?: string;
  entity_id?: string;
  other_player?: GamePlayer;
  battle_id?: number;
  /** battle only, from the attacked player's view; known: "lost" */
  status?: string;
  /** great_building_contribution only (not recorded yet): display name of the building, its new level, own rank */
  great_building_name?: string;
  /** trade_accepted only (not recorded yet): the good the session player asked for and gets now */
  need?: { good_id?: string; value?: number };
  level?: number;
  rank?: number;
}

/**
 * An entry of OtherPlayerService.getCityProtections, from the concept of the old toolbox, not yet seen ourselves.
 * `expireTime` in Unix seconds; -1 is said to mean the player cannot be attacked at all.
 */
export interface GameCityProtection {
  playerId?: number;
  expireTime?: number;
}

export interface GameEventPage {
  page?: number;
  events?: GameEvent[];
}

/** A reward of a technology in the metadata `research-<hash>`; main city expansions are `expansion` / `main`. */
interface GameResearchReward {
  type?: string;
  subType?: string;
  amount?: number;
}

/** A technology of the metadata `research-<hash>`, an array in the order of the tree (seen 2026-10-21). */
export interface GameResearchTechnology {
  id?: string;
  name?: string;
  era?: string;
  rewards?: GameResearchReward[];
}

/** ResearchService.getProgress; `unlockedNodes` are technology ids (seen 2026-10-21). */
export interface GameResearchProgress {
  unlockedNodes?: string[];
}

/** What a place of a great building pays (GreatBuildingRankingRowReward, seen 2026-10-21). */
export interface GameGreatBuildingReward {
  strategy_point_amount?: number;
  blueprints?: number;
  blueprintRewards?: { amount?: number; tier?: { value?: string } }[];
  resources?: { medals?: number };
}

/**
 * A row of the ranking of a great building (GreatBuildingRankingRow, seen 2026-10-21). The owner's row has no `rank`,
 * an empty place no `forge_points`, a place without pay no `reward`. Empty places and deleted players lack `player_id`.
 */
export interface GameGreatBuildingRankingRow {
  rank?: number;
  player?: { player_id?: number; name?: string; is_self?: boolean };
  forge_points?: number;
  reward?: GameGreatBuildingReward;
}

/** GreatBuildingsService.getConstruction (seen 2026-10-21) */
export interface GameGreatBuildingConstruction {
  rankings?: GameGreatBuildingRankingRow[];
  ownerEra?: string;
  /** what the building produces on the next level, e.g. `{ type: 'strategy_points', value: 12 }` */
  next_production_bonus?: { type?: string; value?: number };
}

/** a great building in InventoryService.getGreatBuildings (`cityentity_id`) or getOtherPlayerOverview (`city_entity_id`) */
export interface GameGreatBuildingName {
  cityentity_id?: string;
  city_entity_id?: string;
  name?: string;
}

/**
 * The answer of RankingService.searchRanking and getRanking (RankingList, recorded 2026-11-04 on de10). Every tab of the
 * ranking window uses the two methods; `category.value` names the tab, `great_building` is "Legendäre Bauwerke".
 */
export interface GameRankingList {
  rankings?: GameGreatBuildingRanking[];
  category?: { value?: string };
}

/**
 * A row of the great building ranking (GreatBuildingRanking): one building of `player`. The tab "Spieler" sends rows of
 * class Ranking with the same `rank`, `player` and `clan`, `points` and `battles` and nothing of a building. `points` is the progress of the
 * level, missing at 0; a `clan` without `id` means no guild. `currentTier` came with the game update of 2026-11-05.
 */
export interface GameGreatBuildingRanking {
  rank?: number;
  player?: {
    player_id?: number;
    name?: string;
    avatar?: string;
    city_name?: string;
    era?: string;
    clan_id?: number;
    /** the own row in the tab "Spieler" */
    is_self?: boolean;
  };
  clan?: { id?: number; name?: string };
  /** in the tab "Spieler" the player's score, there with `battles` */
  points?: number;
  battles?: number;
  entityId?: number;
  cityEntityId?: string;
  level?: number;
  currentTier?: { value?: string };
  name?: string;
  requiredPoints?: number;
}

/**
 * A row of GreatBuildingsService.getOtherPlayerOverview (GreatBuildingContributionRow, seen 2026-10-23): a building of
 * `player` with its state. `current_progress` is missing at 0. getContributions (seen 2026-10-24) brings the same
 * class with the own `rank`, `forge_points` and `reward` on top.
 */
export interface GameGreatBuildingListRow {
  entity_id?: number;
  city_entity_id?: string;
  name?: string;
  level?: number;
  current_progress?: number;
  max_progress?: number;
  /** the owner; `avatar` seen in both lists (2026-10-23, 2026-10-24), anonymized empty in the fixtures */
  player?: { player_id?: number; name?: string; avatar?: string };
  rank?: number;
  forge_points?: number;
  reward?: GameGreatBuildingReward;
}

/** an entry of BonusService.getLimitedBonuses (seen 2026-10-21, none of type contribution_boost then) */
export interface GameLimitedBonus {
  type?: string;
  value?: number;
  entityId?: number;
  isActive?: boolean;
}

/** an entry of InventoryService.getItems (seen 2026-10-21); `item` is the payload, its class says what it does */
export interface GameInventoryItem {
  id?: number;
  name?: string;
  inStock?: number;
  itemAssetName?: string;
  item?: {
    __class__?: string;
    /** ForgePointPackagePayload */
    resource_package?: { gain?: number };
    /** BuildingItemPayload */
    cityEntityId?: string;
    level?: number;
    /** BoostItemPayload */
    boostType?: string;
    value?: number;
    duration?: number;
  };
}

/** an entry of the metadata file `unit_types-<hash>`, every field unchecked */
export interface GameUnitType {
  unitTypeId?: unknown;
  name?: unknown;
  minEra?: unknown;
  unitClass?: unknown;
}

/** a player as the arena names it (`PVPArenaPlayer`), seen 2026-11-10 */
export interface GameArenaPlayer {
  player?: { player_id?: number; name?: string; avatar?: string };
  rankingPoints?: number;
}

/** an opponent the arena offers (`PVPArenaOpponent`) */
export interface GameArenaOpponent {
  opponentId?: number;
  opposingPlayer?: GameArenaPlayer;
  rewardPoints?: number;
  difficulty?: string;
  era?: string;
  defenseArmyBoosts?: { attackBoost?: number; defenseBoost?: number };
}

/** a line of the arena log (`PVPArenaAction`): `time` in unix seconds, `type` 'attack' or 'defense' */
export interface GameArenaAction {
  time?: number;
  otherPlayer?: GameArenaPlayer;
  rankingPointsChange?: number;
  type?: string;
}

/** response of PVPArenaService.getOverview; `actions` newest first, about two days */
export interface GameArenaOverview {
  currentPlayer?: GameArenaPlayer;
  nextRefreshAt?: number;
  opponents?: GameArenaOpponent[];
  actions?: GameArenaAction[];
}

/**
 * `GreatBuildingsService.getUnlockCosts` (recorded 2026-11-30; the request is `[cityEntityId]`, the answer names no
 * level). The goods are in `resourceCosts.resources` beside money, supplies and medals, keyed by good id.
 */
export interface GameGreatBuildingUnlockCost {
  cityEntityId?: string;
  resourceCosts?: { resources?: Record<string, number> };
  blueprintCosts?: { tier?: { value?: string }; blueprintSetAmount?: number }[];
}

/**
 * `BlueprintService.getGreatBuildingInventoryForGreatBuilding` (recorded 2026-11-30): the pieces of one great building
 * per tier; a missing `piece_number` is piece 0.
 */
export interface GameGreatBuildingBlueprints {
  cityentity_id?: string;
  max_level?: number;
  blueprints?: { piece_number?: number; amount?: number; tier?: { value?: string } }[];
}
