import { html, type TemplateResult } from 'lit-html';
import { formatNumber, formatShort, t } from '../../core/texts';
import type { UnlockShort, UnlockState } from '../../domain/gb-unlock-check';
import type { UnlockCost } from '../../domain/gb-unlock-cost';
import type { GreatBuildingTier } from '../../model/catalog';
import { iconButton } from '../../ui/buttons';
import { emptyCell, estimateCell } from '../../ui/estimate-cell';
import { type FactorActions, factorBar } from '../../ui/factor-bar';
import { headerIcons } from '../../ui/icons';
import { keepKeys } from '../../ui/inputs';
import { rowsIn, windowedRows } from '../../ui/windowed-rows';
import { type FactorLevelActions, factorLevel, placeFactorField } from '../gb-own-share/factor-state';
import {
  MAX_ROWS,
  type PayCell,
  type PowerLevelVm,
  type PowerRow,
  type UnlockBlock,
  type UnlockColumn,
  VISIBLE_ROWS,
} from './view-model';

export interface PowerLevelActions extends FactorActions, FactorLevelActions {
  /** the factor of one place, in percent */
  /** for levels of `tier` */
  setPlaceFactor(rank: number, value: number, tier: GreatBuildingTier): void;
  /** the first level of the table; undefined takes the open level */
  setFrom(level: number | undefined): void;
  /** the last level; undefined takes 10 levels after the first */
  setTo(level: number | undefined): void;
  /** the switch "Freischaltkosten": the traffic light column and the block */
  setUnlock(on: boolean): void;
  /** copies a text; `id` names what was copied, so the box can say so for a moment */
  copy(text: string, id: string): void;
  /** moves the level rows by rows, down for positive; the owner keeps the offset inside the table */
  scroll(rows: number): void;
}

type TableVm = Extract<PowerLevelVm, { kind: 'table' }>;

/**
 * column widths in em: Stufe, the places (P1 to P5, or to P7 with a gold level), then Eigenanteil, Doppelernte (only
 * with its column), Netto, Summe, Freischalten (only with its column), copy
 */
const widths = (places: number, harvest: boolean, unlock: boolean) => [
  5.6,
  ...Array.from({ length: places }, () => 4.6),
  5.4,
  ...(harvest ? [5.2] : []),
  5.2,
  6,
  ...(unlock ? [2.6] : []),
  2.2,
];

/** the width of the table in em, the box follows it */
export const tableEm = (places: number, harvest: boolean, unlock: boolean) =>
  widths(places, harvest, unlock).reduce((sum, w) => sum + w, 0);

/** `copied` names what was copied a moment ago */
/** `assetUrl` is the URL of a game image by its asset path; undefined while the index lacks it */
export function powerLevelView(
  vm: PowerLevelVm,
  actions: PowerLevelActions,
  copied?: string,
  assetUrl: (path: string) => string | undefined = () => undefined,
) {
  switch (vm.kind) {
    case 'none':
      return html`<p class="muted">${t('gbPower.none')}</p>`;
    case 'noEntity':
      return html`<p class="warn">${t('gbCalc.noEntity')}</p>`;
    case 'leveled':
      return html`<p class="gb-title">${vm.name}</p><p class="warn">${t('gbCalc.leveled', { level: vm.level })}</p>`;
    case 'noDefinition':
      return html`<p class="gb-title">${vm.name}</p><p class="muted">${t('gbPower.noDefinition')}</p>`;
  }
  return table(vm, actions, copied, assetUrl);
}

const number = (n: number) => formatNumber(n);

/** a level field: typed and left empty takes its default */
function levelField(label: string, hint: string, value: number, min: number, set: (level: number | undefined) => void) {
  const typed = (e: Event) => {
    const n = (e.target as HTMLInputElement).valueAsNumber;
    set(Number.isFinite(n) ? n : undefined);
  };
  return html`<span>${label}</span>
    <input class="span" type="number" min=${min} step="1" data-tip=${hint} aria-label=${hint} .value=${String(value)}
      @keydown=${keepKeys} @change=${typed} />`;
}

/** Head and factor row stay, the body shows the rows of the window; wheel and the two buttons move it by a row. Up to
 * `VISIBLE_ROWS` levels the table stands alone, without buttons. */
function levelRows(vm: TableVm, cols: number[], actions: PowerLevelActions, copied?: string) {
  const table = html`<table class="gb-table power-level" style=${`width:${tableEm(vm.places, vm.harvestColumn, vm.unlock !== undefined)}em`}>
      <colgroup>${cols.map((w) => html`<col style=${`width:${w}em`} />`)}</colgroup>
      <thead>
        <tr>
          <th data-tip=${t('gbPower.levelHint')}>${t('gbPower.level')}</th>
          ${Array.from(
            { length: vm.places },
            (_, i) => html`<th class="num" data-tip=${t('gbPower.placeHint', { rank: i + 1 })}>P${i + 1}</th>`,
          )}
          <th class="num" data-tip=${t('gbPower.ownShareHint')} aria-label=${t('gbPower.ownShare')}>${t('gbPower.ownShareShort')}</th>
          ${vm.harvestColumn ? html`<th class="num" data-tip=${t('gbPower.harvestHint')} aria-label=${t('gbPower.harvest')}>${headerIcons.doubleHarvest}</th>` : ''}
          <th class="num" data-tip=${t('gbPower.netHint')}>${t('gbPower.net')}</th>
          <th class="num" data-tip=${t('gbPower.sumHint')} aria-label=${t('gbPower.sum')}>${t('gbPower.sumShort')}</th>
          ${vm.unlock ? html`<th class="unlock" data-tip=${t('gbPower.unlockHint')} aria-label=${t('gbPower.unlock')}>${headerIcons.lock}</th>` : ''}
          <th></th>
        </tr>
        <tr class="factors">
          <td data-tip=${t('gbOwn.placeFactorHint')}>${t('gbCalc.factor')}</td>
          ${vm.placeFactors.map(
            (p, i) =>
              html`<td class="num">${placeFactorField(p.factor, p.arc, (percent) => actions.setPlaceFactor(i + 1, percent, vm.tier))}</td>`,
          )}
          <td colspan=${cols.length - 1 - vm.places}></td>
        </tr>
      </thead>
      <tbody>${rowsIn(vm.rows, vm.window).map((r) => row(r, vm.harvestColumn, vm.unlock, actions, copied))}</tbody>
    </table>`;
  if (vm.rows.length <= VISIBLE_ROWS) return table;
  return windowedRows({ cls: 'power-win', table, window: vm.window, scroll: actions.scroll });
}

function table(
  vm: TableVm,
  actions: PowerLevelActions,
  copied: string | undefined,
  assetUrl: (path: string) => string | undefined,
) {
  const cols = widths(vm.places, vm.harvestColumn, vm.unlock !== undefined);
  return html`<p class="gb-title">${vm.name}</p>
    ${factorBar(vm.factorButtons, vm.factor, actions, vm.tier, factorLevel(vm.factorState, actions))}
    <div class="gb-levels">
      ${levelField(t('gbPower.from'), t('gbPower.fromHint'), vm.from, vm.current, actions.setFrom)}
      ${levelField(t('gbPower.to'), t('gbPower.toHint'), vm.to, vm.from + 1, actions.setTo)}
      <span class="muted">(${t('gbPower.max', { max: MAX_ROWS })})</span>
      <label><input type="checkbox" class="unlock-switch" aria-label=${t('gbPower.unlockSetting')} .checked=${vm.showUnlock}
        @change=${(e: Event) => actions.setUnlock((e.target as HTMLInputElement).checked)} />${t('gbPower.unlockSetting')}</label>
    </div>
    ${vm.unlock ? unlockBlock(vm.unlock, assetUrl) : ''}
    ${levelRows(vm, cols, actions, copied)}
    ${vm.endsAt === undefined ? '' : html`<p class="muted">${t('gbPower.endsAt', { level: vm.endsAt })}</p>`}
    <p class="gb-me">${
      vm.harvestColumn
        ? t('gbPower.totals', {
            own: number(vm.totals.ownShare),
            harvest: number(vm.totals.harvest),
            net: number(vm.totals.net),
          })
        : t('gbPower.totalsOwnOnly', { own: number(vm.totals.ownShare) })
    }</p>`;
}

function payCell(p: PayCell | undefined) {
  if (!p) return emptyCell;
  return html`<td class="num">${number(p.fp)}</td>`;
}

function harvestCell(r: PowerRow): TemplateResult {
  if (!r.harvest) return emptyCell;
  return estimateCell(number(r.harvest.fp), r.harvest.estimate, [], t('gbPower.harvestEstimate'));
}

function row(
  r: PowerRow,
  harvest: boolean,
  unlock: UnlockBlock | undefined,
  actions: PowerLevelActions,
  copied?: string,
) {
  const id = `level${r.level}`;
  const levelTip = [
    r.current && t('gbPower.currentTip', { fp: number(r.ownShare), paid: number(r.paid ?? 0) }),
    r.locked && t('gbPower.lockedTip'),
  ]
    .filter(Boolean)
    .join('\n');
  const classes = [r.current && 'current', r.locked && 'locked'].filter(Boolean).join(' ');
  return html`<tr class=${classes}>
    <td data-tip=${levelTip}>${r.level}→${r.next}</td>
    ${r.places.map(payCell)}
    <td class="num">${number(r.ownShare)}</td>
    ${harvest ? harvestCell(r) : ''}
    <td class="num">${number(r.net)}</td>
    <td class="num">${number(r.sum)}</td>
    ${unlock ? unlockCell(r, unlock) : ''}
    <td>${iconButton(
      t('gbOwn.copy'),
      () => actions.copy(r.copy, id),
      copied === id ? headerIcons.check : headerIcons.copy,
      'icon',
      t('gbPower.copyHint'),
    )}</td>
  </tr>`;
}

const setsText = (n: number) => (n === 1 ? t('gbPower.unlockSet', { n }) : t('gbPower.unlockSets', { n: number(n) }));

function costLine(cost: UnlockCost, goodNames: string[]): string {
  return t(goodNames.length > 0 ? 'gbPower.unlockCostLine' : 'gbPower.unlockCostLineNoGoods', {
    money: number(cost.money),
    supplies: number(cost.supplies),
    medals: number(cost.medals),
    goods: number(cost.goodsEach),
    names: goodNames.join(', '),
    copper: setsText(cost.copperSets),
    gold: setsText(cost.goldSets),
  });
}

/** what falls short, each part with its amount; empty when nothing does */
function shortParts(short: UnlockShort): string[] {
  const named = (key: 'resource.money' | 'resource.supplies' | 'resource.medals', n: number) =>
    n > 0 ? [`${t(key)} ${number(n)}`] : [];
  return [
    ...named('resource.money', short.money),
    ...named('resource.supplies', short.supplies),
    ...named('resource.medals', short.medals),
    ...short.goods.map((g) => `${g.name} ${number(g.amount)}`),
    ...(short.copperSets > 0 ? [t('gbPower.unlockCopper', { sets: setsText(short.copperSets) })] : []),
    ...(short.goldSets > 0 ? [t('gbPower.unlockGold', { sets: setsText(short.goldSets) })] : []),
  ];
}

const stateIcon = (state: UnlockState) =>
  state === 'ok' ? headerIcons.check : state === 'short' ? headerIcons.close : headerIcons.questionCircle;

/** The traffic light of a row: empty on an unlocked row. A value the game gave that differs from the file is italic. */
function unlockCell(r: PowerRow, block: UnlockBlock) {
  const u = r.unlock;
  if (!u) return html`<td class="unlock"></td>`;
  const { goodNames, resources, sets } = block.stock;
  const parts = shortParts(u.short);
  const tip = [
    t('gbPower.unlockCost', { from: block.first, to: r.next }),
    costLine(u.total, goodNames),
    parts.length > 0 ? t('gbPower.unlockShort', { list: parts.join(', ') }) : undefined,
    u.state === 'unknown' && !resources ? t('gbPower.unlockResourcesUnknown') : undefined,
    u.state === 'unknown' && !sets && u.total.copperSets + u.total.goldSets > 0
      ? t('gbPower.unlockStockUnknown')
      : undefined,
    u.shipped ? t('gbPower.unlockDeviates', { cost: costLine(u.shipped, goodNames) }) : undefined,
  ]
    .filter((line) => line !== undefined)
    .join('\n');
  return html`<td class=${`unlock unlock-${u.state}${u.shipped ? ' estimate' : ''}`} data-tip=${tip} aria-label=${tip}>${u.shipped ? '≈ ' : ''}${stateIcon(u.state)}</td>`;
}

/** the name of a column: the tooltip and the label of its head */
function columnName(c: UnlockColumn): string {
  switch (c.kind) {
    case 'copper':
      return t('gbPower.unlockCopperSets');
    case 'gold':
      return t('gbPower.unlockGoldSets');
    case 'money':
      return t('resource.money');
    case 'supplies':
      return t('resource.supplies');
    case 'medals':
      return t('resource.medals');
    case 'good':
      return c.name ?? '';
  }
}

/** the text of a head while the icon is not there: the short name */
function columnShort(c: UnlockColumn): string {
  return c.kind === 'copper'
    ? t('gbPower.unlockCopperShort')
    : c.kind === 'gold'
      ? t('gbPower.unlockGoldShort')
      : columnName(c);
}

function columnHead(c: UnlockColumn, assetUrl: (path: string) => string | undefined) {
  const name = columnName(c);
  const url = assetUrl(c.icon);
  return html`<th class="res" data-tip=${name} aria-label=${name}>${
    url
      ? html`<img class="res-icon" src=${url} alt="" width="16" height="16" referrerpolicy="no-referrer" />`
      : columnShort(c)
  }</th>`;
}

const covered = (c: UnlockColumn) => c.stock !== undefined && c.missing === 0;

/** The unlock cost of the locked levels of the table above it: one column per resource, rows needed, held, missing. */
function unlockBlock(u: UnlockBlock, assetUrl: (path: string) => string | undefined) {
  const unknown = t('gbPower.unlockUnknown');
  return html`<div class="unlock-block">
    <table class="gb-table">
      <tr><th>${t('gbPower.unlockRange', { from: u.first, to: u.last })}</th>${u.columns.map((c) => columnHead(c, assetUrl))}</tr>
      <tr><td>${t('gbPower.unlockNeeded')}</td>${u.columns.map((c) => html`<td class="num">${formatShort(c.needed)}</td>`)}</tr>
      <tr><td>${t('gbPower.unlockHeld')}</td>${u.columns.map((c) => html`<td class="num">${c.stock === undefined ? unknown : formatShort(c.stock)}</td>`)}</tr>
      <tr><td>${t('gbPower.unlockShortRow')}</td>${u.columns.map(
        (c) =>
          html`<td class=${`num ${covered(c) ? 'covered' : 'short'}`}>${covered(c) ? headerIcons.check : c.missing > 0 ? formatShort(c.missing) : ''}</td>`,
      )}</tr>
    </table>
  </div>`;
}
