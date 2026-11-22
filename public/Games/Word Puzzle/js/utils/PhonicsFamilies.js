// Onsets are letters before the shared vowel and final consonant. ST is two phonemes.
const PHONICS_FAMILIES = [
    { ending: 'ET', icon: '🪁', color: 'pink', words: ['SET', 'BET', 'GET', 'LET', 'MET', 'NET', 'PET', 'WET'] },
    { ending: 'AM', icon: '🍓', color: 'pink', words: ['AM', 'SAM', 'DAM', 'RAM', 'HAM', 'JAM', 'YAM'] },
    { ending: 'AT', icon: '🐱', color: 'gold', words: ['AT', 'SAT', 'BAT', 'MAT', 'CAT', 'HAT', 'RAT', 'FAT'] },
    { ending: 'AN', icon: '🚐', color: 'gold', words: ['CAN', 'MAN', 'FAN', 'PAN', 'RAN', 'TAN', 'VAN'] },
    { ending: 'IG', icon: '🐷', color: 'lavender', words: ['BIG', 'DIG', 'FIG', 'PIG', 'RIG', 'WIG'] },
    { ending: 'OP', icon: '🫧', color: 'aqua', words: ['TOP', 'HOP', 'MOP', 'POP', 'COP', 'STOP'] },
    { ending: 'UN', icon: '☀️', color: 'gold', words: ['FUN', 'RUN', 'SUN', 'BUN', 'GUN', 'NUN'] }
];
const PHONICS_FAMILY_REWARD = 18;
const PHONICS_FAMILY_NEW_WORDS = new Set(['SAM', 'FAT', 'STOP', 'GUN', 'NUN']);
const PHONICS_FAMILY_WORD_COUNT = PHONICS_FAMILIES.reduce((sum, family) => sum + family.words.length, 0);

function newFamilyProgress() {
    return { family: 0, word: 0 };
}

function normalizeFamilyProgress(raw) {
    const family = Number.isInteger(raw?.family) && raw.family >= 0 && raw.family <= PHONICS_FAMILIES.length
        ? raw.family : 0;
    const words = PHONICS_FAMILIES[family]?.words;
    const word = words && Number.isInteger(raw?.word) && raw.word >= 0 && raw.word < words.length ? raw.word : 0;
    return { family, word };
}

function advanceFamily(progress, solvedWord) {
    const family = PHONICS_FAMILIES[progress.family];
    if (family?.words[progress.word] !== solvedWord) return progress;
    if (progress.word + 1 < family.words.length) return { family: progress.family, word: progress.word + 1 };
    return { family: progress.family + 1, word: 0 };
}

function getFamilyEquation(family, word) {
    const letters = [...word];
    return {
        type: 'word_unscramble',
        difficulty: 'phonics',
        word,
        letters,
        scrambledLetters: letters,
        category: `-${family.ending}`,
        familyEnding: family.ending,
        onset: word.slice(0, -family.ending.length)
    };
}

function getFamilyWordClip(word) {
    return `${PHONICS_FAMILY_NEW_WORDS.has(word) ? 'family/words' : 'words'}/${word.toLowerCase()}`;
}
