# Booster Math leaderboard

The direct link and guest launches use the existing device save. The random owner key stays in site storage. A browser profile, an installed Android app and a second browser can each have a different guest on the same device. Clearing local app or site data can lose guest access. Export saves before clearing storage.

A signed-in launch through XiO requests a short-lived game ticket from the same-origin Hub. Only the Hub sends its session to the Cloudflare Worker. The Worker verifies it with the configured Supabase project before issuing the ticket. Keep the project host in the Worker aligned with the production Hub. An unavailable identity provider leaves the cloud game locked. Playing as a guest opens the separate local game.

On first registration, a player can choose to copy existing progress from this device. That creates an independent account save. Personal card photos and uploaded wallpapers stay local. Later sign-ins load the account save. Use one device at a time. Stale writes are refused and the game offers to reload the newer version. An offline change has to reach the server before another device can see it.

## Public data

Players can type or edit a public nickname of up to 20 characters. The service still reads older preset names. Basic checks block obvious links and long numbers, but cannot identify every real name or inappropriate nickname. Registering a nickname reserves it privately. A player joins the public board when the service receives points, cash, a positive collection value, a trophy or a saved Binder card. Once ranked, they stay listed when offline or after spending their balance. The service adds no computer players. Guest activity comes from the game client and cannot prove a unique person is playing. Opening a desk reveals only its catalog trophy, preset wall, visible props, totals and saved Binder slots. The game sends no private progress for guests. Never put account credentials into a game export or a URL.

The board receives change notices over a WebSocket and refreshes by polling during reconnection. The Worker limits writes and checks ownership, versions and public fields. Points, prices and collections originate in local gameplay, so these rankings are for fun. Do not award real prizes from them.

## Trading

The signed-in `/trades` endpoint uses the existing XiO ticket, league database and save version. Posting moves the offered copies into a single open request. Acceptance swaps the acceptor's spares with those held cards and marks the request ready to collect. Only the requester can cancel an open request or collect a filled one. Each action commits the request and the acting player's save together. This keeps an offline requester's game intact. After an uncertain response, reload the account save before trying again.

Only bundled prints can be traded. A stack's holo finish stays with the player keeping the last copy. Trades use the game's estimated starting prices and grant no cash or points. Local quotes may differ between devices. The service checks copies against the saved game, which can still come from local play or a save import. These are game collectibles only.

The player view uses `/trades?player=<id>` with the same ticket. It shows only that player’s open request, even when the offer is outside the first page of the trade list. The usual review and acceptance checks still apply.

## Desk invitations

Both players must be signed in and ranked. The Worker accepts a recipient ID and a fixed action at `/nudges`. The sender comes from the ticket. A public socket update announces an inbox change without player details. Only the recipient can retrieve or dismiss their invitations. Visiting opens the existing public desk. There is no free text or device push notification.

An invitation expires after 24 hours. Dismissal leaves the 24-hour repeat limit in place. Each sender can send five invitations in a rolling hour. Expired entries are cleared on the next send. The desk shows the newest invitation first and fetches up to 20 at a time.

## Local checks

Run Wrangler with `deploy --dry-run -c workers/booster-league/wrangler.jsonc --outdir <temporary-folder>` and set `LEAGUE_JS` to the bundled worker.js. Use Wrangler's Miniflare package via `MINIFLARE` if unavailable at the project root.

- `node scripts/boosterMath.leagueWorker.mjs` checks the Worker and rejects invalid requests.
- With the game running on loopback at port 5196, run `node scripts/boosterMath.leagueWorker.mjs --ui`. This starts a temporary Worker on port 8796 with two synthetic identities. It exercises account restore, device separation, conflicts, read-only visits and real-time sorting in Chromium and WebKit.
- With the same local setup, `node scripts/boosterMath.leagueWorker.mjs --ui --trades` checks the name and trophy buttons, invitations, a four-for-one swap from the player view, both price comparisons, cancellation, account restore and retry. The picker scrolls within the dialog for long lists. The whole panel can scroll on short screens and at zoom.
- The other single-player browser suites supply a local profile fixture to avoid writing to the shared leaderboard.

Run the Worker separately from the Pages build. Keep the production service URL in the Hub and the game in sync. Never enable the local fixture binding on Cloudflare.
