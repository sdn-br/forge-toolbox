// Fills the file of shipped great building unlock costs (src/content/data/gb-unlock-costs.json) from the number lists
// of the public Forge Hammer repository. Not part of the extension. Usage, from the repo root:
//   node scripts/hammer-unlock-costs.mjs                 head of the default branch, from the cache if fetched before
//   node scripts/hammer-unlock-costs.mjs --sha <sha>     a given commit
//   node scripts/hammer-unlock-costs.mjs --refresh       fetch the file again, ignoring the cache
//   node scripts/hammer-unlock-costs.mjs --dry-run       the same without writing the file
//
// The source is only read as data: the text of the object `GreatBuildings.Levels` is scanned line by line for the
// `UnlockCosts` number lists of each great building id; nothing of it is evaluated or copied. Index i of every list
// is the cost of reaching level i + 1, so the arrays of the file start at level 1 as well. A missing list counts as
// zeros (some buildings have no gold blueprints). A building whose lists are all zero is left out, so is one whose
// lists differ in length or hold something other than whole numbers >= 0; each is reported with its reason.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO = 'outoftheline/forge-hammer';
const SOURCE_PATH = 'js/web/greatbuildings/js/greatbuildings.js';
const CACHE = '.cache/hammer-unlock-costs';
const FILE = 'src/content/data/gb-unlock-costs.json';

/** the lists of `UnlockCosts` in Hammer's naming, and the name each has in the file */
const LISTS = {
  Goods: 'goods',
  Coins: 'money',
  Supplies: 'supplies',
  Medals: 'medals',
  CopperBlueprints: 'copper',
  GoldBlueprints: 'gold',
};
const FIELDS = Object.values(LISTS);

/**
 * The `UnlockCosts` lists per great building id of the Hammer text: id to {goods, money, ...}, only the lists the text
 * has. Scans the lines of the `Levels` object; an id without an `UnlockCosts` block gets an empty entry.
 * @param {string} text
 * @returns {Map<string, Partial<Record<'goods' | 'money' | 'supplies' | 'medals' | 'copper' | 'gold', number[]>>>}
 */
export function parseUnlockCosts(text) {
  const found = new Map();
  const lines = text.split('\n');
  const start = lines.findIndex((line) => /^\s*Levels:\s*\{/.test(line));
  if (start < 0) throw new Error('object Levels not found');
  let id;
  let inCosts = false;
  for (const line of lines.slice(start + 1)) {
    // the object ends at the first line indented like its own key
    if (/^ {0,4}\}/.test(line)) break;
    const header = line.match(/^\s*'([A-Za-z0-9_]+)':\s*\{/);
    if (header && !inCosts && header[1] !== 'UnlockCosts') {
      id = header[1];
      found.set(id, {});
      continue;
    }
    if (/^\s*'UnlockCosts':\s*\{/.test(line)) {
      inCosts = true;
      continue;
    }
    if (inCosts && /^\s*\}/.test(line)) {
      inCosts = false;
      continue;
    }
    const list = inCosts && id ? line.match(/^\s*'(\w+)':\s*\[([^\]]*)\]/) : null;
    const field = list && LISTS[list[1]];
    if (field && id)
      found.get(id)[field] = list[2].trim() === '' ? [] : list[2].split(',').map((n) => Number(n.trim()));
  }
  return found;
}

/**
 * The file from the parsed lists: identical tables once, buildings sorted by id. `read` is the id with the levels it
 * has, `skipped` the ids left out with the reason.
 * @param {ReturnType<typeof parseUnlockCosts>} parsed
 * @param {string} source
 */
export function buildFile(parsed, source) {
  const read = [];
  const skipped = [];
  const tables = new Map();
  const buildings = {};
  const ids = [...parsed.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const id of ids) {
    const lists = parsed.get(id);
    const present = FIELDS.filter((f) => lists[f] !== undefined);
    if (present.length === 0) {
      skipped.push({ id, reason: 'no UnlockCosts lists' });
      continue;
    }
    const length = lists[present[0]].length;
    const bad = present.find((f) => lists[f].length !== length);
    if (bad) {
      skipped.push({ id, reason: `list ${bad} has ${lists[bad].length} entries, ${present[0]} has ${length}` });
      continue;
    }
    if (present.some((f) => lists[f].some((n) => !Number.isInteger(n) || n < 0))) {
      skipped.push({ id, reason: 'a value is not a whole number >= 0' });
      continue;
    }
    const table = Object.fromEntries(FIELDS.map((f) => [f, lists[f] ?? new Array(length).fill(0)]));
    if (FIELDS.every((f) => table[f].every((n) => n === 0))) {
      skipped.push({ id, reason: 'all lists are 0' });
      continue;
    }
    const key = JSON.stringify(table);
    if (!tables.has(key)) tables.set(key, { name: String(tables.size + 1), table });
    buildings[id] = tables.get(key).name;
    read.push({ id, levels: length, table: buildings[id] });
  }
  const byName = Object.fromEntries([...tables.values()].map(({ name, table }) => [name, table]));
  return { file: { source, tables: byName, buildings }, read, skipped };
}

/** the file: one line per table and per header, without spaces inside; the formatter leaves it alone */
export function fileJson(file) {
  const tables = Object.entries(file.tables).map(
    ([name, table]) => `    ${JSON.stringify(name)}: ${JSON.stringify(table)}`,
  );
  const buildings = Object.entries(file.buildings).map(
    ([id, name]) => `    ${JSON.stringify(id)}: ${JSON.stringify(name)}`,
  );
  return `{\n  "source": ${JSON.stringify(file.source)},\n  "tables": {\n${tables.join(',\n')}\n  },\n  "buildings": {\n${buildings.join(',\n')}\n  }\n}\n`;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const refresh = args.includes('--refresh');
  const shaIndex = args.indexOf('--sha');
  let sha = shaIndex >= 0 ? args[shaIndex + 1] : undefined;
  if (shaIndex >= 0 && !/^[0-9a-f]{40}$/.test(sha ?? ''))
    throw new Error('--sha needs the full 40 character commit sha');
  if (!sha) {
    // HEAD is the default branch of the repository
    const response = await fetch(`https://api.github.com/repos/${REPO}/commits/HEAD`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'forge-toolbox-unlock-costs' },
    });
    if (!response.ok) throw new Error(`resolving the head commit: HTTP ${response.status}`);
    sha = (await response.json()).sha;
  }
  const path = join(CACHE, `${sha}.js`);
  let text;
  if (!refresh) {
    try {
      text = await readFile(path, 'utf8');
    } catch {
      // not cached yet
    }
  }
  if (text === undefined) {
    const response = await fetch(`https://raw.githubusercontent.com/${REPO}/${sha}/${SOURCE_PATH}`);
    if (!response.ok) throw new Error(`fetching the source at ${sha}: HTTP ${response.status}`);
    text = await response.text();
    if (!dryRun) {
      await mkdir(CACHE, { recursive: true });
      await writeFile(path, text);
    }
  }
  const { file, read, skipped } = buildFile(parseUnlockCosts(text), `${REPO}@${sha}`);
  console.log(`source ${file.source}`);
  console.log(`read ${read.length} ids:`);
  for (const r of read) console.log(`  ${r.id}: ${r.levels} levels, table ${r.table}`);
  console.log(`skipped ${skipped.length} ids:`);
  for (const s of skipped) console.log(`  ${s.id}: ${s.reason}`);
  console.log(`tables stored: ${Object.keys(file.tables).length}`);
  if (dryRun) console.log('dry run, file not written');
  else {
    await writeFile(FILE, fileJson(file));
    console.log(`written ${FILE}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
