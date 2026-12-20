import type { Player } from '../../../shared/model';
import type { ArmyValues, CityAssessment, Plunderable } from '../../domain/assess-city';
import { sortByPlunderPriority } from '../../domain/plunder-priority';
import type { AssetStore } from '../../stores/assets';
import type { CatalogStore } from '../../stores/catalog';
import type { VisitedCity } from '../../stores/cities';
import type { BattleDetailsVm } from '../../ui/battle-details';
import type { OwnerVm } from '../../ui/owner-line';
import { assetImage } from '../shared/building-image';
import { fightViewModel } from '../shared/fight';
import type { PvpPlayerLookups } from '../shared/player-lookups';
import type { PlunderVm } from '../shared/plunder';
import { resourceLabel } from '../shared/pvp-format';
import { type AttackStatus, attackStatus } from './attack-status';
import type { VisitedRecord } from './visited-record';

export interface PlunderItem {
  /** the building in the city, to point at it in the game */
  building: number;
  name: string;
  /** the building's image, shown on the left; missing while the catalog or the index lacks it */
  image?: string;
  /** loot beyond coins and supplies; the others show muted */
  important: boolean;
  /** `era` names the era of a good, for the tooltip */
  items: { label: string; amount: number; era?: string }[];
}

/** the catalog's resource names as the formatters take them */
const resourceName = (catalog: CatalogStore) => (id: string) => catalog.resourceName(id);

export interface SabotageVm {
  /** name and guild with their pages at foestats, the PvP marks only for a player the store knows */
  player: Omit<OwnerVm, 'ownerMarked' | 'ownerIgnored'> & {
    era: string;
    plunderWorthy?: boolean;
    noAttack?: boolean;
    friendInvited?: boolean;
  };
  /** whether and when the visited player can be attacked or plundered */
  attack: AttackStatus;
  lootable: boolean;
  army?: CityAssessment['army'];
  /** the defending army as the last own attack on this player met it; a battle never shows their attacking army */
  measured?: { defender: ArmyValues; when: string };
  /**
   * the last own attack on this player; the measured armies in it only when the army values are shown. An inferred
   * battle has no details and its time is the latest it took place.
   */
  lastBattle?: { when: string; result: string; details?: BattleDetailsVm };
  /** own plunders in this city */
  plundered?: {
    /** the last plunder as the PvP side panel shows it */
    last?: PlunderVm;
    /** count and Forge points of all plunders here */
    totals: string;
  };
  /** attacks of this player on the own city; missing when there were none */
  attackedMe?: { when: string; what: string; totals: string };
  plunderRepel: number;
  plunderable: PlunderItem[];
  incomplete: boolean;
}

export interface SabotageInput {
  city: VisitedCity;
  player: Player | undefined;
  lookups: PvpPlayerLookups;
  assessment: CityAssessment;
  catalog: CatalogStore;
  /** the game images; without them the battle details show no unit portraits */
  assets?: Pick<AssetStore, 'url'>;
  showArmy: boolean;
  now: number;
  record: VisitedRecord;
}

export function sabotageViewModel({
  city,
  player,
  lookups,
  assessment,
  catalog,
  assets,
  showArmy,
  now,
  record,
}: SabotageInput): SabotageVm {
  const friend = city.visit.friend || player?.relations.friend === true;
  const guildMember = city.visit.guildMember || player?.relations.guildMember === true;
  const attack = attackStatus(
    { neighbor: city.visit.neighbor, friend, guildMember },
    player?.attack,
    record.shield,
    now,
  );
  const item = ({ plunderable: p, important }: { plunderable: Plunderable; important: boolean }): PlunderItem => {
    const url = assetImage(assets, p.assetId);
    return {
      building: p.building,
      name: p.name,
      ...(url && { image: url }),
      important,
      items: Object.entries(p.resources).map(([id, amount]) => {
        const era = catalog.goodEraName(id);
        return { label: resourceLabel(id, resourceName(catalog)), amount, ...(era && { era }) };
      }),
    };
  };
  const fight = fightViewModel({ record, assessment, catalog, assets, showArmy, now });
  const guild = lookups.playerGuild(city.owner);
  const plunderWorthy = lookups.plunderWorthy(city.owner);
  const noAttack = lookups.noAttack(city.owner);
  const owner = lookups.playerName(city.owner) ?? '';
  const ownerOpen = lookups.playerOpen?.(city.owner, owner);
  return {
    player: {
      owner,
      ownerUrl: lookups.playerUrl(city.owner),
      ...(ownerOpen && { ownerOpen }),
      ...(guild && { ownerGuild: guild }),
      era: catalog.eraName(city.era),
      ...(plunderWorthy !== undefined && { plunderWorthy }),
      ...(noAttack !== undefined && { noAttack }),
      ...(lookups.friendInvited(city.owner) && { friendInvited: true }),
    },
    attack,
    lootable: attack.kind === 'plunderable' || attack.kind === 'attackable',
    army: fight.army,
    measured: fight.measured,
    lastBattle: fight.lastBattle,
    plundered: fight.plundered,
    attackedMe: fight.attackedMe,
    plunderRepel: assessment.plunderRepel,
    plunderable: sortByPlunderPriority(assessment.plunderable).map(item),
    incomplete: assessment.missingDefs.length > 0,
  };
}
