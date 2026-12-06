// Virtual sword: a blade that sticks out of the hand along the forearm (elbow → wrist), so a foam
// noodle (or an empty hand) swings a sword or bat with no prop tracking at all.
//
// It ignores the wrist: a real noodle bent at the wrist points somewhere else, so the on-screen
// blade follows the forearm, not the noodle. Good enough for big swings.
//
// Usage (inside a game):
//   this.sword = new VirtualSword();             // once
//   this.sword.update(input, { hand: 'right' }); // every frame; hand: 'left' | 'right'
//   const b = this.sword.blade;                  // { visible, hx, hy, tx, ty, phx, phy, ptx, pty, len, reach, tipSpeed, twoHanded }
//   this.sword.hits(cx, cy, r)                   // did the blade sweep through this circle this frame?
//
// Two-handed (bat) grip: when the other wrist is close to the sword hand, the blade starts between
// the hands and points along both forearms together, which is steadier.
// Pointing at the camera: the forearm looks shorter on screen, so the blade shortens too (`reach`
// 1 = side-on, small = pointing at or away from the camera).

import { LM } from './skeleton.js';
import { approach } from './filters.js';

const SIDES = {
  left: { el: LM.leftElbow, wr: LM.leftWrist },
  right: { el: LM.rightElbow, wr: LM.rightWrist },
};
const OTHER = { left: 'right', right: 'left' };
const LENGTH = 2.4; // blade length in body units (≈ shoulder widths): a pool noodle cut to ~1 m
const MIN_REACH = 0.3; // shortest the blade gets when pointing at the camera
const FOREARM_TAU = 6; // s: how slowly the longest-seen forearm length forgets
const BAT_GAP = 0.55; // body units: wrists this close = both hands on one handle
const ANGLE_TAU = 0.035; // display smoothing for the blade angle
const LOST_S = 0.3; // keep the last blade this long through tracking dropouts
const SAMPLES = 8; // points along the blade for swept hit tests

const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class VirtualSword {
  constructor() {
    this.blade = {
      visible: false, twoHanded: false,
      hx: 0, hy: 0, tx: 0, ty: 0, // hilt and tip now (screen px)
      phx: 0, phy: 0, ptx: 0, pty: 0, // last frame
      angle: 0, len: 0, reach: 1,
      tipSpeed: 0, // screen heights per second
    };
    this._angle = null;
    this._reach = 1;
    this._forearmMax = 0; // longest forearm seen (body units), decays slowly
    this._lost = 0;
    this._hand = null;
  }

  // opts: { hand: 'left' | 'right', length (body units), twoHanded: allow the bat grip (default true) }
  update(input, { hand = 'right', length = LENGTH, twoHanded = true } = {}) {
    const b = this.blade;
    const { dt, player, view, hands, H } = input;
    b.phx = b.hx; b.phy = b.hy; b.ptx = b.tx; b.pty = b.ty;
    if (hand !== this._hand) { this._hand = hand; this._angle = null; b.visible = false; }

    const lm = player?.present ? player.lm : null;
    const scale = view.scale || player?.metrics?.scale;
    const arm = lm && scale ? this._arm(lm, hand) : null;
    const h = hands[hand];
    if (!arm || !h.visible) {
      if ((this._lost += dt) > LOST_S) { b.visible = false; this._angle = null; }
      b.tipSpeed = approach(b.tipSpeed, 0, dt, 0.1);
      return b;
    }
    this._lost = 0;

    // Forearm direction in frame px; the bat grip averages both forearms.
    let dx = arm.wr.x - arm.el.x, dy = arm.wr.y - arm.el.y;
    let fore = Math.hypot(dx, dy) / scale;
    let hx = h.x, hy = h.y;
    const other = this._arm(lm, OTHER[hand]);
    const oh = hands[OTHER[hand]];
    b.twoHanded = false;
    if (twoHanded && other && oh.visible && Math.hypot(other.wr.x - arm.wr.x, other.wr.y - arm.wr.y) / scale < BAT_GAP) {
      const ox = other.wr.x - other.el.x, oy = other.wr.y - other.el.y;
      const n1 = Math.hypot(dx, dy) || 1, n2 = Math.hypot(ox, oy) || 1;
      if ((dx * ox + dy * oy) / (n1 * n2) > 0) { // both forearms roughly the same way
        dx = dx / n1 + ox / n2; dy = dy / n1 + oy / n2;
        fore = Math.max(fore, Math.hypot(ox, oy) / scale);
        hx = (h.x + oh.x) / 2; hy = (h.y + oh.y) / 2;
        b.twoHanded = true;
      }
    }

    // Foreshortening: compare with the longest forearm seen lately.
    this._forearmMax = Math.max(fore, this._forearmMax * Math.exp(-dt / FOREARM_TAU), 0.5);
    const reach = Math.max(MIN_REACH, Math.min(1, fore / this._forearmMax));
    this._reach = approach(this._reach, reach, dt, 0.05);

    // Smooth the angle the short way round, so the blade never spins through 360°.
    const target = Math.atan2(dy, dx);
    if (this._angle === null || !b.visible) this._angle = target;
    else this._angle += wrapPi(target - this._angle) * (1 - Math.exp(-dt / ANGLE_TAU));
    this._angle = wrapPi(this._angle);

    const pxPerUnit = (scale / view.box.h) * H; // body unit → screen px
    const len = length * pxPerUnit * this._reach;
    const wasVisible = b.visible;
    b.hx = hx; b.hy = hy;
    b.tx = hx + Math.cos(this._angle) * len;
    b.ty = hy + Math.sin(this._angle) * len;
    b.angle = this._angle; b.len = len; b.reach = this._reach;
    if (!wasVisible) { b.phx = b.hx; b.phy = b.hy; b.ptx = b.tx; b.pty = b.ty; }
    b.visible = true;
    const sp = dt > 0 ? Math.hypot(b.tx - b.ptx, b.ty - b.pty) / dt / H : 0;
    b.tipSpeed = approach(b.tipSpeed, sp, dt, 0.05);
    return b;
  }

  _arm(lm, side) {
    const s = SIDES[side];
    const el = lm[s.el], wr = lm[s.wr];
    if (!el || !wr || el.v < 0.4 || wr.v < 0.4) return null;
    return { el, wr };
  }

  // Point u along the blade (0 = hilt, 1 = tip), now and last frame.
  point(u, prev = false) {
    const b = this.blade;
    return prev
      ? { x: b.phx + (b.ptx - b.phx) * u, y: b.phy + (b.pty - b.phy) * u }
      : { x: b.hx + (b.tx - b.hx) * u, y: b.hy + (b.ty - b.hy) * u };
  }

  // Did the blade touch or sweep through the circle this frame? Returns how far along the blade
  // (0 hilt … 1 tip) it hit, or -1. `from` skips the part nearest the hand (the handle).
  hits(cx, cy, r, { from = 0.15 } = {}) {
    if (!this.blade.visible) return -1;
    for (let i = SAMPLES; i >= 0; i--) { // tip first: the tip moves fastest
      const u = from + ((1 - from) * i) / SAMPLES;
      const a = this.point(u, true), c = this.point(u);
      if (segDist2(a.x, a.y, c.x, c.y, cx, cy) <= r * r) return u;
    }
    const h = this.point(from), t = this.point(1);
    return segDist2(h.x, h.y, t.x, t.y, cx, cy) <= r * r ? 1 : -1;
  }

  // Speed (screen heights/s) of the blade point u this frame, for "was that a real swing?".
  speedAt(u, dt, H) {
    if (!dt) return 0;
    const a = this.point(u, true), c = this.point(u);
    return Math.hypot(c.x - a.x, c.y - a.y) / dt / H;
  }
}

function segDist2(x1, y1, x2, y2, cx, cy) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let u = len2 ? ((cx - x1) * dx + (cy - y1) * dy) / len2 : 0;
  u = Math.max(0, Math.min(1, u));
  const ex = x1 + u * dx - cx, ey = y1 + u * dy - cy;
  return ex * ex + ey * ey;
}

// Draw a foam-noodle blade with a motion smear. color: CSS colour of the noodle.
export function drawSword(ctx, sword, { color = '#4ade80', H = 720 } = {}) {
  const b = sword.blade;
  if (!b.visible) return;
  const w = Math.max(10, H * 0.032) * (b.twoHanded ? 1.15 : 1);
  // Smear between last frame's blade and this one, stronger on a fast swing.
  const smear = Math.min(0.5, b.tipSpeed * 0.12);
  if (smear > 0.04) {
    ctx.save();
    ctx.globalAlpha = smear;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(b.phx, b.phy); ctx.lineTo(b.ptx, b.pty); ctx.lineTo(b.tx, b.ty); ctx.lineTo(b.hx, b.hy);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = w * 0.8;
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(b.hx, b.hy);
  ctx.lineTo(b.tx, b.ty);
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Highlight stripe and grip.
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = w * 0.25;
  const nx = -Math.sin(b.angle) * w * 0.18, ny = Math.cos(b.angle) * w * 0.18;
  const g = sword.point(0.22);
  ctx.beginPath();
  ctx.moveTo(g.x - nx, g.y - ny);
  ctx.lineTo(b.tx - nx - Math.cos(b.angle) * w * 0.4, b.ty - ny - Math.sin(b.angle) * w * 0.4);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(20,20,30,0.75)';
  ctx.lineWidth = w * 1.05;
  ctx.beginPath();
  ctx.moveTo(b.hx, b.hy);
  ctx.lineTo(g.x, g.y);
  ctx.stroke();
  ctx.restore();
}
