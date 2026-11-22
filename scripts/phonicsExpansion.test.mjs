import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const game = new URL('../public/Games/Word%20Puzzle/', import.meta.url);
const source = (path) => readFileSync(new URL(path, game), 'utf8');
const helpers = vm.runInNewContext([
  source('js/utils/PhonicsWords.js'),
  source('js/utils/PhonicsFamilies.js'),
  source('js/controllers/PhonicsShop.js'),
  '({ PHONICS_FAMILIES, PHONICS_WORDS, PHONICS_SOUND_BY_LETTER, PHONICS_EFFECTS, PHONICS_FAMILY_WORD_COUNT, newFamilyProgress, normalizeFamilyProgress, advanceFamily, getFamilyEquation, getFamilyWordClip, buyPhonicsCosmetic, normalizePhonicsEquipment, phonicsParticlePosition })',
].join('\n'));
const plain = (value) => JSON.parse(JSON.stringify(value));
const catalog = JSON.parse(source('phonics-shop-catalog.json'));
const families = [
  'ET SET BET GET LET MET NET PET WET', 'AM SAM AM DAM RAM HAM JAM YAM', 'AT AT SAT BAT MAT CAT HAT RAT FAT',
  'AN CAN MAN FAN PAN RAN TAN VAN', 'IG BIG DIG FIG PIG RIG WIG', 'OP TOP HOP MOP POP COP STOP', 'UN FUN RUN SUN BUN GUN NUN',
];

test('family curriculum preserves the ordered families, spellings, rimes and consecutive phonemes', () => {
  const actual = helpers.PHONICS_FAMILIES;
  assert.equal(actual.length, 7);
  let count = 0;
  for (const [index, line] of families.entries()) {
    const [ending, ...words] = line.split(' ');
    const family = actual[index];
    assert.equal(family.ending, ending);
    assert.deepEqual(plain(family.words).sort(), words.sort());
    for (const word of family.words) {
      const puzzle = helpers.getFamilyEquation(family, word);
      assert.equal(puzzle.onset + puzzle.familyEnding, word);
      assert.equal(puzzle.letters.join(''), word);
      assert.ok([...word].every((letter) => helpers.PHONICS_SOUND_BY_LETTER[letter]));
      if (['AM', 'AT'].includes(word)) assert.equal(puzzle.onset, '');
      if (word === 'STOP') {
        assert.equal(puzzle.onset, 'ST');
        assert.deepEqual(plain(puzzle.letters), ['S', 'T', 'O', 'P']);
      }
      count++;
    }
  }
  assert.equal(count, 48);
  assert.equal(helpers.PHONICS_FAMILY_WORD_COUNT, count);
  assert.equal(helpers.PHONICS_WORDS.some(({ word }) => word === 'STOP'), false);
});

test('only the current successful word advances, and a saved position resumes through all seven families', () => {
  let cursor = helpers.newFamilyProgress();
  assert.equal(helpers.advanceFamily(cursor, 'APPLE'), cursor);
  for (const [familyIndex, family] of helpers.PHONICS_FAMILIES.entries()) {
    for (const [wordIndex, word] of family.words.entries()) {
      assert.deepEqual(plain(cursor), { family: familyIndex, word: wordIndex });
      const next = helpers.advanceFamily(cursor, word);
      assert.equal(helpers.advanceFamily(next, word), next);
      cursor = helpers.normalizeFamilyProgress(plain(next));
    }
  }
  assert.deepEqual(plain(cursor), { family: 7, word: 0 });
  assert.equal(helpers.advanceFamily(cursor, 'SET'), cursor);
  assert.deepEqual(plain(helpers.normalizeFamilyProgress({ family: 10, word: -1 })), { family: 0, word: 0 });
});

test('each family word, onset and rime has a cached recording', () => {
  const tracks = ['family/complete', 'family/correct', 'family/retry', 'family/spell', 'family/endings/st'];
  for (const family of helpers.PHONICS_FAMILIES) {
    const ending = family.ending.toLowerCase();
    tracks.push('family/intro/' + ending, 'family/finish/' + ending, 'family/endings/' + ending);
    for (const word of family.words) tracks.push(helpers.getFamilyWordClip(word));
  }
  for (const clip of new Set(tracks)) {
    assert.ok(statSync(new URL('Voice/Phonics/' + clip + '.mp3', game)).size > 1500, clip);
  }
});

test('standalone purchases are atomic transformations with exact charging and idempotent ownership', () => {
  const item = catalog.find((entry) => entry.id === 'block-wood');
  const previous = Object.freeze({ balance: item.price, owned: Object.freeze([]) });
  const receipt = helpers.buyPhonicsCosmetic(previous, item);
  assert.equal(receipt.reason, 'bought');
  assert.deepEqual(plain(receipt.wallet), { balance: 0, owned: [item.id] });
  assert.equal(previous.balance, item.price);
  assert.equal(helpers.buyPhonicsCosmetic(receipt.wallet, item).reason, 'already_owned');
  assert.deepEqual(plain(helpers.buyPhonicsCosmetic(receipt.wallet, catalog[1]).wallet), plain(receipt.wallet));
  assert.equal(helpers.buyPhonicsCosmetic(receipt.wallet, catalog[1]).reason, 'insufficient_points');
  assert.equal(helpers.buyPhonicsCosmetic(previous, { ...item, price: -5 }).reason, 'invalid');
});

test('all 42 products have distinct implementations and three independent durable equipment slots', () => {
  assert.equal(new Set(catalog.map(({ id }) => id)).size, 42);
  const css = source('css/phonics-expansion.css');
  for (const [slot, size] of Object.entries({ block: 15, border: 12, effect: 15 })) {
    const items = catalog.filter((item) => item.slot === slot);
    assert.equal(items.length, size);
    const patterns = new Set();
    for (const item of items) {
      assert.ok(Number.isSafeInteger(item.price) && item.price > 0);
      const id = item.id.slice(slot.length + 1);
      if (slot === 'effect') {
        assert.ok(helpers.PHONICS_EFFECTS[id]);
        const { count, motion, marks } = helpers.PHONICS_EFFECTS[id];
        assert.ok(count >= 9 && count <= 30);
        assert.ok(helpers.phonicsParticlePosition(motion, 2, count, 0.7).every(Number.isFinite));
        patterns.add(motion + marks.join(''));
      } else {
        const marker = "[data-" + slot + "-design='" + id + "'] {";
        assert.ok(css.includes(marker), marker);
        patterns.add(css.split(marker)[1].split('}')[0].trim());
      }
    }
    assert.equal(patterns.size, size);
  }

  const premium = catalog.filter((item) => item.premium);
  const maxStandardPrice = Math.max(...catalog.filter((item) => !item.premium).map((item) => item.price));
  assert.equal(premium.length, 3);
  for (const item of premium) {
    assert.ok(item.price > maxStandardPrice && item.slot === 'block');
    for (let angle = 0; angle < 5; angle++) {
      assert.ok(statSync(new URL('Art/PhonicsBlocks/' + item.id.slice(6) + '-' + angle + '.webp', game)).size > 1000);
    }
  }

  const owned = ['block-wood', 'border-rainbow', 'effect-sparkle'];
  const equipped = { slots: {
    block: { id: owned[0], enabled: true },
    border: { id: owned[1], enabled: false },
    effect: { id: owned[2], enabled: true },
  }, lowEffects: true };
  const saved = JSON.parse(JSON.stringify(helpers.normalizePhonicsEquipment(equipped, owned)));
  assert.deepEqual(saved, equipped);
  assert.equal(helpers.normalizePhonicsEquipment(saved, owned.slice(1)).slots.block.id, null);
  assert.equal(helpers.normalizePhonicsEquipment(saved, owned).slots.border.id, 'border-rainbow');
});
