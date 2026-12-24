# Booster Math leaderboard

The direct link and guest launches use the existing device save. The random owner key stays in site storage. A browser profile, an installed Android app and a second browser can each have a different guest on the same device. Clearing local app or site data can lose guest access. Export saves before clearing storage.

A signed-in launch through XiO requests a short-lived game ticket from the same-origin Hub. Only the Hub sends its session to the Cloudflare Worker. The Worker verifies it with the configured Supabase project before issuing the ticket. Keep the project host in the Worker aligned with the production Hub. An unavailable identity provider leaves the cloud game locked. Playing as a guest opens the separate local game.

On first registration, a player can choose to copy existing progress from this device. That creates an independent account save. Personal card photos and uploaded wallpapers stay local. Later sign-ins load the account save. Use one device at a time. Stale writes are refused and the game offers to reload the newer version. An offline change has to reach the server before another device can see it.

## Public data

Players can type or edit a public nickname of up to 20 characters. The service still reads older preset names. Basic checks block obvious links and long numbers, but cannot identify every real name or inappropriate nickname. Registering a nickname reserves it privately. Points, cash, a positive collection value, a trophy, a saved Binder card or a Want Card make the player visible on the board. Once ranked, they stay listed when offline or after spending their balance. The service adds no computer players. Guest activity comes from the game client and cannot prove a unique person is playing. Opening a desk reveals its catalog trophy, preset wall, visible props, totals, saved Binder slots and Want Cards. Never put account credentials into a game export or a URL.

The public desk lists up to four distinct, unowned prints. The game fetches `/trades?wants=1` while opening packs to highlight other players’ wishes. This returns only distinct IDs, excluding the viewer’s own list. The existing private request signal stays separate. A change notice refreshes the list without interrupting a flip.

The board receives change notices over a WebSocket and refreshes by polling during reconnection. The Worker limits writes and checks ownership, versions and public fields. Points, prices and collections originate in local gameplay, so these rankings are for fun. Do not award real prizes from them.

## Trading

The `/trades` endpoint requires an existing player identified by an XiO ticket or a private guest key. A nickname alone never authenticates a player. Both kinds of players can trade together. Guests send available counts for eligible public Binder slots, capped at four per print, in the existing `spares` field. Their full save stays local. The Worker checks both sides before holding an offer and checks the recipient’s copies again at acceptance. A guest device protects stars, trophies and unfinished openings. The server verifies slot membership, visible trophies and limits but cannot prove ownership from a local save.

Existing guests advertise their available copies after the next Binder sync. The Worker keeps guest moves until the device acknowledges them with a matching receipt and save version. Each move is applied in the same local transaction as its receipt. This lets a guest recover a lost response or a reply that arrived while away. A guest must use the same app or browser profile. Exports do not carry the guest key.

Only the recipient can accept or decline a trade. Trade requests never expire and cannot be withdrawn. Acceptance swaps the held items for the requested items in both saved games. Declining returns the sender’s items and leaves the recipient’s save alone. The Worker uses the latest saves and commits all changes with the reply in one transaction, even when the sender is offline.

Gifts and trades share one outgoing slot. A gift contains one to four packs and an empty request. The sender can withdraw it before collection. Regular offers require one to four items per side, including mixed cards and packs. Each pack ID records a practice, booster or Master Ball pack and a bundled set. Only paid 1st Edition openings transfer. Legacy practice packs with XP and sealed set rewards stay with the owner. Packs add no card value.

Deploy the Worker before the game. Updated clients send `Accept: application/json; packs=1`. After an updated save, visitors can see eligible pack counts up to four per type. XiO stock comes from progress. Guests send a separate `packs` list, checked against the catalog and stored with private trade counts. Guest ownership and shop receipts still rely on the local save. Earlier clients only receive card offers. A pending guest pack receipt requires the updated game.

The trade table keeps one row per sender. The filled field uses 0 for pending, 1 for accepted and 2 for declined. The prices field records the sender's estimated totals when posting. The delivery field records the sender's new save version and delivery date. The next request replaces this receipt. Opening the result clears the badge and never moves cards. Older unclaimed replies settle at sign-in. Only the owner can cancel an unfilled legacy public offer.

When delivery is the only change since a sender's last save, the game can add those copies to local play in progress. The delivery ID in the same local save prevents duplicate additions. Other version conflicts still require reloading the newer game.

The XiO desk inbox at `/nudges` and guest trade inbox at `/trades?inbox=1` include an incoming count, newest sender and any reply to the player's outgoing request. The trade list, exact-print glow and player views are private to that player. Only XiO players can send desk invitations. The public socket sends change notices without trade details. Nudge cooldowns and expiration do not apply to trades.

Only bundled prints can be traded. A stack’s holo finish moves with its last copy. The private `held` field records the print, finish, acquisition date and original slot for last copies so a decline can restore them without overwriting a new pocket assignment. Trades use the game’s estimated starting prices and grant no cash or points. Local quotes may differ between devices. These are game collectibles only.

Visiting a Binder uses the same estimated USD prices as trade review. The full-card view checks the player’s current trade list before enabling Trade. The private inbox includes the other player’s public ID so links keep working across nickname changes. Older responses without an ID show plain text. No guest key or personal photo is shared.

## Desk invitations

Both players must be signed in and ranked. The Worker accepts a recipient ID and a fixed action at `/nudges`. The sender comes from the ticket. A public socket update announces an inbox change without player details. Only the recipient can retrieve or dismiss their invitations. Visiting opens the existing public desk. There is no free text or device push notification.

An invitation expires after 24 hours. Dismissal leaves the 24-hour repeat limit in place. Each sender can send five invitations in a rolling hour. Expired entries are cleared on the next send. The desk shows the newest invitation first and fetches up to 20 at a time.

## Local checks

Run Wrangler with `deploy --dry-run -c workers/booster-league/wrangler.jsonc --outdir <temporary-folder>` and set `LEAGUE_JS` to the bundled worker.js. Use Wrangler's Miniflare package via `MINIFLARE` if unavailable at the project root.

- `node scripts/boosterMath.leagueWorker.mjs` checks the Worker and rejects invalid requests.
- With the game running on loopback at port 5196, run `node scripts/boosterMath.leagueWorker.mjs --ui`. This starts a temporary Worker on port 8796 with two synthetic identities. It exercises account restore, device separation, conflicts, read-only visits and real-time sorting in Chromium and WebKit.
- Add `--wants` to check the four-card limit, public lists, removal, saving across reloads, exact-print glow and reduced motion.
- With the same local setup, `node scripts/boosterMath.leagueWorker.mjs --ui --trades` checks player visits, invitations, the private inbox, a four-for-one swap, both price comparisons, automatic return and delivery, account restore and retry. The picker scrolls within the dialog for long lists. The whole panel can scroll on short screens and at zoom.
- The other single-player browser suites supply a local profile fixture to avoid writing to the shared leaderboard.
- `node scripts/boosterMath.leagueWorker.mjs --ui --guests` covers two guests and a guest paired with an XiO player. It follows a name through the desk, prices and full card to a prefilled request, checks the four-card limit and verifies delivery after reconnecting or losing a trade response.
- `node scripts/boosterMath.leagueWorker.mjs --ui --packs` checks gifting, picking multiple copies, mixing cards and packs, reconnecting and opening a received practice pack with guests and an XiO frame.

Run the Worker separately from the Pages build. Keep the production service URL in the Hub and the game in sync. Never enable the local fixture binding on Cloudflare.
