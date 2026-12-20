---
name: booster-math-companion
description: Build or revise a Pokémon desk companion in Booster Math, including supplied artwork, idle gestures, tap attacks, unlocks, upgrades and shop previews. Use for companion or animated Pokémon prop requests in public/Games/BoosterMath. Excludes XiO equipment and card art.
---

# Booster Math desk companions

Work in the checkout serving the game. Read its AGENTS.md and the existing actor in `public/Games/BoosterMath`. Keep the same player experience across figures while giving each one its own movement and ability.

## Establish the design

- Identify the user's supplied character reference, silhouette, pose, markings and signature move. Use supplied material or original art. Ask for source material if required. Follow the project image workflow. Keep concept images separate from runtime files.
- Establish the free or purchased state, exact benefit, price, upgrade cap and behavior when hidden. Reuse established game rules when they apply. Confirm consequential ambiguities before changing saved balances.
- Pick one durable item ID. Keep existing save keys including Pikachu's `figure` and `journey.lightning`. Preserve unrelated progress and make migrations safe to repeat.

## Make the actor

1. Add the entry in `desk-art.mjs` and register its draw, scene, duration, impact and sound in `companion.mjs`. Use its shared portrait component for the still shop view and the live desk view. Only start an idle loop on the visible desk.
2. Follow `prop-art.mjs` for the 300 × 300 drawing space with feet near y=275. Keep silhouettes clear of the edges at maximum tilt. Use layered limbs, pivots, directional light and contact shadows. Return moving effect origins in drawing coordinates. Match the supplied pose at rest. Use small, irregular gestures such as breathing, a glance and a species-specific motion.
3. Follow `electric-scene.mjs` for elapsed time, anticipation, impact and recovery. Design an individual attack using the character's own effect origins, colors, movement and sound. Start and end at the actual desk position. Keep the screen effect independent of the figure, tap target and layout.
4. Reuse the bounded canvas and lifecycle in `companion.mjs`. Avoid stacked scenes, repeated flashes, background work and recorded video loops for simple motion. Honor light quality, reduced motion, mute and host pause. Return a cleanup function for sound. Stop effects on interruption, navigation or teardown.

## Connect the game

- Route the desk, shop preview and upgrade button through the same offer and save transaction. Keep edit mode drag-only. Locked taps explain the benefit and point cost before purchase. Unlocked taps play the ability. Keep upgrades below the matching actor and hide them at maximum level.
- Check `desk.mjs`, `desk-shop.mjs`, `game.mjs`, `run-rules.mjs`, `vault.mjs`, `progress.mjs`, `luck.mjs` and the relevant benefit module. For a second actor, resolve actions, descriptions, unlock state, button positions and bonuses by item ID. Never share Pikachu's cost, energy or Luck implicitly.
- Validate ownership, balance, expected upgrade level and capacity inside the transaction. Handle stale confirmations without a second charge. Add required modules and media to the game service worker and advance its cache version for a new release.

## Check the result

- Extend the focused unit tests and the desk and shop browser scripts. Run `npm run test:booster-math` and `npm run audit:games`. With the matching checkout served under `BOOSTER_ROOT`, run `node scripts/boosterMath.desk.mjs` and `node scripts/boosterMath.shop.mjs`.
- Use isolated saves for new, existing, insufficient-points, cancel, repeated tap, max upgrade, reload and hidden cases. Check shop and desk consistency. Inspect idle, build-up, impact and return at phone size and enlarged. Check drag placement, keyboard access, portrait, landscape, tablet, desktop, host pause and reduced motion.
- Report the exact build and distinguish local, emulated, physical and published evidence. Leave publication and paid work for explicit approval.
