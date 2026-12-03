import { html } from 'lit-html';
import type { PlayerId } from '../../../shared/ids';
import type { Feature, FeatureContext } from '../../core/feature';
import { logError } from '../../core/log';
import type { SettingsControl } from '../../core/settings-controls';
import { type TextKey, t } from '../../core/texts';
import type { FoestatsKeyStatus } from '../../stores/foestats-key';
import { headerIcons } from '../../ui/icons';
import { keepKeys } from '../../ui/inputs';
import { FOESTATS_SETTING, LINK_SETTING } from '../shared/settings';

/** what the check of a new key shows next to the field */
const STATUS: Record<FoestatsKeyStatus, TextKey | undefined> = {
  checking: 'foestats.keyChecking',
  valid: 'foestats.keyValid',
  invalid: 'foestats.keyRefused',
  limit: 'foestats.keyLimit',
  unreachable: 'foestats.keyUnreachable',
  noKey: undefined,
};

/**
 * The result of the check beside the field, in its line: a check mark when the key works, a warning triangle when it
 * does not, an hourglass while the check runs, the words in the tooltip (Nutzer, 2026-12-03).
 */
function statusMark(status: FoestatsKeyStatus | undefined) {
  const text = status && STATUS[status];
  if (!status || !text) return '';
  const [mark, tone] =
    status === 'checking'
      ? [headerIcons.hourglass, 'muted']
      : status === 'valid'
        ? [headerIcons.check, 'good']
        : [headerIcons.warning, 'bad'];
  return html` <span class="key-status ${tone}" role="img" data-status=${status} data-tip=${t(text)}
    aria-label=${t(text)}>${mark}</span>`;
}

/**
 * The field "API-Schlüssel" in the group "Aktivität", only while foestats.com is asked (Nutzer, 2026-12-03). Masked; a
 * change of the field (not each keystroke) stores the key, which is checked once, and views the shown players again.
 */
function keyControl(ctx: FeatureContext, onSaved: () => void): SettingsControl {
  const key = ctx.foestatsKey;
  let loading = false;
  key.onChange(() => ctx.settingsControls.update());
  const save = (e: Event) =>
    key
      .save((e.target as HTMLInputElement).value)
      .then(onSaved)
      .catch((error) => logError('saving the foestats key failed', error));
  return {
    group: 'foestats.group',
    render: () => {
      if (ctx.settings.of(FOESTATS_SETTING).get() !== 'foestats') return '';
      const value = key.value;
      if (value === undefined) {
        // read once per page load; the key is global, another tab writing it meanwhile shows at the next load
        if (!loading)
          key
            .load()
            .then(() => ctx.settingsControls.update())
            .catch((error) => logError('reading the foestats key failed', error));
        loading = true;
        return '';
      }
      return html`<label>${t('foestats.keySetting')}<input type="password" name="foestats-key" autocomplete="off"
        spellcheck="false" .value=${value} @keydown=${keepKeys} @change=${save} />${statusMark(key.status)}</label>
        <p class="muted setting-hint">${t('foestats.keyHint')}</p>`;
    },
  };
}

/**
 * Asks the chosen site (foestats or ScoreDB) about the players the viewer looks at: the owner of a foreign great building opened in the game and
 * the player of a visited city and the owner of a great building list. Nothing in the background, no neighbours or guild members ahead of time.
 */
export const foestatsFeature: Feature = {
  id: 'foestats',
  setup(ctx) {
    ctx.settings.registerGroup('foestats.group', '📈');
    const source = ctx.settings.register(FOESTATS_SETTING);
    ctx.settings.register(LINK_SETTING);
    /** the player each view shows last: the owner of an opened great building, of a visited city, of a listing */
    const shown = new Map<'greatBuilding' | 'city' | 'list', PlayerId>();
    const view = (player: PlayerId) => {
      const site = source.get();
      if (site !== 'none') void ctx.foestats.view(player, site);
    };
    const show = (at: 'greatBuilding' | 'city' | 'list', player: PlayerId) => {
      shown.set(at, player);
      view(player);
    };
    /** the shown players again; the claim asks only when their data is not of today */
    const viewShown = () => {
      for (const player of new Set(shown.values())) view(player);
    };
    ctx.bus.on('greatBuilding.opened', ({ owner, own }) => {
      if (own) shown.delete('greatBuilding');
      else show('greatBuilding', owner);
    });
    ctx.bus.on('city.visited', ({ owner }) => show('city', owner));
    // a quiet list comes while a great building window shows, whose owner was asked about at its opening
    ctx.bus.on('greatBuildings.listed', ({ owner, quiet }) => {
      if (!quiet) show('list', owner);
    });
    source.onChange(viewShown);
    // a missing or refused key is kept nowhere, so a new key asks about the shown players at once
    ctx.settingsControls.add(keyControl(ctx, viewShown));
  },
};
