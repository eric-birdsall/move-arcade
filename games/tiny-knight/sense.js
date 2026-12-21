// Tiny Knight move detectors. Each one counts small movements generously, but needs a reset
// before it counts again: a fresh landing (jump), standing back up (squat), knee back down
// (march), arm pulled back (punch), hands back down (reach), or back to the middle (lean).
// So holding a punch out or staying crouched never earns repeated credit.
//
// readBody(input) turns the engine's input into a small plain object; Moves.update(body, move)
// returns this frame's accepted move: { rep: true, dir } or { holding: true }, or null.
// Landmarks are mirrored frame px (index 11 = the player's left shoulder, on screen left).
// Distances are in body units (scale ≈ shoulder width), so distance from the camera doesn't matter.
//
// Every frame Moves also says how close the current attempt is to counting: `near` (0..1), and
// `miss` (the attempt's best, when an attempt got at least halfway and then fell back without
// counting, else 0). The game fills the next star with `near` and wiggles it on a miss; the turn
// uses both to accept a move that a trying child can't quite get counted.

const L_SH = 11, R_SH = 12, L_WR = 15, R_WR = 16, NOSE = 0;
const L_HIP = 23, R_HIP = 24, L_KN = 25, R_KN = 26, L_AN = 27, R_AN = 28;

export function readBody(input) {
  const p = input.player;
  const lm = p?.present ? p.lm : null;
  const m = p?.metrics;
  if (!lm || !m?.shouldersOk || !(m.scale > 0)) return { present: false };
  const vh = input.view?.vh ?? Infinity;
  const seen = (i) => !!lm[i] && lm[i].v >= 0.5;
  const legs = [L_HIP, R_HIP, L_KN, R_KN].every(seen) && lm[L_KN].y < vh && lm[R_KN].y < vh;
  return {
    present: true, lm, s: m.scale, legs, seen,
    lean: input.signals?.lean ?? 0,
    events: input.events || [],
    height: input.signals?.height ?? 0,
    jumping: !!input.signals?.jumping,
    squatting: !!input.signals?.squatting,
  };
}

// Thresholds; little-kids mode asks for a little less.
const T = {
  lean: [0.35, 0.28], center: [0.15, 0.18],
  punch: [1.0, 0.9], punchGain: [0.45, 0.38],
  kneeUp: [0.22, 0.18],
  wingsY: [0.6, 0.75], wingsX: [2.2, 1.9],
  flapUp: [0.3, 0.2], flapDown: [0.2, 0.1], flapWide: [1.6, 1.3], // a flap: wide arms up above the shoulders, then down below
  clap: [0.45, 0.55], clapApart: [0.9, 0.8],
  pullDown: [0.4, 0.3], // a pull ends with the hand this far below the shoulder
  circleArc: [1.85, 1.7], // × π: how much of a turn makes a circle
  circleR: [0.5, 0.45], // smallest circle radius (wrist from shoulder)
  sideStep: [0.5, 0.4], // a side step moves the hips this far from home ...
  sideBack: [0.2, 0.22], // ... and back within this counts as home again
  still: [0.25, 0.35], // body units a still child may drift within the window
  starUp: [0.15, 0.05], starWide: [1.9, 1.6], // a star jump: wrists this far above the shoulders, this far apart ...
  starFeet: [1.2, 1.0], // ... and (when the ankles are in view) the feet this far apart
  starDown: [-0.6, -0.5], // arms back down below the shoulders re-arms
  toes: [0.15, 0.0], // a toe touch: a wrist this far below the knees (body units) ...
  toesNoKnee: [1.35, 1.2], // ... or, knees out of view, this far below the hips
};
// Moves that fill stars by holding a pose (one star per second) rather than by repetitions.
export const HOLD_MOVES = new Set(['wings', 'freeze']);
const STILL_WARMUP_S = 0.3; // stillness must settle this long before it counts
const STILL_WINDOW_S = 0.5; // movement is measured over this long
const STILL_LIMB = 0.4; // weight of the farthest-moving single point
const STILL_POINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24];
const JUMP_UP = 0.3, SQUAT_DOWN = 0.4; // engine/signals.js: body heights where a jump / squat counts
const TRY_HI = 0.5; // an attempt that got this close...
const TRY_LO = 0.2; // ...and fell back to this without counting is a near miss
const clamp01 = (x) => (x > 0 ? (x < 1 ? x : 1) : 0);
const pick = (k, kid) => T[k][kid ? 1 : 0];

export class Moves {
  constructor() { this.reset(); }

  // Forget everything half-done and wait for a neutral pose before counting again. Called when a
  // new set starts (stale moves from playback don't carry over) and when tracking comes back.
  reset() {
    this.leanArmed = false;
    this.arm = [{ armed: false, min: 9, peak: 0 }, { armed: false, min: 9, peak: 0 }];
    this.knee = [false, false]; // currently up
    this.kneeArmed = false;
    this.armUp = [false, false];
    this.reachArmed = false;
    this.jumpArmed = false;
    this.squatArmed = false;
    this.clapArmed = false;
    this.flapUp = false; // flap: arms are up, ready to come down
    this.pullUp = [false, false]; // a hand is up on the rope, ready to pull down
    this.arcs = [null, null]; // circling arms: { angle, arc, gap }
    this.home = null; // side step: where the hips stand when at home (follows slow drift)
    this.stepArmed = false;
    this.awayT = 0;
    this.starArmed = false;
    this.toesArmed = false;
    this.hist = []; // recent landmark positions, for freeze
    this.clock = 0;
    this.stillT = 0;
    this.wasPresent = true;
    this.near = 0;
    this.miss = 0;
    this.tryPeak = 0;
    this.stillV = 9;
  }

  // move: jump | march | squat | lean | punch | reach | clap | wings | flap | freeze | pull | circle | step
  // | star | toes.  key: { rep, dir, holding } from the
  // keyboard (simulator only). Returns { rep: true, dir } | { holding: true } | null.
  // dt: seconds since the last frame (freeze needs it).
  update(body, move, { kid = false, key = null, dt = 1 / 30 } = {}) {
    this.miss = 0;
    if (!body.present) {
      if (this.wasPresent) { this.reset(); this.wasPresent = false; }
      return keyResult(move, key);
    }
    this.wasPresent = true;
    let out = null;
    this.near = 0;
    switch (move) {
      case 'jump': out = this._jump(body); break;
      case 'squat': out = this._squat(body); break;
      case 'lean': out = this._lean(body, kid); break;
      case 'punch': out = this._punch(body, kid); break;
      case 'reach': out = this._reach(body); break;
      case 'march': out = this._march(body, kid); break;
      case 'wings': out = wingsOut(body, kid) ? { holding: true } : null; break;
      case 'flap': out = this._flap(body, kid); break;
      case 'clap': out = this._clap(body, kid); break;
      case 'freeze': out = this._freeze(body, kid, dt) ? { holding: true } : null; break;
      case 'pull': out = this._pull(body, kid); break;
      case 'circle': out = this._circle(body, kid, dt); break;
      case 'step': out = this._step(body, kid, dt); break;
      case 'star': out = this._star(body, kid); break;
      case 'toes': out = this._toes(body, kid); break;
    }
    this._nearFor(body, move, kid);
    if (!HOLD_MOVES.has(move)) this._trackTry(!!out);
    return out || keyResult(move, key);
  }

  // How close this frame's attempt is to counting, 0..1. Zero while a detector still waits for
  // its reset pose, so resting or holding the last pose never looks like trying.
  _nearFor(b, move, kid) {
    let n = 0;
    switch (move) {
      case 'jump': n = this.jumpArmed ? (b.height || 0) / JUMP_UP : 0; break;
      case 'squat': n = this.squatArmed ? -(b.height || 0) / SQUAT_DOWN : 0; break;
      case 'lean': n = this.leanArmed ? Math.abs(b.lean) / pick('lean', kid) : 0; break;
      case 'punch':
        for (let i = 0; i < 2; i++) {
          const a = this.arm[i], sh = b.lm[L_SH + i], wr = b.lm[L_WR + i];
          if (!a.armed || !b.seen(L_WR + i)) continue;
          const dz = Number.isFinite(wr.z) && Number.isFinite(sh.z) ? (wr.z - sh.z) * 0.8 : 0;
          const ext = Math.hypot(wr.x - sh.x, wr.y - sh.y, dz) / b.s;
          const high = clamp01((sh.y + 1.2 * b.s - wr.y) / (0.6 * b.s)); // 1 at chest height or above
          n = Math.max(n, Math.min(1, (ext - a.min) / pick('punchGain', kid)) * high);
        }
        break;
      case 'reach':
        if (this.reachArmed) {
          const top = b.lm[NOSE].y - 0.2 * b.s;
          for (let i = 0; i < 2; i++) {
            if (!b.seen(L_WR + i)) continue;
            const base = b.lm[L_SH + i].y + 0.3 * b.s;
            n = Math.max(n, (base - b.lm[L_WR + i].y) / (base - top));
          }
        }
        break;
      case 'march':
        if (!this.kneeArmed) break;
        if (b.legs) {
          for (let i = 0; i < 2; i++) n = Math.max(n, (b.lm[R_KN - i].y - b.lm[L_KN + i].y) / b.s / pick('kneeUp', kid));
        } else {
          for (let i = 0; i < 2; i++) if (b.seen(L_WR + i)) n = Math.max(n, ((b.lm[L_SH + i].y - b.lm[L_WR + i].y) / b.s + 1.3) / 0.75);
        }
        break;
      case 'clap': {
        if (!this.clapArmed || !b.seen(L_WR) || !b.seen(R_WR)) break;
        const ls = b.lm[L_SH], rs = b.lm[R_SH], lw = b.lm[L_WR], rw = b.lm[R_WR];
        if (lw.y > ls.y + 1.1 * b.s || rw.y > rs.y + 1.1 * b.s) break; // hands down at the sides
        const d = Math.hypot(lw.x - rw.x, lw.y - rw.y) / b.s, apart = pick('clapApart', kid);
        n = (apart - d) / (apart - pick('clap', kid));
        break;
      }
      case 'wings': {
        if (!b.seen(L_WR) || !b.seen(R_WR)) break;
        const ls = b.lm[L_SH], rs = b.lm[R_SH], lw = b.lm[L_WR], rw = b.lm[R_WR];
        const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y) || b.s, tol = pick('wingsY', kid) * sw;
        const level = 2 - Math.max(Math.abs(lw.y - ls.y), Math.abs(rw.y - rs.y)) / tol; // 1 in the band, 0 at twice its height
        n = Math.min(level, Math.abs(lw.x - rw.x) / (pick('wingsX', kid) * sw));
        break;
      }
      case 'flap': {
        const f = flapPose(b);
        if (!f) break;
        const up = pick('flapUp', kid), down = pick('flapDown', kid);
        if (!this.flapUp) n = (f.h / up) * Math.min(1, f.wide / pick('flapWide', kid));
        else n = 0.5 + 0.5 * clamp01((up - f.h) / (up + down));
        break;
      }
      case 'freeze': { const st = pick('still', kid); n = (3 * st - this.stillV) / (2 * st); break; }
      case 'pull':
        for (let i = 0; i < 2; i++) {
          if (!this.pullUp[i] || !b.seen(L_WR + i)) continue;
          const top = b.lm[NOSE].y - 0.1 * b.s, bottom = b.lm[L_SH + i].y + pick('pullDown', kid) * b.s;
          n = Math.max(n, (b.lm[L_WR + i].y - top) / (bottom - top));
        }
        break;
      case 'circle':
        for (const a of this.arcs) if (a) n = Math.max(n, Math.abs(a.arc) / (pick('circleArc', kid) * Math.PI));
        break;
      case 'star': {
        const f = this.starArmed && starPose(b);
        if (!f) break;
        const up = pick('starUp', kid), down = pick('starDown', kid);
        n = Math.min(clamp01((f.h - down) / (up - down)), f.wide / pick('starWide', kid));
        if (f.feet !== null) n = Math.min(n, 0.4 + 0.6 * clamp01(f.feet / pick('starFeet', kid)));
        break;
      }
      case 'toes': {
        const g = this.toesArmed && toesPose(b, kid);
        if (g) n = (g.low - 0.5) / (g.need - 0.5);
        break;
      }
      case 'step':
        if (this.stepArmed && this.home !== null && b.seen(L_HIP) && b.seen(R_HIP)) n = Math.abs((b.lm[L_HIP].x + b.lm[R_HIP].x) / 2 - this.home) / b.s / pick('sideStep', kid);
        break;
    }
    this.near = clamp01(n);
  }

  // A near miss: the attempt got at least halfway, then fell back without counting.
  _trackTry(counted) {
    if (counted) { this.tryPeak = 0; return; }
    this.tryPeak = Math.max(this.tryPeak, this.near);
    if (this.tryPeak >= TRY_HI && this.near <= TRY_LO) { this.miss = this.tryPeak; this.tryPeak = 0; }
  }

  _jump(b) {
    // Signals already need a landing between jumps; after a reset, also wait to be on the ground.
    if (!b.jumping) this.jumpArmed = true;
    if (this.jumpArmed && b.events.includes('jump')) { this.jumpArmed = false; return { rep: true, dir: 0 }; }
    return null;
  }

  _squat(b) {
    if (!b.squatting) this.squatArmed = true;
    if (this.squatArmed && b.events.includes('squat')) { this.squatArmed = false; return { rep: true, dir: 0 }; }
    return null;
  }

  _lean(b, kid) {
    const x = b.lean;
    if (Math.abs(x) < pick('center', kid)) this.leanArmed = true;
    if (this.leanArmed && Math.abs(x) > pick('lean', kid)) {
      this.leanArmed = false;
      return { rep: true, dir: Math.sign(x) };
    }
    return null;
  }

  // A punch: a hand at chest height or above pushes out away from its shoulder (in 3D where the
  // camera gives depth, so a punch at the camera counts too), from a pulled-back start.
  _punch(b, kid) {
    let hit = null;
    for (let i = 0; i < 2; i++) {
      const sh = b.lm[L_SH + i], wr = b.lm[L_WR + i];
      const a = this.arm[i];
      if (!b.seen(L_WR + i)) { a.armed = false; a.min = 9; continue; }
      const dz = Number.isFinite(wr.z) && Number.isFinite(sh.z) ? (wr.z - sh.z) * 0.8 : 0;
      const ext = Math.hypot(wr.x - sh.x, wr.y - sh.y, dz) / b.s;
      const high = wr.y < sh.y + 0.6 * b.s;
      const low = wr.y > sh.y + 0.95 * b.s;
      if (!a.armed) {
        if (low || ext < Math.max(0.55, a.peak - 0.4)) { a.armed = true; a.min = ext; a.peak = 0; }
        continue;
      }
      a.min = Math.min(a.min, ext);
      if (high && (ext > pick('punch', kid) || ext - a.min > pick('punchGain', kid))) {
        a.armed = false;
        a.peak = ext;
        hit = { rep: true, dir: i ? 1 : -1 };
      }
    }
    return hit;
  }

  // A clap: both hands meet in front of the body, from apart. Hands that cross over (the pause
  // X) don't count: in a clap each hand stays on its own side.
  _clap(b, kid) {
    if (!b.seen(L_WR) || !b.seen(R_WR)) return null;
    const ls = b.lm[L_SH], rs = b.lm[R_SH], lw = b.lm[L_WR], rw = b.lm[R_WR];
    const d = Math.hypot(lw.x - rw.x, lw.y - rw.y) / b.s;
    const side = Math.sign(ls.x - rs.x) || -1; // which way the player's left is in the frame
    const ownSides = (lw.x - rw.x) * side > -0.1 * b.s;
    const inFront = lw.y < ls.y + 1.1 * b.s && rw.y < rs.y + 1.1 * b.s;
    if (d > pick('clapApart', kid)) this.clapArmed = true;
    if (this.clapArmed && d < pick('clap', kid) && ownSides && inFront) { this.clapArmed = false; return { rep: true, dir: 0 }; }
    return null;
  }

  // Freeze: over the last half second, no part of the body strayed far. For each tracked point
  // take the farthest it has been from where it is now (so a wave or a wiggle at any speed shows
  // up, while tracking jitter stays small); the body's average of those, or one limb moving a
  // lot, must stay under the limit. A settled stillness counts; a big move starts the settling
  // again (stars already earned stay).
  _freeze(b, kid, dt) {
    this.clock += dt;
    const pts = STILL_POINTS.filter((i) => b.seen(i)).map((i) => ({ i, x: b.lm[i].x, y: b.lm[i].y }));
    this.hist.push({ t: this.clock, pts });
    while (this.hist.length > 1 && this.clock - this.hist[0].t > STILL_WINDOW_S) this.hist.shift();
    if (this.clock - this.hist[0].t < STILL_WINDOW_S * 0.85) return false;
    let sum = 0, n = 0, most = 0;
    for (const p of pts) {
      let far = 0, found = false;
      for (const h of this.hist) {
        const q = h.pts.find((r) => r.i === p.i);
        if (q) { found = true; far = Math.max(far, Math.hypot(p.x - q.x, p.y - q.y)); }
      }
      if (found) { sum += far; most = Math.max(most, far); n++; }
    }
    if (n < 4) { this.stillT = 0; this.stillV = 9; return false; }
    const v = Math.max(sum / n, most * STILL_LIMB) / b.s;
    this.stillV = v;
    if (v < pick('still', kid)) this.stillT += dt; else this.stillT = 0;
    return this.stillT > STILL_WARMUP_S;
  }

  // A rope pull: a hand goes up above the head, then pulls down to chest height. Either hand, so
  // hand-over-hand pulling counts each pull; both hands pulling together count once. A hand
  // has to go up again before it counts again. (A reach counts on the way up; a pull on the way
  // down.)
  _pull(b, kid) {
    let hit = null;
    const top = b.lm[NOSE].y - 0.1 * b.s;
    for (let i = 0; i < 2; i++) {
      if (!b.seen(L_WR + i)) continue; // a blurred hand keeps its place on the rope
      const wy = b.lm[L_WR + i].y;
      if (wy < top) this.pullUp[i] = true;
      else if (this.pullUp[i] && wy > b.lm[L_SH + i].y + pick('pullDown', kid) * b.s) {
        this.pullUp[i] = false;
        hit = { rep: true, dir: 0 };
      }
    }
    // The other hand already on its way down is part of the same pull.
    if (hit) for (let i = 0; i < 2; i++) if (b.seen(L_WR + i) && b.lm[L_WR + i].y > top) this.pullUp[i] = false;
    return hit;
  }

  // A big arm circle: a wrist goes most of the way round its shoulder, at least half a shoulder
  // width out (small wiggles don't count). Either arm, either direction; turning back starts
  // the turn over. Both arms circling together count once: a counted circle restarts both. A
  // short tracking gap (the arm crossing the face) keeps the turn so far. Like Fire & Ice's reload.
  _circle(b, kid, dt) {
    const need = pick('circleArc', kid) * Math.PI, minR = pick('circleR', kid);
    let hit = null;
    for (let i = 0; i < 2; i++) {
      const sh = b.lm[L_SH + i], w = b.lm[L_WR + i], old = this.arcs[i];
      const r = b.seen(L_WR + i) ? Math.hypot(w.x - sh.x, w.y - sh.y) / b.s : 0;
      if (r < minR || r > 2.4) {
        if (old) { old.gap += dt; if (old.gap > 0.45) this.arcs[i] = null; }
        continue;
      }
      const angle = Math.atan2(w.y - sh.y, w.x - sh.x);
      let arc = 0;
      if (old) {
        const d = Math.atan2(Math.sin(angle - old.angle), Math.cos(angle - old.angle));
        if (Math.abs(d) < (old.gap ? 1.8 : 1)) arc = old.arc && Math.sign(d) !== Math.sign(old.arc) && Math.abs(d) > 0.04 ? d : old.arc + d;
      }
      this.arcs[i] = { angle, arc, gap: 0 };
      if (Math.abs(arc) >= need) hit = { rep: true, dir: 0 };
    }
    if (hit) for (const a of this.arcs) if (a) a.arc = 0;
    return hit;
  }

  // A side step: the hips move half a shoulder width or more to either side of home, from home.
  // Home is where the hips stand while still near it, following slow drift, so a child who
  // wanders a little keeps counting; coming back near home re-arms. Leaning barely moves the
  // hips, so it isn't a step.
  _step(b, kid, dt) {
    if (!b.seen(L_HIP) || !b.seen(R_HIP)) return null;
    const x = (b.lm[L_HIP].x + b.lm[R_HIP].x) / 2;
    if (this.home === null) this.home = x;
    const off = (x - this.home) / b.s;
    if (Math.abs(off) < pick('sideBack', kid)) {
      this.stepArmed = true;
      this.home += (x - this.home) * Math.min(1, dt / 1.5);
    }
    if (this.stepArmed && Math.abs(off) > pick('sideStep', kid)) { this.stepArmed = false; return { rep: true, dir: Math.sign(off) }; }
    // Stepped out and stayed there: that's the new home, and the next step counts from it
    // (so shuffling along one way counts each step).
    if (!this.stepArmed) { this.awayT = (this.awayT || 0) + dt; if (this.awayT > 1.2) { this.home = x; this.awayT = 0; this.stepArmed = true; } } else this.awayT = 0;
    return null;
  }

  // A star jump: from arms down, both arms go up and out wide above the shoulders, with the
  // feet apart when the ankles are in view (a little child's jump may barely leave the floor,
  // so the jump itself isn't needed). Counts as the star opens; arms down again re-arms.
  _star(b, kid) {
    const f = starPose(b);
    if (!f) return null;
    if (f.h < pick('starDown', kid)) this.starArmed = true;
    const feetOk = f.feet === null || f.feet > pick('starFeet', kid);
    if (this.starArmed && f.h > pick('starUp', kid) && f.wide > pick('starWide', kid) && feetOk) {
      this.starArmed = false;
      return { rep: true, dir: 0 };
    }
    return null;
  }

  // A toe touch: from standing tall, bend down until a hand is below the knees (either hand).
  // Standing back up (shoulders well above the hips, hands up from the floor) re-arms, so
  // staying bent over counts once.
  _toes(b, kid) {
    const g = toesPose(b, kid);
    if (!g) return null;
    if (g.upright && g.low < 0.5) this.toesArmed = true;
    if (this.toesArmed && g.low > g.need) { this.toesArmed = false; return { rep: true, dir: 0 }; }
    return null;
  }

  // A flap: both arms up and out wide, above the shoulders, then down below them. Counts on the
  // way down, like a wing beat; the arms must go up again before the next one.
  _flap(b, kid) {
    const f = flapPose(b);
    if (!f) return null;
    if (!this.flapUp && f.h > pick('flapUp', kid) && f.wide > pick('flapWide', kid)) this.flapUp = true;
    else if (this.flapUp && f.h < -pick('flapDown', kid)) { this.flapUp = false; return { rep: true, dir: 0 }; }
    return null;
  }

  // A reach: either hand up above the head, from hands down at the shoulders or lower.
  _reach(b) {
    const n = b.lm[NOSE];
    let up = false, down = true;
    for (let i = 0; i < 2; i++) {
      const sh = b.lm[L_SH + i], wr = b.lm[L_WR + i];
      if (!b.seen(L_WR + i)) continue;
      if (wr.y < n.y - 0.2 * b.s) up = true;
      if (wr.y < sh.y - 0.1 * b.s) down = false;
    }
    if (down) this.reachArmed = true;
    if (this.reachArmed && up) { this.reachArmed = false; return { rep: true, dir: 0 }; }
    return null;
  }

  // A march step: a knee comes up, then goes back down. Legs out of view: an arm pumps up instead.
  _march(b, kid) {
    let step = null;
    if (b.legs) {
      for (let i = 0; i < 2; i++) {
        const kn = b.lm[L_KN + i], other = b.lm[R_KN - i], hip = b.lm[L_HIP + i];
        const kneeH = (other.y - kn.y) / b.s, thigh = (kn.y - hip.y) / b.s;
        const up = kneeH > pick('kneeUp', kid) || thigh < 0.5;
        const down = kneeH < 0.1 && thigh > 0.6;
        if (!this.knee[i] && up) {
          this.knee[i] = true;
          if (this.kneeArmed) step = { rep: true, dir: i ? 1 : -1 };
        } else if (this.knee[i] && down) this.knee[i] = false;
      }
      if (!this.knee[0] && !this.knee[1]) this.kneeArmed = true;
      else if (step) this.kneeArmed = false;
      return step;
    }
    for (let i = 0; i < 2; i++) {
      const sh = b.lm[L_SH + i], wr = b.lm[L_WR + i];
      if (!b.seen(L_WR + i)) continue;
      const h = (sh.y - wr.y) / b.s; // ≈ -1.3 hanging, 0 at the shoulder
      if (!this.armUp[i] && h > -0.55) {
        this.armUp[i] = true;
        if (this.kneeArmed) { step = { rep: true, dir: i ? 1 : -1 }; this.kneeArmed = false; }
      } else if (this.armUp[i] && h < -0.95) this.armUp[i] = false;
    }
    if (!this.armUp[0] && !this.armUp[1]) this.kneeArmed = true;
    return step;
  }
}

// How high both wrists are above the shoulders (body units, average) and how far apart.
function flapPose(b) {
  if (!b.present || !b.seen(L_WR) || !b.seen(R_WR)) return null;
  const ls = b.lm[L_SH], rs = b.lm[R_SH], lw = b.lm[L_WR], rw = b.lm[R_WR];
  return { h: ((ls.y - lw.y) + (rs.y - rw.y)) / 2 / b.s, wide: Math.abs(lw.x - rw.x) / b.s };
}

// A star jump's shape: wrists' height above the shoulders and spread (as flapPose), and the
// feet's spread in body units, or null when the ankles aren't in view below the knees.
function starPose(b) {
  const f = flapPose(b);
  if (!f) return null;
  const an = [L_AN, R_AN].every((i) => b.seen(i)) && b.legs && b.lm[L_AN].y > b.lm[L_KN].y && b.lm[R_AN].y > b.lm[R_KN].y;
  return { ...f, feet: an ? Math.abs(b.lm[L_AN].x - b.lm[R_AN].x) / b.s : null };
}

// A toe touch's shape: how low the lower hand is below the hips (body units), how low counts,
// and whether the child is standing tall (shoulders a body unit or more above the hips).
function toesPose(b, kid) {
  if (!b.seen(L_HIP) || !b.seen(R_HIP)) return null;
  const hipY = (b.lm[L_HIP].y + b.lm[R_HIP].y) / 2, shY = (b.lm[L_SH].y + b.lm[R_SH].y) / 2;
  let low = -9;
  for (let i = 0; i < 2; i++) if (b.seen(L_WR + i)) low = Math.max(low, (b.lm[L_WR + i].y - hipY) / b.s);
  if (low === -9) return null;
  const need = b.legs ? ((b.lm[L_KN].y + b.lm[R_KN].y) / 2 - hipY) / b.s + pick('toes', kid) : pick('toesNoKnee', kid);
  return { low, need: Math.max(0.9, need), upright: (hipY - shY) / b.s > 1.0 };
}

// Both arms out to the sides at about shoulder height.
export function wingsOut(b, kid = false) {
  if (!b.present || !b.seen(L_WR) || !b.seen(R_WR)) return false;
  const ls = b.lm[L_SH], rs = b.lm[R_SH], lw = b.lm[L_WR], rw = b.lm[R_WR];
  const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y) || b.s;
  const tol = pick('wingsY', kid) * sw;
  return Math.abs(lw.y - ls.y) < tol && Math.abs(rw.y - rs.y) < tol && Math.abs(lw.x - rw.x) > pick('wingsX', kid) * sw;
}

function keyResult(move, key) {
  if (!key) return null;
  if (HOLD_MOVES.has(move)) return key.holding ? { holding: true } : null;
  return key.rep ? { rep: true, dir: key.dir || 0 } : null;
}
