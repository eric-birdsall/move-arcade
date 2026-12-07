# Beach Ball Dodge scene assets

The pool, square raft, cottage, fences, shrubs and towels are baked from the original geometry in `mini-games/src/world.js`. Robot models and raised-arm poses come from `mini-games/src/robot.js` and the livewire section of `world.js`.

The player is the mini-games PopAxolotl character. Art: Chibi Critters 3D by DhanVarsha Consultant Ltd, with collectible-character adaptations from mini-games. See [the included source licence](../../../assets/mini-games/CHIBI-LICENSE.txt). Assets are included as part of the finished game, not for standalone redistribution.

Regenerate: `python3 tools/export-beach-pool.py /path/to/mini-games`.
`sources.json` records SHA-256 source hashes. The fixed camera uses a 68° vertical field of view at (0, 14.15, 9.5), looking at (0, 0.15, 0). Actor tiles are 256 px, eight columns: four robot directions × two poses, then four player directions × two walking frames. No runtime Three.js is required.

Scheduling, lane selection, safe-space checks and collision helpers in `../rules.js` come from `mini-games/shared/livewire.js` and its `shared/party.js` constants. Move Arcade adapts these to solo camera controls and 90-second rounds, with protected little-kids play.
