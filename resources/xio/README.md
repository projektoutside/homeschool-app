# Xio v01 game assets

Open either item's Blender scene to edit its named mesh parts. The matching GLB contains only game geometry and materials. Both items use the same Xio rig as the other equipment. The wings use the character's flap animation and the crown uses the headwear socket.

| Asset | Triangles | GLB bytes | SHA-256 |
| --- | ---: | ---: | --- |
| Moon-Moth Wings | 11,264 | 389,000 | `0cd3fd4c28b5d35826ddebb11bcc1c2ca272a6bbc726309e6175c929b9529590` |
| Floating Star Crown | 3,224 | 68,736 | `32530eab594956dccb099f7ddfb6c6f67a9a63514691fa925751cd84d9898c35` |

The [fit records](fit-v01.json) contain the two distinct keys, categories, rarity, attachment transforms and wing motion. The crown's rotation is expressed in radians. Add the actual storage path and public URL returned by the manager when publishing each item.

### Verification on December 2, 2026

Using the local homepage, a disposable catalog with the final GLBs, and test points, two separate scroll pulls produced the expected boxes. Both opened in live 3D. **Equip Now** applied each item, and Xio wore both in the same session. Reloading the standalone homepage cleared both the inventory and the equipped set in that test. Signed-in persistence still requires verification. [Both items equipped](both-equipped.png)

The repository gate passed 537 tests and the production build. Studio browser checks passed on desktop Chromium and emulated Chromium and WebKit phones. BrowserStack rejected the physical session because its Automate time had expired. The live manager page required sign-in; the local checks establish neither backend publication nor a production-account pull.

To regenerate these files, run Blender 5.2.2 in background mode from the repository root. The script saves the editable scenes and exports and re-imports both GLBs. Regeneration overwrites this directory's Blender and GLB outputs. Preserve any manual edits first.

```sh
blender --background --factory-startup --python-exit-code 1 --python resources/xio/build_v01.py
npm run check:xio -- resources/xio/moon-moth-wings/moon-moth-wings.glb resources/xio/floating-star-crown/floating-star-crown.glb
```
