# Booster Math verification

## Math adventure and desk audio

Run `npm run test:booster-math` for the math, save, cross-tab conflict, inventory, offline catalog and import checks. Run `npm run booster:balance` for seeded drop and progression simulations. The one-million-draw run returned 549,605 Common, 250,286 Uncommon, 119,923 Rare, 60,283 Epic, 18,020 Legendary and 1,883 Mythic, including 94 secrets. Guaranteed gifts are counted separately from free draws.

`npm run test:booster-adventure` exercises the timed and practice paths, paused reload, results, reveal, replay, ×7, shop, inventory, crafting and customization with touch emulation. Screen sizes range from 320×568 to 1440×900. Short screens and expanded lists use contained scrolling. A browser engine run does not establish physical phone, speaker or vibration behavior.

The local guest tests use a fresh browser profile. The game has a local wallet and IndexedDB save per origin. A shipping Android update must preserve the application ID and signing lineage. Test in place with a previously installed version and check saved state before and after.

## Sound and question pacing update

Verified December 9, 2026 on Windows under `/homeschool-app/`. The source and built game directories matched across 66 files totaling 4,551,047 bytes. SHA-256 over each sorted relative path, a zero byte and its file contents was `e9379d1a2d6e329ac932632c8ab2dceea20e4cec10bce9db3428f14930067c72`.

- Six math and progression tests passed, including 40,000 equations, beginner warm-ups, duplicate submissions and existing saves.
- The Chromium journey covered immediate retries, saved manual pacing, automatic progression through the fifth question to an earned pack, export/import and offline play. The updated journey captured 23 states at five viewport sizes. Chromium and WebKit touch emulation passed automatic advancement, rotation and resume.
- In a same-origin host iframe, Chromium produced a measurable output signal for all eight effects and the looping arena track. Host mute and local effects mute suppressed new cues. Host pause held the correct-answer screen and resume advanced it. All nine MP3s decoded after an offline reload.
- The local Windows WebKit test build exposed neither Web Audio constructor. Speaker output and physical mobile devices remain unverified.
- The production build, 85-entry catalog audit and pack recovery suite passed. The throttled, warm reload returned to an interactive question in 203 ms.

## Initial game verification

The initial December 9 build contained 57 files totaling 4,170,262 bytes. Its game directory digest was `97e5ece6cdb9a3877e921b33daa5bec4499e151cf3bd6e8683a5169cb0f207ed`. The original worktree base was `b2fc1e8`.

| Check | Result |
| --- | --- |
| Node math and progression suite | Five tests passed. An independent solver checked 40,000 questions across every mode and difficulty, four distinct numeric answers, randomized answer position and beginner number bounds. Tests covered retries, quests, XP, level changes, six series, challenges, migration and rejection of invalid saves. |
| Build and catalog | Production build passed. The catalog audit recognized 85 entries with zero blocking errors. The production dependency audit reported zero vulnerabilities at test time. Vite reported its large-chunk advisory for the host bundle. |
| App entry | A guest selected Games, opened Booster Math from its catalog tile, resumed the round in the host iframe and exited through Settings. |
| End-to-end learning | Edited a profile and avatar, chose a mode and difficulty, counted and regrouped crystals, retried an incorrect answer, resumed after a refresh, earned a pack and saved it for later. |
| Card collection | Opened the saved pack, flipped cards, inspected all five results, checked duplicates, favorited a card, searched and filtered the album, and zoomed card art. |
| Recovery | Two tabs tried to open the same earned pack. Reloading during the opening and after a legendary flip preserved six consumed packs and exactly thirty cards. Seam and card swipes worked with a mouse pointer. |
| Player data | Exported the actual save, reset after confirmation, re-imported it, dismissed a separate reset and rejected invalid input. Difficulty, favorites, inventory and learning totals persisted. |
| Offline | After the service worker finished caching, Chromium reloaded offline, displayed the album and accepted a math answer. |
| Performance | A warm cached reload returned to an interactive timed question in under 0.3 seconds with Chromium CPU throttled fourfold. The network profile used 125 ms latency and 192 KiB/s download. |
| Layout and accessibility | Captured 24 states at 360×800, 390×844, 412×915, 768×1024 and 1440×900. The main journey asserted document and content widths and fixed shell height. The home accessibility scan reported zero violations and page errors. Keyboard activation, reduced motion and touch emulation worked. |
| Device-sensitive paths | Desktop Chromium and local Chromium/WebKit touch emulation exercised answering, landscape rotation and refresh. Local WebKit is an engine test. |

The dynamic album, adventure map, learning dashboard, settings and expanded visual models can scroll inside the main region. Navigation remains reachable. Short landscape viewports and larger content retain access through the same region. The screenshots in the Downloads QA folder include all five requested sizes.

## Remaining verification at the time of the initial build

BrowserStack accepted account authentication and listed physical devices, then rejected the iPhone session with “Automate testing time expired.” No remote session ID was issued. ADB listed no connected device. Physical iPhone, Android and tablet behavior, real touch and keyboard ergonomics, speaker output, native-shell lifecycle and installation from a mobile browser remain unverified. Online authenticated accounts and live deployment were outside this local build. Device storage and music settings are local to each browser origin.
