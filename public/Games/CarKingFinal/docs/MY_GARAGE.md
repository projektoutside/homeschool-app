# My Garage

Open **My Garage** from Car King's title screen or round results. Correct quiz answers earn 10 wallet points. The 2023 Prius costs 120. The marketplace contains ten everyday cars and ten supercars from model years 2010–2023. Purchased cars and parts stay in the collection. Reinstalling an owned part or returning to the factory setup is free.

## Play and persistence

**Drag Strip** on the title screen opens the staging area. An exhibition lets new players watch two AI racers before buying a car. Official races rotate six named drivers and avoid the two most recent opponents and vehicles. The match considers class and performance. Higher licenses bring tuned rivals. Drivers have distinct reaction times and acceleration profiles.

Every official finish earns one reputation point, or three for a win. Club, Regional and Pro licenses pay one-time prizes of 100, 240 and 600 points at 8, 24 and 56 reputation. These prizes are separate from the daily race purse. The staging area recommends an upgrade using its predicted time gain and the player's budget. The timeslip includes 60-foot, 330-foot, eighth-mile and 1,000-foot splits. Replays and exhibitions do not spend points or change records.

Select an owned car to inspect its simulated performance, preview fitted parts, change its paint and finish or enter a quarter-mile race. Each purchase shows the resulting balance before confirmation. The points awarded per finish are 12 for a win and 4 otherwise, up to 60 per UTC day. The reaction time plus the elapsed time decides the result. The personal record is each car's quickest elapsed time. A race interrupted by closing the garage or refreshing can be resumed. Installed parts are captured at staging.

The standalone game uses a persistent device wallet. The embedded guest uses the homeschool app's existing device wallet and its ledger lock. These are separate player profiles. Signed-in ownership, selections, builds, records and races live in the user's account. The account garage requires a connection and never spends from a guest wallet as a fallback. Numerical performance values are game calibrations for the listed trim.

## Account provisioning

Homeschool Hub uses its existing Supabase sign-in and Neon Free for the shared wallet and garage. Enable the Neon Data API with the Hub issuer's public JWKS URL and the `authenticated` audience. Leave blanket public-schema grants off. Generate the migration with `node scripts/neonGarageSchema.mjs`, run the output as the database owner, then refresh the Data API schema cache. Set the Pages repository variable `VITE_NEON_POINTS_API_URL` to the HTTPS Data API endpoint ending in `/rest/v1`. The client sends the signed-in player's access token. The private player table stores only their existing UUID. When fulfilling a verified account erasure, remove that UUID from `wallet_private.players` to cascade deletion of their wallet, ledger and garage.

For an installation hosting both auth and game data on Supabase, leave the Neon URL unset and apply `supabase/schema.sql` followed by `supabase/car-king-garage.sql`. Both backends use the same transaction functions. The server sets prices, checks ownership and settles purchases and race rewards atomically.

## Art and layout

The scoped `AGENTS.md` and `garage/style-lock.json` govern new art. The catalog scrolls inside its own inventory region. The parts panel and timeslip scroll on short or zoomed screens to keep controls and complete values reachable. Tools use the same vehicle renderer for collection, workshop, staging and racing. Reduced motion preserves the written countdown and timing display while holding the camera and wheels still.

## Checks

Run `node --test scripts/carKingGarage*.test.mjs scripts/carKingAndroidStability.test.mjs scripts/pointsPolicy.test.mjs` and `python scripts/review-car-king-art.py`. The tests cover catalog and asset drift, wheel registration, compatible parts, ownership and repeat purchases, race timing and records, daily caps, account isolation and wallet settlement. The SQL test runs against a disposable PostgreSQL engine. Test the host guest route and standalone entry on each supported class of display.
