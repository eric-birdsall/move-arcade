// Open hand vs fist, using MediaPipe Hand Landmarker on a zoomed crop around each hand.
//
// The body tracker already knows roughly where each hand is. Cropping a square around that spot and
// enlarging it means the hand model sees a big hand even from TV distance, where a whole-frame
// search would miss it. One crop per frame, alternating left/right, keeps the cost to one small
// inference per camera frame (each hand updates at ~15 Hz).
//
// Result: hands[side].grip = 'open' | 'fist' | null (not sure / not seen).

import { LM } from './skeleton.js';
import { readFingers } from './fingers.js';

const VERSION = '0.10.14';
const LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const CROP_PX = 224; // crop is resized to this
const CROP_SCALE = 1.25; // crop side, in shoulder widths
const FINGERS = [[5, 8], [9, 12], [13, 16], [17, 20]]; // [knuckle, tip] for index..pinky
const CURLED = 1.25; // tip-to-wrist / knuckle-to-wrist below this = finger curled
const EXTENDED = 1.55; // above this = finger straight
const CONFIRM = 2; // same reading this many times in a row before the state changes
const LOST_AFTER = 4; // misses in a row before the state becomes unknown

export class GripTracker {
  constructor() {
    this.landmarker = null;
    this.loading = null;
    this.failed = false;
    this.ms = 0;
    this.calls = 0;
    this.next = 'right';
    this.sides = {
      left: this._side(),
      right: this._side(),
    };
  }

  _side() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = CROP_PX;
    return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: false }), state: null, pending: null, count: 0, misses: 0, ratios: null, fingers: null, sample: 0, found: false };
  }

  get ready() { return !!this.landmarker; }

  load() {
    if (this.landmarker || this.loading) return this.loading;
    this.loading = (async () => {
      const vision = await import(`${LIB}/vision_bundle.mjs`);
      const fileset = await vision.FilesetResolver.forVisionTasks(`${LIB}/wasm`);
      const create = (delegate) => vision.HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'IMAGE',
        numHands: 1,
        minHandDetectionConfidence: 0.4,
        minHandPresenceConfidence: 0.4,
      });
      try {
        this.landmarker = await create('GPU');
      } catch (err) {
        console.warn('Hand tracker: GPU failed, using CPU', err);
        this.landmarker = await create('CPU');
      }
    })().catch((err) => {
      this.failed = true;
      this.loading = null;
      throw err;
    });
    return this.loading;
  }

  reset() {
    for (const s of Object.values(this.sides)) Object.assign(s, { state: null, pending: null, count: 0, misses: 0, fingers: null, sample: 0, found: false });
  }

  // player.lm: smoothed, mirrored frame-px landmarks. Call once per new camera frame.
  update(video, player, view) {
    if (!this.landmarker || video.readyState < 2) return;
    const lm = player?.present ? player.lm : null;
    const sideName = this.next;
    this.next = sideName === 'right' ? 'left' : 'right';
    const s = this.sides[sideName];
    if (!lm) return this._miss(s);

    const w = lm[sideName === 'left' ? LM.leftWrist : LM.rightWrist];
    const i = lm[sideName === 'left' ? LM.leftIndex : LM.rightIndex];
    const p = lm[sideName === 'left' ? LM.leftPinky : LM.rightPinky];
    if (w.v < 0.5) return this._miss(s);
    // Centre between the wrist and the knuckles, nudged toward the fingers.
    const kx = (i.x + p.x) / 2, ky = (i.y + p.y) / 2;
    const cx = w.x + (kx - w.x) * 0.9, cy = w.y + (ky - w.y) * 0.9;
    const size = Math.max(48, (player.metrics?.shoulderWidth || view.scale || 100) * CROP_SCALE);

    // Frame px are mirrored; the video is not.
    const sx = (video.videoWidth || view.vw) / view.vw, sy = (video.videoHeight || view.vh) / view.vh;
    const vx = (view.vw - cx - size / 2) * sx, vy = (cy - size / 2) * sy;
    s.ctx.fillStyle = '#000';
    s.ctx.fillRect(0, 0, CROP_PX, CROP_PX);
    s.ctx.drawImage(video, vx, vy, size * sx, size * sy, 0, 0, CROP_PX, CROP_PX);

    const t0 = performance.now();
    const res = this.landmarker.detect(s.canvas);
    // The first few calls include one-time GPU warm-up; don't count them.
    if (++this.calls > 5) this.ms = this.ms ? this.ms * 0.9 + (performance.now() - t0) * 0.1 : performance.now() - t0;
    const hand = res.landmarks?.[0];
    if (!hand) return this._miss(s);
    s.misses = 0;
    s.found = true;
    const readingFingers = readFingers(hand, s.fingers?.touches);
    s.fingers = { ...readingFingers, landmarks: hand.map(q => view.toScreen({
      x: cx + size / 2 - q.x * size, y: cy - size / 2 + q.y * size,
    })), sample: ++s.sample, updatedAt: performance.now() };

    // Scale-free finger test: how far each fingertip is from the wrist, relative to its knuckle.
    const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.5);
    const wr = hand[0];
    s.ratios = FINGERS.map(([k, tip]) => d(hand[tip], wr) / Math.max(1e-4, d(hand[k], wr)));
    const curled = s.ratios.filter((r) => r < CURLED).length;
    const straight = s.ratios.filter((r) => r > EXTENDED).length;
    const reading = curled >= 3 ? 'fist' : straight >= 3 ? 'open' : null;
    if (!reading) return;
    if (reading === s.pending) s.count++;
    else { s.pending = reading; s.count = 1; }
    if (s.count >= CONFIRM) s.state = reading;
  }

  _miss(s) {
    s.found = false;
    s.fingers = null;
    if (++s.misses >= LOST_AFTER) { s.state = null; s.pending = null; s.count = 0; }
  }

  state(side) { return this.sides[side].state; }
}
