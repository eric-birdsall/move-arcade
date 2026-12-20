// Tiny Knight move detectors. Each one counts small movements generously, but needs a reset
// before it counts again: a fresh landing (jump), standing back up (squat), knee back down
// (march), arm pulled back (punch), hands back down (reach), or back to the middle (lean).
// So holding a punch out or staying crouched never earns repeated credit.
//
// readBody(input) turns the engine's input into a small plain object; Moves.update(body, move)
// returns this frame's accepted move: { rep: true, dir } or { holding: true }, or null.
// Landmarks are mirrored frame px (index 11 = the player's left shoulder, on screen left).
// Distances are in body units (scale ≈ shoulder width), so distance from the camera doesn't matter.

const L_SH = 11, R_SH = 12, L_WR = 15, R_WR = 16, NOSE = 0;
const L_HIP = 23, R_HIP = 24, L_KN = 25, R_KN = 26;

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
};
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
    this.wasPresent = true;
  }

  // move: jump | march | squat | lean | punch | reach | wings.  key: { rep, dir, holding } from the
  // keyboard (simulator only). Returns { rep: true, dir } | { holding: true } | null.
  update(body, move, { kid = false, key = null } = {}) {
    if (!body.present) {
      if (this.wasPresent) { this.reset(); this.wasPresent = false; }
      return keyResult(move, key);
    }
    this.wasPresent = true;
    let out = null;
    switch (move) {
      case 'jump': out = this._jump(body); break;
      case 'squat': out = this._squat(body); break;
      case 'lean': out = this._lean(body, kid); break;
      case 'punch': out = this._punch(body, kid); break;
      case 'reach': out = this._reach(body); break;
      case 'march': out = this._march(body, kid); break;
      case 'wings': out = wingsOut(body, kid) ? { holding: true } : null; break;
    }
    return out || keyResult(move, key);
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
  if (move === 'wings') return key.holding ? { holding: true } : null;
  return key.rep ? { rep: true, dir: key.dir || 0 } : null;
}
