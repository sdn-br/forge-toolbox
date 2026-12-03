// The look of the Powerleveln box.
export const powerLevelCss = `
/* the Powerleveln table: fixed columns as well, the current level marked, locked levels dimmed */
table.power-level { table-layout: fixed; width: auto; }
table.power-level th, table.power-level td { overflow: hidden; text-overflow: ellipsis; }
table.power-level tr.current td { background: rgba(80, 140, 220, .22); }
table.power-level tr.locked { color: #8a7a60; }
table.power-level tr.total td { font-weight: 600; }
/* one line per level row, so every row has the same height and the box keeps its size while the rows move */
table.power-level tbody td { white-space: nowrap; }
.gb-table td.unlock, .gb-table th.unlock { text-align: center; }
td.unlock svg { width: 14px; height: 14px; vertical-align: middle; }
td.unlock-ok { color: var(--good); }
td.unlock-short { color: var(--bad); }
td.unlock-unknown { color: var(--warn); }
/* the cost block between the head and the table, centred; the table is as wide as its content */
.unlock-block { margin: 6px 0; }
.unlock-block table.gb-table { width: auto; margin: 0 auto; }
.unlock-block th, .unlock-block td { padding: 2px 7px; text-align: right; }
.unlock-block th.res { text-align: center; }
.unlock-block th:first-child, .unlock-block td:first-child { text-align: left; }
.unlock-block td.short { color: var(--bad); }
.unlock-block td.covered { color: var(--good); }
.unlock-block svg { width: 14px; height: 14px; vertical-align: middle; }
.unlock-block img.res-icon { width: 16px; height: 16px; vertical-align: middle; }
.gb-levels input.span { width: 4.5em; }
`;
