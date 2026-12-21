# Tiny Knight: new moves and scenes

The spec for five new moves and fifteen new scenes. Each scene works like the existing ones: **you move, the knight moves** (each counted move plays its step straight away). No clock, lives or score, and earned stars are never cleared.

**Everything here is built:** all five moves and all fifteen scenes are in the game, plus two more moves (Star jump, Touch your toes) with a room each, specified at the end. Only Clap and Freeze have been tuned beyond the simulator; the thresholds for Pull, Arm circles and Side step are starting points for a webcam playtest.

Body units (`s`) are the shoulder width from `readBody()`. Where a threshold has two values, the first is for big kids and the second for little kids, as in `sense.js`.

## How a scene is defined

A castle scene is one entry in `scenes.js`, one room in `ROOMS` in `draw.js`, one icon in `icon()`, and one colour in `COLOUR`:

```js
fireflies: {
  kind: 'castle', move: 'clap', target: 3,
  cue: 'Clap three times!',
  remind: { 1: 'One more clap!', 2: 'Two more claps!', 3: 'Clap three times!' },
  step: 1.3, land: 0.35, lead: 1.1, outro: 0.6,
  praise: 'The fireflies lit the way!',
},
```

- **`step`**: seconds per playback landing. **`land`**: where in the step the landing happens (0–1). **`lead`**: no longer used (the knight starts with the first move). **`outro`**: seconds after the last landing.
- **Hold moves** (`hold: true`) fill one star per second of holding. Letting go pauses progress and never clears it. These moves are listed in `HOLD_MOVES` in `sense.js`.
- The room's draw function gets `(ctx, W, H, t, play)`, where `play = { i, k }` is the landing in progress and its progress (0–1). It must look right at every `play` value, because a pause can stop it anywhere.

## Route with more than seven rooms

- Each adventure plays **7 rooms** (4 in little-kids mode) picked from the 22-room castle pool, then three of the five shield rings, then the sunbeam.
- **Variety rule** (`varietyOk` in `route.js`): never the same move twice in a row, and no move more than twice per run.
- **Shield rings** (`noRepeats`): three of the five, shuffled, never the same move twice in a row from the last castle room through the sunbeam.
- A replay still opens in a different room from the previous run.
- There are about 692 million castle orders (about 158,000 for little kids), each followed by one of up to 60 ring orders. `tools/test-tiny-knight.mjs` samples thousands of climbs against every ring order, and checks that every room and ring appears and that the replay opener changes.

---

## The five moves

Every move needs a **reset** before it counts again, so holding a pose never repeats credit. When tracking drops, `Moves.reset()` runs and the child must return to a neutral pose first.

### 1. Clap (built)

- **Cue:** "Clap three times!" **Demo:** a child claps in front of the chest.
- **Detector (`_clap`):** the wrists come within 0.45 / 0.55 `s` of each other, after being more than 0.9 / 0.8 `s` apart.
  - Both wrists must be below shoulder height + 1.1 `s` (in front of the body, not overhead).
  - Each wrist must stay on its own side, so the arcade's crossed-arms pause gesture never counts as a clap.
- **Reset:** hands apart again.
- **Simulator:** hold B and move the mouse into the middle and back out; or press Space / M.
- **Webcam risk:** low. Hands near the chest can briefly lose tracking; the clap counts when they reappear together.

### 2. Freeze (built)

- **Cue:** "Freeze like a statue! Hold still for three!" A hold move: one star per second.
- **Detector (`_freeze`):** over a 0.5 s window, each of the nose, shoulders, elbows, wrists and hips is measured by how far it strayed from where it is now.
  - Still if the average of those, or 0.4 × the farthest single point, is under 0.25 / 0.35 `s`.
  - Stillness must settle for 0.3 s before it counts.
  - This catches a wave or wiggle at any speed while ignoring tracking jitter, slow swaying and breathing.
- **Reset:** n/a (hold move). A big move pauses the count; earned seconds stay.
- **Simulator:** stand still (the simulated body is still by default); hold Space / M.
- **Webcam risk:** medium. Noisy cameras in dim rooms jitter more. If a still child fails to earn stars, raise `still`.

### 3. Pull a rope (built)

- **Cue:** "Pull the rope three times!" **Demo:** a child reaches up and pulls down hand over hand.
- **Detector (`_pull`):** either wrist goes above the nose, then comes down to chest height (shoulder + 0.4 `s`).
  - Either hand counts, so hand-over-hand pulling gives one rep per pull. Both hands pulling together count once.
  - Not the same as Reach, which counts on the way up. Pull counts on the way down.
- **Reset:** that hand has to go up again.
- **Thresholds:** up = nose − 0.1 `s`; down = shoulder + 0.4 / 0.3 `s`.
- **Webcam risk:** medium. A fast pull blurs; allow a short tracking gap (≤ 0.3 s) between the up and the down.

### 4. Big arm circles (built)

- **Cue:** "Make big circles with your arms!" **Demo:** one arm sweeping a big circle.
- **Detector (`_circle`):** track the angle of either wrist around its shoulder, the way Fire & Ice's reload circle does. One rep = 1.85π (little kids 1.7π) of turning in one direction, with a radius of at least 0.5 / 0.45 `s` (so small wrist wiggles don't count).
  - Short wrist dropouts (up to 0.45 s) keep the arc. A counted circle clears both arms' arcs.
- **Reset:** built in: each circle needs a new full turn.
- **Webcam risk:** low to medium. The arm crosses the face; keep the dropout allowance.

### 5. Side step (built)

- **Cue:** "Step to the side four times!" **Demo:** a child steps left, then back to the middle.
- **Detector (`_step`):** the hip midpoint moves more than 0.5 / 0.4 `s` sideways from home, then comes back within 0.2 / 0.22 `s`. One rep per out-and-back. Either side counts.
  - Home follows slow drift while the child stands near it.
- **Reset:** back near home. A child who steps out and stays there for 1.2 s gets that spot as the new home, so they're never stuck waiting to step back.
- **Webcam risk:** high. A small room may push the child out of the frame. Test at Far view first and consider "step and back" only.

---

## The fifteen scenes

Castle scenes join `CASTLE` in `scenes.js`; shield scenes join `SHIELDS`. Every room shows its exit from the start.

### Firefly hall (built)

- **Move:** Clap ×3. **Cue:** "Clap three times!" **Praise:** "The fireflies lit the way!"
- **Scene:** a dark hall with a sleepy jar of fireflies on a pedestal. The exit arch is barely visible.
- **Playback:** each clap wakes a swirl of fireflies. They brighten the room in three steps, and the arch glows fully after the third.
- **Timing:** step 1.3, land 0.35, lead 1.1, outro 0.6.

### Baby dragon nursery (built)

- **Move:** Freeze, hold 3 s. **Cue:** "Freeze like a statue! Hold still for three!" **Praise:** "Shh! The baby dragon is still asleep!"
- **Scene:** a crib with a sleeping baby dragon, "z" bubbles, and the exit on the far side.
- **Playback:** the knight tiptoes past in three steps. On each step the baby stirs ("?" bubble) and the knight freezes like a statue until it settles.
- **Timing:** step 1.5, land 0.6, lead 1.1, outro 0.6.

### Drawbridge (built)

- **Move:** Pull ×3. **Cue:** "Pull the rope three times!"
- **Scene:** the knight stands at the end of a raised drawbridge beside a big rope wheel.
- **Playback:** each pull lowers the bridge one notch, with a creak and a chain rattle. After the third, the bridge thumps down and the knight walks across.
- **Reminders:** "One more pull!" / "Two more pulls!"

### Castle well (built)

- **Move:** Pull ×2. **Cue:** "Pull the rope two times!"
- **Scene:** a well with a rope and bucket. The exit key glints at the bottom.
- **Playback:** the bucket rises halfway, then all the way up with the key inside. The knight unlocks the exit.

### Crank tower (built)

- **Move:** Arm circles ×3. **Cue:** "Make three big circles with your arms!"
- **Scene:** a lift platform at the bottom of a tall shaft, with a big crank handle.
- **Playback:** each circle turns the crank once and the lift climbs one floor. It reaches the exit on the third.

### Cauldron kitchen (built)

- **Move:** Arm circles ×2. **Cue:** "Stir the pot! Make two big circles!"
- **Scene:** a bubbling cauldron in front of a locked door with a potion-shaped keyhole.
- **Playback:** the knight stirs twice; the potion goes from green to gold with a puff of sparkles. A drop on the keyhole opens the door.

### Narrow ledge (built)

- **Move:** Side step ×4. **Cue:** "Step to the side four times!"
- **Scene:** a window ledge on the outside of the castle wall.
- **Playback:** the knight shuffles along the ledge. Each step lights the stone underfoot, and the fourth reaches the exit window.
- **Note:** needs room to step sideways. Check at a webcam playtest that a child stays in frame.

### Secret library (built)

- **Move:** Reach ×3. **Cue:** "Reach up high three times!"
- **Scene:** a tall bookshelf with three glowing books on the top shelf.
- **Playback:** the knight jumps up and tips one book per reach. After the third, the bookcase swings open.

### Giant drum room (built)

- **Move:** Jump ×2. **Cue:** "Jump two times!"
- **Scene:** a huge drum below a balcony with the exit.
- **Playback:** the first bounce goes halfway up; the second, higher, lands on the balcony. A deep boom on each landing.

### Armory (built)

- **Move:** Squat ×3. **Cue:** "Squat down and stand up three times!"
- **Scene:** three shield pieces on the floor below a high exit.
- **Playback:** one piece per squat; the knight stacks them into steps and climbs to the exit.
- **Tone:** calm, like the nursery. Good after a big-move room.

### Ice hall (built)

- **Move:** Lean ×2 (either side first, then the other). **Cue:** "Lean to one side, then the other!"
- **Scene:** a polished ice floor with two ice pillars in a zig-zag.
- **Playback:** the knight slides, swerving around the pillars in the order the child leaned.
- **Note:** same lean rule as the clock tower ("Now lean the other way!" if the same side repeats).

### Gong room (built)

- **Move:** Punch ×2. **Cue:** "Punch the air two times!"
- **Scene:** a giant gong beside a stuck door.
- **Playback:** the first bong wobbles the door; the second boom shakes it open.

### Stable (built)

- **Move:** March ×4. **Cue:** "March four steps!"
- **Scene:** a wooden hobby horse in a courtyard. The exit gate is at the far side.
- **Playback:** one clip-clop per step, and the knight rides across.
- **Variety:** shares March with the gatehouse; the variety rule allows both in one run, but not back to back.

### Rooftop: Sun spool (shield ring) (built)

- **Move:** Arm circles ×2. **Cue:** "Make two big circles with your arms!"
- **Playback:** the ring unwinds off the sun like thread from a spool; it's gone after the second circle.

### Rooftop: Tug-of-war (shield ring) (built)

- **Move:** Pull ×3. **Cue:** "Pull the rope three times!"
- **Playback:** the knight lassos the ring and drags it off the sun, one heave per pull. It pops on the third.

---

## Build order

All done: Clap and Freeze with their two rooms; picking 7 rooms from the pool; Pull and Arm circles with their six scenes; the six scenes that reuse existing moves; Side step and the Narrow ledge.

**Before release, check at a webcam:** Pull, Arm circles and Side step (thresholds above are simulator guesses), and whether the Narrow ledge keeps a child in frame.

## Checks for each new scene or move

- The route tests and the "each stop alone" turn test read `CASTLE`, `SHIELDS` and `SCENES`, so a new scene is covered automatically. Update the order counts they expect.
- Detector unit tests in `tools/test-tiny-knight.mjs`: a clean rep counts; holding the end pose doesn't repeat; tracking jitter alone earns nothing; a tracking drop needs a neutral pose again.
- Screenshot the room at the start, mid-landing and arrival, including a pause in the middle of a landing.
- Add new spoken lines, run `node tools/voice-lines.mjs`, and regenerate the tiny-knight voice clips.

---

## Two more moves: Star jump and Touch your toes (built)

### Star jump

- **Cue:** "Do three star jumps!" **Demo:** a child jumps with arms and legs spread wide.
- **Detector (`_star`):** both wrists above the shoulders (0.15 / 0.05 `s`) and wide apart (1.9 / 1.6 `s`).
  - When the ankles are in view below the knees, the feet must also be apart (1.2 / 1.0 `s`).
  - The jump itself isn't needed: a little child's jump may barely leave the floor.
- **Reset:** arms back down below the shoulders (−0.6 / −0.5 `s`). Holding the star open counts once.
- **Not confused with:** a reach (arms straight up, not wide), wings (arms level, not above the shoulders).
- **Webcam risk:** low for the arms. The feet are only checked when the camera sees them.

### Touch your toes

- **Cue:** "Touch your toes three times!" **Demo:** a child folds down with hands to the feet.
- **Detector (`_toes`):** a wrist (either one) goes below the knees by 0.15 / 0 `s`. With the knees out of view, 1.35 / 1.2 `s` below the hips.
- **Reset:** stand tall again: shoulders a body unit or more above the hips, hands up from the floor. Staying bent over counts once.
- **Webcam risk:** medium. Bending toward the camera can blur the hands near the floor, and the floor must be in frame (Far view).

### Star net (castle room, built)

- **Move:** Star jump ×3. **Cue:** "Do three star jumps!"
- **Scene:** two grassy cliffs with a misty gap. Three dashed strands twinkle across the gap while it's the child's turn.
- **Playback:** the knight turns to face the child and does a star jump. Each one shoots a glowing pink strand across with a star knot in the middle. After the third, he walks across the net as it sags under him.

### Glowing pebble cave (castle room, built)

- **Move:** Touch your toes ×3. **Cue:** "Touch your toes three times!"
- **Scene:** a dark cave with stalactites and glowing mushrooms. Three dim pebbles lie on the path to the exit.
- **Playback:** the knight bends to touch his toes; the next pebble lights up green and lights the stretch of path to it. He walks to it. The third reaches the exit.

**Before release, check at a webcam:** that a star jump counts with feet in view (and not with only the arms), and that a toe touch counts for a small child whose hands reach their shins.

