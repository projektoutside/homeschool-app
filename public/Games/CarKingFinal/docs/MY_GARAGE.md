# My Garage

Open **My Garage** from Car King's title screen or round results. Correct quiz answers earn 10 wallet points. The 2023 Prius costs 120. The marketplace contains ten everyday cars and ten supercars from model years 2010–2023. Purchased cars and parts stay in the collection. Reinstalling an owned part or returning to the factory setup is free.

## Play and persistence

Select an owned car to inspect its simulated performance, preview fitted parts, change its paint and finish or enter a quarter-mile race. Each purchase shows the resulting balance before confirmation. The points awarded per finish are 12 for a win and 4 otherwise, up to 60 per UTC day. The reaction time plus the elapsed time decides the result. The personal record is each car's quickest elapsed time. A race interrupted by closing the garage or refreshing can be resumed. Installed parts are captured at staging.

The standalone game uses a persistent device wallet. The embedded guest uses the homeschool app's existing device wallet and its ledger lock. These are separate player profiles. Signed-in ownership, selections, builds, records and races live in the user's account. The account garage requires a connection and never spends from a guest wallet as a fallback. Numerical performance values are game calibrations for the listed trim.

## Account provisioning

For a hosted installation apply the current `supabase/schema.sql` followed by `supabase/car-king-garage.sql` through the normal database release process. Both are repeatable. The first reserves the garage ledger namespace. The second creates the private profile table and authenticated RPC. The RPC serializes each user's profile and wallet, determines prices and opponent timing, checks vehicle and part ownership, and settles debit, ownership and rewards in the same transaction. Never deploy a client-supplied result or price as an account transaction.

## Art and layout

The scoped `AGENTS.md` and `garage/style-lock.json` govern new art. The catalog scrolls inside its own inventory region. The parts panel and timeslip scroll on short or zoomed screens to keep controls and complete values reachable. Tools use the same vehicle renderer for collection, workshop, staging and racing. Reduced motion preserves the written countdown and timing display while holding the camera and wheels still.

## Checks

Run `node --test scripts/carKingGarage*.test.mjs scripts/carKingAndroidStability.test.mjs scripts/pointsPolicy.test.mjs` and `python scripts/review-car-king-art.py`. The tests cover catalog and asset drift, wheel registration, compatible parts, ownership and repeat purchases, race timing and records, daily caps, account isolation and wallet settlement. The SQL test runs against a disposable PostgreSQL engine. Test the host guest route and standalone entry on each supported class of display.
