# Booster Math

Open **Games → Booster Math** in Homeschool Hub. Play five questions to earn a sealed pack, swipe its seam, then flip five creature cards. The first draw guarantees a missing creature while the selected series is incomplete. Six packs in any series guarantee all six of its creatures.

## Run the project

From the repository root, install dependencies with `npm ci`. Start development with `npm run dev`. Select **Play as Guest** at the app sign-in screen, open **Games**, and select **Booster Math**. The standalone development entry is `/Games/BoosterMath/index.html`.

```powershell
node --test scripts/boosterMath.test.mjs
npm run audit:games
npm run build
npm run preview -- --host 127.0.0.1 --port 43179 --strictPort --base /homeschool-app/
```

Visit the [app preview](http://127.0.0.1:43179/homeschool-app/) or the [standalone game](http://127.0.0.1:43179/homeschool-app/Games/BoosterMath/index.html). The integrated static application is in `dist/`. To serve just the standalone production game on Windows, open a terminal in the delivered `Standalone game` folder, run `py -3 -m http.server 8080 --bind 127.0.0.1`, and open [Booster Math](http://127.0.0.1:8080/). Press Ctrl+C to stop the server.

## Browser verification

With the preview running, use an installed Playwright runtime with Chromium and WebKit. The suites follow the repository's `PLAYWRIGHT_MODULE` convention and also support a locally resolvable `playwright` package.

```powershell
$env:PLAYWRIGHT_MODULE='file:///C:/Users/Xator/.codex/mcp/browser-coding/1.0.0/node_modules/playwright/index.mjs'
$env:BOOSTER_ROOT='http://127.0.0.1:43179/homeschool-app/'
$env:BOOSTER_QA='D:/DDownloads/Booster Math/QA/Screens'
node scripts/boosterMath.browser.mjs
node scripts/boosterMath.recovery.mjs
```

## Architecture

The app catalog entry lives in `src/data/content/math.ts`. The normal catalog build regenerates `src/generated/contentCatalog.ts`. The browser loads `public/Games/BoosterMath/index.html` through the existing game host. The game uses native ES modules and adds zero runtime dependencies.

| Module | Responsibility |
| --- | --- |
| `catalog.mjs` | Six series, creature artwork, card numbers, rarity weights, rewards and selectable modes |
| `math.mjs` | Deterministic problems, distractors, fraction reduction, explanations and counting models across eight modes and five difficulties |
| `progress.mjs` | Round transitions, achievements, quests, inventory, mastery, imports and schema migration |
| `store.mjs` | IndexedDB transactions and a revision check for concurrent edits |
| `game.mjs`, `ui.mjs`, `game.css` | Navigation, accessible controls, gestures, persistent feedback, album views and animated presentations |
| `audio.mjs` | Local ElevenLabs samples, separate volume controls, host mute/volume and lifecycle handling |
| `sw.js`, `manifest.webmanifest` | Game-scoped static caching and standalone PWA metadata |

Each browser origin has one local player slot. Switching profiles uses export and import. Earned cards, learning history and preferences stay on the device. Opening a pack consumes it, adds its cards, records duplicates and saves the reveal cursor in one transaction. The current math question restores from its seed. A corrupt local record is retained under the recovery key before a fresh profile is created. Exports use version 1.

Five correct answers charge a standard pack. Correct answers move on after a 1.25-second confirmation, including the final answer. Turn off automatic progression in Settings for self-paced reading. After a miss, read the hint and choose another answer immediately. The first five Beginner successes in each skill use smaller numbers. Practice awards XP, ten-question challenges award packs, and optional daily quests award gems. The adventure has eighteen stages. An adjustable pace challenge awards a bonus when its time goal is met. The round can still be completed after that goal.

The standalone service worker caches the game after the first successful online visit. Serve over HTTPS or localhost. When updating shipped runtime assets, advance the game cache version in `sw.js`.

## Art and sound

The collector layout uses the 36 original WebP illustrations. `collectibles.mjs` and `collectibles.css` build card faces, foil wraps and emblems from the catalog. The finish follows the existing rarity. Each set has six slots in My Cards. Tap a set to filter the binder, then tap it again to show all sets. The last three favorites appear on Home, with featured creatures filling empty spaces. In practice mode a featured card takes the place of the earnable pack.

The original “Create Math Game UI” concepts, stadium and pack files remain available as references. Eight ElevenLabs effects cover taps, answers, foil, reveals and milestones. A ninth asset supplies the optional looping arena music. The MP3s are cached for offline playback.

Fredoka SemiBold is used for headings, math problems and key controls. Nunito Sans ExtraBold is used for instructions and smaller labels. Both fonts are cached for offline play. Their licenses are in `public/Games/BoosterMath/fonts/`.

The following images show the original design before the collector layout. Runtime equations, odds and rewards come from the game code.

- [Core game guide](guide.webp)
- [Learning guide](learning-guide.webp)
- [Collection guide](collection-guide.webp)
- [Home through pack opening](screens-1.webp)
- [Reveals, album and learning screens](screens-2.webp)
- [Validation and remaining coverage](QA.md)
