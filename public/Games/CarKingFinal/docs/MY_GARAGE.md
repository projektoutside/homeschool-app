# My Garage

Open **My Garage** from Car King's title screen or round results. Correct quiz answers earn 10 wallet points. The 2023 Prius costs 120. The marketplace contains 23 everyday cars, five sport cars and six supercars from model years 2010–2023. Select **Save for this car** to track the remaining points and number of correct guesses from the garage. Buying the car clears the goal. Previously purchased cars, including retired models, keep their parts, records and championship eligibility. Reinstalling an owned part or returning to the factory setup is free.

The MX-5 Miata Club, WRX Premium, 370Z Sport and GR Supra 3.0 bridge the gap between everyday cars and supercars, from 730 to 1,390 points. New color choices start at 30 points. Lightweight panels are the first weight upgrade at 100 points. Competition panels, close-ratio gears and charge cooling provide further gains on compatible cars. The workbench previews the expected quarter-mile time before purchase.

Each car has its own Bronze, Silver and Gold time trial. Match its stock elapsed time for Bronze, improve by 2.5% for Silver and by 5% for Gold. The garage reads the fastest saved official run, so previously earned records count. Reaction time affects the head-to-head result independently.

## Spotter Sprint and championships

**Spotter Sprint** deals five different showroom models. Players tap an answer at their own pace and earn the usual 10 points for each correct identification. The notebook shows the cars they saw, their answers’ outcomes and a fact about each model. Open a notebook entry to find that exact car in the marketplace. A sprint uses the existing car recordings and restores the player's usual input setting afterward.

Open **Championship cups** in the garage or at the drag strip. Everyday cars enter the Hometown Cup, sport cars enter the Harbor Invitational at Port Azure, and supercars enter the Alpine Crown at Summit Airfield. Each series lasts three heats. Win the matchup for one star and meet the displayed elapsed-time target for another. Finish to earn Bronze, collect three stars for Silver or five for Gold. Medal prizes pay once per cup, with the difference paid when players improve their medal. Players can upgrade or switch to another eligible car between heats. Official results, cup standings and in-progress races use the existing player save.

After an official run, **Race your ghost** compares the current build with the quickest recorded run for that car, including its original wheels, paint, upgrades and reaction time. Practice and replay leave points, medals and personal records intact. An older elapsed-time record remains on the timeslip while the first new official run supplies the recorded ghost.

## Play and persistence

**Drag Strip** on the title screen opens the staging area. An exhibition lets new players watch two AI racers before buying a car. Official races rotate six named drivers and avoid the two most recent opponents and vehicles. The match considers class and performance. Higher licenses bring tuned rivals. Drivers have distinct reaction times and acceleration profiles.

Every official finish earns one reputation point, or three for a win. Club, Regional and Pro licenses pay one-time prizes of 100, 240 and 600 points at 8, 24 and 56 reputation. These prizes are separate from the daily race purse. The staging area recommends an upgrade using its predicted time gain and the player's budget. The timeslip includes 60-foot, 330-foot, eighth-mile and 1,000-foot splits. Replays and exhibitions do not spend points or change records.

Select an owned car to inspect its simulated performance, preview fitted parts, change its paint and finish or enter a quarter-mile race. Each purchase shows the resulting balance before confirmation. The points awarded per finish are 12 for a win and 4 otherwise, up to 60 per UTC day. The reaction time plus the elapsed time decides the result. The personal record is each car's quickest elapsed time. A race interrupted by closing the garage or refreshing can be resumed. Installed parts are captured at staging.

The standalone game uses a persistent device wallet. The embedded guest uses the homeschool app's existing device wallet and its ledger lock. These are separate player profiles. Signed-in ownership, selections, builds, records and races live in the user's account. The account garage requires a connection and never spends from a guest wallet as a fallback. Numerical performance values are game calibrations for the listed trim.

## Release order

Apply the updated wallet SQL before releasing the website, installed web app and Android build. The prior RPC accepts ordinary races and does not understand cup entries. Existing clients can still stage and finish ordinary races after the migration. An already-staged race settles under the original rules, and its player lane becomes available for ghost practice.

## Account provisioning

Homeschool Hub uses its existing Supabase sign-in and Neon Free for the shared wallet and garage. Enable the Neon Data API with the Hub issuer's public JWKS URL and the `authenticated` audience. Leave blanket public-schema grants off. Generate the migration with `node scripts/neonGarageSchema.mjs`, run the output as the database owner, then refresh the Data API schema cache. Set the Pages repository variable `VITE_NEON_POINTS_API_URL` to the HTTPS Data API endpoint ending in `/rest/v1`. The client sends the signed-in player's access token. The private player table stores only their existing UUID. When fulfilling a verified account erasure, remove that UUID from `wallet_private.players` to cascade deletion of their wallet, ledger and garage.

For an installation hosting both auth and game data on Supabase, leave the Neon URL unset and apply `supabase/schema.sql` followed by `supabase/car-king-garage.sql`. Both backends use the same transaction functions. The server sets prices, checks ownership and settles purchases and race rewards atomically.

## Model references

The eight new showroom profiles use the existing quiz families’ recordings. The new images identify the dated trims. Quarter-mile times, tuning gains and point prices are game calibrations. The factory model references are grouped below.

- Everyday models. [Honda Civic Hatchback specifications](https://hondanews.com/en-US/honda-automobiles/releases/release-abdd33728c044217ba85db3c233b2483-2020-civic-hatchback-specifications-features) · [Jeep Wrangler buyer’s guide](https://www.stellantisfleet.com/content/dam/fca-fleet/na/fleet/en_us/shopping-tools/brochures-literature/docs/2020-Buyer%27sGuide.pdf)
- Sport models. [Mazda MX-5 specifications](https://news.mazdausa.com/download/2019-Mazda-MX-5-Spec-Deck.pdf) · [Subaru WRX overview](https://subarumedia.iconicweb.com/mediasite/specs/20_WRX_-AAG-FINAL.pdf) · [Nissan 370Z Coupe press kit](https://usa.nissannews.com/en-US/releases/us-2020-nissan-370z-coupe-press-kit) · [Toyota GR Supra introduction](https://pressroom.toyota.com/getting-to-know-the-all-new-2020-toyota-gr-supra/)
- Supercars. [Nissan GT-R press kit](https://usa.nissannews.com/en-US/releases/2020-nissan-gt-r-press-kit) · [Audi R8 V10 Coupé specifications](https://uploads.audi-mediacenter.com/system/production/car_motorizations/335/file_de/824cd6b831b620f3969a43e61549348b22b8d6e6/Technische_Daten_Audi_R8V10_Coupe_419kW.pdf)

## Art and layout

Choose **Customize → Rims** to browse wheel faces, preview them on both axles and buy a set for the selected car. The rim inventory scrolls inside the parts panel. Factory wheels and previously purchased sets can be reinstalled for free. Rim styles are cosmetic.

Quarter-mile estimates use the same performance calculation as the race. The shop shows stock times for cars you can buy and installed times for cars you own. Upgrade previews show the proposed time before you spend points. The timing slip compares the estimated and measured runs for both lanes using the builds that raced.

The scoped `AGENTS.md` and `garage/style-lock.json` govern new art. The catalog scrolls inside its own inventory region. The parts panel and timeslip scroll on short or zoomed screens to keep controls and complete values reachable. Tools use the same vehicle renderer for collection, workshop, staging and racing. Reduced motion preserves the written countdown and timing display while holding the camera and wheels still.

## Checks

Run `node --test scripts/carKingGarage*.test.mjs scripts/carKingAndroidStability.test.mjs scripts/pointsPolicy.test.mjs` and `python scripts/review-car-king-art.py`. The tests cover catalog and asset drift, wheel registration, compatible parts, ownership and repeat purchases, race timing and records, daily caps, account isolation and wallet settlement. The SQL test runs against a disposable PostgreSQL engine. Test the host guest route and standalone entry on each supported class of display.
