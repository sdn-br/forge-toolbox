// The sub tabs of a player tab (Nutzer, 2026-12-06, decisions 13 to 17, 19, 20): "Übersicht" with the activity line, the
// short PvP statistic and the note card, "Kampf" with the Kampf block of Besuchte Stadt, "LGs" with the known great
// buildings. Each player tab keeps its sub tab while the page is open; on a switch the content area takes the height of
// the sub tab shown before, as Besuchte Stadt does between Plündern and Kampf.
import { linkSource } from '../../../shared/activity-source';
import { foestatsDay } from '../../../shared/foestats';
import type { PlayerId } from '../../../shared/ids';
import type { KnownGreatBuilding } from '../../../shared/model';
import type { FeatureContext } from '../../core/feature';
import { logError } from '../../core/log';
import { assessCity, type CityAssessment } from '../../domain/assess-city';
import type { VisitedCity } from '../../stores/cities';
import { PlayerNoteCard } from '../../ui/note-card';
import { activityVm } from '../shared/activity';
import { fightViewModel } from '../shared/fight';
import { playerRecord } from '../shared/player-record';
import { activitySource, showArmy } from '../shared/settings';
import { loadPvpWeek, type PvpWeek } from './pvp-week';
import type { SubContent, SubVm } from './view';
import { gbsViewModel, type SubTab, weekViewModel } from './view-model';

/** what is read for one player at a time: the shown player tab */
interface Loaded<T> {
  player: PlayerId;
  value?: T;
}

export interface PlayerTabs {
  /** the sub tab of the player tab shown, with what it shows; loads what it lacks */
  render(id: PlayerId, name: string): SubVm;
  /** shows a sub tab; the content area keeps the height of the one shown before */
  pick(id: PlayerId, sub: SubTab): void;
  /** another top tab shows: the next sub tab has its own height again */
  switched(): void;
  /** a closed player tab forgets its sub tab */
  forget(id: PlayerId): void;
}

export function playerTabs(
  ctx: FeatureContext,
  shown: () => PlayerId | undefined,
  isOpen: () => boolean,
  update: () => void,
): PlayerTabs {
  const subs = new Map<PlayerId, SubTab>();
  let area: HTMLElement | undefined;
  let height: number | undefined;
  const card = new PlayerNoteCard(ctx.notes, update);
  const record = playerRecord(ctx, shown, update, isOpen);

  let week: Loaded<PvpWeek> | undefined;
  let weekQuery = 0;
  const loadWeek = (player: PlayerId) => {
    const nr = ++weekQuery;
    week = { player, ...(week?.player === player && { value: week.value }) };
    loadPvpWeek(ctx, player, Date.now())
      .then((value) => {
        if (nr !== weekQuery) return;
        week = { player, value };
        update();
      })
      .catch((error) => logError('loading the PvP week of a player failed', error));
  };

  let gbs: Loaded<KnownGreatBuilding[]> | undefined;
  let gbQuery = 0;
  const loadGbs = (player: PlayerId) => {
    const nr = ++gbQuery;
    gbs = { player, ...(gbs?.player === player && { value: gbs.value }) };
    ctx.greatBuildings
      .known(player)
      .then((value) => {
        if (nr !== gbQuery) return;
        gbs = { player, value };
        update();
      })
      .catch((error) => logError('loading the great buildings of a player failed', error));
  };

  /** players whose stored activity was read; the cockpit is no view that asks a site (see foestats.md) */
  const storedRead = new Set<PlayerId>();

  // the assessment of the visited city, for the computed army while the shown player is the one visited
  let assessed: { city: VisitedCity; assessment: CityAssessment } | undefined;
  const assessment = (player: PlayerId): CityAssessment | undefined => {
    const city = ctx.cities.visited();
    if (city?.owner !== player) return undefined;
    if (assessed?.city !== city)
      assessed = {
        city,
        assessment: assessCity(city, { def: (d) => ctx.catalog.get(d), eraByLevel: (l) => ctx.catalog.eraByLevel(l) }),
      };
    return assessed.assessment;
  };

  const content = (id: PlayerId, name: string, sub: SubTab): SubContent => {
    const now = Date.now();
    if (sub === 'overview') {
      if (week?.player !== id) loadWeek(id);
      const source = activitySource(ctx.settings);
      if (source !== 'none' && !storedRead.has(id)) {
        storedRead.add(id);
        ctx.foestats.stored(id).catch((error) => logError('reading the stored activity failed', error));
      }
      const p = ctx.players.get(id);
      const game = p?.score !== undefined && p.scoreAt !== undefined ? { score: p.score, at: p.scoreAt } : undefined;
      const activity =
        source === 'none'
          ? undefined
          : activityVm(ctx.foestats.get(id), foestatsDay(now), linkSource(source), game, now);
      const value = week?.player === id ? week.value : undefined;
      return {
        sub,
        ...(activity && { activity }),
        ...(value && { week: weekViewModel(value) }),
        note: card.render(id, name),
      };
    }
    if (sub === 'fight') {
      record.sync(id);
      return {
        sub,
        name,
        fight: fightViewModel({
          record: record.current(id),
          assessment: assessment(id),
          catalog: ctx.catalog,
          assets: ctx.assets,
          showArmy: showArmy(ctx.settings),
          now,
        }),
      };
    }
    if (gbs?.player !== id) loadGbs(id);
    const buildings = gbs?.player === id ? (gbs.value ?? []) : [];
    return {
      sub,
      name,
      rows: gbsViewModel({ buildings, name: (def) => ctx.catalog.buildingName(def) ?? def, now }),
    };
  };

  // new rows about the shown player: the parts that show them are read again
  const touches = (opponents: readonly PlayerId[]) => {
    const id = shown();
    return id !== undefined && opponents.includes(id);
  };
  // while the box is open the values on show stay until the new ones are read
  const reloadWeek = ({ opponents }: { opponents: PlayerId[] }) => {
    const id = shown();
    if (id === undefined || !touches(opponents)) return;
    if (isOpen()) loadWeek(id);
    else week = undefined;
  };
  ctx.bus.on('battle.recorded', reloadWeek);
  ctx.bus.on('plunder.recorded', reloadWeek);
  ctx.bus.on('incoming.recorded', reloadWeek);
  ctx.bus.on('greatBuildings.stored', ({ owners }) => {
    const id = shown();
    if (id === undefined || (owners !== undefined && !touches(owners.map((o) => o.owner)))) return;
    if (isOpen()) loadGbs(id);
    else gbs = undefined;
  });
  ctx.bus.on('foestats.updated', ({ player }) => {
    if (player === shown()) update();
  });
  // the computed army follows the visited city
  ctx.bus.on('city.visited', ({ owner }) => {
    assessed = undefined;
    if (owner === shown()) update();
  });
  ctx.bus.on('city.visitedChanged', () => {
    assessed = undefined;
    update();
  });
  // building names and unit portraits are looked up when the view model is built
  ctx.bus.on('catalog.updated', update);
  ctx.bus.on('assets.loaded', update);

  return {
    render: (id, name) => {
      const sub = subs.get(id) ?? 'overview';
      return {
        content: content(id, name, sub),
        ...(height && { height }),
        measure: (el) => {
          area = el as HTMLElement | undefined;
        },
      };
    },
    pick: (id, sub) => {
      if (area) height = area.offsetHeight || height;
      subs.set(id, sub);
      update();
    },
    switched: () => {
      height = undefined;
    },
    forget: (id) => {
      subs.delete(id);
    },
  };
}
