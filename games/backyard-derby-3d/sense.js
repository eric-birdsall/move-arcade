// Backyard Derby 3D: pitch plans and swing judging. No imports, so tools/test-backyard-derby-3d.mjs
// can run it in node without a camera.
//
// Coordinates are the game's 1000 × 650 playfield. The bat is the forearm blade from engine/sword.js,
// converted to playfield units by the game: { visible, hx, hy, tx, ty } now and { phx, phy, ptx, pty }
// last frame (hilt and tip).
//
// Hitting the ball needs:
//   - a real swing: the bat tip moving at least `minSpeed` playfield heights per second
//     (a missed swing only counts once the tip has travelled `travel` units, so getting the hands
//     ready quickly never uses up a swing),
//   - in the right place: the bat sweeping through the ring, widened by `assist` (the ball drifts to
//     the bat, a lot for little kids, a little in normal mode),
//   - near the right time: within `contact` seconds of the ball reaching the ring (shifted a little
//     late for camera lag).
// How well it's timed decides where it goes (outcome()): within `window` seconds it's a home run;
// later or earlier it's a fly ball that gets caught or a ground ball that gets fielded. Early hits are
// pulled the way the bat swings, late ones go the other way.
// Only swings count: a pitch with no swing is "taken" and thrown again.

export const MODES = {
  kid: {
    windup: 1.5, flight: 1.6, window: 0.2, contact: 0.42, lag: 0.06, ring: 72, assist: 55, minSpeed: 0.8, travel: 160,
    heights: ['mid'], vary: 0, ramp: 0, loopy: 0, jitterX: 0, ballR: 34,
  },
  normal: {
    windup: 1.5, flight: 1.0, window: 0.08, contact: 0.24, lag: 0.06, ring: 50, assist: 14, minSpeed: 1.2, travel: 200,
    heights: ['high', 'mid', 'low'], vary: 0.15, ramp: 0.2, loopy: 0.12, jitterX: 40, ballR: 26,
  },
};
export const SWINGS = 10;
const SWEET = 0.7; // the bat's sweet spot, from hands (0) to tip (1)
export const LATE_S = 0.35; // after the contact window: how long a late swing still counts as a swing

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

// Judges one pitch at a time. start() when the ball leaves the pitcher's hand; frame() every frame
// during the pitch; result() says when the pitch is over and how it went.
export class SwingJudge {
  constructor(m) { this.m = m; }

  start(t, flight, ring) {
    this.release = t;
    this.arrive = t + flight;
    this.ring = ring; // { x, y }
    this.contact = null; // { t, x, y, dir, off } once hit
    this.swings = []; // { t, dir, near } for every swing seen
    this._swinging = false;
    this._best = null; // where the sweet spot came closest to the ball, not yet decided
  }

  // The perfect moment, allowing for camera lag.
  get sweet() { return this.arrive + this.m.lag; }

  // One frame. blade in playfield units; dt seconds. Returns the contact on the frame it's decided.
  // The moment of a hit is when the bat's sweet spot (SWEET of the way from hands to tip) passes
  // closest to the middle of the ring, found between frames. It's decided once the bat has left the
  // ring (or the ball is past), and only counts within `contact` seconds of the perfect moment.
  frame(t, blade, dt) {
    if (this.contact) return null;
    if (!blade?.visible || !(dt > 0)) { this._swinging = false; return this._decide(t, false); }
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
    const inRing = fast && near >= 0;
    if (inRing) {
      const { x: cx, y: cy } = this.ring;
      const x0 = blade.phx + (blade.ptx - blade.phx) * SWEET, y0 = blade.phy + (blade.pty - blade.phy) * SWEET;
      const x1 = blade.hx + (blade.tx - blade.hx) * SWEET, y1 = blade.hy + (blade.ty - blade.hy) * SWEET;
      const dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy;
      const u = len2 ? clamp(((cx - x0) * dx + (cy - y0) * dy) / len2, 0, 1) : 1;
      const x = x0 + dx * u, y = y0 + dy * u, d = Math.hypot(x - cx, y - cy), tc = t - dt + u * dt;
      if (!this._best || d < this._best.d) this._best = { t: tc, dir, off: tc - this.sweet, x, y, d };
    }
    return this._decide(t, inRing);
  }

  _decide(t, inRing) {
    if (!this._best || (inRing && t <= this.sweet + this.m.contact)) return null;
    const c = this._best; this._best = null;
    if (Math.abs(c.off) > this.m.contact) return null; // touched the ring, but nowhere near the ball
    this.contact = { t: c.t, dir: c.dir, off: c.off, x: c.x, y: c.y };
    return this.contact;
  }

  // null while the pitch is still live; then { kind: 'hit' | 'miss' | 'take', why, dir, off }.
  // why (for a miss): 'early', 'late' or 'spot' (right time, wrong place).
  result(t) {
    if (this.contact) return { kind: 'hit', dir: this.contact.dir, off: this.contact.off };
    // Wait until the ball is in the catcher's mitt, so a late swing still counts as a swing.
    if (t < this.sweet + this.m.contact + LATE_S) return null;
    if (!this.swings.length) return { kind: 'take' };
    // The swing closest to the perfect moment says what to work on.
    const s = this.swings.reduce((a, b) => (Math.abs(b.t - this.sweet) < Math.abs(a.t - this.sweet) ? b : a));
    const off = s.t - this.sweet;
    const why = Math.abs(off) <= this.m.contact ? 'spot' : off < 0 ? 'early' : 'late';
    return { kind: 'miss', why, dir: s.dir };
  }
}

// Where a hit goes. contact = { off, dir, y } from the judge (off = seconds from the perfect moment,
// dir = which way the bat swept on screen, y = playfield height of the hit along the bat); ring =
// { y } and r = ring radius. Returns { kind: 'homer' | 'fly' | 'ground', when, angle, dist }:
//   when  'early' | 'late' | null (null = a home run, nothing to fix)
//   angle degrees from straight up the middle, + = screen right; fair territory is within ±45
//   dist  metres from home plate where it lands (homer, fly) or stops (ground)
// Timing steers it: on time goes up the middle, early is pulled the way the bat swung, late goes the
// other way, and the further off, the wider it goes (home runs over their own, narrower window). A bat over the ball beats it into the ground; a
// bat under it pops it up; between, a near-miss on timing flies and a far one rolls.
export function outcome(m, contact, ring, r, rnd = Math.random) {
  const off = contact.off ?? 0;
  const side = (lean) => clamp((contact.dir || 1) * lean, -44, 44);
  // Home runs fan out across the whole outfield within the home run window, so a pulled one can still
  // reach the pool or the scoreboard; outs spread from the middle out to the lines over the contact window.
  if (Math.abs(off) <= m.window) return { kind: 'homer', when: null, angle: side((-off / m.window) * 34 + (rnd() - 0.5) * 10), dist: 40 + rnd() * 16 };
  const angle = side(clamp(-off / m.contact, -1, 1) * 46 + (rnd() - 0.5) * 10);
  const when = off < 0 ? 'early' : 'late';
  const near = 1 - (Math.abs(off) - m.window) / Math.max(0.01, m.contact - m.window); // 1 just outside the window
  const dy = ((contact.y ?? ring.y) - ring.y) / Math.max(1, r); // + = bat below the middle of the ball
  const fly = dy > 0.3 ? true : dy < -0.3 ? false : near > 0.45 || rnd() < 0.25;
  if (fly) return { kind: 'fly', when, angle, dist: 15 + near * 13 + rnd() * 3 };
  return { kind: 'ground', when, angle, dist: 9 + near * 8 + rnd() * 3 };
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
