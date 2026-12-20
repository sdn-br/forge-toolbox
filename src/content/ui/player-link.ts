// A player's name in a box. With the player cockpit on, the name opens the player there and a small icon beside it
// opens their page at foestats or ScoreDB; without it the name itself is the external link, as before (Nutzer,
// 2026-12-06). Guild names stay plain external links (`guildTag`).
import { html, type TemplateResult } from 'lit-html';
import { t } from '../core/texts';
import { headerIcons } from './icons';
import { externalLink } from './links';

/** the site of a page for the tooltip of the icon, "foestats.com", "foe.scoredb.io" */
const siteOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
};

/** the small icon that opens the player's page in a new tab; nothing is sent until the viewer clicks */
export const externalIcon = (url: string) => {
  const word = t('players.external', { site: siteOf(url) });
  return html`<a class="ext-link" href=${url} target="_blank" rel="noopener noreferrer" data-tip=${word}
    aria-label=${word}>${headerIcons.externalLink}</a>`;
};

/**
 * The name of a player: with `open` (the cockpit is on) a link that opens the player in the cockpit and the external
 * icon after it, else the name links to the player's page as before.
 */
export const playerLink = (name: string, url: string, open?: () => void): TemplateResult =>
  open
    ? html`<a class="player-open" href="#" @click=${(e: Event) => {
        e.preventDefault();
        open();
      }}>${name}</a>${externalIcon(url)}`
    : externalLink(name, url);
