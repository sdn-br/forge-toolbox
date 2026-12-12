// What the Kampf block shows about a player, from the record of the player and, while their city is visited, its
// assessment: attacks on the own city, the army computed and measured, the last battle, the last plunder. Shared by the
// tab "Kampf" of Besuchte Stadt and the sub tab "Kampf" of the player cockpit (Nutzer, 2026-12-06, decision 16).
import { type Battle, isFought } from '../../../shared/model';
import { formatWhen, t } from '../../core/texts';
import type { CityAssessment } from '../../domain/assess-city';
import { measuredArmy } from '../../domain/measured-army';
import type { AssetStore } from '../../stores/assets';
import type { CatalogStore } from '../../stores/catalog';
import type { FightVm } from '../../ui/fight';
import { battleDetails, catalogUnits } from './battle-details';
import { buildingImage } from './building-image';
import type { PlayerRecord } from './player-record';
import { type PlunderVm, plunderVm } from './plunder';
import { formatIncoming, formatIncomingTotals, formatPlunderTotals } from './pvp-format';

/** the catalog's resource names as the formatters take them */
const resourceName = (catalog: CatalogStore) => (id: string) => catalog.resourceName(id);

function lastBattleVm(
  b: Battle,
  showArmy: boolean,
  now: number,
  catalog: CatalogStore,
  assets: Pick<AssetStore, 'url'> | undefined,
): NonNullable<FightVm['lastBattle']> {
  const result = t(`pvp.${b.result}`);
  if (!isFought(b)) return { when: t('pvp.atLatest', { when: formatWhen(b.at, now) }), result };
  return {
    when: formatWhen(b.at, now),
    result,
    details: battleDetails(b, {
      ...(showArmy && { measured: measuredArmy(b) }),
      unit: catalogUnits(catalog, assets),
    }),
  };
}

export interface FightInput {
  record: PlayerRecord;
  /** the assessment of the player's city while it is the visited one; without it no army is computed */
  assessment?: CityAssessment;
  catalog: CatalogStore;
  /** the game images; without them the battle details show no unit portraits */
  assets?: Pick<AssetStore, 'url'>;
  /** the setting "Armeewerte zeigen" of Besuchte Stadt */
  showArmy: boolean;
  now: number;
}

/** the Kampf block, and the own plunders in the player's city with their totals for the Plündern tab */
export function fightViewModel({
  record: { lastBattle, lastFought, plunders, incoming },
  assessment,
  catalog,
  assets,
  showArmy,
  now,
}: FightInput): FightVm & { plundered?: { last?: PlunderVm; totals: string } } {
  // an inferred battle measured nothing, so the values come from the last fought one
  const measured = showArmy && lastFought ? measuredArmy(lastFought) : undefined;
  const last =
    plunders?.last &&
    plunderVm(plunders.last, {
      building: (id) => catalog.buildingName(id),
      resourceName: resourceName(catalog),
      goodEra: (id) => catalog.goodEraName(id),
      assetUrl: (path) => assets?.url(path),
      buildingImage: (id) => buildingImage(catalog, assets, id),
      now,
    });
  return {
    army: showArmy ? assessment?.army : undefined,
    measured:
      measured && lastFought ? { defender: measured.defender, when: formatWhen(lastFought.at, now) } : undefined,
    lastBattle: lastBattle && lastBattleVm(lastBattle, showArmy, now, catalog, assets),
    ...(last && { lastPlunder: last }),
    plundered: plunders && { last, totals: formatPlunderTotals(plunders.totals) },
    attackedMe: incoming?.last && {
      when: formatWhen(incoming.last.at, now),
      what: formatIncoming(incoming.last, (id) => catalog.buildingName(id)),
      totals: formatIncomingTotals(incoming.totals),
    },
    ...(assessment && { plunderRepel: assessment.plunderRepel }),
  };
}
