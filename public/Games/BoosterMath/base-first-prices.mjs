import { firstId } from './base-first.mjs';

// USD cents by English collector number (1–102), standard yellow-cheek #58.
// https://tcgcsv.com/tcgplayer/3/1663/{products,prices}, 1st Edition market only.
// Missing quotes and the Charizard market outlier use ungraded PriceCharting estimates.
const priceCharting = new Set([2, 4, 8, 10]);
const cents = [
  36171, 115000, 34900, 712525, 37998, 20000, 14000, 7550, 13500, 87450,
  35296, 34999, 29999, 31473, 100000, 30000, 15971, 12275, 12112, 15955,
  8030, 11274, 11517, 12672, 3154, 9083, 7434, 7561, 6071, 8731,
  4502, 9082, 2235, 5267, 16499, 3348, 3440, 3785, 4332, 2729,
  2429, 11652, 4454, 29147, 5367, 20142, 2610, 1976, 2573, 4647,
  3159, 2281, 2156, 2648, 2965, 3334, 4173, 20890, 2978, 3327,
  3286, 3467, 14607, 4966, 2064, 2794, 3046, 4364, 6223, 8496,
  14899, 5893, 6913, 6496, 25075, 7813, 5340, 6023, 13560, 2933,
  3698, 1545, 946, 1662, 1067, 3797, 3035, 6008, 3647, 2638,
  2941, 2028, 2540, 1731, 2743, 4727, 600, 1015, 3047, 844,
  923, 1330,
];
export const firstQuotes = new Map(cents.map((value, i) => [
  firstId + '-' + (i + 1),
  {
    unit: 'USD',
    listDate: '2026-12-22',
    source: priceCharting.has(i + 1) ? 'PriceCharting ungraded · USD' : 'TCGplayer via TCGCSV · USD',
    entries: [[i < 16 ? '1st Edition Holofoil' : '1st Edition', value / 100]],
  },
]));
