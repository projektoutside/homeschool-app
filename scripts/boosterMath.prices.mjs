// Build one offline price list. Never request thousands of quotes on a player's device.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fetchJsonWithRetry } from './boosterMath.sync.mjs';
import { cards as catalog } from '../public/Games/BoosterMath/library.mjs';
import { marketQuote, priceRequest } from '../public/Games/BoosterMath/card-market.mjs';

const cards = catalog.filter(c => priceRequest(c.id));
const cache = new URL('../output/tcgdex-cache/', import.meta.url);
const target = new URL('../public/Games/BoosterMath/market-prices.json', import.meta.url);
const date = new Date().toISOString().slice(0, 10);
const checkpoint = new URL('prices-' + date + '.json', cache);
await mkdir(cache, { recursive: true });
const quotes = await readFile(checkpoint, 'utf8').then(JSON.parse, error => {
  if (error.code !== 'ENOENT') throw error;
  return {};
});
async function save(url, data) {
  const tmp = new URL(url.href + '.tmp-' + process.pid);
  await writeFile(tmp, JSON.stringify(data) + '\n');
  await rename(tmp, url);
}

const rates = await fetch('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml',
  { signal: AbortSignal.timeout(15000) });
if (!rates.ok) throw Error('Could not read ECB reference rates');
const xml = await rates.text();
const rateDate = xml.match(/time=['"](\d{4}-\d{2}-\d{2})['"]/)?.[1];
const usdPerEuro = Number(xml.match(/currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/)?.[1]);
if (!rateDate || !Number.isFinite(usdPerEuro) || usdPerEuro <= 0)
  throw Error('Invalid ECB reference rates');

const pending = cards.filter(c => !Object.hasOwn(quotes, c.id));
let failed = 0;
async function worker(batch) {
  while (batch.length && failed < 8) {
    const { id } = batch.pop();
    try {
      const { url, code } = priceRequest(id);
      const { data } = await fetchJsonWithRetry(url);
      if (data.id !== code) throw Error('Mismatched card');
      const quote = marketQuote(data.pricing);
      quotes[id] = quote ? [quote.unit, ...quote.entries] : null;
    } catch (error) {
      console.warn(id, error.message);
      failed++;
    }
  }
}
while (pending.length) {
  const batch = pending.splice(0, 500);
  await Promise.all(Array.from({ length: 8 }, () => worker(batch)));
  await save(checkpoint, quotes);
  console.log(new Date().toISOString(), Object.keys(quotes).length, 'of', cards.length);
  if (failed >= 8) break;
}
if (failed || Object.keys(quotes).length !== cards.length)
  throw Error('Price list incomplete. Rerun to resume from the checkpoint.');
const ordered = Object.fromEntries(cards.map(({ id }) => [id, quotes[id]]));
await save(target, { date, rateDate, usdPerEuro, quotes: ordered });
console.log(Object.values(ordered).filter(Boolean).length, 'priced cards');
