// The Kampf block about a player: attacks on the own city, the army computed and measured, the last battle and the last
// plunder. The tab "Kampf" of Besuchte Stadt and the sub tab "Kampf" of the player cockpit draw it.
import { html } from 'lit-html';
import { formatPercent, t } from '../core/texts';
import type { ArmyValues, CityAssessment } from '../domain/assess-city';
import type { PlunderVm } from '../features/shared/plunder';
import { type BattleDetailsVm, battleDetailsView } from './battle-details';
import { plunderCard } from './plunder';

export interface FightVm {
  /** the army computed from the visited city; missing while the city is not visited or the army values are not shown */
  army?: CityAssessment['army'];
  /** the share of plunders the city repels, with the computed army */
  plunderRepel?: number;
  /** the defending army as the last own attack on this player met it; a battle never shows their attacking army */
  measured?: { defender: ArmyValues; when: string };
  /**
   * the last own attack on this player; the measured armies in it only when the army values are shown. An inferred
   * battle has no details and its time is the latest it took place.
   */
  lastBattle?: { when: string; result: string; details?: BattleDetailsVm };
  /** the last own plunder in this city, with its building's image */
  lastPlunder?: PlunderVm;
  /** attacks of this player on the own city; missing when there were none */
  attackedMe?: { when: string; what: string; totals: string };
}

const armyCells = (army: ArmyValues | undefined) =>
  army
    ? html`<td class="num">${formatPercent(army.attack)}</td><td class="num">${formatPercent(army.defense)}</td>`
    : html`<td></td><td></td>`;

const heads = () => html`<th class="num">${t('sabotage.attack')}</th><th class="num">${t('sabotage.defense')}</th>`;

function armyTable(army: NonNullable<FightVm['army']>, repel: number | undefined, measured: FightVm['measured']) {
  return html`
  <table>
    ${
      measured
        ? html`<tr><th></th><th class="num" colspan="2">${t('sabotage.calculated')}</th>
            <th class="num" colspan="2">${t('sabotage.measured', { when: measured.when })}</th></tr>`
        : ''
    }
    <tr><th></th>${heads()}${measured ? heads() : ''}</tr>
    <tr><td>${t('sabotage.attacker')}</td>${armyCells(army.attacker)}${measured ? armyCells(undefined) : ''}</tr>
    <tr><td>${t('sabotage.defender')}</td>${armyCells(army.defender)}${measured ? armyCells(measured.defender) : ''}</tr>
    ${repel === undefined ? '' : html`<tr><td>${t('sabotage.plunderRepel')}</td><td class="num" colspan="2">${formatPercent(repel)}</td></tr>`}
  </table>
  ${measured ? html`<p class="muted">${t('sabotage.measuredHint')}</p>` : ''}`;
}

/** only the measured defense, when no city is at hand to compute the army (the player cockpit away from the visit) */
const measuredTable = (measured: NonNullable<FightVm['measured']>) => html`
  <table>
    <tr><th></th><th class="num" colspan="2">${t('sabotage.measured', { when: measured.when })}</th></tr>
    <tr><th></th>${heads()}</tr>
    <tr><td>${t('sabotage.defender')}</td>${armyCells(measured.defender)}</tr>
  </table>
  <p class="muted">${t('sabotage.measuredHint')}</p>`;

function lastBattlePart({ when, result, details }: NonNullable<FightVm['lastBattle']>) {
  const line = t('sabotage.lastBattle', { when, result });
  if (!details) return html`<p>${line}</p>`;
  return html`<details><summary>${line}</summary>${battleDetailsView(details)}</details>`;
}

/** whether the block has anything to show */
export const hasFight = (vm: FightVm) =>
  Boolean(vm.attackedMe || vm.army || vm.measured || vm.lastBattle || vm.lastPlunder);

/** the block, or "Noch nichts zu diesem Spieler aufgezeichnet." */
export const fightView = (vm: FightVm) => {
  const last = vm.lastPlunder;
  if (!hasFight(vm)) return html`<p class="muted">${t('sabotage.nothingToShow')}</p>`;
  return html`
    ${
      vm.attackedMe
        ? html`<p>${t('sabotage.attackedMe', { when: vm.attackedMe.when, result: vm.attackedMe.what })}
          <br />${vm.attackedMe.totals}</p>`
        : ''
    }
    ${vm.army ? armyTable(vm.army, vm.plunderRepel, vm.measured) : vm.measured ? measuredTable(vm.measured) : ''}
    ${vm.lastBattle ? lastBattlePart(vm.lastBattle) : ''}
    ${last ? plunderCard(last, t('sabotage.lastPlunder', { when: last.when })) : ''}`;
};
