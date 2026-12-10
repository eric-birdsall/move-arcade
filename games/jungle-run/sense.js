// Jungle Run body sensing: running in place drives the race.
//
// A step is one side coming up while the other stays down, alternating sides. Two signals are
// read side by side, each with its own speed meter, and the runner goes at the higher one:
//   legs: how much higher one knee (and ankle) is than the other
//   arms: how much higher one wrist is than the other (arms pumping at your sides)
// So a step the knees miss is carried by the arms and the other way round, and a step both see
// still counts once (the meters are never added). A signal that drops out for a moment (a knee
// the tracker loses for a few frames) just pauses: it keeps its rhythm and baseline. With the
// knees lost, the feet stand in for them. A step too small to see (often the weaker leg) doesn't
// stall the rhythm: the same side coming up again after settling counts both steps. Every
// distance is in body units (scale ≈ shoulder width), and a slow baseline is subtracted, so
// standing a little turned or closer to the camera doesn't change how big a step has to be.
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

// Knees and feet count from this tracker confidence. A small child far from the camera often
// gets knees well placed but below the usual 0.5, so 0.5 made the legs drop out mid-run.
const LEG_V = 0.35;
// The same side again counts once the signal has come back down below this share of T (or
// past the middle): the other side's step went unseen. A knee held up never comes back down.
const REARM = 0.5;
const MISSED_S = 1.2; // ...and within this long it counts the unseen step too (a normal stride)
const LOST_S = 1; // a signal missing this long loses its place in the rhythm (the next step starts afresh)

// Per-frame step signals, or null when the player isn't tracked. Each is null when out of view:
//   legs, arms: > 0 when the player's right leg (or wrist) is the higher one, < 0 for the left
//   src: what legs was read from ('knees+feet', 'knees', 'feet' or null); kneeV: knee confidences
// Reads the player's lightly smoothed landmarks (players.js lmFast) when there are any: the main
// smoothing rounds off a quick knee lift. The legs are knee + half the foot; with only one of the
// two in view, 1.5 times that one, so the size of a step doesn't change with what's seen.
export function readRun(input) {
  const p = input.player;
  const lm = p?.present ? p.lmFast || p.lm : null;
  const m = p?.metrics;
  if (!lm || !m?.shouldersOk || !(m.scale > 0)) return null;
  const s = m.scale;
  const vh = input.view?.vh ?? Infinity;
  const seen = (i, v = 0.5) => lm[i] && lm[i].v >= v && lm[i].y < vh;
  const knees = seen(25, LEG_V) && seen(26, LEG_V), feet = seen(27, LEG_V) && seen(28, LEG_V);
  const kneeD = (lm[25]?.y - lm[26]?.y) / s, footD = (lm[27]?.y - lm[28]?.y) / s;
  let legs = null, src = null, arms = null;
  if (knees && feet) { legs = kneeD + 0.5 * footD; src = 'knees+feet'; }
  else if (knees) { legs = 1.5 * kneeD; src = 'knees'; }
  else if (feet) { legs = 1.5 * footD; src = 'feet'; }
  if (seen(15) && seen(16)) arms = (lm[15].y - lm[16].y) / s;
  return { legs, arms, src, kneeV: [lm[25]?.v ?? 0, lm[26]?.v ?? 0] };
}

// One signal's step counter and speed meter.
class Stepper {
  constructor(T) {
    this.T = T; // { kid, big }: how far past the baseline a side has to come up
    this.drive = 0;
    this.last = 0; // side of the last step: -1, 0 (none yet), 1
    this.base = 0;
    this.steps = 0;
    this.seenAt = -Infinity;
    this.stepAt = -Infinity;
    this.settled = false; // back near the middle since the last step
    this.d = null; // this frame's signal past the baseline (debug meter)
  }

  update(sig, t, dt, k, hold) {
    if (!hold) this.drive *= Math.exp(-FADE * dt);
    if (sig === null || sig === undefined) {
      if (t - this.seenAt > LOST_S) this.last = 0;
      this.d = null;
      return false;
    }
    this.seenAt = t;
    // Slow baseline (about 3 s) for a camera that sees one side a little higher.
    this.base += (sig - this.base) * Math.min(1, dt / 3);
    const d = sig - this.base, T = this.T[k];
    this.d = d;
    if (this.last * d < T * REARM) this.settled = true; // came back down from the last step's side
    const side = d > T ? 1 : d < -T ? -1 : 0;
    if (!side) return false;
    let n = 1;
    if (side === this.last) {
      if (!this.settled) return false;
      if (t - this.stepAt < MISSED_S) n = 2; // the other side stepped too, unseen
    }
    this.last = side;
    this.settled = false;
    this.stepAt = t;
    this.steps += n;
    this.drive = Math.min(CEIL, this.drive + (n * FADE) / FULL[k]);
    return true;
  }
}

export class RunSense {
  constructor() { this.reset(); }

  reset() {
    this.legs = new Stepper(LEG_T);
    this.arms = new Stepper(ARM_T);
    this.drive = 0; // the higher of the two meters
    this.mode = null; // 'legs' (legs in view) | 'arms' (only the arms in view) | null
    this.steps = 0; // steps of whichever signal has counted more
    this.lastStepAt = -9;
  }

  // R from readRun. hold: keep drive from fading (in the air, just after landing).
  // Returns true when either signal takes a step.
  update(R, t, dt, { kid = false, hold = false } = {}) {
    const k = kid ? 'kid' : 'big';
    const a = this.legs.update(R ? R.legs : null, t, dt, k, hold);
    const b = this.arms.update(R ? R.arms : null, t, dt, k, hold);
    this.drive = Math.max(this.legs.drive, this.arms.drive);
    this.steps = Math.max(this.legs.steps, this.arms.steps);
    const recent = (st) => t - st.seenAt <= LOST_S;
    this.mode = recent(this.legs) ? 'legs' : recent(this.arms) ? 'arms' : null;
    if (a || b) this.lastStepAt = t;
    return a || b;
  }
}

// ---------- jumping ----------
// The engine's jump (signals.js) needs the hips 0.3 body units above the height it saw at the
// spot check, and only re-learns that height while you stand close to it. A small child's jump is
// only about that big, and a child who wanders a step closer to the camera, or who was not the
// one standing in the outline, stands lower than that height: then no jump counts at all.
// So Jungle Run also reads jumps its own way, and either one jumps:
//   - the rise is measured from the lowest the hips were in the last moment (RECENT_S), so where
//     you stand doesn't matter and the little dip before a jump counts toward it;
//   - in units of your size right now, not at the spot check;
//   - with the feet in view, the LOWER foot must come up too, even just onto tiptoes, so running
//     in place (one foot always down) or standing up from a crouch isn't a jump.
const RECENT_S = 0.6;
const RISE = { kid: 0.18, big: 0.28 }; // hip rise from the recent lowest, feet in view
const RISE_NO_FEET = { kid: 0.28, big: 0.38 }; // without the feet to check, a bigger rise
const FEET_RISE = { kid: 0.05, big: 0.07 }; // the lower ankle up from its recent lowest
const MAX_AIR_S = 1.2;

// Hip height (frame px, smaller = higher), the lower ankle (or null) and the body scale, or null.
export function readJump(input) {
  const p = input.player;
  const lm = p?.present ? p.lm : null;
  const m = p?.metrics;
  if (!lm || !m?.hipsOk || !m.hipMid || !(m.scale > 0)) return null;
  const vh = input.view?.vh ?? Infinity;
  const ok = (i) => lm[i] && lm[i].v >= 0.5 && lm[i].y < vh;
  return { hip: m.hipMid.y, ankle: ok(27) && ok(28) ? Math.max(lm[27].y, lm[28].y) : null, scale: m.scale };
}

export class JumpSense {
  constructor() { this.reset(); }

  reset() {
    this.hist = []; // [{ t, hip, ankle }]: the last RECENT_S
    this.scale = null;
    this.air = false;
    this.t0 = 0;
    this.jumps = 0;
    this.rise = 0; // body units the hips are above their recent lowest
  }

  // J from readJump. Returns true on the frame a jump takes off.
  update(J, t, dt, { kid = false } = {}) {
    if (!J) { this.hist = []; this.air = false; this.rise = 0; return false; }
    // Body size, smoothed (about 0.5 s): it barely changes in a jump, but jitters a little.
    this.scale = this.scale === null ? J.scale : this.scale + (J.scale - this.scale) * Math.min(1, dt / 0.5);
    const s = this.scale, k = kid ? 'kid' : 'big';
    this.hist.push({ t, hip: J.hip, ankle: J.ankle });
    while (this.hist.length && t - this.hist[0].t > RECENT_S) this.hist.shift();
    let lowHip = -Infinity, lowAnkle = -Infinity, ankles = J.ankle !== null;
    for (const h of this.hist) {
      lowHip = Math.max(lowHip, h.hip);
      if (h.ankle === null) ankles = false; else lowAnkle = Math.max(lowAnkle, h.ankle);
    }
    const rise = (lowHip - J.hip) / s;
    this.rise = rise;
    if (this.air) {
      // Back down: the hips near the lowest they've been since take-off (or it took too long).
      if (rise < RISE[k] * 0.4 || t - this.t0 > MAX_AIR_S) this.air = false;
      return false;
    }
    const feetUp = ankles ? (lowAnkle - J.ankle) / s >= FEET_RISE[k] : null;
    const jumped = feetUp === null ? rise >= RISE_NO_FEET[k] : rise >= RISE[k] && feetUp;
    if (!jumped) return false;
    this.air = true;
    this.t0 = t;
    this.jumps++;
    // Measure the landing from the lowest point before this jump only.
    this.hist = this.hist.filter((h) => h.hip === lowHip).slice(-1);
    return true;
  }
}

// ---------- ducking ----------
// Ducking under a branch: the shoulders drop well below where they stand. Like jumping, this
// doesn't trust the spot check: the standing level is learned while upright (so running in place,
// which bobs the shoulders a little, and where you stand don't matter), and the drop is in units
// of your size right now. Shoulders, not hips, so bending over counts as well as squatting.
const DROP = { kid: 0.32, big: 0.42 }; // shoulder drop below standing, to count as ducking
const UPRIGHT = 0.15; // within this of standing, the standing level follows you

// Shoulder height (frame px, smaller = higher) and the body scale, or null.
export function readDuck(input) {
  const p = input.player;
  const m = p?.present ? p.metrics : null;
  if (!m?.shoulderMid || !(m.scale > 0)) return null;
  return { y: m.shoulderMid.y, scale: m.scale };
}

export class DuckSense {
  constructor() { this.reset(); }

  reset() {
    this.stand = null; // standing shoulder level (frame px)
    this.scale = null;
    this.low = false;
    this.drop = 0; // body units the shoulders are below standing
  }

  // D from readDuck. air: in a jump (the standing level isn't learned then). Returns true on the
  // frame a duck starts; this.low stays true until you stand back up.
  update(D, t, dt, { kid = false, air = false } = {}) {
    if (!D) { this.reset(); return false; }
    this.scale = this.scale === null ? D.scale : this.scale + (D.scale - this.scale) * Math.min(1, dt / 0.5);
    if (this.stand === null) this.stand = D.y;
    const s = this.scale, k = kid ? 'kid' : 'big';
    const drop = (D.y - this.stand) / s;
    this.drop = drop;
    // Follow the standing level: quickly while upright, slowly otherwise (you moved, or stayed down).
    if (!air) this.stand += (D.y - this.stand) * Math.min(1, dt / (Math.abs(drop) < UPRIGHT ? 0.8 : this.low ? 4 : 2));
    if (this.low) {
      if (drop < DROP[k] * 0.5) this.low = false;
      return false;
    }
    if (air || drop < DROP[k]) return false;
    this.low = true;
    return true;
  }
}
