# Xio v01 game assets

Open either item's Blender scene to edit its named mesh parts. The matching GLB contains only game geometry and materials. Both items use the same Xio rig as the other equipment. The wings use the character's flap animation and the crown uses the headwear socket.

| Asset | Triangles | GLB bytes | SHA-256 |
| --- | ---: | ---: | --- |
| Moon-Moth Wings | 11,264 | 389,000 | `0cd3fd4c28b5d35826ddebb11bcc1c2ca272a6bbc726309e6175c929b9529590` |
| Floating Star Crown | 3,224 | 68,736 | `32530eab594956dccb099f7ddfb6c6f67a9a63514691fa925751cd84d9898c35` |

The [fit records](fit-v01.json) contain the two distinct keys, categories, rarity, attachment transforms and wing motion. The crown's rotation is expressed in radians. Add the actual storage path and public URL returned by the manager when publishing each item.

The local app now bundles these exports for **Play as Guest**. Use the hosted homepage to earn or spend points, summon and equip. Guest inventory and equipped slots are stored in the browser on the same device. The web build emits versioned asset URLs from these GLBs. The separate Supabase publication is pending manager access.

### Verification on December 2, 2026

In the earlier standalone test, a disposable catalog and test points produced both boxes in live 3D. **Equip Now** applied each item, and Xio wore both in the same session. Reloading that standalone test cleared its inventory. [Both items equipped](both-equipped.png)

The repository gate passed 537 tests and the production build. Studio browser checks passed on desktop Chromium and emulated Chromium and WebKit phones. BrowserStack rejected the physical session because its Automate time had expired. The live manager page required sign-in; the local checks establish neither backend publication nor a production-account pull.

**Hosted guest verification.** The guest production build served both GLBs byte-for-byte from its own asset bundle. In desktop Chromium, both keys appeared in the ordinary eligible reward queues. Using two pinned pulls and 200 disposable guest points, the scroll awarded the wings and then the crown. Each opened in 3D and equipped. The guest balance moved from 200 to 100 to 0. The desktop test enabled local diagnostic readouts in the iframe and reproduced the GitHub Pages trailing-slash redirect in Vite preview. On emulated iPhone WebKit, the unmodified build opened the guest homepage, listed both items and debited 100 points for an unpinned pull. On the public site, Play as Guest opened the homepage and Studio displayed its manager-access requirement.

After the two pulls, reloading the guest homepage restored both equipped badges and the zero balance. The shared inventory grid exposes both items. On emulated phone WebKit, both tiles supported unequipping and re-equipping without page overflow. Run `npm run test:xio-guest` against a running host app to repeat the returning-guest inventory check. [Guest inventory after reload](guest-inventory-after-reload.png)

To regenerate these files, run Blender 5.2.2 in background mode from the repository root. The script saves the editable scenes and exports and re-imports both GLBs. Regeneration overwrites this directory's Blender and GLB outputs. Preserve any manual edits first.

```sh
blender --background --factory-startup --python-exit-code 1 --python resources/xio/build_v01.py
npm run check:xio -- resources/xio/moon-moth-wings/moon-moth-wings.glb resources/xio/floating-star-crown/floating-star-crown.glb
```
