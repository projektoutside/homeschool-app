import { modes } from './catalog.mjs';
import { newJourney } from './vault.mjs';
import { newBoard } from './jobs.mjs';
import { resetVersion } from './first-reset.mjs';

// One starting save for a new player, a new season and a voluntary restart.
export const season = 1;
export const startingCash = 10000;
export const defaultSet = 'base1';
export const defaultHomeMusic = 28;
export const localDay = (now = new Date()) =>
  [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
const counts = () =>
  Object.fromEntries(
    Object.keys(modes).map((id) => [id, { solved: 0, attempts: 0, first: 0 }]),
  );
export const newDay = () => ({
  date: localDay(),
  solved: 0,
  add: 0,
  sub: 0,
  claimed: [],
});
export function fresh() {
  return {
    version: 1,
    revision: 0,
    journey: { ...newJourney(), cashCents: startingCash },
    name: 'Player',
    avatar: 0,
    xp: 0,
    gems: 0,
    streak: 0,
    solved: 0,
    attempts: 0,
    opened: 0,
    best: 0,
    stage: 0,
    stats: counts(),
    history: [],
    owned: {},
    selected: defaultSet,
    favorites: [],
    packs: [],
    summons: [],
    productOpens: {}, // Legacy receipt only. Never redeem this as inventory.
    session: null,
    reveal: null,
    daily: newDay(),
    badges: [],
    settings: {
      jobs: newBoard(),
      difficulty: 0,
      music: 0,
      homeMusic: defaultHomeMusic,
      sound: 45,
      motion: 'system',
      quality: 'full',
      holo: true,
      photosOnly: false,
      hints: true,
      haptics: true,
      autoAdvance: true, // Retained for older save readers. All rounds now advance automatically.
      autoToss: false,
      autoSellTiers: [],
      autoSellCents: 0,
      season,
      firstReset: resetVersion,
      completedSets: [],
      openedSetBoxes: [],
      dexHistory: {},
      wants: [],
      binderCards: [],
      trophyCard: null,
      contrast: false,
    },
  };
}
