// The look of the player cockpit: the tabs with their close icon, the search table and the head of a player.
export const playersCss = `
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
