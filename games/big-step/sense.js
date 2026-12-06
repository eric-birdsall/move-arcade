// Big Step Adventure: is the player standing on their ottoman (or step)?
// Reads foot height above the floor in body units (≈ shoulder widths), measured against a floor
// level taken while the player stood still beside the ottoman. Falls back to hip height when the
// feet are out of view. No imports, so tools/test-big-step.mjs can load it on its own.

const NOSE = 0, LS = 11, RS = 12, LH = 23, RH = 24, LA = 27, RA = 28;
const UP_HOLD = 0.35; // seconds up high before it counts as "on top" (a plain jump comes down sooner)
const DOWN_HOLD = 0.12;
const JUMP_RISE = 0.2; // hips this far above their on-top level just before getting down = a jump
const HIST_S = 1.2;

const seen = (p, vw, vh) => !!p && p.v > 0.5 && p.x >= 0 && p.x <= vw && p.y >= 0 && p.y <= vh;

// lm: mirrored frame-pixel landmarks ({x, y, v}) of the locked-on player.
export function readBody(lm, vw, vh) {
  if (!lm || !seen(lm[LS], vw, vh) || !seen(lm[RS], vw, vh)) return null;
  const sm = { x: (lm[LS].x + lm[RS].x) / 2, y: (lm[LS].y + lm[RS].y) / 2 };
  const hips = seen(lm[LH], vw, vh) && seen(lm[RH], vw, vh);
  const hip = hips ? { x: (lm[LH].x + lm[RH].x) / 2, y: (lm[LH].y + lm[RH].y) / 2 } : null;
  const ankles = [lm[LA], lm[RA]].filter((p) => seen(p, vw, vh));
  const sw = Math.hypot(lm[LS].x - lm[RS].x, lm[LS].y - lm[RS].y);
  const torso = hip ? Math.hypot(hip.x - sm.x, hip.y - sm.y) : 0;
  return {
    scale: Math.max(sw, torso * 0.8),
    hipY: hip ? hip.y : null,
    footY: ankles.length ? Math.max(...ankles.map((p) => p.y)) : null, // the lower foot
    feet: ankles.length,
    head: seen(lm[NOSE], vw, vh),
    x: (hip || sm).x,
  };
}

export class StepSense {
  constructor() {
    this.floor = null; // { footY, hipY, scale, x }
    this.top = 1; // ottoman height in body units (measured during setup)
    this.reset();
  }

  reset() {
    this.on = false;
    this.upT = 0;
    this.downT = 0;
    this.hist = [];
    this.topHip = null;
    this.topX = null;
    this.elev = 0;
    this.events = [];
  }

  // Forget half-finished climbs (after a pause), but keep where the floor is and whether we're up.
  clearTimers() {
    this.upT = 0;
    this.downT = 0;
    this.hist = [];
  }

  setFloor({ footY, hipY, scale, x }) {
    this.floor = { footY, hipY, scale, x };
    this.floorX = x;
  }

  get upAt() { return Math.max(0.35, this.top * 0.5); }
  get downAt() { return Math.max(0.2, this.top * 0.3); }

  update(dt, b, t) {
    this.events = [];
    const f = this.floor;
    if (!f || !b) { this.upT = this.downT = 0; return; } // body lost: keep the state as it was
    const s = f.scale;
    const ef = b.footY != null && f.footY != null ? (f.footY - b.footY) / s : null;
    const eh = b.hipY != null && f.hipY != null ? (f.hipY - b.hipY) / s : null;
    const e = ef ?? eh;
    if (e == null) return;
    this.elev = e;
    this.hist.push({ t, hip: eh });
    while (this.hist.length && t - this.hist[0].t > HIST_S) this.hist.shift();

    if (!this.on) {
      if (Math.abs(e) < 0.15) {
        // Standing on the floor: follow slow drift, and remember which side of the ottoman we're on.
        const k = Math.min(1, dt / 4);
        if (b.footY != null && f.footY != null) f.footY += (b.footY - f.footY) * k;
        if (b.hipY != null && f.hipY != null) f.hipY += (b.hipY - f.hipY) * k;
        this.floorX = b.x;
      }
      if (e > this.upAt) {
        this.upT += dt;
        if (this.upT >= UP_HOLD) {
          this.on = true;
          this.upT = 0;
          this.topHip = eh;
          this.topX = b.x;
          this.events.push({ type: 'up' });
        }
      } else this.upT = 0;
      return;
    }

    // On top: learn the settled hip level (ignoring a jump's rise) and where the ottoman is.
    if (eh != null) {
      if (this.topHip == null) this.topHip = eh;
      else if (Math.abs(eh - this.topHip) < 0.15) this.topHip += (eh - this.topHip) * Math.min(1, dt * 2);
    }
    this.topX += (b.x - this.topX) * Math.min(1, dt * 2);
    if (e < this.downAt) {
      this.downT += dt;
      if (this.downT >= DOWN_HOLD) {
        let peak = -Infinity;
        for (const h of this.hist) if (h.hip != null) peak = Math.max(peak, h.hip);
        const jumped = this.topHip != null && peak > this.topHip + JUMP_RISE;
        const far = 0.25 * s;
        const side = (x) => Math.sign(x - this.topX);
        const crossed = this.floorX != null && Math.abs(this.floorX - this.topX) > far &&
          Math.abs(b.x - this.topX) > far && side(this.floorX) !== side(b.x);
        this.on = false;
        this.downT = 0;
        this.floorX = b.x;
        this.events.push({ type: 'down', jumped, crossed });
      }
    } else this.downT = 0;
  }
}
