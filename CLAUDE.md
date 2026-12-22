# Move Arcade

## Rendering: 3D only from now on

- Build every new game scene in 3D with three.js, using the copy in `vendor/three/`.
- Reference: Tiny Knight. `games/tiny-knight/three/kit.js` (the shared `Stage`, characters and props), `three/rooms.js` (one `build(stage)` per scene) and `three/story.js`. The game logic decides what happens; the 3D layer draws it onto the engine's 2D canvas, and flat HUD and UI stay 2D on top. Backyard Derby 3D (`games/backyard-derby-3d/world.js`) is an earlier example of the same approach.
- Don't create new Canvas 2D scenes, and don't convert a planned 3D scene to 2D to save time.
- Leave the existing 2D scenes in place. They are fallbacks: Tiny Knight draws in 2D if WebGL or a scene fails, or with `?flat=1`. Keep them working, and don't delete or rewrite them.
