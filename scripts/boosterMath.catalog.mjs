// Run manually to refresh the offline English print checklist. No artwork or asset links.
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const target = new URL('../public/Games/BoosterMath/', import.meta.url);
async function read(url) {
  const r = await fetch(url);
  if (!r.ok) throw Error(`${url} returned ${r.status}`);
  return r.text();
}
const get = async (path) =>
  JSON.parse(await read('https://api.tcgdex.net/v2/en/' + path));
const [sets, cards, pocket, license] = await Promise.all([
  get('sets'),
  get('cards'),
  get('series/tcgp'),
  read(
    'https://raw.githubusercontent.com/tcgdex/cards-database/master/LICENSE',
  ),
]);
assert.match(license, /MIT License/);
const digital = new Set(pocket.sets.map((x) => x.id));
assert.ok(digital.has('A1'));
const grouped = new Map(sets.map((set) => [set.id, []]));
assert.equal(new Set(cards.map((c) => c.id)).size, cards.length);
for (const { id, localId, name } of cards) {
  assert.ok(
    typeof name === 'string' &&
      name.trim() &&
      localId &&
      id.endsWith('-' + localId),
  );
  const set = id.slice(0, -localId.length - 1);
  assert.ok(grouped.has(set));
  grouped.get(set).push([localId, name]);
}
const records = [];
const gaps = [];
for (const { id, name, cardCount } of sets.reverse()) {
  if (digital.has(id)) continue;
  const rows = grouped.get(id);
  if (rows.length !== cardCount.total)
    gaps.push([name, rows.length, cardCount.total]);
  if (!rows.length) continue;
  rows.sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));
  records.push({ id, name, cards: rows });
}
const count = records.reduce((n, s) => n + s.cards.length, 0);
assert.ok(count > 19000 && records.length > 190);
const date = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Chicago',
}).format(new Date());
const lines = records.map((s) => JSON.stringify(s)).join(',\n');
await writeFile(
  new URL('tcg-en.json', target),
  `{"date":"${date}","gaps":${JSON.stringify(gaps)},"sets":[\n${lines}\n]}\n`,
);
await writeFile(
  new URL('tcgdex-license.txt', target),
  'Source: https://github.com/tcgdex/cards-database\nhttps://api.tcgdex.net/v2/en/\n\n' +
    license.trim() +
    '\n',
);
console.log(date, count, 'listings in', records.length, 'sets', gaps);
