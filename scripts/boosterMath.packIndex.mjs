// Small Worker snapshot. Rebuild when the featured catalog, prices or groups change.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { boosterSets } from '../public/Games/BoosterMath/catalog.mjs';
import { buildPriceIndex } from '../public/Games/BoosterMath/card-market.mjs';
import { setById } from '../public/Games/BoosterMath/library.mjs';
import { packPools } from '../public/Games/BoosterMath/pack-odds.mjs';
import { cardCents } from '../public/Games/BoosterMath/progress.mjs';

export function packIndex() {
  const url = new URL('../public/Games/BoosterMath/market-prices.json', import.meta.url);
  const prices = buildPriceIndex(JSON.parse(readFileSync(url, 'utf8')));
  return Object.fromEntries(boosterSets.map(pack => {
    const { pools, fixed } = packPools(setById[pack]);
    const groups = {};
    for (const [group, cards] of pools)
      groups[group] = cards.map(c => [c.num, cardCents(prices, c.id)]);
    return [pack, {fixed, groups}];
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = new URL('../workers/booster-league/pack-index.json', import.meta.url);
  const rows = Object.entries(packIndex()).map(([key, value]) => '  ' + JSON.stringify(key) + ': ' + JSON.stringify(value));
  writeFileSync(output, '{\n' + rows.join(',\n') + '\n}\n');
}