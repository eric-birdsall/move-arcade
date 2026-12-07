# Number Hop art

From mini-games. Regenerate: `python3 tools/export-number-hop-sprites.py /path/to/mini-games`.

## Frog

`frog-idle.png`, `frog-jump.png`, `frog-wave.png`: the Frog sprite sheets (facing the camera, 256 px frames, 12 fps) from `ChibiCritters3D_FreeSample/Sprites/256px/Frog/`, copied unchanged.

Art: Chibi Critters 3D by DhanVarsha Consultant Ltd. Licensed for use within finished projects; do not redistribute them as a standalone asset collection. Licence: [CHIBI-LICENSE.txt](../../../assets/mini-games/CHIBI-LICENSE.txt).

- idle: SHA-256 `ef8be6a58b23159be01ddd8e240b0b682a17afa610354fd8745ce46cd01216a6`
- jump: SHA-256 `f04e8720d56945150474e9577683276dc3a8e3fa4545766e1bfa72a6000ffe21`
- wave: SHA-256 `567ff83b6be9e3c6eb63e38432dcef47887e192754c3a0abd68303277b385f50`

## Lily pads

`lily*.png`: baked from the lily pad in `mini-games/src/pondFishingScene.js` (its material, notched pad geometry and pink flower, with the scene's lighting). The notch faces the back; the flower sits at the back right, clear of the number. `lily-home` (brighter green) and `lily-gold` (the flash when a pad is found) change only the pad colour.

Source SHA-256: `ff32b81521a4454e89e6cef35a0f3571ff9916e4a0a9614808f9c20c4a2d5fe0`.
`sprites.json` records each pad's cropped size, centre (`anchor`) and radius in pixels, and the frog frames.
