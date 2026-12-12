// The look of the player cockpit: the tabs with their close icon, the search table and the head of a player.
export const playersCss = `
/* The body does not scroll: the tab bar and the head of a player stand above the content area, which scrolls when it is
   taller than the box may be. After a switch of sub tab the area has the height of the one before (inline), as in
   Besuchte Stadt; popped out, the window decides. */
.body { display: flex; flex-direction: column; overflow: hidden; }
.body > * { flex: none; }
.body > :is(.pl-sub, .pl-search) { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.box.popped .pl-sub { height: auto !important; }
.tabs.pl-sub-tabs { margin-top: 8px; }
.pl-sub h2 { font-size: 12px; margin: 10px 0 4px; color: var(--accent); }
/* the activity line of the LG-Rechner starts with a line break, which has no line before it here */
.pl-activity { margin: 0; }
.pl-activity > br:first-child { display: none; }
.pl-week { display: grid; grid-template-columns: 1fr auto auto; gap: 2px 12px; }
.pl-week .good { color: var(--good); }
.pl-week .bad { color: var(--bad); }
.pl-links { display: flex; gap: 12px; margin-top: 8px; }
.pl-gbs { width: 100%; table-layout: fixed; }
.pl-gbs td { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pl-gbs th:nth-child(2) { width: 42px; }
.pl-gbs th:nth-child(3) { width: 96px; }
.pl-gbs th:nth-child(4) { width: 62px; }
.pl-gbs th:nth-child(5) { width: 64px; }
/* a player tab: the name shortened to fit, the close icon after it */
.tabs button.player-tab { display: inline-flex; align-items: center; gap: 4px; max-width: 110px; }
.tabs .tab-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tabs .tab-close { flex: none; display: grid; place-items: center; border-radius: 3px; opacity: .6; cursor: pointer; }
.tabs .tab-close:hover { opacity: 1; background: var(--btn-hover); }
.tabs .tab-close svg { width: 10px; height: 10px; }
.pl-filter { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.pl-filter input[type=search] { flex: 1 1 8em; min-width: 0; }
.pl-count { margin-left: auto; }
.pl-table { width: 100%; table-layout: fixed; }
.pl-table td { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pl-table .pl-rel { width: 54px; }
.pl-table .pl-note { width: 22px; text-align: center; }
.pl-table .pl-seen { width: 92px; }
.pl-table .pl-guild { width: 92px; }
.pl-table th.icon-head svg { display: inline-block; width: 14px; height: 14px; vertical-align: -2px; }
/* an ignored player stays in the list, dimmed */
.pl-table tr.ignored td { opacity: .55; }
.pl-head { border: 1px solid var(--line); border-radius: 4px; padding: 6px 8px; background: rgba(0,0,0,.18); }
.pl-head p { margin: 0; }
.pl-head-name { display: flex; align-items: center; gap: 2px; font-size: 14px; }
.pl-head-name a.ext-link svg { width: 13px; height: 13px; }
/* the marks in three groups, LG, PvP and arena, a little apart */
.pl-marks { margin-left: auto; display: flex; gap: 10px; }
.pl-mark-group { display: inline-flex; gap: 2px; }
.pl-head-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-top: 2px; }
`;
