# Fire & Ice artwork

Reused from the sibling mini-games project:

- `characters.png`: full-body fox and penguin sprites rendered from `ChibiCritters3D_v1.0/Models/GLB/PopFox.glb` and `PopPenguin.glb`, using the lighting and camera style of `src/headshots.js`. Fire uses the fox; Ice uses the penguin.
- `fire-ball.svg`, `ice-ball.svg`, `fire-shield.svg`, `ice-shield.svg`, `reload.svg`: original move illustrations from `src/fireIce.js`, with their original gradient and clip definitions.

Chibi Critters 3D artwork by DhanVarsha Consultant Ltd. Licensed for use within finished projects; do not redistribute as a standalone asset collection. See CHIBI-LICENSE.txt. No source GLB models are shipped here.

Regenerate with `python3 tools/export-fire-ice-sprites.py /path/to/mini-games`.
`sources.json` records the source SHA-256 hashes. Three.js is used only during export; the game loads local PNG/SVG sprites.
