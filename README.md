# Move Arcade

Motion-controlled mini-games for the browser, played with an ordinary webcam — no controller.
Body tracking runs on your device with [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker); the video is never recorded or sent anywhere.

**Play:** open the GitHub Pages site, press Start, allow the camera, and stand where it can see you.
Pick a game by holding your hand over it. Pause any time by holding both hands above your head.

Games:
- **Fruit Swipe** — swipe the fruit with your hands; avoid the bombs. Little-kids mode: bigger, slower fruit and no bombs.
- **Air Paint** — paint in the air with your hands; touch a paint pot to change a hand's colour. No score, no timer.
- **Bubble Playground** — an engine test area for popping bubbles, jumps, squats and poses.

## Run locally

```bash
python3 tools/serve.py 8123
```

Then open http://localhost:8123/. Add `?sim=1` to play with a mouse-driven pretend body (no camera).

No build step: plain HTML and JavaScript modules. See [PLAN.md](PLAN.md) for the design and the engine API.
