// Backyard Derby: pitch plans and swing judging. No imports, so tools/test-backyard-derby.mjs can run
// it in node without a camera.
//
// Coordinates are the game's 1000 × 650 playfield. The bat is the forearm blade from engine/sword.js,
// converted to playfield units by the game: { visible, hx, hy, tx, ty } now and { phx, phy, ptx, pty }
// last frame (hilt and tip).
//
// A home run needs all three:
//   - a real swing: the bat tip moving at least `minSpeed` playfield heights per second,
//     (a missed swing only counts once the tip has travelled `travel` units, so getting the hands
//     ready quickly never uses up a swing),
//   - at the right time: within `window` seconds of the ball reaching the ring (shifted a little late
//     for camera lag),
//   - in the right place: the bat sweeping through the ring, widened by `assist` (the ball drifts to
//     the bat, a lot for little kids, a little in normal mode).
// Only swings count: a pitch with no swing is "taken" and thrown again.

export const MODES = {
  kid: {
    windup: 1.5, flight: 1.6, window: 0.25, lag: 0.06, ring: 72, assist: 55, minSpeed: 0.8, travel: 160,
    heights: ['mid'], vary: 0, ramp: 0, loopy: 0, jitterX: 0, ballR: 34,
  },
  normal: {
    windup: 1.5, flight: 1.0, window: 0.12, lag: 0.06, ring: 50, assist: 14, minSpeed: 1.2, travel: 200,
    heights: ['high', 'mid', 'low'], vary: 0.15, ramp: 0.2, loopy: 0.12, jitterX: 40, ballR: 26,
  },
};
export const SWINGS = 10;
export const LATE_S = 0.45; // after the hit window: how long a late swing still counts

// How the next pitch comes in. swing = swings used so far (0…9).
export function planPitch(m, swing, rnd = Math.random) {
  const k = Math.min(1, swing / Math.max(1, SWINGS - 1));
  const loopy = m.loopy > 0 && swing > 0 && rnd() < m.loopy;
  let flight = (m.flight * (1 + (rnd() * 2 - 1) * m.vary)) / (1 + m.ramp * k);
  if (loopy) flight = m.flight * 1.6; // the slow, loopy one: a laugh, and easy
  const height = loopy ? 'mid' : m.heights[Math.floor(rnd() * m.heights.length)];
  return { flight, loopy, height, dx: (rnd() * 2 - 1) * m.jitterX };
}

// Where the ring sits for a pitch height, from the player's shoulders and hips (playfield units).
export function ringSpot(height, { x, shoulderY, hipY }) {
  const span = Math.max(60, hipY - shoulderY);
  // Chest to waist: the play box is framed waist-up, so lower than this is off the screen.
  const f = height === 'high' ? 0.05 : height === 'low' ? 0.62 : 0.34;
  return { x: clamp(x, 160, 840), y: clamp(shoulderY + span * f, 200, 560) };
}

// The ball's flight from the pitcher's hand to the ring, in perspective: small and slow-looking far
// away, then growing fast at the end. p = 0 at release, 1 at the ring; past 1 it carries on toward the
// catcher behind you. Returns { x, y, s } with s the size (1 = full size at the ring).
const S0 = 0.12;
export function ballAt(p, from, to, loopy = false) {
  const sc = Math.min(4, perspective(p));
  const f = (1 / sc - 1) / (1 / S0 - 1); // 1 at release, 0 at the ring, below 0 after
  const arc = Math.sin(Math.PI * clamp(p, 0, 1)) * (loopy ? 150 : 18);
  return { x: to.x + (from.x - to.x) * f, y: to.y + (from.y - to.y) * f - arc, s: sc };
}
// Size along the flight: the ball's distance shrinks evenly, so its size grows like 1 / distance.
function perspective(p) {
  const d = (1 / S0) * (1 - p) + 1 * p; // distance in "ring distances"
  return 1 / Math.max(0.25, d);
}

// Judges one pitch at a time. start() when the ball leaves the pitcher's hand; frame() every frame
// during the pitch; result() says when the pitch is over and how it went.
export class SwingJudge {
  constructor(m) { this.m = m; }

  start(t, flight, ring) {
    this.release = t;
    this.arrive = t + flight;
    this.ring = ring; // { x, y }
    this.contact = null; // { t, x, y, dir } once hit
    this.swings = []; // { t, dir, near } for every swing seen
    this._swinging = false;
  }

  // The perfect moment, allowing for camera lag.
  get sweet() { return this.arrive + this.m.lag; }

  // One frame. blade in playfield units; dt seconds. Returns the contact when this frame hits.
  frame(t, blade, dt) {
    if (this.contact || !blade?.visible || !(dt > 0)) { this._swinging = false; return null; }
    const vx = blade.tx - blade.ptx, vy = blade.ty - blade.pty;
    const speed = Math.hypot(vx, vy) / dt / 650;
    const fast = speed >= this.m.minSpeed;
    const dir = Math.sign(vx) || 1;
    const r = this.m.ring + this.m.assist;
    const near = sweepHits(blade, this.ring.x, this.ring.y, r);
    // A swing is one stretch of fast bat; it counts once the tip has gone far enough.
    if (!fast) { this._swinging = false; this._burst = null; }
    else {
      if (!this._swinging) { this._swinging = true; this._burst = { t, dir, near: false, travel: 0, counted: false }; }
      const s = this._burst;
      s.travel += Math.hypot(vx, vy);
      s.near ||= near >= 0;
      if (Math.abs(t - this.sweet) < Math.abs(s.t - this.sweet)) s.t = t; // its best moment
      if (!s.counted && s.travel >= this.m.travel) { s.counted = true; this.swings.push(s); }
    }
    if (fast && near >= 0 && Math.abs(t - this.sweet) <= this.m.window) {
      const u = near;
      this.contact = {
        t, dir,
        x: blade.hx + (blade.tx - blade.hx) * u,
        y: blade.hy + (blade.ty - blade.hy) * u,
      };
      return this.contact;
    }
    return null;
  }

  // null while the pitch is still live; then { kind: 'hit' | 'miss' | 'take', why, dir }.
  // why (for a miss): 'early', 'late' or 'spot' (right time, wrong place).
  result(t) {
    if (this.contact) return { kind: 'hit', dir: this.contact.dir };
    // Wait until the ball is in the catcher's mitt, so a late swing still counts as a swing.
    if (t < this.sweet + this.m.window + LATE_S) return null;
    if (!this.swings.length) return { kind: 'take' };
    // The swing closest to the perfect moment says what to work on.
    const s = this.swings.reduce((a, b) => (Math.abs(b.t - this.sweet) < Math.abs(a.t - this.sweet) ? b : a));
    const off = s.t - this.sweet;
    const why = Math.abs(off) <= this.m.window ? 'spot' : off < 0 ? 'early' : 'late';
    return { kind: 'miss', why, dir: s.dir };
  }
}

// Did the bat touch or sweep through the circle between last frame and this one? Returns how far
// along the bat (0 hands … 1 tip) it hit, or -1. Hands count too: a short bat still connects.
export function sweepHits(b, cx, cy, r) {
  const N = 8;
  for (let i = N; i >= 0; i--) {
    const u = i / N;
    const ax = b.phx + (b.ptx - b.phx) * u, ay = b.phy + (b.pty - b.phy) * u;
    const cx2 = b.hx + (b.tx - b.hx) * u, cy2 = b.hy + (b.ty - b.hy) * u;
    if (segDist2(ax, ay, cx2, cy2, cx, cy) <= r * r) return u;
  }
  return segDist2(b.hx, b.hy, b.tx, b.ty, cx, cy) <= r * r ? 0.5 : -1;
}

function segDist2(x1, y1, x2, y2, cx, cy) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let u = len2 ? ((cx - x1) * dx + (cy - y1) * dy) / len2 : 0;
  u = Math.max(0, Math.min(1, u));
  const ex = x1 + u * dx - cx, ey = y1 + u * dy - cy;
  return ex * ex + ey * ey;
}

export function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
