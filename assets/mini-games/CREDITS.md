# Reused mini-games illustrations

Twemoji v15.1.0 graphics by Twitter, Inc. and other contributors.
Copied unchanged from mini-games/src/assets/look-and-find.
Source: https://github.com/jdecked/twemoji/tree/v15.1.0
Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
See LICENSE-GRAPHICS.

- rocket.svg: 1f680.svg
- butterfly.svg: 1f98b.svg
- turtle.svg: 1f422.svg
- flower.svg: 1f33b.svg
- tulip.svg: 1f337.svg
- blossom.svg: 1f338.svg
- earth.svg: 1f30d.svg
- rainbow.svg: 1f308.svg

- squirrel.svg: 1f43f.svg (same Twemoji source and licence above).

## Shoo Squirrels, Beach Ball Dodge and Monster Goalkeeper atlas

`shoo-pool-goal.png` is a game-specific sprite atlas baked from mini-games:
- Squirrel: `PopSquirrel.glb`, the character used by Shoo Away.
- Dragon kickers: `PopDragon.glb`, with display-time colour variations.
- Pool throwers: the original `src/robot.js` model and the overhead arm pose from `src/world.js`.
- Beach ball: the original `beachBallTexture()` from `src/world.js`.
- Soccer ball: the original `ballTexture()` from `src/kickaboutScene.js`.

Art: Chibi Critters 3D by DhanVarsha Consultant Ltd. Derived characters were built in mini-games. The Chibi assets are licensed for use within finished projects; do not redistribute them as a standalone asset collection. The source licence is included as CHIBI-LICENSE.txt. No source GLB models are shipped here.

Regenerate: `python3 tools/export-shoo-pool-goal-sprites.py /path/to/mini-games`.
`shoo-pool-goal.json` records atlas frames and source SHA-256 hashes. Three.js is used only for export.

The updated angled Beach Ball Dodge scene and character atlas have additional source notes in [games/beach-ball-dodge/assets/CREDITS.md](../../games/beach-ball-dodge/assets/CREDITS.md).
