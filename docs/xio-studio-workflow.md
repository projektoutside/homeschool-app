# Fit, swap and rehearse a Xio prop

For new character assets, start with the [Xio concept approval, Blender and summon workflow](xio/README.md). This page covers Studio controls.

Run `npm run dev` in the project and open `/HomePageAPP/character-creator.html` on the local address Vite prints. On a phone or tablet, **Stage** shows Xio, **Create** contains the import and editing tools, and **Library** holds the catalog. A successful load takes you to Stage.

You can also open `public/HomePageAPP/character-creator.html` directly to generate and rehearse wings. Studio loads Three.js from a CDN in both modes, so a fresh browser needs a network connection. File-open mode can ask you to link the props folder to read built-in GLBs.

## Make a new pair of wings

1. Open **Create → Random Prop Generator**. Choose a theme and rarity. Use **Copy Wing Template** when you want an existing pair to guide the shape and motion.
2. Select **Generate**. The new pair appears on Xio as a local draft. In **Wing Motion**, use **Play Motion Preview** and watch the shoulder through a full upstroke and downstroke. Linked wings share a beat. Unlink them to give each side a different speed or direction.
3. Select **Rehearse Reveal** on Stage. It plays the rarity entrance and settles Xio back into the authored pose. Repeat after changing the fit. The rehearsal uses the stage camera and leaves points and inventory untouched. The homepage adds its own camera, lighting, audio and box sequence.

## Swap a mesh while keeping its fit

1. Load a prop from **Library** with the intended slot and proportions. Use the standard crown for headwear or a fitted wing for a new wing.
2. In **Create**, enable **Reuse current fit and wing motion on import**, then **Drop or Select GLB**. The filename supplies the new draft name. If its key is already in the library, Studio gives the variant a numbered key so it can coexist with the original.
3. Check the mounting point from the front and side. A replacement with a different origin, facing direction or scale can still need adjustment. Use **Auto Lock / Auto Fit** for a fresh fit. For a wing pair in one mesh, inspect **Auto Isolate Wing**, the left/right half selection and **Mirror To Both Wings**.
4. Play the motion and rehearse the reveal before saving. Rehearsal can be stopped and replayed. Import or generate each candidate again from its source if you need it after closing an unsaved session.

For an AI-authored prop, export a self-contained GLB and follow the same swap steps. Exporting each interchangeable mesh with the same units, orientation and shoulder origin makes a saved fit reusable. Studio animates equipped wings around Xio's pivots. A new body with a different skeleton needs its own binding and animation review.

## Verify a change

- Run `npm run check:xio -- "path/to/new-wing.glb"` to inspect a candidate's geometry and size. Compare it with the current prop in the same slot.
- After editing the modular creator, run `npm run build:xio-studio` to refresh the file-open bundle. Run `npm run check` for project tests, catalog checks and a production build. A parity test catches a stale standalone bundle.
- With the local app running and Playwright plus its Chromium and WebKit browsers installed, run `npm run test:xio-studio`. Set `XIO_TEST_URL` if the server uses a different origin. Set `PLAYWRIGHT_MODULE` to an installed Playwright module URL if it lives outside the repository.
- For real-account release validation, use an authorized test account in the host app to check the debit, persisted reward, equip and reload. For touch or sensor changes, also try the first drag on physical hardware. Local rehearsal and browser emulation cover different parts of this flow.
