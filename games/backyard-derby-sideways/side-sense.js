// Backyard Derby Sideways: the batter stands side-on to the screen, like a real batter facing the
// pitcher, and swings out over the plate. This file reads the swing from the elbows and hands, and
// judges it against the pitch. Its only import is the 3D game's sense.js (no DOM), so
// tools/test-backyard-derby-sideways.mjs runs it in node.
//
// Seen from the screen (where the pitcher is), a sideways batter is in profile: the chest faces
// screen left or right, the plate is on that side. A swing then looks like this on screen:
//   load     hands back by the rear shoulder, lead elbow bent, the bat pointing up and back;
//   swing    the hands drive forward and down, the lead elbow straightens, and the bat (along the
//            forearms) rotates from up to pointing out over the plate, through the ring;
//   finish   the bat swings round towards the screen (it shortens on screen) and back up over the
//            shoulder, rotating the other way.
// SideBatter turns the pose into a bat plus a swing state. A swing starts when the bat rotates
// quickly toward the plate soon after a load, and only counts ("committed") once the bat has turned
// far enough, the lead elbow has opened up and the hands have travelled forward. Waving the hands
// up and down, wiggling the bat while getting ready and the follow-through never count.

import { MODES as BASE_MODES, SWINGS, LATE_S, planPitch, outcome, sweepHits, clamp } from '../backyard-derby-3d/sense.js';

export { SWINGS, planPitch, outcome, clamp };

// Pitch timing and ring sizes come from the 3D game; the swing reading adds its own knobs:
//   omega       rad/s the bat must turn toward the plate to start a swing
//   hands       body units per second the hands must move to start a swing (a push is slow)
//   loadS       a swing must start within this long of a load (Infinity: no load needed)
//   rot         radians the bat must turn during the swing to count
//   elbow       radians the lead elbow must open (or be nearly straight, `straight`) to count
//   fwd         body units the hands must travel toward the plate to count
export const MODES = {
  kid: { ...BASE_MODES.kid, omega: 2.2, hands: 1.6, loadS: Infinity, rot: 0.6, elbow: 0.2, straight: 2.4, fwd: 0.12 },
  normal: { ...BASE_MODES.normal, omega: 3.2, hands: 2.4, loadS: 1.5, rot: 0.85, elbow: 0.35, straight: 2.55, fwd: 0.25 },
};

export const SIDE = {
  bat: 1.6, // bat length in body units (≈ shoulder widths): a kid's foam bat
  gripGap: 0.6, // body units: wrists this close = both hands on the bat
  sideIn: 0.55, sideOut: 0.75, // shoulder span / torso: below = sideways, above again = facing the screen
  ringOut: 1.05, // body units from the shoulders to the ring, toward the plate
  endOmega: 1.0, endHold: 0.1, maxSwing: 0.9, follow: 0.35,
};

const L = { nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lHip: 23, rHip: 24, lHeel: 29, rHeel: 30, lToe: 31, rToe: 32 };
const ARMS = {
  left: { sh: L.lSh, el: L.lEl, wr: L.lWr },
  right: { sh: L.rSh, el: L.rEl, wr: L.rWr },
};
const ok = (p, v = 0.5) => !!p && p.v >= v;
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (dt, tau) => 1 - Math.exp(-dt / tau);

// Where the ring sits for a pitch height: out over the plate, on the side the chest faces.
// body = { x, shoulderY, hipY } and unitX = playfield units per body unit across.
export function sideRingSpot(height, body, facing, unitX) {
  const span = Math.max(60, body.hipY - body.shoulderY);
  const f = height === 'high' ? 0.05 : height === 'low' ? 0.62 : 0.34;
  return { x: clamp(body.x + facing * SIDE.ringOut * unitX, 160, 840), y: clamp(body.shoulderY + span * f, 200, 560) };
}

// Pose → bat and swing. Points are screen px (isotropic), 33 MediaPipe landmarks { x, y, v }.
export class SideBatter {
  constructor(m) {
    this.m = m;
    this.facing = 1; // +1 chest (and the plate) to screen right, -1 to screen left
    this.faceScore = 0; // running vote, -1 … 1
    this.faceSure = false;
    this.sideways = false;
    this.state = 'idle'; // 'idle' | 'swing' | 'follow'
    this.swing = null; // { id, t0, rot, elbow0, elbowMax, f0, fMax, committed }
    this.swings = 0;
    this.loadT = -Infinity;
    this.blade = { visible: false, hx: 0, hy: 0, tx: 0, ty: 0, phx: 0, phy: 0, ptx: 0, pty: 0, angle: 0, len: 0, tipSpeed: 0, twoHanded: false };
    this.joints = null; // { lead: {sh, el, wr}, back: {…}, grip } for drawing
    this.elbow = Math.PI; // lead elbow angle, radians (π = straight)
    this.forward = 0; // hands toward the plate from the shoulders, body units
    this.omega = 0; // bat turn rate toward the plate, rad/s
    this.handSpeed = 0; // grip speed, body units per second
    this._grip = null;
    this._unit = 0;
    this._foreMax = 0;
    this._angle = null; // smoothed, for drawing
    this._raw = null; // last reliable raw angle, for the turn rate
    this._rawT = 0;
    this._lost = 0;
    this._slow = 0;
    this._followUntil = 0;
  }

  get lead() { return this.facing > 0 ? 'left' : 'right'; }
  get back() { return this.facing > 0 ? 'right' : 'left'; }
  // Which way a pulled ball goes on screen (outcome()'s dir): toward the batter's back.
  get pull() { return -this.facing; }

  // P: landmarks in screen px; unit: screen px per body unit (from the engine's body scale);
  // H: screen height, for speeds in screen heights per second.
  update(P, t, dt, unit, H) {
    const b = this.blade;
    b.phx = b.hx; b.phy = b.hy; b.ptx = b.tx; b.pty = b.ty;
    if (!P || !(dt > 0)) return this._lose(dt);
    // Turned sideways the body scale can shrink to the shoulder span: hold on to the biggest lately.
    this._unit = Math.max(unit || 0, this._unit * Math.exp(-dt / 20));
    const u = this._unit || unit;
    if (!u) return this._lose(dt);

    // The body: shoulders (either will do), hips if seen.
    const shs = [P[L.lSh], P[L.rSh]].filter((p) => ok(p));
    if (!shs.length) return this._lose(dt);
    const shMid = shs.length === 2 ? mid(shs[0], shs[1]) : { x: shs[0].x, y: shs[0].y };
    const hipMid = ok(P[L.lHip]) && ok(P[L.rHip]) ? mid(P[L.lHip], P[L.rHip]) : null;
    const torso = hipMid ? dist(shMid, hipMid) : null;

    // Sideways? Shoulder span across the screen against the torso (or the body scale).
    if (shs.length === 2) {
      const ratio = Math.abs(P[L.lSh].x - P[L.rSh].x) / (torso ? torso * 0.8 : u);
      if (this.sideways ? ratio > SIDE.sideOut : ratio < SIDE.sideIn) this.sideways = !this.sideways;
    } else this.sideways = true; // one shoulder hidden behind the other

    // The arms, and the grip.
    const arm = (side) => {
      const a = ARMS[side], sh = P[a.sh], el = P[a.el], wr = P[a.wr];
      return { sh, el, wr, ok: ok(sh, 0.3) && ok(el, 0.4) && ok(wr, 0.4) };
    };
    let lead = arm(this.lead), back = arm(this.back);
    const together = ok(lead.wr, 0.4) && ok(back.wr, 0.4) && dist(lead.wr, back.wr) < SIDE.gripGap * u;
    const grip = together ? mid(lead.wr, back.wr) : ok(lead.wr, 0.4) ? lead.wr : ok(back.wr, 0.4) ? back.wr : null;

    // Which way the chest faces (only between swings): toes ahead of heels, nose ahead of the ears,
    // and hands held back by the rear shoulder.
    if (this.state === 'idle') {
      let vote = 0, w = 0;
      for (const [heel, toe] of [[L.lHeel, L.lToe], [L.rHeel, L.rToe]]) {
        if (ok(P[heel]) && ok(P[toe])) { vote += 2 * clamp((P[toe].x - P[heel].x) / (0.3 * u), -1, 1); w += 2; }
      }
      const ears = [P[L.lEar], P[L.rEar]].filter((p) => ok(p));
      if (ok(P[L.nose]) && ears.length) {
        const ex = ears.reduce((s, p) => s + p.x, 0) / ears.length;
        vote += clamp((P[L.nose].x - ex) / (0.15 * u), -1, 1); w += 1;
      }
      if (grip && this.sideways && (!hipMid || grip.y < hipMid.y)) { vote += 0.5 * clamp(-(grip.x - shMid.x) / (0.4 * u), -1, 1); w += 0.5; }
      if (w) {
        this.faceScore += (vote / w - this.faceScore) * ease(dt, 0.8);
        const want = this.faceScore > 0.2 ? 1 : this.faceScore < -0.2 ? -1 : 0;
        if (want) { this.faceSure = true; if (want !== this.facing) { this.facing = want; lead = arm(this.lead); back = arm(this.back); } }
      }
    }

    // The bat runs along the forearms from the grip; the lead forearm, or both when holding together.
    const fore = lead.ok ? lead : back.ok ? back : null;
    if (!grip || !fore) return this._lose(dt);
    this._lost = 0;
    let dx = fore.wr.x - fore.el.x, dy = fore.wr.y - fore.el.y;
    let foreLen = Math.hypot(dx, dy);
    const other = fore === lead ? back : lead;
    b.twoHanded = false;
    if (together && other.ok) {
      const ox = other.wr.x - other.el.x, oy = other.wr.y - other.el.y;
      const n1 = Math.hypot(dx, dy) || 1, n2 = Math.hypot(ox, oy) || 1;
      if ((dx * ox + dy * oy) / (n1 * n2) > 0) {
        dx = dx / n1 + ox / n2; dy = dy / n1 + oy / n2;
        foreLen = Math.max(foreLen, n2);
        b.twoHanded = true;
      }
    }
    // Pointing at or away from the screen the forearm looks short, and so does the bat.
    this._foreMax = Math.max(foreLen / u, this._foreMax * Math.exp(-dt / 6), 0.5);
    const reach = clamp(foreLen / u / this._foreMax, 0.3, 1);
    const raw = Math.atan2(dy, dx);

    // Turn rate toward the plate. Screen y grows down: with the plate on the right (facing +1), up
    // (−π/2) to forward (0) is an increasing angle; on the left, a decreasing one. A forearm pointing
    // at the screen is short and its angle jumps about, so those frames are skipped and the turn is
    // measured across the gap.
    if (reach >= 0.45) {
      const turn = this._raw === null ? 0 : (wrapPi(raw - this._raw) / Math.max(dt, t - this._rawT)) * this.facing;
      this._raw = raw; this._rawT = t;
      this.omega += (turn - this.omega) * ease(dt, 0.04);
    } else this.omega *= Math.exp(-dt / 0.15);

    // Lead elbow: π straight, smaller bent. Hands forward of the shoulders, toward the plate.
    const ea = lead.ok ? lead : fore;
    const v1x = ea.sh.x - ea.el.x, v1y = ea.sh.y - ea.el.y, v2x = ea.wr.x - ea.el.x, v2y = ea.wr.y - ea.el.y;
    const n = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
    if (n > 0) this.elbow = Math.acos(clamp((v1x * v2x + v1y * v2y) / n, -1, 1));
    this.forward = (this.facing * (grip.x - shMid.x)) / u;
    const hs = this._grip ? dist(grip, this._grip) / dt / u : 0;
    this._grip = { x: grip.x, y: grip.y };
    this.handSpeed += (hs - this.handSpeed) * ease(dt, 0.05);

    // The blade on screen (smoothed angle, like engine/sword.js).
    if (this._angle === null || !b.visible) this._angle = raw;
    else this._angle = wrapPi(this._angle + wrapPi(raw - this._angle) * ease(dt, 0.035));
    const len = SIDE.bat * u * reach;
    const was = b.visible;
    b.hx = grip.x; b.hy = grip.y;
    b.tx = grip.x + Math.cos(this._angle) * len; b.ty = grip.y + Math.sin(this._angle) * len;
    b.angle = this._angle; b.len = len; b.visible = true;
    if (!was) { b.phx = b.hx; b.phy = b.hy; b.ptx = b.tx; b.pty = b.ty; }
    const sp = Math.hypot(b.tx - b.ptx, b.ty - b.pty) / dt / H;
    b.tipSpeed += (sp - b.tipSpeed) * ease(dt, 0.05);
    this.joints = { lead, back, grip };

    this._step(t, dt, hipMid, shMid, u);
    return b;
  }

  _step(t, dt, hipMid, shMid, u) {
    const m = this.m;
    const loaded = this.forward < 0.2 && this.elbow < 2.6 && this.blade.hy < (hipMid ? hipMid.y : shMid.y + 1.2 * u);
    if (this.state === 'idle') {
      if (loaded) this.loadT = t;
      const fresh = t - this.loadT <= m.loadS || (m.loadS === Infinity && this.forward < 0.6);
      if (this.sideways && fresh && this.omega >= m.omega && this.handSpeed >= m.hands && this.blade.tipSpeed >= m.minSpeed) {
        this.state = 'swing'; this._slow = 0;
        this.swing = { id: ++this.swings, t0: t, rot: 0, elbow0: this.elbow, elbowMax: this.elbow, f0: this.forward, fMax: this.forward, committed: false, dir: this.pull };
      }
      return;
    }
    if (this.state === 'swing') {
      const s = this.swing;
      s.rot += Math.max(0, this.omega) * dt;
      s.elbowMax = Math.max(s.elbowMax, this.elbow);
      s.fMax = Math.max(s.fMax, this.forward);
      if (!s.committed && s.rot >= m.rot && (s.elbowMax - s.elbow0 >= m.elbow || s.elbowMax >= m.straight) && s.fMax - s.f0 >= m.fwd) s.committed = true;
      this._slow = this.omega < SIDE.endOmega ? this._slow + dt : 0;
      if (this._slow > SIDE.endHold || t - s.t0 > SIDE.maxSwing) this._finish(t);
      return;
    }
    // Follow-through: rest a moment, and wait for the bat to stop turning, before the next swing.
    if (t >= this._followUntil && Math.abs(this.omega) < SIDE.endOmega * 2) this.state = 'idle';
  }

  _finish(t) { this.state = 'follow'; this._followUntil = t + SIDE.follow; }

  _lose(dt) {
    const b = this.blade;
    if ((this._lost += dt || 0) > 0.3) { b.visible = false; this._angle = null; this._raw = null; this._grip = null; }
    b.tipSpeed *= 0.8;
    this.omega *= 0.8;
    if (this.state === 'swing') this._finish(0);
    return b;
  }

  // Is the bat swinging toward the plate right now?
  get active() { return this.state === 'swing'; }

  // Point u along the blade (0 grip, 1 tip), for engine/sword.js's drawSword.
  point(u, prev = false) {
    const b = this.blade;
    return prev ? { x: b.phx + (b.ptx - b.phx) * u, y: b.phy + (b.pty - b.phy) * u } : { x: b.hx + (b.tx - b.hx) * u, y: b.hy + (b.ty - b.hy) * u };
  }
}

// Judges one pitch, like the 3D game's SwingJudge, but a bat only hits while SideBatter says it's
// swinging, and a swing only counts (as a hit or a miss) once it's committed. blade (playfield
// units) carries swing = the batter's live swing object, or null, and active = swinging now.
const SWEET = 0.7;
const COMMIT_WAIT = 0.2; // s after the bat passes the ball for the elbow and hands to finish the swing
export class SideJudge {
  constructor(m) { this.m = m; }

  start(t, flight, ring) {
    this.release = t;
    this.arrive = t + flight;
    this.ring = ring;
    this.contact = null;
    this.swings = []; // committed swings: { t, dir, near, sw }
    this._bursts = new Map(); // swing id → its record
    this._best = null;
  }

  get sweet() { return this.arrive + this.m.lag; }

  frame(t, blade, dt) {
    if (this.contact) return null;
    const sw = blade?.swing;
    const active = !!(blade?.visible && blade.active && sw && dt > 0);
    let inRing = false;
    if (active) {
      let s = this._bursts.get(sw.id);
      if (!s) { s = { t, dir: sw.dir, near: false, sw }; this._bursts.set(sw.id, s); }
      const near = sweepHits(blade, this.ring.x, this.ring.y, this.m.ring + this.m.assist);
      s.near ||= near >= 0;
      if (Math.abs(t - this.sweet) < Math.abs(s.t - this.sweet)) s.t = t;
      inRing = near >= 0;
      if (inRing) {
        const { x: cx, y: cy } = this.ring;
        const x0 = blade.phx + (blade.ptx - blade.phx) * SWEET, y0 = blade.phy + (blade.pty - blade.phy) * SWEET;
        const x1 = blade.hx + (blade.tx - blade.hx) * SWEET, y1 = blade.hy + (blade.ty - blade.hy) * SWEET;
        const dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy;
        const u = len2 ? clamp(((cx - x0) * dx + (cy - y0) * dy) / len2, 0, 1) : 1;
        const x = x0 + dx * u, y = y0 + dy * u, d = Math.hypot(x - cx, y - cy), tc = t - dt + u * dt;
        if (!this._best || this._best.s !== s || d < this._best.d) this._best = { t: tc, off: tc - this.sweet, x, y, d, s };
      }
    }
    // Every committed swing counts, whether or not it touched the ring.
    for (const s of this._bursts.values()) if (s.sw.committed && !s.counted) { s.counted = true; this.swings.push(s); }
    return this._decide(t, inRing);
  }

  _decide(t, inRing) {
    const c = this._best;
    if (!c || (inRing && t <= this.sweet + this.m.contact)) return null;
    if (!c.s.sw.committed) {
      if (t - c.t < COMMIT_WAIT) return null; // the swing may still finish
      this._best = null; return null; // not a real swing: a wiggle through the ring
    }
    this._best = null;
    if (Math.abs(c.off) > this.m.contact) return null;
    this.contact = { t: c.t, dir: c.s.dir, off: c.off, x: c.x, y: c.y };
    return this.contact;
  }

  result(t) {
    if (this.contact) return { kind: 'hit', dir: this.contact.dir, off: this.contact.off };
    if (this._best || t < this.sweet + this.m.contact + LATE_S) return null;
    if (!this.swings.length) return { kind: 'take' };
    const s = this.swings.reduce((a, b) => (Math.abs(b.t - this.sweet) < Math.abs(a.t - this.sweet) ? b : a));
    const off = s.t - this.sweet;
    const why = Math.abs(off) <= this.m.contact ? 'spot' : off < 0 ? 'early' : 'late';
    return { kind: 'miss', why, dir: s.dir };
  }
}
