# Move Arcade — Plan

A Kinect-style motion game engine for the browser, played with one ordinary webcam,
plus a set of small mini-games. First game: **Fruit Swipe** (an original slicing game).

## Decisions

| Area | Decision |
|---|---|
| Audience | Kids **and** adults. Engine exposes a `kidMode` flag every game reads. |
| Device | Develop on laptop (near, ~1 m); play on TV (far, 1.5–3 m). One webcam. |
| Distance | Auto-fit from a 3 s "stand in the box" calibration (shoulder width / torso height → body-relative play space). Settings override: Near/Far preset + reach slider. Near allows upper-body-only mode; games declare which joints they need. |
| Players | `players[]` API from day one; v1 ships single-player lock-on (central/largest body, sticky by position + size). |
| Navigation | Hover-and-hold (1.5 s ring) for menus, labels spoken on hover. Reserved in-game pause gesture: forearms crossed in an X for 1 s (games may not use it). Mouse/keyboard/touch always work. |
| Tech | Plain static files: HTML + ES modules, no build step. MediaPipe Tasks Vision (Pose Landmarker), WASM + models stored in `vendor/`. Local dev server now; static hosting later for sharing. |
| Rendering | **New scenes are 3D only** (three.js into its own WebGL canvas, copied onto the engine's 2D canvas each frame; see Backyard Derby 3D). The existing Canvas 2D scenes stay as they are and serve as fallbacks (e.g. when WebGL is unavailable); don't build new 2D scenes. |
| Self view | Setting; default = filled pose silhouette + glowing hand blades; mirrored dimmed/bright feed and hidden modes are also available. |
| Persistence | Local top-5 high scores per game (pick a picture, no typing). Games report `result {score, stars, duration}`. Storage designed for profiles later. |
| Tracking loss | 3 s grace period (game keeps running, gentle spoken "come back!"), then auto-pause; resume with 3-2-1. Partial visibility → arrow hint + "step back a little". Low FPS (<20) → auto switch to lite model + light tip. |
| Privacy | Nothing recorded or sent; all on-device. "Camera on" indicator; camera off on home screen when idle. |
| Body signals | All in v1: hands (position + velocity), lean, jump/squat (hip height vs standing baseline), pose matcher (joint angles + tolerance). Finger tracking (Hand Landmarker) is an optional add-on games can request. |
| Audio | Synthesized Web Audio SFX. Voice = pre-generated Kokoro clips (`af_heart` / `am_puck`, chosen in Settings) per repo CLAUDE.md; engine owns `say()`; each game contributes phrases to one shared generator; `speechSynthesis` fallback. |
| Kid rules | No child names in lines; every prompt spoken and replayable; big targets; no-fail feedback. |
| Look | No emojis anywhere in the UI: text buttons, art drawn in code (`games/fruit-swipe/animals.js`, `art.js`), real screenshots. |

## Fruit Swipe

- **Round:** 60 s timed in both modes.
- **Kid mode:** slower, bigger fruit; no bombs — "silly" items (sock, rubber duck) bounce off harmlessly; low swipe-speed threshold + big hitboxes; slices celebrated/spoken; ends with stars.
- **Normal mode:** bombs = −10 points and −3 s (not game over); multi-fruit combos; special fruit (freeze, frenzy); real swipe required; fruit splits along swipe angle.
- **Slicing:** both hands are blades (pose wrist/hand points), glowing trails, swept segment-vs-circle hit test between frames.
- **Art:** fruit drawn in code (gradients, visible insides, juice spray), cut cleanly along any angle.

## Structure

```
move-arcade/
  index.html            hub (game picker, settings, high scores)
  engine/               camera, pose, calibration, player lock, body signals,
                        hover-select UI, pause gesture, audio/voice, storage, loader
  games/fruit-swipe/    one module per game
                        (big ones split: <id>.js = rules, sounds, spoken lines;
                         draw.js = render + art, mixed into the game object;
                         world.js = layout constants + helpers both need)
  vendor/mediapipe/     WASM runtime + pose models
  voice/                Kokoro sprites + phrase list
  tools/                make_voice.py, dev server script
```

### Voice

Games keep calling `say(text)`; nothing in a game knows about clips. `engine/voice.js` cuts each line
into sentences (`engine/voice-key.js`), plays a pre-generated Kokoro clip for each one, and uses the
browser voice only for a sentence that has no clip. Clips come in MP3 sprites in `voice/`:
`common-<f|m>` (menu, engine, number words, settings) loads at startup, and `<game-id>-<f|m>` loads
when that game opens (and is dropped when it closes, to save memory).

After adding or changing spoken lines, rebuild the clips (only new sentences are spoken again; the
rest come from `tools/.voice-cache/`):

    node tools/voice-lines.mjs --check        # lists sentences that have no clip yet
    KOKORO=<folder with venv/, kokoro.onnx, voices.bin> tools/make_voice.sh

`tools/voice-lines.mjs` finds lines by reading the string and template literals in `engine/` and
`games/`. A template slot it doesn't know (`${this.coins}`) stops it with an error: add the slot's
values to `EXPAND` (numbers, names), or mark it `SKIP` when it holds whole sentences collected
elsewhere. Keep one changing number per sentence ("You landed six hits! You blocked two snowballs!"),
or every pair of numbers needs its own clip.

## Milestone 1 findings (dev laptop)

- Webcam delivers 30 fps max → tracking runs at 30 fps (one inference per real camera frame, via `requestVideoFrameCallback`).
- Inference: Lite ≈ Full ≈ 12 ms; Heavy ≈ 30 ms (too slow). **Default model: Full**; auto-drop to Lite on slow machines; hide Heavy.
- Hand tracking is smooth with no visible jitter; full-arm slashes stay tracked. Start with light smoothing.
- Body-part visibility at laptop distance is good.
- Milestone 2 to-dos: interpolate the blade trail between 30 fps samples for 60/120 Hz screens; move inference to a Web Worker only if the main thread stutters.

## Running it

`tools/serve.sh` (no-cache local server), then open `http://localhost:8123/` (main menu). `fruit-swipe.html` and `playground.html` still run one game on their own; `index.html?game=fruit-swipe` skips the menu.
Click the beaker at the top right of the start screen (or add `?sim=1`) to drive a fake body with the mouse (no camera); the full key list is at the top of `engine/sim.js`.
- Arms: mouse = right hand. R / L (hold) = right / left hand straight up. B (hold) = both arms, the left hand mirroring the right (T, Y, star, flapping, jumping-jack arms). O (hold) = the mouse moves the left hand while the right stays put. N (hold) = strong arms. P = arms crossed in an X (pause). G / H = right / left fist.
- Legs: Z / X = left / right knee up (Shift = high). V (hold) = feet wide apart. K (hold) = kick sideways with the leg on the mouse's side. J = jump. C = squat. U = pretend ottoman.
- Body: ←/→ = step, [ / ] = closer/further, , / . = lean, T (hold) = turn sideways toward the mouse's side, A = leave/return.
- Games whose own keyboard letters clash skip them in `?sim=1`: Karate Boards (T, K), Valley Wings (A, D, G), Penguin (A, D), Beach Ball Dodge (WASD).
- `node tools/test-sim.mjs` feeds the pretend body through the real pose, wing and karate detectors.
Keyboard controls are simulator-only: in camera mode a capture-phase listener in the engine drops every key except Esc (pause/resume) and F (full screen) before games see it, and games draw their keyboard hints only when `engine.sim` is set. Sim adds D (debug view).

## Engine API (milestone 2)

A game is a plain object: `{ title, start(engine), update(dt, input), render(ctx, input), onPause(), onResume(), drawsHands }`.
`input = { t, dt, W, H, hands: {left, right}, signals, player, view, kidMode, events, state }`.
- Hands: screen px `x,y`, last frame `px,py` (swept segment — use `segmentHitsCircle`), `vx,vy`, `speed` (screen heights/s), `visible`, `trail`.
- Signals: `lean` (−1..1), `height` (+jump/−squat in body units), `jumping`, `squatting`, `events` ('jump','land','squat','stand'), `poses` / `bestPose`, `armsCrossed` (seconds of forearms crossed in an X; reserved for pause).
- Call-outs (`engine/callout.js`): `new CallOut({ kid })`, `deal(n)` gives n targets with distinct numbers (1–10, kids 1–5) and colours (`COLOURS`, kids the first four) and picks one to call by number or colour (never the same label twice in a row); `wrong()` says when to speak a redirect (at most every 3 s), `update(dt)` when to nudge (first at 5 s stuck, kids 4 s, then every 8 s), `glow` once stuck, `found()` on a right hit, `CallOut.dir(targetX, playerX)` = 'left' | 'right'. The game writes the lines itself so `tools/voice-lines.mjs` puts them in the game's sprite. Used by Shoo Squirrels. Checks: `node tools/test-callout.mjs`.
- Game buttons go in `engine.ui.gameLayer` as `.ma-btn[data-hover]` — hidden automatically when not playing.
- The camera feed is cropped to the play box, so hand glows sit on the real hands at any distance. The box is fixed at calibration (no live follow/zoom), so the background never moves during play; re-check the spot to re-frame.

## Fruit Swipe (milestone 3)

`fruit-swipe.html` · code in `games/fruit-swipe/` (`fruit-swipe.js` game, `art.js` code-drawn fruit).
Tuning lives in `MODES` at the top of `fruit-swipe.js`. Scores: `engine/storage.js` (top 5 per game, kid/normal tables).
- +1 per fruit; combo of 3+ fruit by one hand within 0.3 s → bonus = combo size.
- Bomb: −10 points, −3 s. Frost berry (+2): fruit slows, clock stops 4 s. Gold star (+2): 3 s fruit frenzy from the sides.
- Stars: 1 / 2 at 25 / 3 at 50 (kid: 12 / 25).
- Played with the real camera on the dev laptop (Dec 2026): working well, no tuning changes needed.
- Feedback round 1: bombs made easier to spot (sparking fuse, pulsing red ring, bigger); a bomb hit now shows a fireball, shockwave, red flash and edges, brief slow motion, and a big BOOM!

## Main menu (pulled forward from milestone 5)

`index.html` → Start → spot check → **main menu**: one big hover card per game (with a screenshot) and a big Settings button. Little-kids mode lives in Settings.
- **Settings screen** (`engine/settings-screen.js`), from the menu or the pause screen: full-screen grid of big hover buttons. Holding one steps to the next choice and speaks it (Little kids, Talking, Distance, Camera picture, Tracking, Camera, Reach −/+, Check my spot, Full screen, Done). While it's open, hands can only pick its buttons (`[data-modal]`). Distance/camera changes re-check the spot after Done. The small ⚙ corner panel stays for mouse users and has Debug.
- **Updated time + What's new**: `changelog.js` (newest first). The menu shows the newest entry's time as "Updated …" and a What's new button pages through entries (Newer / Older / Done). **Every publish adds an entry**, stamped with the publish time. Hand glows draw on a top canvas, above menus and buttons. The camera stays on between games.
- **Pages:** 8 game tiles per page (4 × 2). Big arrow buttons either side flip pages and wrap around ("More games" / "Back"); dots under the tiles show the page; ← / → or Page Up / Down also flip. The page is kept when you come back from a game.
- **Shared ending** (`engine.finish(opts)` → `ui.finish`): every game with an end uses the same card: a title, optional stars (a row, or ★ × n past 10), a line, the game's own picture or list (`body`), then **Play again** (replay icon; label can change, e.g. "Next race") and **Main menu** (home icon) in the same place, spoken when shown. `compact: true` is a low bar that leaves the scene visible (Tower Builder, Freeze Dance gallery, Number Hop, Big Step); `buttons: false` is a step before the buttons (Fruit Swipe's pick-a-picture). `finish(null)` hides it; it lives in the game layer, so pausing hides it and leaving the game removes it. The engine draws hand glows while it's open. Free-play games (Air Paint, Balloon Swords, Finger Garden, Bubble Playground, Scratch Magic) have no end.
- Game list: `games/index.js` (`id, title, icon, say, load()`); adding a game = new folder + one entry.
- Engine: `new Engine({ games })` adds a `menu` state, `selectGame(id)`, `toMenu()`; games may add `stop()`. The pause menu and the Fruit Swipe end screen have a Main menu button.

## Milestones

1. **Tracking sandbox** — camera, pose, mirrored feed, skeleton debug, FPS readout.
2. **Engine core** — calibration/auto-fit, Near/Far, player lock, grace + pause, hover-select + mouse fallback, body signals + debug panel.
3. **Fruit Swipe (normal)** — spawning/physics, swipe slicing, combos, bombs, 60 s round, high scores.
4. **Kid mode + polish** — skipped for now (Dec 2026): silly items, kid celebrations, SFX. Kokoro voice ✓ (see Voice below).
5. **Hub + settings** — game picker, hand-friendly settings, Last Updated + change log ✓; still to do: per-game high-score view, "how to add a game" doc. Voice choice (Female / Male) ✓.
6. **Later** — profiles, 2-player. Hosting ✓ (GitHub Pages).

## Fist to select

`engine/grip.js`: MediaPipe Hand Landmarker (IMAGE mode, ~8 MB model) on a 224 px crop around one hand per camera frame, alternating sides, so it works from TV distance. Fist = 3+ fingers curled (tip-to-wrist ÷ knuckle-to-wrist < 1.25); open = 3+ straight (> 1.55); needs 2 matching reads. Games read `hands[side].grip` ('open' | 'fist' | null).
- Each hand also gets `grab` (closed into a fist, open within the last second) and `release` (fist → open) for this frame; `input.gripOn` says hand shapes are live (setting on and tracker loaded, or sim). The grip is computed before `game.update`, so games see this frame's shape.
- Hover-select: a hand that was open within the last second closing into a fist over a button picks it at once. While hand shapes are live there is no hold timer on any button: only a fist picks. The 1.5 s open-hand hold is only a fallback when fist moves are off or the tracker didn't load; a fist dragged across a button never picks it.
- Games: Air Paint paints only with a fist (see below); Playground catches a bubble on `grab` and lets go on open; Fruit Swipe slices with an open hand and smashes (burst, bigger splat, small shake) with a fist, same points.
- Setting `fistSelect`, shown as "Fist moves" (on by default); auto-off if a hand check averages over 20 ms for 3 s. Debug view (D) shows both crops and finger ratios. Sim: hold G = right-hand fist, H = left-hand fist.
- Laptop GPU (M5 Pro): ~3.6 ms per check.

## Air Paint

`games/air-paint/air-paint.js`. Freeform painting, no score or timer.
- Each hand is a brush with its own colour. Eight paint pots (four per side, reach out sideways): red, orange, yellow, green, blue, purple, pink, rainbow. Hold a hand on a pot 0.35 s to take its colour; a mouse click gives it to both hands.
- With hand shapes on (`input.gripOn`): brush down only while the hand is a fist (held 0.3 s through tracker drop-outs), up when open. Closing a hand on a pot picks it at once; a painting fist sliding over a pot doesn't pick it. Without hand shapes, every raised hand paints.
- Brush up (either mode): a hand hanging by your side (wrist > 1.05 body units below the shoulders and within 1 unit of the body's middle), or over a pot or button. Brush cursors replace the engine's hand glows while playing (`drawsHands` is a getter, so pause screens still get glows).
- Top buttons (hover-and-hold): Clear (Undo for 8 s), brush size (3), Paper / See me. Painting is kept while the arcade stays open.
- Mouse/touch paint with the right hand's colour (off in `?sim=1`, where the mouse is the hand).

## Scratch Magic

`games/scratch-magic/scratch-magic.js` (game) and `pictures.js` (six code-drawn pictures on a rainbow background). Like a black scratch-art pad. No score, timer or fail.
- Any visible hand scratches (a hand hanging by your side lifts the stick, as in Air Paint); hand glows become wooden sticks. Mouse/touch scratch too (off in `?sim=1`).
- The black is a canvas erased with `destination-out`; a 64×36 grid tracks how much is gone. At 88% (little kids 75%) the rest fades out with sparkles, the picture is named ("You found a rocket!"), and a Next picture button appears. Pictures go in a shuffled order, kept while the arcade is open.
- Stuck (no new black cleared for 6 s after 25%): a twinkle marks the blackest remaining patch. Spoken cues at 35% and near the end.
- Stick button cycles Thin stick / Big stick / Scraper (little kids start on Scraper, 20% wider).

## Jungle Run

`games/jungle-run/jungle-run.js`. A first-person race down a jungle path against a frog, drawn in code with Canvas 2D (no WebGL). The one picture is the banana, `assets/banana.png`, baked from mini-games' Kenney banana model by `tools/export-banana-sprite.py` (the flat drawn banana stands in until it loads).
- **View:** a pinhole camera at the runner's eyes (world x sideways, y up, z along the path, in the race's own units; camera 90 behind the runner's body so obstacles stay in view up close). Ground, path, jungle walls and the leafy roof are projected planes with depth haze; trees, ferns, vines, obstacles, bananas, the frog and the finish arch are billboards drawn far to near. Running bobs the camera; a jump lifts it (and tips the view down a little), landing dips it, a bump tilts and shakes it. Your monkey arms pump at the bottom of the view and fling up in a jump.
- **Control:** running in place drives the run (`sense.js`). A step is one leg higher than the other by 0.12 body units (knee height difference + half the ankle difference; kids 0.1), alternating sides, measured against a slow 3 s baseline. Seen from the front a lifted knee mostly comes toward the camera, so a normal march only raises it a few cm on screen; the old 0.2 / 0.16 needed high knees (Dec 8, 2026). Legs out of view: the wrists alternating by 0.5 (kids 0.4), with a spoken "Pump your arms to run!". `drive` gets +1.2/2.0 per step (kids 1.2/1.4) and fades at 1.2/s, so it settles at step rate ÷ 2.0 steps/s (kids 1.4), capped at 1.2× race speed; the run speed eases toward it so single steps don't jerk. Drive doesn't fade in the air or for 0.35 s after landing, and a jump takes off at least 0.85× race speed so it always carries over. Steps in the 3-2-1 count, so you set off at GO. Standing still for 1.5 s shows a bouncing RUN! with stepping feet and says "Run in place to go!" (again every ~5 s); the frog waits within reach. A body jump (`signals` 'jump' event) jumps; Space / up arrow / a tap also jump. `?sim=1`: Z / X in turn to run, J or Space to jump. Checks: `node tools/test-jungle-run.mjs`.
- **Obstacles:** race 1 logs + bamboo hurdles; race 2 adds rocks and mud; race 3+ adds a sleeping crocodile lying across the path. Each won race adds two obstacles and speed (level kept in `moveArcade.jungleRun.level`).
- **No-fail:** bumping an obstacle knocks it off the side of the path and slows you for a moment; mud only slows you (and splashes mud on the view). The frog hops in the lane to your right; it starts just ahead, runs a bit slower than a clean run and is kept within reach, so it only wins after several trips near the end. You see it ahead when it's winning, alongside as you pass. Results: gold or silver medal + banana count; Next race / Race again, Main menu.
- **Helper:** before an obstacle the race slows, then stops, with a bouncing JUMP! and a glow on the obstacle until you jump. Every obstacle in little-kids mode (which is also 15% slower); the first three of race 1 otherwise. A jump made while the helper has stopped time restarts it, so the jump always takes off. Gaps are wider than a tap game so a real jump has time to land.
- Bananas follow the arc of a well-timed jump and fly up to the counter when caught. A small mirrored self view sits bottom right (hidden when the camera picture is off). Engine hand glows are hidden while racing.

## Big Step Adventure

`games/big-step/big-step.js` (game) and `sense.js` (ottoman sensing, no imports). Played with a real ottoman or step. A fox walks a forest trail to its den; each obstacle waits for the player.
- **Setup (every launch):** stand beside the ottoman, head to feet in view, still for 1 s → floor foot height, hip height and body scale. Climb up → 0.7 s of foot heights → ottoman height `top` (body units, saved in `moveArcade.bigStep`). Climb down → trail. Setup card has grown-up safety text, a written-only camera tip when the head leaves the frame on top, and a "Jumping off: On/Off" switch (saved). Play again skips setup.
- **Sensing:** elevation = lower ankle above the floor ÷ scale (hips when the feet are hidden). On top = above max(0.35, top/2) for 0.35 s (a plain jump comes down sooner; one lifted foot doesn't count). Down = below max(0.2, 0.3·top) for 0.12 s. Jumped = hips rose 0.2 above their on-top level in the last 1.2 s. Crossed = landed on the other side of where you stood on top. Floor drifts slowly while standing on it. Tracking loss keeps the state.
- **Obstacles:** kids 6, normal 9, equal share of each, the first a wall, never two alike in a row. Wall: up then down on either side (crossing = sparkles + "Over the top!"). Ledge: up, then jump (leaf splash, "Great jump!") or climb down (still counts); with jumping off, always "climb down carefully". Stump: stay up 3 s (kids 2 s) while a crocodile swims by; it pauses while you're down. Arriving while still on top asks "Climb down first!"
- **Help:** prompt repeats every 6 s, tap the bubble to replay; after 12 s a bouncing arrow (scene and self view); "Help the fox" button does the current step. Keys ↑ / ↓ / Space. Sim: U toggles a pretend ottoman, J on top jumps off.
- **Self view:** bottom right, silhouette from the whole camera frame with floor and top lines (top glows green while up). Den finish: fox family cheers; Play again / Main menu. No score.
- Tests: `node tools/test-big-step.mjs`.

## Toy Tidy-Up

`games/tidy-up/tidy-up.js`. A puppy drops toys on one side of the room; each toy goes in the toy box of its colour on the other side (red box with a star on the left, blue box with a heart on the right). Built to get players walking from one side of the screen to the other.
- **Body position, not reach:** a box's lid opens only while the player's shoulder midpoint is in that side's zone (outer 34% of the screen; 38% in little-kids mode). A toy lying in a side zone can only be picked up from that side. Footprints and a floor arrow show where to walk; a glow on the floor marks where you stand.
- **Pick up:** `grab` (fist) on a toy, or hold a hand on it (0.45 s; 0.35 s kids). **Put down:** open the hand over the right open box to drop it in; open it anywhere else and the toy falls to the floor. Without hand shapes, hold the toy over the open box. Losing the hand for 0.7 s drops the toy.
- **Little kids:** 10 toys, no clock, bigger toys; toys alternate sides; holding a toy over the right box drops it in even with a fist. Ends with three stars.
- **Normal:** 75 s, count the toys; after 25 s two toys are out at once (one per side, one per hand). Stars at 10 / 16; top score saved with `saveResult('tidy-up', …)`.
- Mouse / touch: drag a toy into its box (no walking needed). In `?sim=1`, step with ← / →.

## Shape Gate

`games/shape-gate/shape-gate.js`. Walls with a body-shaped hole come toward the player (perspective scale about the player's position); make the shape to pass through. Exercise: holding poses, squats, one-leg balance, jumps, side leans.
- **Shapes** (`SHAPES`): T, reach up tall, star (feet wide), strong arms, squat with arms out, jump through, flamingo (one knee up), Y, one up / one out, side lean, star jump, squat with arms up. The first seven are the little-kids set. One-sided shapes (`mirror`) count on either side.
- **Matching:** arm directions with `limbAngle` (tolerance 32°, kids 42°), feet apart = ankles > 1.45 shoulder widths, knee up = knee near hip height and well above the other knee, squat = `signals.squatting`, lean = `signals.lean`, jump = a 'jump' event in the last 0.8 s. Leg checks are skipped when the camera can't see the legs. Hold the shape 0.3 s once the wall is close.
- **Drawing:** the hole and the guide figure inside it are sized to fit the screen feet included (the camera framing puts the hips near the bottom edge), lined up with where the player stands. Guide limbs turn green when matched and yellow when not; the part still wrong is spoken as a hint.
- **No-fail:** little kids: the wall stops at the gate and waits (repeating the shape every 6 s). Normal: it waits 1.4 s, then bumps ("boing") and rolls on with no point. 15 gates, walls speed up from 5 s to 3.2 s; stars at 8 / 12; best score saved.
- `?sim=1`: the pretend body can make every shape (B + mouse for the arms, V feet wide, Z / X knee, N strong arms, C squat, J jump, , / . lean, O for one-up-one-out). Holding M still pretends the body matches. Space jumps when not in sim.

## Rocket Pump

`games/rocket-pump/rocket-pump.js`. A trip in three parts, each a different exercise: jumping jacks to fuel up, leaning / side steps to steer, squats to land. Every trip goes to the next planet (Moon, red, ringed, ice, purple, green), kept in `moveArcade.rocketPump.level`.
- **Pump** = both wrists go from 0.55 shoulder widths below the shoulders to 0.35 above them. Normal mode also needs the feet more than 1.15 shoulder widths apart at the top, when the ankles are visible ("Jump your feet out wide too!"). Little kids: a body jump also counts. Tank: 15 pumps (kids 8).
- **Fly:** steer = body position across the screen (±0.22 W = full) plus lean. Fuel drains (empty in 13 s; kids 22 s) and each pump adds 11% (kids 20%). An empty tank only slows the rocket to 30%. Stars in short arcs; clouds, then space rocks, just wobble the rocket. About 25 s per trip.
- **Land:** each `squat` event lowers the rocket one step; 5 squats (kids 3). Results: stars caught, then Next trip / Main menu.
- Keys outside `?sim=1`: Space = pump, ←/→ = steer, ↓ = squat. A small self view sits bottom right.

## Animal Parade

`games/animal-parade/animal-parade.js`. Copy-along exercise with no score. Each animal walks on, says and shows its move (repeating the demo every 3 s), counts your reps aloud, cheers, and walks off; at the end everyone marches past together. All seven animals are drawn in code (`_frog`, `_bear`, …) from shared animation values (hop, squash, lean, flap, leg, stretch, side, wave).
- **Moves** (`ANIMALS`): frog = `jump` events (6; kids 4); bear = `squat` events (6; 4); crab = body crosses from < 0.42 W to > 0.58 W and back (6; 4); bird = both wrists from 0.5 shoulder widths below the shoulders to above them (8; 5); penguin = lean past ±0.3 to alternate sides (8; 6); flamingo = hold one knee up near hip height (4 s; 3 s), or arms out like wings when the legs are out of view; giraffe = hold both hands above the head (4 s; 3 s).
- **Order:** normal = frog first, then the other six shuffled. Little kids = frog, bear, bird, giraffe, penguin.
- **No-fail:** after 35 s (kids 28 s) with 6 s of no progress, the animal says "Good try!" and moves on. Hold moves drain slowly instead of resetting when you wobble.
- Keys: Space does the move outside `?sim=1` (hold it for hold moves); M in `?sim=1`. A self view sits bottom right; the parade line top left shows who is next.

## Backyard Apple Catch

`games/backyard-apple-catch/backyard-apple-catch.js`, sprites in `assets/` (baked from mini-games by `tools/export-apple-catch-sprites.py`). A 1000 × 650 playfield with three drop lanes under one backyard tree, the player's camera cutout behind the falling things.
- **Basket:** follows the hips (side steps pick the lane); hands nudge it at most 30 units sideways and set its height (210–550). Catches use a swept rim crossing, so fast falls can't skip it. With the body out of view the basket greys out and the round freezes.
- **Waves:** one at a time; the branch shakes with a preview ring before dropping 1–3 things in different lanes, at most one apple. Little kids: at most two things, 85% chance of an apple (72% normal), slower falls.
- **Speed-up:** `_pace()` rises evenly from 1 to 1.6 over the round (little kids 1.3), following the clock (so it waits when the clock does). Falls run at that pace (start speed × pace, gravity × pace², so the same path in less time), and the branch warning (floor 0.55 s, kids 0.85 s) and gap between waves shrink by it. Normal: a fall from branch to basket takes about 1.4 s at the start and 0.9 s at the end.
- **No-fail:** a pinecone in the basket bounces out with "Boing!" and costs nothing; the first one each round says "Boing! Pinecones bounce out."
- **Voice:** a short intro that ends inside the 5 s countdown; every catch is counted aloud ("One apple!", "Two apples!"); out of view for 1 s, "Step into view to hold the basket." (again every 8 s). Results: apples, best and stars (7 / 15).
- **Clock:** 60 s, paused (with the falling things) while the body is out of view. "Ten seconds left!" at 10 s, then "Five! … One!"; catches aren't counted aloud for 1.6 s after the warning or during the countdown, so the time calls are heard.
- Test: `node tools/test-backyard-apple-catch.mjs`.

## Backyard Derby 3D

`games/backyard-derby-3d/` — `backyard-derby-3d.js` (rules, sounds, spoken lines), `sense.js` (pitch plans, swing judging and where hits go; no imports), `world.js` (the three.js backyard, Bear, the fielders, the camera), `hud.js` (the flat ring, silhouette, swing row and text). A first-person home run derby: Bear pitches from a backyard mound, you face the screen and swing across your body. Replaced the flat Backyard Derby (`engine/renamed.js` maps `backyard-derby`).
- **View:** three.js (from jsDelivr) renders into its own WebGL canvas, copied onto the engine's 2D canvas each frame; one world is kept for the page. The camera stands at home plate at the batter's eyes; its projection is shifted so the mound sits right of centre and Bear stays visible beside the strike zone. The player is a faint pose silhouette (or the camera cut-out with Dimmed / Bright), drawn over the world; the pitched ball has its own pass drawn over the player. A camera swoop from centre field opens each round. Keeping the ball easy to follow: from the windup until the pitch ends, the player fades (0.25 s) into a darker, more see-through ghost (navy silhouette with a soft light edge; the Dimmed / Bright cut-out tinted navy and fainter), and the pitched ball has a dark outline and a fading trail. (A split-screen layout was tried on 2026-12-11 and dropped for this simpler fix.)
- **Bat:** `engine/sword.js` on both forearms, 1.6 body units long (a kid's foam bat). The lead bat is the two-handed grip, else the forearm swinging hardest.
- **Ring and strike zone:** the strike zone is fixed in the middle of the screen (playfield x 500, y 250–560, half-width = ring + 50) over a home plate on the ground (y 615); the player stands to either side of it, which decides whether they bat right- or left-handed. The ring sits wholly inside the zone: little kids, always dead centre; normal, high, middle or low for the pitch height, nudged sideways by `dx`. It's drawn as a hoop (back half before the ball, front half after) with its shadow on the ground, and the ball's shadow runs from the ground under Bear's hand to the plate (the 3D pitch has no shadow). A pitch that isn't hit drops into a catcher's mitt behind the plate at the bottom of the screen (with the mitt sound). The 3D pitch flies from Bear's hand to the point 2.3 m in front of the camera behind the ring, sized so it fills `ballR` there.
- **Contact** (`SwingJudge`): the bat tip at least `minSpeed` playfield heights/s, sweeping through the ring widened by `assist`. The moment of the hit is when the bat's sweet spot (70% of the way to the tip) passes closest to the ring's middle, found between frames; it must be within `contact` of the ball's arrival plus 0.06 s for camera lag.
- **Where it goes** (`outcome`): within `window` of the perfect moment is a home run (40–56 m). Outside it, a fly ball (caught) or a ground ball (fielded): a bat under the ball pops it up, a bat over it beats it down, otherwise a near-miss on timing flies and a far one rolls. The angle comes from timing: on time up the middle, early pulled the way the bat swung, late the other way, up to the foul lines (±44°). Little kids: window ±0.2 s, contact ±0.42 s. Normal: ±0.08 s, ±0.24 s.
- **Pitches:** little kids: middle pitches only, 1.6 s flight, assist 55, ring 72. Normal: high / middle / low, 1.0 s ±15% flight getting 20% faster over the round, an occasional slow loopy pitch (12%), assist 14, ring 50.
- **Swings only:** a missed swing counts once the tip has travelled 160 units (normal 200). A miss gets a hint: early, late, or right time but wrong place. A pitch with no swing is thrown again; after two in a row the voice says to swing. Ten swings a round; nobody in view → Bear waits.
- **The show:** the camera chases every hit. Home runs land wherever they're hit; on the way they can hit the hot-air balloon (bounces off), the neighbour's pool (splash, ripples), the house (the fan on the roof catches it) or the scoreboard (it flashes); then fireworks, a cheer and Bear dances. Outs: the nearest of six fielders (fox, raccoon, honey bear, polar bear, beaver, badger) runs under a fly ball and catches it, or scoops up a ground ball; the voice says "Nice hit!" and whether to swing sooner or later.
- **Results:** home runs (stars at 4 / 7), the ten swings as balls (gold = home run, white = out, faint = miss), best per mode, "New best!".
- **Simulator:** the mouse swings the right hand, B both hands, Space swings at the perfect moment.
- Released to the kids' menu by default (`DEFAULT_RELEASED`), with Jungle Run.
- Checks: `node tools/test-backyard-derby-3d.mjs`.

## Monster Soccer

`games/monster-soccer/`: `monster-soccer.js` is the game (a picture picker, then one of two modes, with a switch button on each results card); `keeper.js` and `striker.js` are the modes; `stadium.js` draws both views (from behind your goal, and facing the other goal). Was Monster Goalkeeper: `engine/renamed.js` maps the old id in `?game=`, the released list and saved scores. Keeper scores stay under `monster-soccer`; Striker's are `monster-soccer-striker`.

### Keeper

`keeper.js`. A friendly stadium with three monster kickers, a goal net, a tracked keeper outline and yellow gloves. Twelve shots per round (eight in little-kids mode). Each kick announces left/middle/right and marks its destination before the ball approaches. Targets adapt vertically to the visible shoulders/hips.
- Saves count only in the final 16% of the flight, using visible body segments, filled torso, head, and swept hand paths. Missing landmarks cannot block shots.
- Little kids get bigger balls, longer aim previews and slower flights. Misses have encouraging feedback; every round completes.
- Pause restarts the current shot preview. Results show saves, best score and longest streak, with hover-enabled replay/menu buttons. Scores use the existing per-mode local tables.
- Simulator: mouse moves the right glove; arrows move the body. The usual crossed-arms pause applies.
- **Close distance** (`settings.distance` not 'far'): hands only. The body and feet no longer block (up close the torso fills the middle of the goal), and targets range from 120 above the shoulders to 110 below them, so every shot is a reach. Changing distance mid-round restarts it. The start clears the setup screen's leftover "Hold still…" prompt.

### Striker

`striker.js`. Far distance only (it needs your feet): at Close the picker hides the boot and says "Pick goalkeeper!", and moving closer mid-round goes back to the picker. You face an empty goal with a row of numbered bullseye targets; your figure stands at the bottom with the ball at its feet and a dotted line to where the shot would go.
- **Aim:** your feet's left/right position (mid-ankles, else hips), in body-widths (max of shoulder width and 0.8 × torso, smoothed) from the middle of the screen; one body-width of side step moves one target. Height is ignored.
- **Kick:** one ankle rising toward its hip by at least 15% of its standing hip-to-ankle length (8% for little kids, so a march step counts), within 0.55 s (0.8 s) of being down, while the other foot stays down (so squats and jumps don't count). One kick per ball: both feet must come back down before the next. Feet out of view for 1.5 s: "Step back so the camera can see your feet."
- **Calls:** 8 (little kids) or 10, each staying until its target is hit. The numbers reshuffle after each goal, with the called number away from where you stand. A wrong target wobbles, says its number and which way to step; normal mode's last third counts on ("Kick it at one more than two!"), and its second wrong kick gives the answer. The call repeats after 9 s with no kick.
- **Little kids:** three targets 1–3 (radius 92), every kick snaps into the target in front of you (with hysteresis), the called one glows from the start. **Normal:** five targets 1–5 (radius 54), the shot goes where you are with 8 units of aim assist (a kick between targets or past the end ones misses: "So close!"), the glow comes after two wrong kicks.
- **Score:** goals at the first kick; stars at 80% / 50%; a goal gets a net bulge, confetti and a synthesized crowd cheer.
- Simulator: arrows step, K kicks.

## Penguin Ice Slide

`games/penguin-ice-slide/penguin-ice-slide.js`. A perspective ice course under an aurora, with a scarf-wearing penguin, fish, snowbanks, cracks and ice arches. Lean or step relative to the starting position to steer. Body jump events trigger a virtual jump; squatting ducks under arches. Keyboard alternatives: A/D steer, Space/Up jump, S/Down squat; simulator J/C and arrows also work.
- Normal: 15 alternating obstacles; a bump slows the penguin briefly without ending the run. Cracks have a get-ready announcement followed by a timed jump cue.
- Little kids: nine obstacles, slower speed, wider fish collection and a helper that stops 100 course units before an obstacle until its move is satisfied. Completing the requested move guarantees passage, so a real jump never needs to be held in the air.
- Fish and collision checks resolve once when passing the object. Results show fish, cleared obstacles and a per-mode personal best using existing local score tables. Replay/menu buttons support hover selection. Keyboard listeners are removed when leaving, and held keys clear on pause/blur.

## Hose Heroes

`games/hose-heroes/hose-heroes.js`. A first-person ride on the back of a fire engine (Canvas 2D pinhole camera, the same approach as Jungle Run) down a town street, spraying a water cannon at numbered fires.
- **Route:** normal 8 stops with 1, 2, 2, 3, 4, 4, 5, 5 fires; little kids 5 stops with 1, 2, 2, 3, 3. The truck drives, brakes at each stop and drives on when every fire there is out; the last leg ends at the fire station, then a results card shows every friend saved (counted aloud). No timer, no score.
- **Fires:** six spots per stop (a house window, a yard thing — trash can, doghouse or parked car — and a rooftop, on each side). Numbers are shuffled across the chosen spots. Each fire wears a numeral badge with that many dots; the one to do next glows. A fire shrinks while water hits it and never grows back: 3 s of water (kids 2 s), rooftop fires ×1.4.
- **Order:** water on the wrong number fizzles with steam and a soft tone; the voice says "That's number three. Find number two!" (at most every 4 s).
- **Aim:** the average of the hands raised above mid-chest (shoulder line + 0.85 body widths), in play-box screen px; one visible hand aims alone. Water flows while a hand is raised. The landing point is pulled toward the current fire (normal: within 0.22 H, up to 35 %; kids: 0.34 H, 60 %). Splash radius 0.075 H (kids 0.11 H).
- **Stuck help:** after 5 s without a hit the fire pulses and an arrow points to it; a spoken nudge every 8 s ("Lift your hands up together..." or "Point the water at number two!"). Little kids: the pull grows from 0 to 100 % between 5 and 11 s, so any spray lands.
- **View:** a drawn kid firefighter (seen from behind) works the left cannon, which turns toward the water; a translucent live silhouette sits behind the cannon (hidden when Camera picture is Hidden). HUD column on the left: stars, then one dot per stop and the station.
- **Fallbacks:** mouse/touch hold to spray at a spot (not in `?sim=1`, where the mouse is the right hand); arrow keys aim and Space sprays for 2.5 s after the last key.

## Number Hop

`games/number-hop/number-hop.js`. Hop between real spots on the floor to answer number questions. Four numbered lily pads (front, back, left, right) around a middle pad; the frog on screen follows where you stand; the front pad is drawn at the top.
- **Sensing (`HopSense`):** a home spot is taken after 1.2 s seen at the start. Sideways = hip x offset in body units (threshold 0.6); forward/back = log(body size / home size) (threshold ±0.095, ≈ ×1.1 / ×0.91: a ~35 cm kid hop from 2.5 m is ≈ ±0.13). Larger axis wins; 0.3 s on a pad counts as landing. While in the middle, home follows slow drift. Stays under the engine's Move forward / Move back thresholds (×1.4 / ×0.7).
- **Questions:** 8 per game (kids) or 10. Kids: numbers 1–5, then 1–10, then counting on ("Hop to three. Now hop to one more than three!", standing on 3 to find 4). Big kids: 1–10, one more / one less, then adding ("two plus three"). After each answer: "Hop back to the middle!" (after 12 s the current spot becomes the middle).
- **No-fail:** a wrong pad wiggles and says its number; after 2 wrong pads or 9 s the right pad glows and the voice says where it is ("Four is behind you!").
- **Testing in the simulator:** ←/→ twice = left/right pad, [ = forward, ] = back.
- **Touch mode** (`settings.distance` Close; a change resets): no hopping. A hand (engine hand, screen px) within the pad radius + 0.03 H for 0.15 s touches it; a pad counts once per touch, and pads a hand is already on when a question starts don't answer it. No home spot or "hop back to the middle": the frog hops to the touched pad and back. Lines say "Touch number four!" and hints "up high / down low / on your left / on your right". The engine draws the hand glows (`drawsHands` is false). Test: `node tools/test-number-hop.mjs`.

## Tower Builder

`games/tower-builder/tower-builder.js`. Squat-to-reach reps that teach counting. Each block: **ready** (block bobs on the cart, bottom left; `signals.squatting` or S grabs it) → **carry** (block rides above your hands; standing with a wrist 0.15 body units above the nose, or Space, throws it) → **fly** (0.6 s arc to the tower top) → land with a squash wobble.
- **Goals:** cumulative heights 5/10/15/20 (kids 3/5/7/10), each with a friend beside the tower at that height (bird, cloud, rainbow, moon) and a dashed goal line. After each block the voice says the number and how many more to the friend; numbers are spoken as words. Reaching one: jingle, confetti, the friend smiles, the sky changes, then "Now let's reach the cloud! Five more blocks!".
- **Zoom:** block height = min(0.09, 0.66 / (goal + 1.6)) screen heights, eased, so the next goal always fits.
- **Hints** after 7 s without progress ("like sitting on a tiny chair", "like a giraffe"). Prompts get shorter after the first two blocks.
- **View:** whole camera frame fitted to the screen; the game draws a translucent figure and its own hand glows (`drawsHands` except on the finish screen, where "Build again" topples the tower).
- **Close** (`this.close`; a change between that and Far resets): no squat. A wrist within max(0.14 H, 0.16 frame height) of the block on the cart grabs it (the point is clamped inside the camera frame's area, so a tall screen's letterboxed frame can still reach it); up high is a wrist above the nose, or in the top 12% of the frame. "Reach down and grab block four!", "Now lift it up high!", "Great reaching!". Test: `node tools/test-tower-builder.mjs`.

## Freeze Dance Party

`games/freeze-dance/freeze-dance.js`. Rounds of dance (7–13 s; kids 8–12 s) then freeze (3.5–5 s; kids 4–4.5 s); 8 rounds (kids 6), then a gallery of every ice statue with a "Dance again" button.
- **Music:** a small Web Audio band (`Band`): four-on-the-floor kick, clap, hats, square bass, triangle chord stabs and a seeded two-bar pentatonic tune, 5 songs (118–128 BPM), scheduled 0.12 s ahead each frame. Stop = 0.12 s fade plus a falling sweep. Pause suspends the AudioContext.
- **Movement:** average speed of 13 joints in body units/s, smoothed over 0.3 s (`energy`). Still in a freeze = energy < 0.45 (kids 0.75). A move is called out partway through each dance, or after 2 s of standing still.
- **Ice:** after a reaction time (0.55 s; kids 0.9 s) the body's bounding box (padded) is cropped into a canvas: camera pixels when Camera picture is Dimmed/Bright (never in `?sim=1`), else the pose drawn as a figure. Frost tint, edge glow, shine and bubbles are baked in; the block grows up from the feet. Moving cracks it and shakes it. Thaw shatters it into 20 shards; the statue joins the shelf along the top.
- **Stars:** one for a good freeze (few cracks, or still for 60% of it), one bonus for a named pose (jumping, flamingo, frog squat, both arms up, airplane, one arm up).
- **View:** the whole camera frame is fitted to the screen (not the engine's play box), so feet stay in view; the game draws its own figure and hand sparkles (`drawsHands` except in the gallery).

## Balloon Swords

`games/balloon-swords/balloon-swords.js` (game) and `engine/sword.js` (reusable virtual sword). Hold a foam pool noodle, or nothing, and swing to pop balloons floating up. No timer, no score to lose; a pop counter sits top right.
- **Virtual sword** (`VirtualSword`): the blade sticks out of the hand along the forearm (elbow → wrist), 2.4 body units long, so the prop needs no tracking (the wrist bend is ignored, which is fine for big swings). Angle smoothed the short way round; the last blade is kept 0.3 s through tracking drop-outs. Wrists within 0.55 body units with forearms pointing the same way = two-handed bat grip (hilt between the hands, both forearms averaged). Pointing at the camera foreshortens the forearm, so the blade shortens with it (compared with the longest forearm seen lately, min 30%). `hits(cx, cy, r)` sweeps 9 points along the blade (skipping the handle) between frames; `speedAt(u)` gives that point's speed. `drawSword` draws a glowing noodle with a motion smear.
- **Balloons:** pop only on a real swing (blade point ≥ 0.7 screen heights/s; kids 0.35); a slower touch nudges the balloon off the blade. Normal: up to 7 balloons, one every ~0.8 s; little kids: bigger, slower, up to 5, one every ~1.3 s. Spoken cheers at 5, 10, 20, 30 and 50 pops.
- "Sword hand: right/left" hover button switches the sword hand. "Hold up your sword!" after 2.5 s without seeing the sword arm. Engine hand glows are hidden while playing.
- Simulator: the mouse swings the right arm.

## Firefighter Rescue

`games/firefighter-rescue/firefighter-rescue.js` and `movement.js`. Three rescue calls (little kids: two). Each call is drive → pick up hose → extinguish fire → climb ladder → reach for cat → climb down → five-second recovery break. No countdown pressure or automatic exercise completion.
- Drive: 12 alternating high knees (kids 6). Ladder up: 8 alternating knee lifts paired with the same-side overhead reach (kids 4); down: 6 (kids 3). Each side must lower before rearming; holding a pose never repeats. Hidden knees switch to alternating overhead reaches, with a spoken cue.
- Hose pickup requires a squat followed by standing. Spray requires 6 alternating body-relative left/right hand sweeps (kids 4), held for 0.2 s each. The water stream follows the hands; the next target is highlighted.
- Rescue: both wrists above the head for 1 s (kids 0.65 s). Partial holds reset when the pose breaks or the game pauses. The cat becomes safe only after the descent.
- Keyboard: Space/M advances one move per press; hold to reach. Key repeat cannot generate reps. Pose geometry uses mirrored frame coordinates, visibility checks and body scale. Pause/blur clear held keys; stop removes listeners.
- Animated move guide, fire engine, hose, flames, ladder and cats use Canvas art; results show cats rescued and exercise moves, with hover replay/menu buttons.

## Valley Wings

`games/valley-wings/valley-wings.js` and `movement.js`. Flapping-powered runway takeoff, a perspective alpine valley with alternating ridge climbs/gliding turns, then a squat-and-stand landing-gear check and level-wing landing.
- Full flap = both visible wrists below shoulders by 0.45 body widths, then above by 0.18; 0.35 s debounce. Holding arms high, a single wrist or missing tracking cannot repeat flaps. Wings flex with the tracked arm height. Takeoff needs 8 flaps (kids 4).
- Flight: lean to bank, flap to gain height, arms out wide at shoulder level to glide with less height loss. Six passes (kids four), alternating climbs and gliding breaks. Insufficient lift pauses progress before a ridge. Missed rings give encouraging feedback. Kids get wider alignment, stronger lift, slower speed, steering assist and waits at gliding gates.
- A translucent live pose silhouette is drawn over the scenery and behind rings, stars, airplane and HUD. It uses the full mirrored camera frame, hides low-confidence landmarks and disappears when tracking is lost or Camera picture is Hidden. No camera pixels are drawn.
- Stars are collected once when passing their depth, based on lateral/vertical alignment. Local scores are separated by mode. Successful landings unlock incrementally higher, tighter routes (capped at route 6).
- Landing: squat then stand to lower gear, then hold level gliding wings for 3 s (kids 2 s). No timeout; pauses clear held keys, partial flap cycles and landing-gear squat state.
- Keyboard alternatives: Space/M flap (non-repeating press), A/D bank, G glide, S/Down squat. Simulator: hold B and move the mouse down and up to flap; B with the mouse level glides; , / . lean to bank. Keyboard listeners are removed when leaving.

## Karate Boards

`games/karate-boards/karate-boards.js` and `movement.js`. Friendly dojo partners hold high punch boards and low kick boards at alternating edges. Twelve boards (kids eight), with a four-second recovery break halfway. Each side gets a punch/kick pair before the player turns to the other side. No timer or failed attempts; boards wait.
- Face-on setup holds 1.25 s to establish shoulder width, torso length, body scale, position and standing foot height. Full-body mode waits for visible feet; the setup has Hands only and My spot buttons. At Close distance the game starts in hands-only mode (punch boards only) and hides the Hands only button; changing distance mid-round restarts setup in the matching mode. The keep-to-the-middle check caps its margin at 30% of the frame width, so up close (where the shoulders fill much of it) setup still passes.
- Sideways stance is an approximate 2D cue: projected shoulder width must shrink below 86% of the face-on reference (distance-adjusted using torso length), without looking clearly away from the target. A hidden nose can use a stronger shoulder-profile cue. Hold for 0.18 s; the established stance survives brief tracking jitter during a strike and clears after turning away, facing front for 0.75 s, or losing the body. This cannot establish exact 3D body orientation.
- Punches use shoulder/elbow/wrist geometry; kicks use hip/knee/ankle. Require retraction, an outward extension with at least 0.24 body widths of travel, and a swept hit against the padded board rectangle. Extension speed is remembered for 0.38 s so slowing down at contact still counts. The middle joint angle is checked when visible; a hidden elbow/knee or non-striking leg does not block a valid strike. Kicks also require a lifted foot. Missing root/endpoint landmarks reset that limb; camera reappearance cannot create a strike.
- Avatar and collision use a fixed body-relative play space with extra horizontal reach, keeping feet visible while edge targets remain reachable. Kids get closer/larger boards and a gentler strike speed threshold.
- Keyboard alternative: hold T for stance, Space punch, K kick (no key-repeat scoring). Pause/blur clears keys; pause resets strike history. Results count boards, punches and kicks; no score pressure.

## Snowball Fight

`games/snowball-fight/` — 60-second first-person snowball rounds. Both hands can scoop from their corresponding foreground pile. With grip tracking, make a fist at the pile and open while standing to throw; without grip tracking, dwell 0.25 seconds at the pile and swing upward. Hand x aims at the opponent's lane. Crouching prevents throws and blocks incoming snowballs at impact. The opponent alternates hiding, a visible windup, flight, and recovery; hits count only while exposed. Little-kids mode gives longer warnings, slower throws, and wider targets. Scores and bests use the existing per-mode storage. Pause clears held balls and resets the enemy warning.

Karate regression checks: `node tools/test-karate-boards.mjs` covers delayed contact, partial occlusion, stance jitter, board-preview timing, held/slow/wrong-limb rejection, and complete rounds.

## Beach Ball Dodge — Pool Party

`games/beach-ball-dodge/beach-ball-dodge.js`. Angled view of the original mini-games backyard pool and a 5 m **square** inflatable raft. Normal runs end at the first splash or 90 seconds dry. The game retains its `crucible` map and `livewire` kind identifiers.
- `rules.js` contains mini-games' seeded throw scheduler, safe-lane selection, wave constants and swept collision helpers. Every 15 seconds, throws become faster and gain new axes/patterns: singles, doubles, crosses, then triples. Lanes lock when the warning starts; the same-axis throws leave a safe gap.
- `scene.js` projects the original baked pool and angled actor sprites using a fixed 68° camera. Pink bands show the actual hit width on the raft. Actor drawing is ordered by depth; the player has a cream foot ring and flashes during hit grace.
- Movement retains camera hips/lean for left/right and body scale for depth: closer to the webcam moves toward the house (negative world depth), farther moves away. WASD/touch alternatives remain. The pool world is framed 22% larger, with the HUD at its original size. Square footing allows the corners. Voluntary movement stays inside the edge.
- A hit shoves the player in the ball's direction for 0.25 s (distance grows with ball speed), stuns for 0.5 s and grants 1.2 s of grace. Knocked into the pool: splash animation, then results. Little-kids mode repeats slower single throws, gives 2 s warnings, halves knockback and protects edges.
- Results show survival time, dodges and reached wave. Scores still store dodge counts. Normal stars use survival thresholds of 30 and 60 seconds; little-kids stars use bonks.
- Scene provenance and regeneration instructions: `games/beach-ball-dodge/assets/CREDITS.md`. Check: `node tools/test-beach-ball-dodge.mjs`.

## Shoo Squirrels (formerly Mole Stomp)

The game keeps its `mole-stomp` internal ID. Artwork now uses the mini-games squirrel with coloured number placards; successful shooing sends it scurrying away. Spoken prompts, results and the menu use Shoo Squirrels. The jump and hand detection described below are unchanged.

`games/mole-stomp/mole-stomp.js`. Moles pop up from five holes and the voice calls the one to get. Two modes, from `settings.distance` (switching distance mid-game restarts the round in the new mode):
- **Stomp (Far, TV):** the background is the whole mirrored camera frame, scaled to cover the screen (`_cover`), so the feet are in the picture. The five holes lie across the screen on the floor line under the player's feet (the lower ankle from `StompJump.floor`, or hips + 2.3 body units; clamped to 60–93% of the height, followed over 0.5 s, not mid-jump). The feet's screen x picks the hole; land within 0.075 of it (kids 0.095). Engine hand glows are hidden (`drawsHands`), since they follow the play box, not this picture.
- **Whack (Close):** the background is the engine's play box (`view.drawFeed`), so the engine's hand glows sit on the real hands. Holes float round the head and shoulders (`WHACK_HOLES`: low and middle on each side, one above the head). A hand moving at 0.55 screen heights/s (kids 0.25) whose swept path (`segmentHitsCircle`) crosses a risen mole bonks it; a slow touch never does. 0.4 s per-hand cooldown. A hole glows yellow when a hand is near it.
- **No camera picture** (camera picture set to Hidden, or the simulator): a meadow instead, and in stomp mode a drawn body outline (the tracked body as a light figure with purple boots, laid over the scene at 78%).
- **Rounds:** three moles (kids two) rise in different holes, each with a coloured hard hat and a number sign, from `CallOut.deal`. The voice calls one by number or colour ("Stomp number four!" / "Whack the red mole!"); the call is also the on-screen prompt (tap to hear it again).
- **Jump check** (`sense.js`, `StompJump`): the engine's 'jump' event is only a hip rise, which a step can trigger. A stomp also needs the lower ankle more than 0.12 body units (kids 0.1) above the floor at some point in the air, the takeoff frame included (at a low frame rate it may already be the top of the jump). The floor is the lower ankle's height, followed over ~0.3 s only while standing (hips within 0.12). Feet out of view: a hip rise of 0.45 instead. Checks: `node tools/test-mole-stomp.mjs`.
- **Hits:** only moles fully up count (for a stomp, up at takeoff). The right one squashes and scores, the rest duck, and a new round comes 1.4 s later. A wrong one giggles and ducks (fewer to choose from) and the voice says "That's number two. Find number four!" or the colour version.
- **Help:** stuck 5 s (kids 4 s), a pulsing ring and bouncing arrow mark the right hole and the voice repeats the call with "It's to your left / right!" (whack: "It's up high!" for the top hole), again every 8 s. Big kids: a round nobody finds goes down after 9 s and new moles come up. Kids: it waits.
- One-minute round (kids: no clock, ends at ten). Score top left, clear of the prompt.

## Robot Walker

`games/robot-walker/` — `robot-walker.js` (game), `sense.js` (march detection), `draw.js` (art). A side-scrolling town; Bolt walks one step per cross-crawl.
- **Pairs:** 0 = orange = right arm + left knee, 1 = blue = left arm + right knee (`ARM` / `KNEE` in `sense.js`). Limb heights are in body units: wrist above its shoulder, knee above the other knee (or thigh near level). A pair counts when its arm and knee both came up within 0.6 s (little kids 1.2 s); it re-arms when both are down. Events: `step`, `again` (same pair twice: hop and wait), `wobble` (same-side arm + knee), `apart`, `half` (only an arm or a knee), `low` (an obstacle needs a higher knee / arm).
- **Course:** 4 warm-up steps (counted aloud), then houses every 11 steps (little kids 8), charging station 4 steps after the last. Normal mode: puddles / boxes need the knee near hip height, low branches need the wrist well above the shoulder; the third street has a drum at 0.85 s per beat (steps within 0.2 s score). Little kids: 3 houses, one puddle nothing is needed for, always 3 stars.
- **No-fail:** corrections are spoken at most every 3.5 s; Bolt demonstrates the next pair after 6 s idle (10 s normal). Legs out of view for 1.5 s → arms-only (one arm up at a time).
- **Score:** steps + 2 × on-beat steps + time bonus (1.8 s per step par). Stars by seconds per step (≤1.4 / ≤2.4).
- **Input:** keys 1 / 2 / Space, touch halves (left = blue). Simulator: R right hand up, Z / X left / right knee (Shift = high).
- Detection checks: `node tools/test-robot-walker.mjs`.

## Tiny Knight and the Dragon's Castle

`games/tiny-knight/` — ages 4–7, Far view (full body). **You move, the knight moves.** Each counted move plays the knight's step for it straight away. No clock, lives, missed turns or score.
- **Files:** `scenes.js` (every stop as data: cue, move, target, playback timing, reminders), `route.js` (the shuffled adventure), `turn.js` (one stop's turn), `sense.js` (move detectors), `draw.js` (all art, drawn in code), `tiny-knight.js` (game glue, opening, rooftop, finale).
- **Route:** each adventure picks seven of the twenty-two castle scenes (moat, gatehouse, tunnel, clock, wall, wing, bridge, fireflies, nursery, drawbridge, well, crank, cauldron, library, drum, armory, ice, gong, stable, ledge, net, pebbles) in a shuffled order and plays each once. Variety rule (`varietyOk`): never the same move twice in a row and no move more than twice. Then three of the five shield rings (crystal, sparks, stars, spool, tug), shuffled, with `noRepeats` keeping the same move from following itself from the last room through the sunbeam; then the sunbeam. About 692 million castle orders. Little-kids mode climbs four rooms instead of seven (`KID_CLIMB`; Kids Mode is on by default, so that's the usual adventure; the map, the finale pan and the ending card follow the route's length). `route.onRoof` is true once the climb's own rooms are done. The route object lives for the page, so a replay never opens in the previous adventure's room. Stops report `done` once; `route.complete(id)` ignores anything but the current stop. Pennants = castle stops done; rings break outside in.
- **Turn:** `intro` (fade in) → `show` (harder moves only) → `input` (cue spoken; each accepted move fills a star and starts the knight's step for it at once; moves made while he's still moving queue and play in order, lean direction included; between steps he waits where the last one ended) → `watch` (the set is full: no more input, he finishes his queued steps) → `outro` → `arrive` (pennant flies to the map and the knight walks through the arch, or the ring shatters) → `done`. Moves only count in `input`; the detectors are reset when a set opens, so moves made after the set is full or during a transition never carry over. The rooms see `phase: 'watch'` as soon as the knight has started (a view of the turn in `_view`), so they show his landings while the child is still earning the rest. All timing runs on `update(dt)`, so a pause can't skip or repeat a landing. After 5 s without progress (little kids 6 s) the demonstration pulses and the voice asks only for what remains ("One more jump!"), then every 8 s. Stars are never cleared.
- **Detectors (`sense.js`):** jump / squat use the engine's events, re-armed by a landing / standing up. March: a knee up then down (legs out of view: an arm pumps up). Lean: past 0.35 (little kids 0.28) from a centred start; the second lean must be the other side (the badge and the demo light it), either side may start. Punch: a wrist at chest height or above pushes out from its shoulder (3D when the camera gives depth) from a pulled-back start. Reach: a hand above the head from hands at the shoulders or lower. Flap (the broken bridge): both wrists up above the shoulders (0.3 body units, little kids 0.2) and wide apart (1.6 / 1.3), then down below them (0.2 / 0.1) counts one flap on the way down; the knight flies one beat per flap and hovers between flaps. Clap: the wrists come together (0.45 s, little kids 0.55) from apart (0.9 / 0.8), in front of the body and each on its own side, so crossed arms (pause) never count. Pull: a wrist above the nose comes down to chest height (both hands together count once). Arm circles: Fire & Ice–style arc of a wrist around its shoulder, 1.85π (little kids 1.7π) at a radius of 0.5 / 0.45 body units. Side step: the hips move 0.5 / 0.4 body units sideways from home and back within 0.2; staying out 1.2 s makes that spot home. Freeze (hold, one star per second): over a 0.5 s window, how far each of the nose, shoulders, elbows, wrists and hips strayed from where it is now; still while the average, or 0.4 × the farthest point, stays under 0.25 / 0.35 body units for 0.3 s. Waves and wiggles at any speed break it, tracking jitter doesn't. When tracking drops during the child's turn the turn stands still (no reminders over "Come back"), and every detector waits for a neutral pose again; the engine's "Come back" / pause handles the rest. Star jump (the star net): from arms down, both wrists above the shoulders (0.15 / 0.05 body units) and wide apart (1.9 / 1.6), with the feet apart (1.2 / 1.0) when the ankles are in view; arms down again re-arms. Toe touch (the pebble cave): from standing tall, a wrist below the knees (+0.15 / 0), or 1.35 / 1.2 below the hips with the knees out of view; standing tall again re-arms.
- **Almost (`Moves.near` / `miss`):** every frame each detector also reports how close the current attempt is (0..1; zero while it still waits for its reset pose, so resting or holding the last pose never looks like trying). The next empty star fills pale gold from the bottom to match (never quite full). A near miss (an attempt that got at least halfway, then fell back to 0.2 without counting) wiggles the star with a soft note; from the second near miss since the last star the voice gives a tip for the move ("So close! Jump a little higher!", `ALMOST` in `scenes.js`, at most every 6 s). Hold moves: almost holding the pose for 2.5 s gets the tip.
- **Safety net (`Turn`):** a child who keeps trying is never stuck in a room. Without a star, after 4 near misses (little kids 3), or 12 s (9 s) with the attempt at least 0.3 of the way, or for hold moves 6 s (4 s) almost holding the pose, the move counts anyway ("Great try! That counts!"; a helped lean goes the side the knight needs). Resting or being out of view never earns help. After 15 s of the child's turn without a star a small "Grown-ups: tap to count a move" button shows bottom right; a real tap or click (`isTrusted`; no `data-hover`, so a hovering hand can't press it) counts one move.
- **Watch me (`show` phase, `SHOW_MOVES`):** before the cue in rooms with a harder move (star, toes, flap, circle, step), the knight says "Watch me!", turns to the child and does the move once (2.5 s, `showMove` in `draw.js`, 3D and 2D). The helmet badge shows and nothing counts until the cue; the rooms see it as `intro`. The toe-touch demo picture is a side view (`childToes`).
- **Pacing (`paced`):** moves are energetic (`ENERGETIC` in `scenes.js`: jump, star, squat, march, flap, toes) or calm (the rest). Never two energetic stops in a row, from the first room through the sunbeam, and every climb has at least two energetic rooms (little kids one).
- **Sticker book (`stickers.js`, `stickerBook` in `draw.js`, mode `book`):** finishing a castle room, skipped or not, earns its sticker, saved at once in this device's localStorage (`moveArcade.tinyKnight.stickers`, shared by everyone who plays there). After the finale the book opens, new stickers pop in one by one, then the end card shows, with a Sticker book button to look again. All 22: the cover turns gold. With nothing new the book is skipped. The route favours rooms without a sticker (`newRooms`: 3 of 4 rooms for little kids, 5 of 7 otherwise, fewer when the rooms left can't fit the rules), so little kids fill the book in about 7 adventures (8 at most in tests) and big kids in 4. The book is flat UI over the 3D castle.
- **Skip Scene (`Turn.skip`):** 10 s into the child's turn (`SKIP_AFTER_S`) in every scene, a "Skip Scene" button shows bottom left, and the hand cursors show so the child can aim. Hold a hand over it (the usual 2.5 s dwell), or click or tap it. It is `data-dwell-only`: a fist closing over it does nothing, so a punch never skips. It fills the stars left (`helped: 'skip'`), and the knight plays his steps as usual, so pennants, rings and the route stay right. It works with the child out of view.
- **Sounds and moments:** every room has its own landing sound (`LAND_SFX`: splash, stair and torch, gate swish, bell, crumbling bricks, chimes, wing flaps, firefly twinkle, tiptoe and a baby murmur; on the roof crystal dings, zaps, cracks and the sunbeam shimmer), from small Web Audio tones and filtered noise. Leaving a room the knight plants the pennant, does a happy hop with a little jingle, then waves and walks out. In every other room (the 2nd, 4th, 6th) the dragon peeks in from the left edge with a "!" and a grumble, then ducks away. On the roof each broken ring makes the dragon jump and flap, then grumble a line ("Hey! That was my shield!", "Grr! Not another one!", "Uh oh. Only the sun is left!"); shield arrive is 3.4 s to fit it. All of it runs on turn time (`_moments`), so a pause delays it and nothing repeats.
- **3D:** every scene is three.js. `games/tiny-knight/three/kit.js` is the shared kit (soft-toy look, cosy night, side-on camera tilted 15°, minimal effects): `Stage` (renderer and the screen↔world mapping that keeps the flat HUD lined up), the knight (taller, visor eyes, posed from the same pose object as the 2D knight via two-bone IK), the sleek cheeky dragon, the sun with shield rings, the magic arch, pennant, torch, sky and far towers. `three/rooms.js` holds all 22 castle rooms (`ROOMS3D`, each `build(stage)` → `{ scene, update(v, extra) }`, laid out from the 2D room's fractions and reusing its state helpers, plus an optional `place()` that moves the knight in depth, e.g. in front of or behind the ice pillars), the rooftop (`buildRoof`, drawn from `_roofState()` so 2D and 3D share one set of rules), the dragon peeking in, and `World`, which draws onto the 2D canvas and returns the knight's screen position for the HUD. The 2D game still decides where the knight is and what he's doing. `three/story.js` draws the walk map (a 3D keep with a stone floor per row, stairs up the outside, the scene pictures as framed textures, the path in gold behind the knight), the opening (day turning to night as the dragon carries the sun to the tower) and the finale (morning on the roof, the dragon in its nest, then the camera pans down the daylight keep, one window per room, to the gate); the badge, sparkle, spyglass, fades and the "hic!" bubble stay 2D on top. three.js 0.170 is vendored in `vendor/three/` (MIT); it starts loading when `tiny-knight.js` loads (during the How to play card), and the opening waits on a night sky up to 4 s for it so it never starts in 2D and switches. If WebGL or a scene fails, or with `?flat=1`, the game draws in 2D. `?room=<any scene id>` opens an adventure there (roof ids start on the roof).
- **Walk map (`walkMap` in `draw.js`, mode `walk`):** after the opening and after every castle room, a map of the castle: one winding path with no forks, from the gate through this adventure's rooms in order to the rooftop, rows of three joined by stairs. Each room hangs above its spot as a picture of the scene (`games/tiny-knight/thumbs/<id>.webp`, all 28 scenes, made from the game's own drawing by `node tools/export-tiny-knight-thumbs.mjs`; rerun it after changing a scene's art). The rooftop shows this adventure's three rings and the sunbeam fanned out. The newest pennant pops up, the knight walks to the next picture (it glows) and hops, then the view closes in on it and the room fades in. About 3–4 s, no input; runs on game time, so a pause just waits.
- **Screen:** turn badge top left (child = your turn, helmet = the knight's turn), castle map with seven pennant slots and the rooftop door, stars above the knight, a looping demonstration beside them, and the cue written along the bottom (reading optional).
- **Input:** simulator only, like the rest of the arcade: Space / M does the move (hold it for freeze), Q / E lean left / right; the simulator body keys (J, C, Z / X, `,` / `.`, R, B + mouse, mouse punches) drive the real detectors.
- **More scenes:** `games/tiny-knight/SCENE-SPEC.md` specifies the five added moves and fifteen added scenes, all built. In 2D, rooms can draw over the knight with a `front(ctx, v, kpos)` hook (ice pillars, the hobby horse); in 3D that's real depth.
- Checks: `node tools/test-tiny-knight.mjs` (thousands of sampled climbs × every ring order, the variety and no-repeat rules, replay openers, turn pacing, pause mid-playback, lean order, flight hold, detector resets).

## Test Lab (developer tool)

`games/test-lab/`: a menu entry marked `dev: true` (localhost / `?all` only; `engine/released.js` keeps it out of the release list and "Show all"; no voice sprite, and `tools/voice-lines.mjs` skips the folder). `test-lab.js` lists the tests (`?test=<id>` opens one); a test is `{ id, title, start(engine, layer), update, render, stop }`.

- **Flashlight** (`flashlight.js` detector, `flashlight-test.js` screen). Each camera frame (one per `tracker.frameSerial`) is drawn as the screen shows it (mirrored, cropped to the play box) into a 320 px-wide canvas and read back. Hot pixels: luma ≥ 235 and every channel ≥ 195 (white, so a bright red shirt isn't). 4-connected blobs. A lamp: ≥ 6 px, ≤ 4% of the frame (windows, white walls), fill ≥ 0.35 and aspect ≤ 4 (strip lights), and 30 brighter than the ring around it (a hot spot inside a bright area isn't). While a hand is tracked, lamps more than 1.5× reach from every hand are learned as background (per-pixel, ~1 s to learn, ~7 s to forget). A lamp within 1.1 body units of a hand's palm point belongs to that hand; with no hand tracked any lamp counts. Hysteresis: on after 2 frames, off after 5. Limit: the lens has to face the camera roughly; a beam pointed away isn't seen. 0.25 ms per frame in node. Checks: `node tools/test-flashlight.mjs`.
