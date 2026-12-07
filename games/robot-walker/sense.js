// Robot Walker body sensing: the cross-crawl march.
//
// Landmarks are mirrored frame px, so index 0 (the player's left) is on the screen's left and
// index 1 (the player's right) is on the screen's right. A "pair" is one arm with the OPPOSITE knee:
//   pair 0 (orange): right arm (1) + left knee (0)
//   pair 1 (blue):   left arm (0) + right knee (1)
// All distances are in body units (scale ≈ shoulder width), so standing closer or further away
// doesn't change how big a move has to be.

export const ARM = [1, 0];
export const KNEE = [0, 1];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Raw limb heights for this frame, or null when the player isn't tracked.
//   armH[i]  wrist height above its shoulder (≈ -1.3 hanging, 0 level, +1.5 straight up)
//   kneeH[i] knee height above the other knee (0 standing, ~0.5 a march step)
//   thigh[i] knee below its hip (~0.9 standing, ~0.2 thigh level)
export function readLimbs(input) {
  const p = input.player;
  const lm = p?.present ? p.lm : null;
  const m = p?.metrics;
  if (!lm || !m?.shouldersOk || !(m.scale > 0)) return null;
  const s = m.scale;
  const seen = (i) => lm[i] && lm[i].v >= 0.5;
  const vh = input.view?.vh ?? Infinity;
  const legs = [23, 24, 25, 26].every(seen) && lm[25].y < vh && lm[26].y < vh;
  const armH = [0, 1].map((i) => (seen(15 + i) && seen(11 + i) ? (lm[11 + i].y - lm[15 + i].y) / s : -1.3));
  const kneeH = [0, 1].map((i) => (legs ? (lm[26 - i].y - lm[25 + i].y) / s : 0));
  const thigh = [0, 1].map((i) => (legs ? (lm[25 + i].y - lm[23 + i].y) / s : 1));
  return { legs, armH, kneeH, thigh };
}

// How far each of the robot's limbs should be raised (0..1), copying the player.
export function limbLift(L) {
  if (!L) return null;
  return {
    arm: L.armH.map((h) => clamp((h + 0.9) / 2.2, 0, 1)),
    knee: L.kneeH.map((h, i) => (L.legs ? clamp(Math.max(h / 0.6, (0.9 - L.thigh[i]) / 0.7), 0, 1) : 0)),
  };
}

// Turns limb heights into march events. update() returns a list of:
//   {type: 'step', pair}         a good cross-crawl step, switching sides
//   {type: 'again', pair}        the same pair twice in a row (the robot hops and waits)
//   {type: 'wobble', side}       arm and knee on the SAME side
//   {type: 'apart', pair}        the right arm and knee, but not together
//   {type: 'half', missing}      an arm up with no knee, or a knee with no arm, for a while
//   {type: 'low', need, pair}    the pair is up, but this step needs a higher knee / arm
export class CrossCrawl {
  constructor() { this.reset(); }

  reset() {
    this.armUp = [false, false]; this.kneeUp = [false, false];
    this.armAt = [-9, -9]; this.kneeAt = [-9, -9];
    this.armed = [true, true];
    this.wobbleArmed = [true, true]; this.wobbleT = [0, 0];
    this.last = -1; this.lastStepAt = -9;
    this.halfT = 0; this.lowT = 0;
  }

  // opts: {kid, need: null | 'knee' | 'arm', armsOnly}
  update(L, t, dt, { kid = false, need = null, armsOnly = false } = {}) {
    const ev = [];
    if (!L) { this.halfT = 0; this.lowT = 0; return ev; }
    const legs = L.legs && !armsOnly;
    const upA = kid ? -0.3 : -0.05, upK = kid ? 0.2 : 0.28;
    const win = kid ? 1.2 : 0.6;
    for (let i = 0; i < 2; i++) {
      if (!this.armUp[i] && L.armH[i] > upA) { this.armUp[i] = true; this.armAt[i] = t; }
      else if (this.armUp[i] && L.armH[i] < upA - 0.4) this.armUp[i] = false;
      const kUp = legs && (L.kneeH[i] > upK || L.thigh[i] < 0.5);
      const kDown = !legs || (L.kneeH[i] < 0.1 && L.thigh[i] > 0.6);
      if (!this.kneeUp[i] && kUp) { this.kneeUp[i] = true; this.kneeAt[i] = t; }
      else if (this.kneeUp[i] && kDown) this.kneeUp[i] = false;
    }
    const high = (need, p) => need === 'arm' ? L.armH[ARM[p]] > 0.7
      : need === 'knee' && legs ? L.kneeH[KNEE[p]] > 0.55 || L.thigh[KNEE[p]] < 0.38 : true;

    let pairUp = false, low = null;
    for (let p = 0; p < 2; p++) {
      const a = ARM[p], k = KNEE[p];
      const aUp = this.armUp[a];
      // In arms-only mode one arm up on its own is a step (both up is not).
      const kUp = legs ? this.kneeUp[k] : !this.armUp[1 - a];
      if (!aUp && (!legs || !this.kneeUp[k])) this.armed[p] = true;
      if (!this.armed[p] || !aUp || !kUp) continue;
      pairUp = true;
      if (legs && Math.abs(this.armAt[a] - this.kneeAt[k]) > win) {
        this.armed[p] = false;
        ev.push({ type: 'apart', pair: p });
        continue;
      }
      if (!high(need, p)) { low = p; continue; }
      this.armed[p] = false;
      this.lastStepAt = t;
      if (p === this.last) ev.push({ type: 'again', pair: p });
      else { this.last = p; ev.push({ type: 'step', pair: p }); }
    }

    // Holding the pair up but not high enough for an obstacle.
    this.lowT = low !== null ? this.lowT + dt : 0;
    if (this.lowT > 0.9) { this.lowT = -1.5; ev.push({ type: 'low', need, pair: low }); }

    // Same side: arm and knee on one side came up together, the other side is down.
    if (legs) {
      for (let i = 0; i < 2; i++) {
        const same = this.armUp[i] && this.kneeUp[i] && !this.armUp[1 - i] && !this.kneeUp[1 - i]
          && Math.abs(this.armAt[i] - this.kneeAt[i]) < win && Math.min(this.armAt[i], this.kneeAt[i]) > this.lastStepAt;
        this.wobbleT[i] = same ? this.wobbleT[i] + dt : 0;
        if (this.wobbleT[i] > 0.25 && this.wobbleArmed[i]) { this.wobbleArmed[i] = false; ev.push({ type: 'wobble', side: i }); }
        if (!this.armUp[i] && !this.kneeUp[i]) this.wobbleArmed[i] = true;
      }
    }

    // Only half the move for a while: say what's missing.
    const anyArm = this.armUp[0] || this.armUp[1], anyKnee = this.kneeUp[0] || this.kneeUp[1];
    const half = legs && !pairUp && anyArm !== anyKnee;
    this.halfT = half ? this.halfT + dt : 0;
    if (this.halfT > 1.6) { this.halfT = -3; ev.push({ type: 'half', missing: anyArm ? 'knee' : 'arm' }); }
    return ev;
  }
}
