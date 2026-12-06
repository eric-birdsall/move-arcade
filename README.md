# Move Arcade

Motion-controlled mini-games for the browser, played with an ordinary webcam — no controller.
Body tracking runs on your device with [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker); the video is never recorded or sent anywhere.

**Play:** open the GitHub Pages site, press Start, allow the camera, and stand where it can see you.
Pick a game by holding an open hand over it, or closing your hand into a fist over it. Pause any time by crossing your forearms in an X.

Games:
- **Tower Builder** — squat down to pick up a numbered block, then stand up tall and reach high to drop it on top of your tower. The voice counts each block and says how many more reach the next friend: a bird, a cloud, a rainbow, then the moon (5, 10, 15, 20 blocks; little-kids mode 3, 5, 7, 10). The view zooms out as the tower grows. No timer, nothing to fail; "Build again" topples it. Keyboard: S/↓ squat, Space/↑ reach.
- **Freeze Dance Party** — dance while the music plays; when it stops, freeze! An ice block forms around a snapshot of your frozen pose (your camera picture when Camera picture is Dimmed or Bright, your silhouette otherwise), then shatters when the music starts again. Silly poses (arms up, flamingo, frog squat, airplane, jumping) earn a bonus star. After eight songs (six in little-kids mode) all your ice statues are shown together. Moving in a freeze just cracks the ice a little. Music is synthesized in the browser.
- **Big Step Adventure** — play with a real ottoman (or a sturdy step). Help a fox along a forest trail: climb up and down to get it over walls (end up on the far side for an "Over the top!"), jump or climb off to drop it from a rock into leaves, and stay up high on a stump while a crocodile swims by. A short setup measures your floor and ottoman height; a corner silhouette shows the floor and top lines. No-fail, no score; little-kids mode has six obstacles. A grown-up switch on the setup screen turns jumping off off. Keyboard: ↑ climb up, ↓ climb down, Space jump off; simulator: U steps on/off, J on top jumps off.
- **Hose Heroes** — ride on the back of a fire engine down a town street and spray the water cannon at numbered fires. Hold your hands together to aim; water flows while your hands are up. Put the fires out in order (1, 2, 3 ...): each one shrinks while the water hits it, and spraying the wrong number just fizzles while the voice points to the right one. Each fire saves a friend who says thank you. No timer, nothing to fail; little-kids mode has five stops of up to three fires and a stronger pull toward the right fire. Mouse/touch: hold to spray; keyboard: arrows aim, hold Space.
- **Balloon Swords** — hold a foam pool noodle (or nothing) and swing to pop the balloons floating up. The on-screen sword sticks out of your hand along your forearm (elbow to wrist), so the noodle needs no sensors or tracking. A slow touch just nudges a balloon away. Hands together on the handle make a two-handed bat; pointing the sword at the camera shortens it. Button to switch sword hand. No timer, nothing to fail. Simulator: the mouse swings the right arm.
- **Scratch Magic** — like a black scratch-art pad: wave your hand (a wooden stick) to scratch away the black and find the rainbow picture hidden underneath (rocket, fish, butterfly, ice cream, flower, turtle). When most of the black is gone the rest melts away and the picture is named. A twinkle points at black patches if you get stuck. Stick size button (thin, big, scraper); mouse and touch scratch too. No score, no timer.
- **Finger Garden** — hold up 0–5 fingers on either hand, then tap each named finger to your thumb to grow flowers. Live finger skeletons and counts; no timer. Move closer with your palm facing the camera. Finger tracking loads automatically even with fist selection off. Keyboard alternative: 0–5 counts; Q/W/E/R index/middle/ring/pinky taps.
- **Karate Boards** — turn sideways toward a board holder at either edge, punch high boards and kick low ones. Break a punch/kick pair, then turn to the other side. Controlled outward strikes count; holding a limb on the board does not. Twelve boards with a recovery break; little-kids mode has eight closer, larger targets. Includes a hands-only option and keyboard controls (hold T to turn, Space punch, K kick).
- **Valley Wings** — see your live silhouette behind the airplane as you flap both arms to power an airplane down the runway and climb over mountain ridges. Hold your wings out and lean to glide through a winding valley and collect stars. Squat and stand to lower the landing gear, then hold level wings to land. Little-kids mode needs fewer flaps and helps with steering; later flights unlock higher passes. Keyboard: Space/M flap, A/D bank, G glide, S squat.
- **Firefighter Rescue** — march with high knees to drive, squat and stand to lift the hose, sweep your arms to extinguish fires, then alternate high reaches and knee lifts to climb a ladder, rescue a cat and bring it down. Three calls with recovery breaks; little-kids mode has two shorter calls. Legs out of view? Use alternating overhead reaches. Space/M offers a keyboard alternative (hold to rescue).
- **Penguin Ice Slide** — lean or step to steer a penguin home, jump over cracks, squat under ice arches, and dodge snowbanks while collecting fish. Bumps only slow you down. Little-kids mode has a shorter course and waits for each move. Keyboard alternative: A/D steer, Space/↑ jump, S/↓ squat.
- **Monster Goalkeeper** — friendly monsters kick soft balls toward your goal. Watch the golden target, step sideways, and block with your hands, feet, or body. Twelve shots per round; little-kids mode has eight bigger, slower balls. Saves and personal bests are remembered per mode.
- **Mole Stomp** — step left and right along five holes, jump and land on the moles to score. A one-minute round; little-kids mode keeps moles up and ends at ten stomps. In the simulator, use ←/→ to move and J to jump.
- **Fruit Swipe** — swipe the fruit with an open hand to slice it, or punch it with a fist to smash it; avoid the bombs. Little-kids mode: bigger, slower fruit and no bombs.
- **Air Paint** — make a fist to paint in the air, open your hand to stop; close your hand on a paint pot to change that hand's colour. No score, no timer.
- **Jungle Run** — a first-person 3D race down a jungle path against a frog: you run by yourself, and you jump for real to jump the logs, hurdles, rocks, mud and crocodile coming toward you. No-fail; little-kids mode waits for your jump before each obstacle.
- **Toy Tidy-Up**: a puppy drops toys around the room. Pick each one up, walk it across to the box with the same colour, and put it in. A box only opens when you stand next to it, so you walk from side to side. Little-kids mode: ten toys, no clock.
- **Shape Gate**: walls roll toward you with a body-shaped hole (T, star, squat, flamingo, jump and more); make the shape to pass through. No-fail; little-kids mode waits at each wall until you make the shape.
- **Rocket Pump**: fill the rocket with jumping jacks, lean or step to steer through stars and space rocks (keep pumping for fuel), then squat to land on a new planet. No-fail; little-kids mode needs fewer pumps and squats.
- **Animal Parade**: copy-along exercise. A frog, bear, crab, bird, penguin, flamingo and giraffe each show a move (jump, squat, side steps, flap, waddle, balance on one leg, reach up), count your moves aloud, then join the parade. No score; little-kids mode has five animals.
- **Bubble Playground** — an engine test area for popping and catching bubbles (close your hand on one), jumps, squats and poses.

## Run locally

```bash
python3 tools/serve.py 8123
```

Then open http://localhost:8123/. Add `?sim=1` to play with a mouse-driven pretend body (no camera).

No build step: plain HTML and JavaScript modules. See [PLAN.md](PLAN.md) for the design and the engine API.

Camera picture options include Silhouette (the default), Dimmed, Bright and Hidden. Silhouette draws a filled pose outline on the main menu and in camera-backed games without showing camera pixels. Existing saved camera preferences are kept.

- **Snowball Fight** — crouch behind your wall, grab snowballs from either pile, stand and aim your hand, then open to throw. With hand shapes off, hold at a pile and swing upward. Sixty-second rounds, slower opponents in little-kids mode, and saved personal bests. Simulator: hold C to crouch; hold G at the right pile, aim with the mouse, then release G.
