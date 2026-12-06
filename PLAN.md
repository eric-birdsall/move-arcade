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
| Rendering | Canvas 2D, layered canvases (a game may add three.js later). |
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
  vendor/mediapipe/     WASM runtime + pose models
  voice/                Kokoro sprites + phrase list
  tools/                make_voice.py, dev server script
```

## Milestone 1 findings (dev laptop)

- Webcam delivers 30 fps max → tracking runs at 30 fps (one inference per real camera frame, via `requestVideoFrameCallback`).
- Inference: Lite ≈ Full ≈ 12 ms; Heavy ≈ 30 ms (too slow). **Default model: Full**; auto-drop to Lite on slow machines; hide Heavy.
- Hand tracking is smooth with no visible jitter; full-arm slashes stay tracked. Start with light smoothing.
- Body-part visibility at laptop distance is good.
- Milestone 2 to-dos: interpolate the blade trail between 30 fps samples for 60/120 Hz screens; move inference to a Web Worker only if the main thread stutters.

## Running it

`tools/serve.sh` (no-cache local server), then open `http://localhost:8123/` (main menu). `fruit-swipe.html` and `playground.html` still run one game on their own; `index.html?game=fruit-swipe` skips the menu.
Add `?sim=1` to drive a fake body with the mouse (no camera): mouse = right hand, L = left hand up,
P = arms crossed in an X (pause), J = jump, C = squat, ←/→ = step, , / . = lean, A = leave/return, [ / ] = closer/further.
Keys everywhere: Esc pause/resume, D debug view, F full screen.

## Engine API (milestone 2)

A game is a plain object: `{ title, start(engine), update(dt, input), render(ctx, input), onPause(), onResume(), drawsHands }`.
`input = { t, dt, W, H, hands: {left, right}, signals, player, view, kidMode, events, state }`.
- Hands: screen px `x,y`, last frame `px,py` (swept segment — use `segmentHitsCircle`), `vx,vy`, `speed` (screen heights/s), `visible`, `trail`.
- Signals: `lean` (−1..1), `height` (+jump/−squat in body units), `jumping`, `squatting`, `events` ('jump','land','squat','stand'), `poses` / `bestPose`, `armsCrossed` (seconds of forearms crossed in an X; reserved for pause).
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
- Game list: `games/index.js` (`id, title, icon, say, load()`); adding a game = new folder + one entry.
- Engine: `new Engine({ games })` adds a `menu` state, `selectGame(id)`, `toMenu()`; games may add `stop()`. The pause menu and the Fruit Swipe end screen have a Main menu button.

## Milestones

1. **Tracking sandbox** — camera, pose, mirrored feed, skeleton debug, FPS readout.
2. **Engine core** — calibration/auto-fit, Near/Far, player lock, grace + pause, hover-select + mouse fallback, body signals + debug panel.
3. **Fruit Swipe (normal)** — spawning/physics, swipe slicing, combos, bombs, 60 s round, high scores.
4. **Kid mode + polish** — skipped for now (Dec 2026): silly items, kid celebrations, SFX, Kokoro voice.
5. **Hub + settings** — game picker, hand-friendly settings, Last Updated + change log ✓; still to do: per-game high-score view, "how to add a game" doc (voice choice waits on milestone 4).
6. **Later** — profiles, 2-player. Hosting ✓ (GitHub Pages).

## Fist to select

`engine/grip.js`: MediaPipe Hand Landmarker (IMAGE mode, ~8 MB model) on a 224 px crop around one hand per camera frame, alternating sides, so it works from TV distance. Fist = 3+ fingers curled (tip-to-wrist ÷ knuckle-to-wrist < 1.25); open = 3+ straight (> 1.55); needs 2 matching reads. Games read `hands[side].grip` ('open' | 'fist' | null).
- Each hand also gets `grab` (closed into a fist, open within the last second) and `release` (fist → open) for this frame; `input.gripOn` says hand shapes are live (setting on and tracker loaded, or sim). The grip is computed before `game.update`, so games see this frame's shape.
- Hover-select: a hand that was open within the last second closing into a fist over a button picks it at once; the 1.5 s hold still works, but only for a hand that isn't a fist, so a fist dragged across a button does nothing.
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

## Jungle Run

`games/jungle-run/jungle-run.js`. A side-scrolling race against a frog, drawn in code (monkey, frog, jungle parallax, obstacles).
- **Control:** the monkey runs by itself; a body jump (`signals` 'jump' event) makes it jump. Space / up arrow / a tap also jump (in `?sim=1` use J or Space).
- **Obstacles:** race 1 logs + bamboo hurdles; race 2 adds rocks and mud; race 3+ adds a sleeping crocodile. Each won race adds two obstacles and speed (level kept in `moveArcade.jungleRun.level`).
- **No-fail:** bumping an obstacle knocks it over and slows the monkey for a moment; mud only slows. The frog runs a bit slower than a clean run and is kept within reach, so it only wins after several trips near the end. Results: gold or silver medal + banana count; Next race / Race again, Main menu.
- **Helper:** before an obstacle the race slows, then stops, with a bouncing JUMP! until you jump. Every obstacle in little-kids mode (which is also 15% slower); the first three of race 1 otherwise. Gaps are wider than a tap game so a real jump has time to land.
- Bananas follow the arc of a well-timed jump. A small mirrored self view sits bottom right (hidden when the camera picture is off). Engine hand glows are hidden while racing.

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
- `?sim=1`: hold M to pretend the body matches (the sim body can only raise its arms, squat, jump and lean). Space jumps when not in sim.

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

## Monster Goalkeeper

`games/monster-goalkeeper/monster-goalkeeper.js`. A friendly stadium with three monster kickers, a goal net, a tracked keeper outline and yellow gloves. Twelve shots per round (eight in little-kids mode). Each kick announces left/middle/right and marks its destination before the ball approaches. Targets adapt vertically to the visible shoulders/hips.
- Saves count only in the final 16% of the flight, using visible body segments, filled torso, head, and swept hand paths. Missing landmarks cannot block shots.
- Little kids get bigger balls, longer aim previews and slower flights. Misses have encouraging feedback; every round completes.
- Pause restarts the current shot preview. Results show saves, best score and longest streak, with hover-enabled replay/menu buttons. Scores use the existing per-mode local tables.
- Simulator: mouse moves the right glove; arrows move the body. The usual crossed-arms pause applies.

## Penguin Ice Slide

`games/penguin-ice-slide/penguin-ice-slide.js`. A perspective ice course under an aurora, with a scarf-wearing penguin, fish, snowbanks, cracks and ice arches. Lean or step relative to the starting position to steer. Body jump events trigger a virtual jump; squatting ducks under arches. Keyboard alternatives: A/D steer, Space/Up jump, S/Down squat; simulator J/C and arrows also work.
- Normal: 15 alternating obstacles; a bump slows the penguin briefly without ending the run. Cracks have a get-ready announcement followed by a timed jump cue.
- Little kids: nine obstacles, slower speed, wider fish collection and a helper that stops 100 course units before an obstacle until its move is satisfied. Completing the requested move guarantees passage, so a real jump never needs to be held in the air.
- Fish and collision checks resolve once when passing the object. Results show fish, cleared obstacles and a per-mode personal best using existing local score tables. Replay/menu buttons support hover selection. Keyboard listeners are removed when leaving, and held keys clear on pause/blur.
