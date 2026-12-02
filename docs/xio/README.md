# Xio prop authoring and summon delivery

Use this workflow for every new Xio item. Each item has its own approval, Blender source, fit and catalog key. A request to see two items means two approval pairs. Advance only the items the user approves.

Current approval pairs are [Moon-Moth Wings v01](concepts/moon-moth-wings/v01/README.md) and [Floating Star Crown v01](concepts/floating-star-crown/v01/README.md). Both use the [unequipped Studio reference](concepts/xio-studio-reference.png).

## 1. Show two images before modeling

1. Identify the item, equipment slot and intended behavior. Capture the actual Xio in the current homepage or Studio with the relevant slot cleared. Keep this reference with the concept. Xio is a purple sphere with eyes and no arms or hands. For a hovering accessory, design the hover gap and attachment explicitly.
2. Use native Codex Images to generate **A — prop only**. Put the entire item on opaque pure white, including both halves of a wing set. Show its silhouette, attachment edge, colors and materials clearly. Keep text, scenery, characters and effect particles out of the drawing.
3. Generate **B — equipped on Xio** using **both image A and the captured Xio as image inputs**. Match the design, feature count, handedness and materials from A. Show the complete character at a gameplay-readable angle. Wings replace the default wings; a crown keeps the current wings. Keep the eyes visible. Use the same item revision for both images.
4. Inspect A and B together before showing them. Check distinctive details one by one. For wings, count the lobes and compare their taper, hinge, markings and folded direction. For a crown, count the points or ornaments and check clearance over the sphere. Correct mismatches first.
5. Save both under `docs/xio/concepts/<item>/vNN/`, with unambiguous filenames and a copy in the user's delivery folder. Present the pair together. **Stop here until the user explicitly approves the specific pair.** Record the revision and approval in the item notes. A selection of ideas is permission to draw those ideas. A revision request returns the item to this step.

## 2. Build the approved design from scratch in Blender

- Use the approved pair as the art reference. Existing game props and the shared rig provide dimensions, socket location and range of motion. Build the mesh, bevels, trim and materials in Blender using the headless workflow. Keep an editable `.blend` with packed textures and, when scripted, its rebuildable `bpy` source outside the app's `public/` directory. Preserve the approved images as production references.
- Before detailing, compare a blockout against B from the same camera. Measure against Xio's visible body diameter. Record wing tip-to-tip span and root height, or crown width and hover gap. Compare these ratios again in Studio. If an unseen back or joint affects the silhouette or attachment, resolve that detail before committing to the topology.
- Author the mounting surface around a meaningful local origin. Apply mesh rotation and scale, check outward normals and inspect both sides. Use glTF-compatible PBR materials and pack required textures in the GLB. Bake Blender-only shaders into textures when needed. Export only the item. Re-import the GLB into an empty scene to catch omitted meshes, textures and transforms.
- In the common paired-wing load path the runtime reads the mesh with the most position vertices, then splits or mirrors geometry. Separate hinge, trim or gem meshes can disappear. A reliable starting export is one complete wing surface with a baked atlas, with all essential details in the same glTF primitive. Alternatively validate the selected full-scene/isolation path in Studio. Inspect the actual imported result before accepting a multimesh or multi-material export.
- Let Xio's wing pivots drive the flap. Bake the intended rest shape into the geometry and record the fitted wing motion in Studio. An imported animation clip or an arbitrary Blender armature needs explicit runtime support and a playback test before it can be part of the design.

### Fit against the actual rig

Coordinates below are **Xio-local Three.js units**. The rig owns the character's scale; the importer prepares geometry for its socket. Use Blender's glTF axis conversion and fit the exported file in Studio. Attachment rotations in the runtime record are radians.

| Item | Slot | Rig reference |
| --- | --- | --- |
| Wing pair | `wingSet` | Left pivot `(-1.05, 0.95, -0.1)`, right pivot `(1.05, 0.95, -0.1)`. Use Execution Wings as a working fixture. |
| Crown or hat | `headWear` | Anchor `(0, 1.5, 1.65)`. Use XiO Standard Crown for a starting fit and set the approved hover gap. |
| Glasses or face gear | `faceAccessory` | Anchor `(0, 0.32, 2.7)`. Check the pupils at the closest point of motion. |
| Armor or body gear | `bodyAccessory` | Anchor `(0, 0.2, 2.05)`. Ruby One is a working fixture. |
| Orbiting or floating side item | `heldProp` | Offset anchor `(1.5, -0.55, 1.85)` has a built-in rotation. Design around that placement and Xio's lack of hands. |
| Eye appearance | `eyeStyle` | Appearance preset slot. Use the existing preset contract. |

Read the current [rig and slot definitions](../../public/HomePageAPP/src/runtime/xio-character.js) and [GLB preparation and attachment code](../../public/HomePageAPP/src/runtime/homepage-gltf-props.js) when they differ from this table.

## 3. Prove the fit in the game renderer

1. Run `npm run check:xio -- "path/to/item.glb"`. Record file size, triangles, scene bounds, textures and clips. Compare them with the working fixture for that slot. Check load time and motion at homepage size on the target device.
2. Start local Studio. In **Library**, load the fixture. Under **Create**, select **Reuse current fit and wing motion on import**, then **Drop or Select GLB**. For a fresh fit use **Auto Lock / Auto Fit**. Set a unique key. Record the category, position, rotation, scale, mirror/isolation choice and wing motion in the item notes or a checked-in fit record. Keep the exported GLB with the source files. A dropped file's local blob URL expires with its session. [Studio controls and commands](../xio-studio-workflow.md)
3. Capture the equipped GLB from the same angle as B, then inspect the side and back. Align the body diameter in the pictures. Compare the measured proportions, landmark count, materials, left/right orientation and eye visibility. A change in the approved silhouette, ornament count or hover gap needs correction or the user's acceptance of the revision.
4. Test idle, preview motion, full upstroke, full downstroke, turn and **Rehearse Reveal**. Watch both roots, rim clearance, repeated equips and removal. There should be one intended pair, stable pivots, and no visible clipping or detached parts. Test combined slots if the items will be worn together. Compare a desktop view and a phone-size view and label physical versus emulated checks.
5. Save the GLB hash, fit values and actual renderer comparison beside the approval notes. Run `npm run test:xio-studio` against the local app for the shared workflow. That suite exercises a known fixture; check **this exact item** separately. For runtime code changes also run `npm run check` and the affected device gate.

## 4. Publish to backend storage and verify a real summon

Proceed when the approved item's fit passes and the user has authorized its addition to the target environment. Reuse an existing explicit authorization that covers that item and environment.

**Guest players use Play as Guest.** The guest homepage loads its catalog from the app bundle and saves owned and equipped items on that device. A manager upload alone will not put an item in this catalog. Register the approved fit and exported GLB in the guest catalog in [useHomepageCatalog](../../src/hooks/useHomepageCatalog.ts). Use its Vite asset URL so web and native builds resolve the correct path.

Test through the host homepage with a fresh guest profile and a disposable points balance. Verify the item enters a selectable rarity queue before using a test override. Pull the scroll, open the box, equip the item, reload the host app and check its equipped badge in Inventory. Record the resulting guest balance. A standalone iframe and a signed-in studio preview exercise different paths.

Run `npm run test:xio-guest` against the running host app to exercise a returning guest's inventory on Chromium and phone-sized WebKit. Set `XIO_TEST_URL` to the app's base URL including the trailing slash. Use the same `PLAYWRIGHT_MODULE` setting as the Studio tests when Playwright is installed outside the checkout. This check starts with a saved test inventory, equips the crown and reopens the homepage.

1. Open the host app's manager-only **Character Creator** route, `/character-creator`, in the intended environment. Load the validated GLB, restore its verified fit, set its category and approved rarity, and enable **Live in game** and **Mystery Box enabled**. Use **Add Prop to Game** for a new item. Keep its stable catalog key when updating it.
2. Use the manager's normal upload/save flow. It uploads the GLB to the Supabase bucket `homepage-props` and saves the catalog row in `homepage_props` under a category from `homepage_prop_categories`. Record the persisted key, storage path, asset URL and catalog revision. Read back the catalog and fetch the published object in a fresh session. Compare its SHA-256 with the validated export. A Studio preview, blob URL, Git push or successful file upload alone cannot establish summonability. [Manager bridge](../../src/pages/CharacterCreatorPage.tsx) · [Storage and catalog operations](../../src/hooks/useHomepageCatalog.ts)
3. Check the category is enabled and the persisted item is active, unarchived and Mystery Box enabled. Inspect the target build's ordinary reward selector as well. In the reviewed build, `FORCE_LEGENDARY_ONLY_MYSTERY_REWARDS` prioritizes the enabled legendary light/dark pool when available. If that excludes the item's intended rarity, report the release blocker and keep the approved rarity. A pinned test pull alone cannot prove the item is in normal rotation. [Homepage reward selection](../../public/HomePageAPP/index.html)
4. With an authorized test account and test points, use **Go Test Mystery Box**, pull the scroll, wait for the cinematic interaction lock to release, open the box and inspect the real reveal. Verify the rewarded key, expected debit, equip, reload and inventory persistence. Clear or exhaust the test override and verify ordinary pool eligibility separately. Record the environment, build ID, catalog revision, object hash and observed results. Identify any unavailable manager access, test points, devices or backend verification explicitly.
5. If publishing partially succeeds, inspect the existing object and row before retrying. Reuse the verified object through the supported manager flow where possible. Preserve the prior working record. Removing stored assets or changing live loot rules requires authorization for that operation.

An item is **concept pending** until its pair is approved, **fit verified** after the exported GLB passes the renderer comparison, and **live summon verified** only after its published bytes, catalog eligibility and player journey have been checked. Report the last stage actually reached for each item.
