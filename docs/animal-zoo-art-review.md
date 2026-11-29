# Reviewing zoo exhibits

Run `python scripts/checkZooArt.py --sheet output/zoo-poses.png` with Pillow installed when adding or changing a sprite. The checker decodes all four poses and rejects empty frames, repeated silhouettes, visible pixels in the five-pixel guard band and detached artwork. Follow up on any failure in the source sheet.

Inspect every changed pose at actual pixel size on the contrasting backgrounds. Trace the outline from antlers, antennae and wing tips to legs, hooves, fins and tail. Inspect the source cell before cutting it. A truncated limb needs a complete source pose. Compare adjacent poses for consistent body size, facing, shoulder position and foot contact. Play the loop facing both ways.

In the running game, visit the home exhibit and each eligible map. Watch a full traverse and turn, tap the animal, call it to each edge, and pause. Check the playfield at a narrow phone width, in short landscape, in a side panel, on a tablet and on a wide display. Check that the entire sprite clears visitors and controls, the locomotion matches the depicted ground or water, and every action remains reachable through keyboard or touch. Scroll the catalog or keeper panel when more space is needed.

With Playwright installed, run `node scripts/checkZooDisplays.cjs <local-game-url> chromium` and repeat with `webkit`. Set `PLAYWRIGHT_MODULE` if Playwright is installed separately, and `CHROME_CHANNEL=chrome` to use installed Chrome. This runs in a disposable profile, exercises both travel boundaries, and checks the map catalog from a narrow foldable viewport through 4K.

After the artwork and motion pass review, run `python scripts/checkZooArt.py --record-reviewed` and review the changed hashes. The regular zoo test rejects a changed or added sprite without a matching reviewed hash. Record any missing hardware or display coverage with the change.
