// Body signals that games read every frame: hands, lean, jump/squat, poses, pause gesture.
// Hands are in SCREEN px (through the play space). Everything else is body-relative.

import { LM, palm } from './skeleton.js';
import { approach } from './filters.js';
import { POSES, matchPose } from './poses.js';

const TRAIL_S = 0.22;
const HAND_TAU = 0.03; // display smoothing between 30 fps camera samples

// Jump/squat thresholds in body-scale units (≈ shoulder widths) of vertical travel.
const JUMP_UP = 0.3, JUMP_DOWN = 0.12;
const SQUAT_DOWN = -0.4, SQUAT_UP = -0.18;

// Pause X: each wrist this far (body units) above its elbow; brief tracking dropouts are forgiven.
const X_RISE = 0.15, X_DROPOUT_S = 0.25;

export class HandState {
  constructor(side) {
    this.side = side;
    this.x = 0; this.y = 0; // smoothed screen position (what to draw and hit-test)
    this.px = 0; this.py = 0; // position last frame: (px,py)→(x,y) is this frame's swept segment
    this.vx = 0; this.vy = 0; // screen px/s
    this.speed = 0; // screen heights per second (resolution independent)
    this.visible = false;
    this.trail = []; // [{x, y, t}]
    this._sample = null;
  }
}

export class Signals {
  constructor() {
    this.hands = { left: new HandState('left'), right: new HandState('right') };
    this.lean = 0; // -1 (toward screen left) … +1 (toward screen right)
    this.height = 0; // body-scale units above standing (+ jumping, − squatting)
    this.jumping = false;
    this.squatting = false;
    this.counts = { jump: 0, squat: 0 };
    this.poses = {}; // name -> { score, matched }
    this.bestPose = null;
    this.armsCrossed = 0; // seconds the forearms have been crossed in an X (pause gesture)
    this._xMiss = 0;
    this.events = []; // this frame's events: 'jump' | 'land' | 'squat' | 'stand'
    this.cal = null;
    this.baselineY = null;
  }

  calibrate({ useHips, refY }) {
    this.cal = { useHips };
    this.baselineY = refY;
    this.jumping = this.squatting = false;
    this.height = 0;
  }

  update(player, view, t, dt, newSample) {
    this.events = [];
    const lm = player?.present ? player.lm : null;
    this._updateHands(lm, view, t, dt, newSample);
    if (!lm) {
      this.armsCrossed = 0;
      return;
    }
    const m = player.metrics;
    const scale = view.scale || m.scale;
    this._updateLean(lm, m);
    if (this.baselineY !== null) this._updateHeight(m, scale, dt);
    if (newSample) {
      let best = null;
      for (const [name, pose] of Object.entries(POSES)) {
        const r = matchPose(lm, pose);
        this.poses[name] = r;
        if (r.matched && (!best || r.score > this.poses[best].score)) best = name;
      }
      this.bestPose = best;
    }
    // Reserved pause gesture: forearms crossed in an X in front of the body.
    // The wrists have swapped sides (each past the other, relative to the shoulders) while the
    // elbows have not, and both forearms point upwards, so the two forearms cross.
    // Folded arms (forearms flat) and arms hanging down don't count.
    if (this._crossed(lm, scale)) {
      this.armsCrossed += dt;
      this._xMiss = 0;
    } else if ((this._xMiss += dt) > X_DROPOUT_S) {
      this.armsCrossed = 0;
    }
  }

  _crossed(lm, scale) {
    const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder];
    const le = lm[LM.leftElbow], re = lm[LM.rightElbow];
    const lw = lm[LM.leftWrist], rw = lm[LM.rightWrist];
    if ([le, re, lw, rw].some((p) => p.v < 0.5)) return false;
    const dir = Math.sign(ls.x - rs.x); // which way "left" is in this frame
    const elbowsApart = (le.x - re.x) * dir > 0;
    const wristsSwapped = (lw.x - rw.x) * dir < -0.05 * scale;
    const up = (w, e) => w.y < e.y - X_RISE * scale;
    return elbowsApart && wristsSwapped && up(lw, le) && up(rw, re);
  }

  _updateHands(lm, view, t, dt, newSample) {
    for (const side of ['left', 'right']) {
      const h = this.hands[side];
      h.px = h.x; h.py = h.y;
      const p = lm ? palm(lm.map((q) => ({ x: q.x, y: q.y, visibility: q.v })), side) : null;
      const inFrame = p && p.visibility > 0.5 && p.x >= 0 && p.x <= view.vw && p.y >= 0 && p.y <= view.vh;
      if (!inFrame) {
        h.visible = false;
        h.speed = approach(h.speed, 0, dt, 0.1);
        h._sample = null;
      } else {
        const target = view.toScreen(p);
        if (!h.visible) {
          // Reappearing: snap, so there is no streak from the old position.
          h.x = h.px = target.x;
          h.y = h.py = target.y;
          h.trail = [];
        } else {
          h.x = approach(h.x, target.x, dt, HAND_TAU);
          h.y = approach(h.y, target.y, dt, HAND_TAU);
        }
        h.visible = true;
        if (newSample) {
          if (h._sample) {
            const sdt = Math.max(0.008, t - h._sample.t);
            const vx = (target.x - h._sample.x) / sdt, vy = (target.y - h._sample.y) / sdt;
            h.vx = approach(h.vx, vx, sdt, 0.04);
            h.vy = approach(h.vy, vy, sdt, 0.04);
          }
          h._sample = { x: target.x, y: target.y, t };
        }
        h.speed = Math.hypot(h.vx, h.vy) / view.H;
        h.trail.push({ x: h.x, y: h.y, t });
      }
      while (h.trail.length && t - h.trail[0].t > TRAIL_S) h.trail.shift();
    }
  }

  _updateLean(lm, m) {
    let raw;
    if (m.hipMid) {
      // Torso tilt from vertical; 25° counts as a full lean.
      const deg = (Math.atan2(m.shoulderMid.x - m.hipMid.x, m.hipMid.y - m.shoulderMid.y) * 180) / Math.PI;
      raw = deg / 25;
    } else {
      // Upper body only: head offset from the shoulders.
      raw = (lm[LM.nose].x - m.shoulderMid.x) / (m.shoulderWidth * 0.6);
    }
    this.lean = Math.max(-1, Math.min(1, raw));
  }

  _updateHeight(m, scale, dt) {
    const y = this.cal.useHips && m.hipMid ? m.hipMid.y : m.shoulderMid.y;
    this.height = (this.baselineY - y) / scale;
    // Standing height drifts slowly back to the player's current rest position.
    if (Math.abs(this.height) < 0.12) this.baselineY = approach(this.baselineY, y, dt, 3);

    if (!this.jumping && this.height > JUMP_UP) { this.jumping = true; this.counts.jump++; this.events.push('jump'); }
    else if (this.jumping && this.height < JUMP_DOWN) { this.jumping = false; this.events.push('land'); }
    if (!this.squatting && this.height < SQUAT_DOWN) { this.squatting = true; this.counts.squat++; this.events.push('squat'); }
    else if (this.squatting && this.height > SQUAT_UP) { this.squatting = false; this.events.push('stand'); }
  }
}

// Swept hit test: did the segment (x1,y1)→(x2,y2) pass within r of (cx,cy)? For fast swipes.
export function segmentHitsCircle(x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let u = len2 ? ((cx - x1) * dx + (cy - y1) * dy) / len2 : 0;
  u = Math.max(0, Math.min(1, u));
  const ex = x1 + u * dx - cx, ey = y1 + u * dy - cy;
  return ex * ex + ey * ey <= r * r;
}
