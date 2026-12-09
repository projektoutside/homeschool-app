# Booster Math verification

Verified December 9, 2026 on Windows against the production build served under `/homeschool-app/`. The game directory contains 57 files totaling 4,170,262 bytes. The digest of sorted relative paths and their bytes is `97e5ece6cdb9a3877e921b33daa5bec4499e151cf3bd6e8683a5169cb0f207ed`. Source and production game directories matched. The original worktree base was `b2fc1e8`.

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

## Remaining verification

BrowserStack accepted account authentication and listed physical devices, then rejected the iPhone session with “Automate testing time expired.” No remote session ID was issued. ADB listed no connected device. Physical iPhone, Android and tablet behavior, real touch and keyboard ergonomics, speaker output, native-shell lifecycle and installation from a mobile browser remain unverified. Online authenticated accounts and live deployment were outside this local build. Device storage and music settings are local to each browser origin.
