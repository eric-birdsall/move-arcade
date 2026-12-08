// Jungle Run body sensing: running in place drives the race.
//
// A step is one foot coming up while the other stays down, alternating sides. With the legs in
// view the signal is how much higher one knee (and ankle) is than the other; with the legs out of
// view it falls back to the arms pumping (one wrist higher than the other). Every distance is in
// body units (scale ≈ shoulder width), and a slow baseline is subtracted, so standing a little
// turned or closer to the camera doesn't change how big a step has to be.
//
// drive is the run speed as a share of the race speed: each step tops it up and it fades between
// steps, so on average it sits at the step rate over FULL (FULL steps a second = 1). It rises and
// falls around that average with every step, so the game caps the smoothed speed at MAX, never
// drive itself: capping each peak would pull the average down (FULL steps gave only 82–92%).
// No imports, so tools/test-jungle-run.mjs can run it in node.

export const MAX = 1.2; // running faster than FULL makes you up to 20% faster
const CEIL = 2; // just a bound on drive, well above MAX, so a sprint doesn't coast on for long
const FADE = 1.2; // per second: stop running and you coast to a stop in about two seconds
const FULL = { kid: 1.4, big: 2.0 }; // steps a second for full speed: an easy jog
// One leg this much higher than the other (knee + half the ankle). Seen from the front a lifted
// knee mostly comes toward the camera, so even a good march only raises it a little on screen:
// 0.12 is a knee about 5 cm up plus the foot off the floor. Two steps need a swing of 2T, side to
// side, so tracking jitter standing still (a few hundredths) doesn't count.
const LEG_T = { kid: 0.1, big: 0.12 };
const ARM_T = { kid: 0.4, big: 0.5 }; // one wrist this much higher than the other

// Per-frame step signal, or null when the player isn't tracked.
//   legs: true when both knees are in view (then sig comes from the legs)
//   sig:  > 0 when the player's right leg (or arm) is the higher one, < 0 for the left
export function readRun(input) {
  const p = input.player;
  const lm = p?.present ? p.lm : null;
  const m = p?.metrics;
  if (!lm || !m?.shouldersOk || !(m.scale > 0)) return null;
  const s = m.scale;
  const seen = (i) => lm[i] && lm[i].v >= 0.5;
  const vh = input.view?.vh ?? Infinity;
  const legs = [23, 24, 25, 26].every(seen) && lm[25].y < vh && lm[26].y < vh;
  if (legs) {
    let sig = (lm[25].y - lm[26].y) / s;
    if (seen(27) && seen(28) && lm[27].y < vh && lm[28].y < vh) sig += 0.5 * (lm[27].y - lm[28].y) / s;
    return { legs: true, sig };
  }
  if (seen(15) && seen(16)) return { legs: false, sig: (lm[15].y - lm[16].y) / s };
  return { legs: false, sig: null };
}

export class RunSense {
  constructor() { this.reset(); }

  reset() {
    this.drive = 0;
    this.last = 0; // side of the last step: -1, 0 (none yet), 1
    this.base = 0;
    this.mode = null; // 'legs' | 'arms' | null
    this.steps = 0;
    this.lastStepAt = -9;
  }

  // R from readRun. hold: keep drive from fading (in the air, just after landing).
  // Returns true on a new step.
  update(R, t, dt, { kid = false, hold = false } = {}) {
    if (!hold) this.drive *= Math.exp(-FADE * dt);
    const mode = !R || R.sig === null ? null : R.legs ? 'legs' : 'arms';
    if (mode !== this.mode) { this.mode = mode; this.base = 0; this.last = 0; }
    if (!mode) return false;
    const k = kid ? 'kid' : 'big';
    // Slow baseline (about 3 s) for a camera that sees one side a little higher.
    this.base += (R.sig - this.base) * Math.min(1, dt / 3);
    const sig = R.sig - this.base;
    const T = mode === 'legs' ? LEG_T[k] : ARM_T[k];
    const side = sig > T ? 1 : sig < -T ? -1 : 0;
    if (!side || side === this.last) return false;
    this.last = side;
    this.steps++;
    this.lastStepAt = t;
    this.drive = Math.min(CEIL, this.drive + FADE / FULL[k]);
    return true;
  }
}
