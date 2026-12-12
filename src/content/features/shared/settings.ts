import type { ActivitySource, DataSource } from '../../../shared/activity-source';
import { choiceDef, listDef, numberDef, type Settings, toggleDef } from '../../core/settings';
import { type FactorChoice, GOLD_FACTOR } from '../../domain/gb-factor';

/**
 * The site asked about players (setting "Abfrage"). "Keine Abfrage": no requests, the views hide the activity. Where
 * names link to is a setting of its own (`LINK_SETTING`). The key is the one of the former toggle "foestats-Daten
 * abrufen": a stored `false` reads "Keine Abfrage", a stored `true` the default.
 */
export const FOESTATS_SETTING = choiceDef({
  key: 'foestats.fetch',
  group: 'foestats.group',
  label: 'foestats.fetchSetting',
  hint: 'foestats.fetchHint',
  default: 'scoredb',
  choices: [
    { value: 'none', label: 'foestats.sourceNone' },
    { value: 'foestats', label: 'foestats.sourceFoestats' },
    { value: 'scoredb', label: 'foestats.sourceScoredb' },
  ],
  // the old toggle knew foestats only: on stays foestats, off is no request
  legacy: (stored) => (stored === false ? 'none' : stored === true ? 'foestats' : undefined),
});

/** The site asked about players; "Keine Abfrage" while the setting is not registered, as in tests without the feature. */
export const activitySource = (settings: Settings): ActivitySource =>
  settings.defs.includes(FOESTATS_SETTING) ? settings.of(FOESTATS_SETTING).get() : 'none';

/** Where player and guild names link to (setting "Verlinkung"), apart from the site asked (Nutzer, 2026-11-14). */
export const LINK_SETTING = choiceDef({
  key: 'foestats.link',
  group: 'foestats.group',
  label: 'foestats.linkSetting',
  hint: 'foestats.linkHint',
  default: 'foestats',
  choices: [
    { value: 'foestats', label: 'foestats.sourceFoestats' },
    { value: 'scoredb', label: 'foestats.sourceScoredb' },
  ],
});

/** The site names link to; foestats while the setting is not registered, as in tests without the feature. */
export const linkSite = (settings: Settings): DataSource =>
  settings.defs.includes(LINK_SETTING) ? settings.of(LINK_SETTING).get() : 'foestats';

/**
 * Besuchte Stadt: show the army values, computed and measured; the player cockpit's Kampf block follows it while the
 * box of Besuchte Stadt registers it, else shows them
 */
export const SHOW_ARMY = toggleDef({
  key: 'sabotage.showArmy',
  group: 'sabotage.title',
  label: 'sabotage.showArmy',
  default: true,
});

/** whether the army values show; on while the setting is not registered */
export const showArmy = (settings: Settings): boolean =>
  !settings.defs.includes(SHOW_ARMY) || settings.of(SHOW_ARMY).get();

/** the settings of the Eigenanteil group the factors rest on */
export const FACTOR = numberDef({
  key: 'gbOwn.factor',
  group: 'gbOwn.title',
  label: 'gbOwn.factorSetting',
  default: 90,
  min: -100,
  max: 200,
  step: 0.1,
  asFactor: true,
});
export const FACTOR_BUTTONS = listDef({
  key: 'gbOwn.factorButtons',
  group: 'gbOwn.title',
  label: 'gbCalc.factorButtonsSetting',
  hint: 'gbCalc.factorButtonsHint',
  default: [80, 90, 100],
  min: -100,
  max: 200,
  step: 0.1,
  asFactor: true,
});
/** the fixed factor and the buttons on gold levels, where the Arc bonus is 0 to 50 % (Nutzer, 2026-11-05) */
export const FACTOR_GOLD = numberDef({
  key: 'gbOwn.factorGold',
  group: 'gbOwn.title',
  label: 'gbOwn.factorGoldSetting',
  default: GOLD_FACTOR,
  min: 0,
  max: 100,
  step: 0.1,
  asFactor: true,
});
export const FACTOR_BUTTONS_GOLD = listDef({
  key: 'gbOwn.factorButtonsGold',
  group: 'gbOwn.title',
  label: 'gbCalc.factorButtonsGoldSetting',
  hint: 'gbCalc.factorButtonsGoldHint',
  default: [10, 15, 20],
  min: 0,
  max: 100,
  step: 1,
  asFactor: true,
});
export const ARC_BUTTON = toggleDef({
  key: 'gbOwn.arcButton',
  group: 'gbOwn.title',
  label: 'gbCalc.arcButtonSetting',
  default: true,
});
export const FACTOR_ARC = toggleDef({
  key: 'gbOwn.factorArc',
  group: 'gbOwn.title',
  label: 'gbOwn.factorArcSetting',
  default: false,
});
export const ONE_FP = toggleDef({
  key: 'gbOwn.oneFpForNoReward',
  group: 'gbOwn.title',
  label: 'gbOwn.oneFpSetting',
  hint: 'gbOwn.oneFpHint',
  default: true,
});

/**
 * the switch "Freischaltkosten" of the Powerleveln box: the traffic light column and the block of the unlock cost
 * (Nutzer, 2026-12-03)
 */
export const UNLOCK_COSTS = toggleDef({
  key: 'gbPower.unlockCosts',
  group: 'gbOwn.title',
  label: 'gbPower.unlockSetting',
  default: true,
});

/** the factor of the settings, the single factor of the places of the own-share state; read lazily, on every call */
export const singleFactor =
  (settings: Settings): (() => FactorChoice) =>
  () => ({
    value: settings.of(FACTOR).get(),
    arc: settings.of(FACTOR_ARC).get(),
    gold: settings.of(FACTOR_GOLD).get(),
  });
