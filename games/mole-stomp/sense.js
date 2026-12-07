// Mole Stomp body sensing: a stomp needs a real jump, with both feet off the floor.
//
// The engine's 'jump' event only looks at how far the hips rise, so stepping across to a hole
// (or toward the camera) can now and then fire one. Here a jump counts only if, at some moment
// while in the air, the LOWER foot was clearly above the floor: in a step one foot stays planted.
// The floor is the lower ankle's height, followed slowly while the player is on the ground.
// With the feet out of view it falls back to a higher hip rise.
// All distances are in body units (scale ≈ shoulder width). No imports, so it runs in node
// (tools/test-mole-stomp.mjs).

const FEET_UP = { kid: 0.1, big: 0.12 }; // the lower ankle this far above the floor
const HIP_ONLY = 0.45; // hip rise needed when the feet can't be seen
const MAX_AIR = 1.5; // seconds: a 'land' that never comes ends the jump

// The lower ankle's y (frame px) and the body scale, or null.
export function readFeet(input) {
  const p = input.player;
  const lm = p?.present ? p.lm : null;
  const s = p?.metrics?.scale;
  if (!lm || !(s > 0)) return null;
  const vh = input.view?.vh ?? Infinity;
  const ok = (i) => lm[i] && lm[i].v >= 0.5 && lm[i].y < vh;
  return { low: ok(27) && ok(28) ? Math.max(lm[27].y, lm[28].y) : null, scale: s };
}

export class StompJump {
  constructor() { this.reset(); }

  reset() {
    this.air = false;
    this.floor = null;
    this.t0 = 0; this.maxH = 0; this.feetUp = false; this.feetSeen = false;
  }

  // feet from readFeet, height = signals.height, events = this frame's signal events.
  // Returns null, { type: 'takeoff' } or { type: 'land', real } (real = a two-footed jump).
  update(feet, height, events, t, dt, { kid = false } = {}) {
    const low = feet?.low ?? null;
    if (!this.air && low !== null && height < 0.12) {
      // Follow the floor quickly when standing (about 0.3 s); never while rising or in the air.
      this.floor = this.floor === null ? low : this.floor + (low - this.floor) * Math.min(1, dt / 0.3);
    }
    let takeoff = false;
    if (!this.air && events.includes('jump')) {
      this.air = true; this.t0 = t; this.maxH = height; this.feetUp = false; this.feetSeen = false;
      takeoff = true;
    }
    if (!this.air) return null;
    this.maxH = Math.max(this.maxH, height);
    // Checked on the takeoff frame too: at a low frame rate the feet may already be at the top.
    if (low !== null && this.floor !== null) {
      this.feetSeen = true;
      if ((this.floor - low) / feet.scale > FEET_UP[kid ? 'kid' : 'big']) this.feetUp = true;
    }
    if (takeoff) return { type: 'takeoff' };
    if (events.includes('land') || t - this.t0 > MAX_AIR) {
      this.air = false;
      const real = this.feetSeen ? this.feetUp : this.maxH >= HIP_ONLY;
      return { type: 'land', real };
    }
    return null;
  }
}
