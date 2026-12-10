// Jungle Run: everything drawn on screen (jungle, path, obstacles, frog, arms, HUD).

import { settings } from '../../engine/settings.js';
import { CONNECTIONS, LM } from '../../engine/skeleton.js';
import { clamp, hash, LANE, FROG_X, PATH, WALL, ROOF, DRAW, NEAR, HAZE, SLOT, fogged } from './world.js';

// The banana: a picture baked from mini-games' Kenney banana model (assets/README.md). The flat
// drawn banana stands in until it has loaded (and in node tests, where there's no Image).
export const BANANA_URL = new URL('./assets/banana.png', import.meta.url).href;
let bananaImg = null;
function bananaSprite() {
  if (typeof Image === 'undefined') return null;
  if (!bananaImg) { bananaImg = new Image(); bananaImg.src = BANANA_URL; }
  return bananaImg.complete && bananaImg.naturalWidth ? bananaImg : null;
}
bananaSprite();

// Body points shown in the corner camera picture; the ones that make you run (knees, ankles and
// wrists: sense.js) in yellow.
const SELF_DOTS = new Set([LM.nose, LM.leftShoulder, LM.rightShoulder, LM.leftElbow, LM.rightElbow, LM.leftWrist,
  LM.rightWrist, LM.leftHip, LM.rightHip, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle]);
const RUN_DOTS = new Set([LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle, LM.leftWrist, LM.rightWrist]);

// Drawing methods of the game object (mixed into it in jungle-run.js, so `this` is the game).
export const drawing = {
  // A gradient along one screen axis for a plane whose screen coordinate is v + K / depth, hazed with depth.
  _fogGrad(v, K, edge, horiz, base) {
    const c = this.ctx;
    let d0 = K / (edge - v);
    if (!(d0 > NEAR)) d0 = NEAR;
    const a = v + K / d0, b = v + K / DRAW;
    const g = horiz ? c.createLinearGradient(a, 0, b, 0) : c.createLinearGradient(0, a, 0, b);
    if (Math.abs(b - a) < 1) { g.addColorStop(0, fogged(base, DRAW)); return g; }
    for (let k = 0; k <= 8; k++) {
      const d = d0 * (DRAW / d0) ** (k / 8);
      g.addColorStop(clamp((K / d - K / d0) / (K / DRAW - K / d0), 0, 1), fogged(base, d));
    }
    return g;
  },

  // Fill a polygon of world points, clipping each edge against the near plane.
  _poly(pts, fill) {
    const C = this.cam, zn = C.z + NEAR, out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ain = a[2] >= zn, bin = b[2] >= zn;
      if (ain) out.push(a);
      if (ain !== bin) {
        const t = (zn - a[2]) / (b[2] - a[2]);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, zn]);
      }
    }
    if (out.length < 3) return;
    const c = this.ctx;
    c.fillStyle = fill;
    c.beginPath();
    for (const q of out) { const p = this._proj(q[0], q[1], Math.max(q[2], zn + 0.001)); c.lineTo(p.x, p.y); }
    c.fill();
  },

  _groundQuad(x0, x1, z0, z1, fill) { this._poly([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], fill); },

  // Flat ellipse lying on the ground (puddles, sun spots, pebbles).
  _groundEllipse(cx, cz, rx, rz, fill, n = 20) {
    const pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([cx + Math.cos(a) * rx, 0, cz + Math.sin(a) * rz]); }
    this._poly(pts, fill);
  },

  render(ctx, input) {
    if (!this.R) return;
    const { W, H } = input;
    this._layout(W, H);
    this._camera(W, H);
    this.ctx = ctx;
    this.fd = 0;
    const C = this.cam;
    ctx.save();
    if (C.roll) { ctx.translate(W / 2, H / 2); ctx.rotate(C.roll); ctx.scale(1.08, 1.08); ctx.translate(-W / 2, -H / 2); }
    this._drawPlanes();
    this._drawGround();
    this._drawThings();
    ctx.restore();
    this._drawScreenFx();
    if (this.phase === 'results') this._drawMonkey(W, H);
    else this._drawArms();
    ctx.save();
    ctx.scale(this.SC, this.SC);
    this._drawHelp();
    this._drawRunHint();
    for (const c of this.confetti) {
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
      if (c.leaf) this._leaf(-c.s, 0, c.s * 2, 0, '#5cbf4a'); else { ctx.fillStyle = c.col; ctx.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); }
      ctx.restore();
    }
    this._drawHUD();
    ctx.restore();
    this._drawSelfView(ctx, input);
    if (settings.debug) this._drawStepMeter(ctx, input);
  },

  // Debug view: the last 6 s of the step signals, in units of the step threshold (the dashed
  // lines), so a step has to cross a line, then the other one. Green: legs, blue: arms; a tick
  // at the top for each step counted. Sits above the small camera picture, bottom right.
  _drawStepMeter(ctx, input) {
    const log = this.stepLog;
    if (!log?.length) return;
    const { W, H } = input;
    const k = this.kid ? 'kid' : 'big';
    const legT = this.runner.legs.T[k], armT = this.runner.arms.T[k];
    const w = Math.max(320, W * 0.22), h = 150, x = W - w - 16, y = H - H * 0.22 - 16 - h - 10;
    const t1 = log[log.length - 1].t, RANGE = 3;
    const px = (t) => x + w - ((t1 - t) / 6) * w;
    const py = (v) => y + h / 2 - (Math.max(-RANGE, Math.min(RANGE, v)) / RANGE) * (h / 2 - 8);
    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 24, 0.78)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.setLineDash([5, 5]);
    for (const v of [1, -1]) { ctx.beginPath(); ctx.moveTo(x, py(v)); ctx.lineTo(x + w, py(v)); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.beginPath(); ctx.moveTo(x, py(0)); ctx.lineTo(x + w, py(0)); ctx.stroke();
    const trace = (key, T, col) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      let pen = false;
      for (const e of log) {
        if (e[key] === null || e[key] === undefined) { pen = false; continue; }
        const X = px(e.t), Y = py(e[key] / T);
        if (pen) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
        pen = true;
      }
      ctx.stroke();
    };
    trace('arms', armT, '#5ab8ff');
    trace('legs', legT, '#7dff6a');
    ctx.fillStyle = '#ffd84a';
    for (const e of log) if (e.step) ctx.fillRect(px(e.t) - 1.5, y + 2, 3, 12);
    // Knees not seen: a red strip along the bottom.
    ctx.fillStyle = 'rgba(255, 80, 80, 0.8)';
    for (let i = 1; i < log.length; i++) if (!log[i].src) ctx.fillRect(px(log[i - 1].t), y + h - 5, px(log[i].t) - px(log[i - 1].t) + 0.5, 5);
    ctx.font = '12px ui-monospace, Menlo, monospace';
    ctx.fillStyle = '#5ab8ff';
    ctx.fillText('arms', x + 42, y + 28);
    ctx.fillStyle = '#7dff6a';
    ctx.fillText('legs', x + 6, y + 28);
    ctx.restore();
  },

  // Small mirrored camera picture, bottom right, so players can see themselves jump, with the
  // body points the camera is reading on top. With the camera picture set to Silhouette (no
  // camera pixels) and in the simulator: just the points, on a dark backdrop. Hidden: nothing.
  _drawSelfView(ctx, input) {
    const video = this.engine.video;
    if (settings.feed === 'off' || !input.view?.box) return;
    const dark = settings.feed === 'silhouette' || !!this.engine.sim;
    if (!dark && (!video || video.readyState < 2)) return;
    const { W, H } = input;
    const k = 0.22, w = W * k, h = H * k, x = W - w - 16, y = H - h - 16;
    // Whole body when calibrated with the hips in view (Far), so players see their feet too.
    const box = this.engine.cal?.useHips ? input.view.bodyBox() : input.view.box;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 16);
    ctx.clip();
    ctx.translate(x, y);
    ctx.scale(k, k);
    if (dark) { ctx.fillStyle = '#1b2a22'; ctx.fillRect(0, 0, W, H); }
    else input.view.drawFeed(ctx, video, box);
    this._drawSelfPoints(ctx, input.player, box, W, H);
    ctx.restore();
    ctx.strokeStyle = this.P.ground ? 'rgba(255,255,255,0.85)' : '#ffd23f';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 16);
    ctx.stroke();
  },

  // The tracked points in the corner picture (W x H units, cropped to box): thin lines between
  // them, white dots, and the ones that make you run in yellow.
  _drawSelfPoints(ctx, p, box, W, H) {
    if (!p?.present || !p.lm) return;
    const pts = p.lm.map((q) => ({ x: ((q.x - box.x) / box.w) * W, y: ((q.y - box.y) / box.h) * H, v: q.v }));
    const seen = (i) => pts[i] && pts[i].v >= 0.5;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = H / 90;
    ctx.beginPath();
    for (const [a, b] of CONNECTIONS) {
      if (!SELF_DOTS.has(a) || !SELF_DOTS.has(b) || !seen(a) || !seen(b)) continue;
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
    }
    ctx.stroke();
    const r = H / 34;
    ctx.lineWidth = H / 200;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    for (const i of SELF_DOTS) {
      if (!seen(i)) continue;
      ctx.fillStyle = RUN_DOTS.has(i) ? '#ffd23f' : '#ffffff';
      ctx.beginPath();
      ctx.arc(pts[i].x, pts[i].y, RUN_DOTS.has(i) ? r * 1.25 : r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  },

  // Drawing helpers: colours are hazed by this.fd, the depth of what is being drawn (0 = no haze).
  _col(col) { return this.fd ? fogged(col, this.fd) : col; },

  _circle(x, y, r, col) { const c = this.ctx; c.fillStyle = this._col(col); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); },

  _ellipse(x, y, rx, ry, col, rot = 0) { const c = this.ctx; c.fillStyle = this._col(col); c.beginPath(); c.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot, 0, Math.PI * 2); c.fill(); },

  _rrect(x, y, w, h, r, col) { const c = this.ctx; c.fillStyle = this._col(col); c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); },

  _leaf(x, y, len, ang, col) {
    const c = this.ctx;
    c.save(); c.translate(x, y); c.rotate(ang);
    c.fillStyle = this._col(col); c.beginPath(); c.moveTo(0, 0);
    c.quadraticCurveTo(len * 0.5, -len * 0.28, len, 0); c.quadraticCurveTo(len * 0.5, len * 0.28, 0, 0); c.fill();
    c.restore();
  },

  _star(x, y, r, col) {
    const c = this.ctx;
    c.fillStyle = col; c.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.fill();
  },

  // Sky glow, canopy roof and the two jungle walls, all fading into haze down the path.
  _drawPlanes() {
    const c = this.ctx, C = this.cam, { W, H } = C;
    c.fillStyle = `rgb(${HAZE.join(',')})`;
    c.fillRect(-W, -H, W * 3, H * 3);
    // Canopy roof, with patches of sky showing through.
    c.fillStyle = this._fogGrad(C.hy, -(ROOF - C.y) * C.f, -H * 0.1, false, '#1f4f25');
    c.fillRect(-W, -H, W * 3, C.hy + H);
    const i0 = Math.floor((C.z + NEAR) / SLOT), i1 = Math.floor((C.z + DRAW) / SLOT);
    for (let i = i1; i >= i0; i--) {
      if (hash(i, 61) < 0.45) continue;
      const z = i * SLOT + hash(i, 62) * SLOT, x = (hash(i, 63) - 0.5) * WALL * 1.4, r = 60 + hash(i, 64) * 90;
      const pts = [];
      for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; pts.push([x + Math.cos(a) * r * 1.3, ROOF, z + Math.sin(a) * r]); }
      this._poly(pts, fogged('#e9f6c6', z - C.z));
    }
    // Ground below the horizon.
    c.fillStyle = this._fogGrad(C.hy, C.y * C.f, H * 1.1, false, '#3f8a35');
    c.fillRect(-W, C.hy, W * 3, H * 2);
    // Walls.
    for (const side of [-1, 1]) {
      const K = (side * WALL - C.x) * C.f;
      c.fillStyle = this._fogGrad(C.vx, K, side < 0 ? -W * 0.1 : W * 1.1, true, '#2c6630');
      this._poly([[side * WALL, 0, C.z], [side * WALL, 0, C.z + DRAW], [side * WALL, ROOF, C.z + DRAW], [side * WALL, ROOF, C.z]], c.fillStyle);
    }
    // Light at the end of the path.
    const far = this._proj(0, ROOF * 0.45, C.z + DRAW);
    const g = c.createRadialGradient(far.x, far.y, 0, far.x, far.y, H * 0.45);
    g.addColorStop(0, 'rgba(255,252,215,0.85)');
    g.addColorStop(0.35, 'rgba(240,248,200,0.35)');
    g.addColorStop(1, 'rgba(240,248,200,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  },

  _drawGround() {
    const C = this.cam, R = this.R, zFar = C.z + DRAW;
    const c = this.ctx;
    // Dirt path.
    c.save();
    const pathFill = this._fogGrad(C.hy, C.y * C.f, C.H * 1.1, false, '#c9965a');
    this._groundQuad(-PATH, PATH, C.z, zFar, pathFill);
    c.restore();
    // Stripes, pebbles and sun spots at fixed places on the path, so running forward feels like moving.
    const B = 90;
    for (let k = Math.floor((C.z + NEAR) / B); k * B < zFar; k++) {
      const z = k * B, d = z - C.z;
      if (k % 2 === 0) this._groundQuad(-PATH, PATH, z, z + B / 2, fogged('#bb8a50', d));
      if (hash(k, 70) > 0.35) this._groundEllipse((hash(k, 71) - 0.5) * PATH * 1.6, z + hash(k, 72) * B, 9, 5, fogged('#8c6236', d), 8);
      if (hash(k, 73) > 0.5) this._groundEllipse((hash(k, 74) - 0.5) * PATH * 1.6, z + hash(k, 75) * B, 7, 4, fogged('#efe0c0', d), 8);
      if (hash(k, 76) > 0.7) {
        c.globalAlpha = 0.22;
        this._groundEllipse((hash(k, 77) - 0.5) * PATH * 1.4, z + hash(k, 78) * B, 40 + hash(k, 79) * 50, 30, '#fff7c2', 14);
        c.globalAlpha = 1;
      }
    }
    // Grassy edges of the path.
    for (const side of [-1, 1]) this._groundQuad(side * PATH - 14, side * PATH + 14, C.z, zFar, fogged('#5f9e3e', 600));
    // Start line and finish line.
    this._groundQuad(-PATH, PATH, 0, 14, 'rgba(255,255,255,0.85)');
    if (R.L - C.z < DRAW) {
      const n = 10, cw = (PATH * 2) / n;
      for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) {
        this._groundQuad(-PATH + k * cw, -PATH + (k + 1) * cw, R.L + r * 22, R.L + (r + 1) * 22, fogged((r + k) % 2 ? '#222222' : '#ffffff', R.L - C.z));
      }
    }
    // Mud puddles lie flat on the path.
    for (const o of R.obs) {
      if (o.type !== 'mud') continue;
      const zc = o.x + o.w / 2, d = zc - C.z;
      if (d > DRAW || zc + o.w < C.z) continue;
      this._groundEllipse(0, zc, PATH + 10, o.w / 2 + 12, fogged('#8a5a2e', d), 28);
      this._groundEllipse(0, zc, PATH - 6, o.w / 2, fogged('#5c3a1c', d), 28);
      this._groundEllipse(-40, zc - o.w * 0.12, PATH * 0.45, o.w * 0.12, 'rgba(255,255,255,0.16)', 16);
      for (let b = 0; b < 4; b++) {
        const ph = (this.time * 0.8 + b * 0.27) % 1;
        if (ph > 0.5) continue;
        const p = this._proj(-110 + b * 75, 0, zc + (b % 2 ? 20 : -25));
        if (!p) continue;
        c.strokeStyle = fogged('#2e1a08', d); c.lineWidth = 3 * p.s;
        c.beginPath(); c.arc(p.x, p.y, (3 + ph * 12) * p.s, Math.PI, 0); c.stroke();
      }
    }
  },

  // Everything standing up, sorted far to near.
  _drawThings() {
    const C = this.cam, R = this.R, list = [];
    const zMin = C.z + NEAR, zMax = C.z + DRAW;
    const i0 = Math.floor(zMin / SLOT) - 1, i1 = Math.floor(zMax / SLOT);
    for (let i = i0; i <= i1; i++) {
      for (const side of [-1, 1]) {
        const s = side > 0 ? 0 : 50;
        list.push({ x: side * (WALL - 30 - hash(i, s + 1) * 70), z: i * SLOT + hash(i, s + 2) * SLOT, fn: this._bush, k: (i + 1000) * 2 + s, side });
        list.push({ x: side * (WALL - 60), y: ROOF, z: i * SLOT + hash(i, s + 3) * SLOT, fn: this._canopy, k: (i + 1000) * 2 + s, side });
        if (hash(i, s + 4) < 0.45) list.push({ x: side * (PATH + 130 + hash(i, s + 5) * 230), z: i * SLOT + hash(i, s + 6) * SLOT, fn: this._tree, k: (i + 1000) * 2 + s, side });
        list.push({ x: side * (PATH + 40 + hash(i, s + 7) * 50), z: i * SLOT + hash(i, s + 8) * SLOT, fn: this._fern, k: (i + 1000) * 2 + s, side });
        if (hash(i, s + 9) < 0.5) list.push({ x: side * (PATH + 8), z: i * SLOT + hash(i, s + 10) * SLOT, fn: this._tuft, k: (i + 1000) * 2 + s, side });
      }
      if (hash(i, 40) < 0.3) list.push({ x: (hash(i, 41) - 0.5) * 2 * (PATH + 160), y: ROOF, z: i * SLOT + hash(i, 42) * SLOT, fn: this._vine, k: i });
    }
    for (const o of R.obs) {
      if (o.type === 'mud') continue;
      const kt = o.hit ? o.kt : 0;
      if (kt > 1.2) continue;
      list.push({ x: o.side * (1 - (1 - Math.min(kt, 0.6) / 0.6) ** 2) * (o.type === 'croc' ? 320 : 480), z: o.x + o.w / 2, fn: this._obstacle, o });
    }
    for (const b of R.bananas) if (!b.got) list.push({ x: LANE, y: b.y, z: b.x, fn: this._banana, b });
    list.push({ x: FROG_X, z: this.F.x, fn: this._frog });
    list.push({ x: 0, z: R.L, fn: this._finishArch });
    list.sort((a, b) => b.z - a.z);
    const c = this.ctx;
    for (const it of list) {
      if (it.z > zMax || it.z < zMin) continue;
      const p = this._proj(it.x, it.y || 0, it.z);
      if (!p) continue;
      if (p.x < -C.W * 3 || p.x > C.W * 4) continue;
      if (it.fn === this._obstacle) { this._drawOutlined(it, p); continue; }
      c.save();
      c.translate(p.x, p.y);
      c.scale(p.s, p.s);
      c.globalAlpha = clamp((DRAW - p.d) / 500, 0, 1);
      this.fd = p.d;
      it.fn.call(this, it, p);
      c.restore();
    }
    this.fd = 0;
  },

  // ----- scenery (billboards in world units, origin on the ground, y up is negative) -----
  _bush(it) {
    const k = it.k, r = 90 + hash(k, 1) * 80;
    const cols = ['#24592a', '#2d6b31', '#357a37'];
    this._circle(0, -r * 0.6, r, cols[k % 3]);
    this._circle(-it.side * r * 0.7, -r * 0.4, r * 0.75, cols[(k + 1) % 3]);
    this._circle(-it.side * r * 0.2, -r * 1.3, r * 0.7, cols[(k + 2) % 3]);
    if (hash(k, 2) > 0.65) { this._circle(-it.side * r * 0.6, -r * 0.9, 11, '#ff7aa8'); this._circle(-it.side * r * 0.3, -r * 0.5, 11, '#ffd23f'); }
  },

  _canopy(it) {
    const k = it.k, r = 120 + hash(k, 11) * 90;
    this._circle(0, 0, r, k % 2 ? '#1d4a22' : '#245627');
    this._circle(-it.side * r * 0.8, r * 0.2, r * 0.6, '#2b6430');
    for (let j = 0; j < 4; j++) this._leaf(-it.side * (r * 0.4 + j * 30), r * 0.5, 70, Math.PI / 2 + (j - 1.5) * 0.35, '#2f6e33');
  },

  _tree(it) {
    const k = it.k, w = 44 + hash(k, 20) * 36, h = ROOF + 40;
    this._rrect(-w / 2, -h, w, h, 12, '#6b4a2b');
    this._rrect(-w / 2 + w * 0.15, -h, w * 0.22, h, 6, '#7d5a37');
    const c = this.ctx;
    c.strokeStyle = this._col('#4f341c'); c.lineWidth = 4;
    for (let j = 1; j < 7; j++) { const y = -j * 85 - hash(k, j) * 30; c.beginPath(); c.moveTo(-w / 2 + 5, y); c.lineTo(w / 2 - 6, y + 8); c.stroke(); }
    // Root flare.
    c.fillStyle = this._col('#5e3f22');
    c.beginPath(); c.moveTo(-w / 2 - 34, 0); c.quadraticCurveTo(-w / 2, -10, -w / 2, -70); c.lineTo(w / 2, -70); c.quadraticCurveTo(w / 2, -10, w / 2 + 34, 0); c.fill();
    for (let j = 0; j < 2; j++) {
      const y = -ROOF * (0.45 + 0.25 * j) - hash(k, 30 + j) * 60;
      this._leaf(0, y, 110, -0.5 - hash(k, 32 + j) * 0.5, '#3f8a43');
      this._leaf(0, y + 14, 100, Math.PI + 0.5 + hash(k, 34 + j) * 0.4, '#357a3a');
    }
  },

  _fern(it) {
    const k = it.k, h = 70 + hash(k, 40) * 60;
    const sway = Math.sin(this.time * 1.5 + k) * 0.05;
    for (let j = -3; j <= 3; j++) this._leaf(0, 0, h, -Math.PI / 2 + j * 0.34 + sway, (j + k) % 2 ? '#2f7a33' : '#3d9040');
    if (hash(k, 41) > 0.7) { this._circle(-15, -h * 0.55, 9, '#ff8fb8'); this._circle(14, -h * 0.7, 9, '#ffe066'); this._circle(0, -h * 0.85, 8, '#c58bff'); }
  },

  _tuft(it) {
    const c = this.ctx;
    c.fillStyle = this._col('#4f9a3c');
    for (let j = 0; j < 5; j++) {
      const x = -24 + j * 12;
      c.beginPath(); c.moveTo(x - 5, 0); c.lineTo(x + Math.sin(this.time * 2 + j) * 3, -22 - (j % 2) * 10); c.lineTo(x + 5, 0); c.fill();
    }
  },

  _vine(it) {
    const k = it.k, len = 160 + hash(k, 50) * 120;
    const sw = Math.sin(this.time * 0.9 + k) * 18;
    const c = this.ctx;
    c.strokeStyle = this._col('#3d7a2f'); c.lineWidth = 7;
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(sw * 1.5, len / 2, sw, len); c.stroke();
    for (let j = 1; j < 6; j++) this._leaf(sw * (j / 6), (len * j) / 6, 34, j % 2 ? 0.6 : Math.PI - 0.6, '#4f9a3c');
  },

  // ----- race things -----
  // Obstacles get a cartoon outline so they stand out from the jungle: a soft light rim, then a
  // dark line, around the whole shape. The obstacle is drawn once into a scratch canvas the size
  // of its box on screen, then stamped: a light silhouette and a dark one, nudged all around, then
  // the obstacle on top. Its shadow and the helper's glow go underneath, without an outline.
  _drawOutlined(it, p) {
    const C = this.cam, main = this.ctx, o = it.o;
    const fade = clamp((DRAW - p.d) / 500, 0, 1) * clamp(1 - ((o.hit ? o.kt : 0) - 0.5) / 0.6, 0, 1);
    if (fade <= 0) return;
    const lw = Math.max(2, C.H / 170) * clamp(p.s / 1.6, 0.4, 1); // the dark line, thinner far away
    const m = Math.ceil(lw * 3);
    const x0 = Math.max(0, Math.floor(p.x - 400 * p.s) - m), x1 = Math.min(C.W, Math.ceil(p.x + 400 * p.s) + m);
    const y0 = Math.max(0, Math.floor(p.y - 300 * p.s) - m), y1 = Math.min(C.H, Math.ceil(p.y + 30 * p.s) + m);
    const w = x1 - x0, h = y1 - y0;
    if (w < 2 || h < 2) return;
    main.save();
    main.translate(p.x, p.y); main.scale(p.s, p.s);
    this.fd = p.d;
    main.globalAlpha = fade;
    if (o.type === 'branch') this._ellipse(0, 0, 230, 14, 'rgba(40,25,10,0.18)');
    else this._ellipse(0, 0, o.type === 'croc' ? 240 : 200, 12, 'rgba(40,25,10,0.25)');
    if (this.helpO === o) {
      // While the helper waits, the obstacle glows so it's clear what to jump or duck.
      main.globalAlpha = fade * (0.3 + 0.2 * Math.sin(this.time * 8));
      if (o.type === 'branch') this._ellipse(0, -o.h - 22, 300, 52, '#fff27a');
      else this._ellipse(0, -o.h * 0.5, o.type === 'croc' ? 280 : 200, o.h * 0.8 + 14, '#fff27a');
    }
    main.restore();
    if (!this._ob) this._ob = [document.createElement('canvas'), document.createElement('canvas')];
    for (const cv of this._ob) if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
    const [off, sil] = this._ob, oc = off.getContext('2d'), sc = sil.getContext('2d');
    // The obstacle itself, full strength (the fade is applied when it's stamped).
    oc.setTransform(1, 0, 0, 1, 0, 0); oc.globalAlpha = 1; oc.clearRect(0, 0, w, h);
    oc.save(); oc.translate(p.x - x0, p.y - y0); oc.scale(p.s, p.s);
    this.ctx = oc;
    try { this._obstacle(it, p); } finally { this.ctx = main; oc.restore(); }
    const stamp = (col, r, a) => {
      sc.setTransform(1, 0, 0, 1, 0, 0);
      sc.globalCompositeOperation = 'copy'; sc.drawImage(off, 0, 0, w, h, 0, 0, w, h);
      sc.globalCompositeOperation = 'source-in'; sc.fillStyle = col; sc.fillRect(0, 0, w, h);
      sc.globalCompositeOperation = 'source-over';
      main.globalAlpha = fade * a;
      const n = r > 6 ? 16 : 8; // enough copies around that a wide rim has no gaps
      for (let k = 0; k < n; k++) {
        const an = (k * 2 * Math.PI) / n;
        main.drawImage(sil, 0, 0, w, h, x0 + Math.cos(an) * r, y0 + Math.sin(an) * r, w, h);
      }
    };
    main.save();
    stamp('#fff7d6', lw * 2.2, 0.75);
    stamp('#1c1206', lw, 1);
    main.globalAlpha = fade;
    main.drawImage(off, 0, 0, w, h, x0, y0, w, h);
    main.restore();
    this.fd = 0;
  },

  // Drawn into the scratch canvas by _drawOutlined (shadow and glow are drawn there too).
  _obstacle(it) {
    const o = it.o, c = this.ctx, kt = o.hit ? o.kt : 0;
    if (o.type === 'branch') { this._branch(o, kt); return; }
    if (o.type === 'hurdle') {
      // Bamboo hurdle; topples over sideways when bumped.
      if (kt) { c.translate(-o.side * 120, 0); c.rotate(o.side * Math.min(kt / 0.35, 1) * 1.45); c.translate(o.side * 120, 0); }
      for (const x of [-125, 115]) {
        this._rrect(x, -o.h, 12, o.h, 4, '#b5c93a');
        c.strokeStyle = this._col('#7d8f22'); c.lineWidth = 2.5;
        for (const y of [-22, -46]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + 12, y); c.stroke(); }
        this._rrect(x - 8, -4, 28, 8, 4, '#7d8f22');
      }
      this._rrect(-140, -o.h - 6, 280, 18, 9, '#e9d35b');
      c.fillStyle = this._col('#e24a3b');
      for (let x = -130; x < 130; x += 32) c.fillRect(x, -o.h - 6, 14, 18);
      this._rrect(-132, -o.h - 4, 264, 4, 2, 'rgba(255,255,255,0.35)');
    } else if (o.type === 'log') {
      // A fat log lying across the path; rolls off to the side when bumped.
      const r = o.h / 2;
      c.save();
      const g = c.createLinearGradient(0, -o.h, 0, 0);
      g.addColorStop(0, this._col('#a46a35')); g.addColorStop(0.45, this._col('#8d5a2b')); g.addColorStop(1, this._col('#5c3818'));
      c.fillStyle = g; c.beginPath(); c.roundRect(-250, -o.h, 500, o.h, r); c.fill();
      c.restore();
      c.strokeStyle = this._col('#6e4420'); c.lineWidth = 3;
      const roll = kt * 120;
      for (let j = 0; j < 9; j++) {
        const x = -230 + ((j * 57 + roll) % 470);
        c.beginPath(); c.moveTo(x, -o.h + 8); c.quadraticCurveTo(x + 10, -r, x + 2, -6); c.stroke();
      }
      // Cut end on the near side, with rings.
      const ex = o.side < 0 ? -250 : 250;
      this._ellipse(ex, -r, 12, r, '#e2b77a');
      c.strokeStyle = this._col('#b98550'); c.lineWidth = 2;
      c.beginPath(); c.ellipse(ex, -r, 7, r * 0.6, 0, 0, Math.PI * 2); c.stroke();
      if (!kt) { this._ellipse(-60, -o.h + 2, 46, 8, '#5aa043'); this._ellipse(90, -o.h + 1, 30, 6, '#5aa043'); }
    } else if (o.type === 'rock') {
      // A mossy boulder across the path; wobbles and slides away when bumped.
      const wob = kt ? Math.sin(kt * 30) * Math.max(0, 0.3 - kt) * 0.4 : 0;
      c.rotate(wob);
      const h = o.h;
      c.fillStyle = this._col('#868e91'); c.beginPath();
      c.moveTo(-185, 0); c.quadraticCurveTo(-200, -h * 0.75, -120, -h * 0.95);
      c.quadraticCurveTo(-60, -h * 1.25, 10, -h); c.quadraticCurveTo(80, -h * 1.15, 140, -h * 0.85);
      c.quadraticCurveTo(200, -h * 0.5, 185, 0); c.closePath(); c.fill();
      this._ellipse(-100, -h * 0.7, 34, 12, '#aab3b6', -0.3);
      this._ellipse(70, -h * 0.75, 26, 9, '#aab3b6', 0.2);
      this._ellipse(20, -h * 0.3, 30, 9, '#737a7d', 0.1);
      this._ellipse(-60, -h * 1.02, 50, 9, '#5aa043');
      this._ellipse(90, -h * 0.9, 34, 7, '#5aa043');
    } else if (o.type === 'croc') {
      this._croc(o, kt);
    }
  },

  // A low branch reaching across the path from a tree at one side, leaves hanging to about eye
  // height (o.h): duck under it. When bumped it springs up and away.
  _branch(o, kt) {
    const c = this.ctx, sd = o.side, y = -o.h - 34, tx = sd * 300;
    // The trunk it grows from, at the path's edge.
    this._rrect(tx - 24, y - 120, 48, 120 - y, 10, '#6b4423');
    this._rrect(tx - 24, y - 120, 14, 120 - y, 7, '#82552d');
    if (kt) { c.translate(tx, y); c.rotate(-sd * Math.min(kt / 0.3, 1) * 0.8); c.translate(-tx, -y); }
    // The limb: thick at the trunk, thinner across the path.
    const ex = -sd * 290;
    c.fillStyle = this._col('#7a4e27');
    c.beginPath();
    c.moveTo(tx, y - 24); c.quadraticCurveTo(0, y - 8, ex, y - 2);
    c.lineTo(ex, y + 10); c.quadraticCurveTo(0, y + 22, tx, y + 20); c.closePath(); c.fill();
    c.strokeStyle = this._col('#5c3818'); c.lineWidth = 2;
    c.beginPath(); c.moveTo(tx, y + 2); c.quadraticCurveTo(0, y + 9, ex, y + 5); c.stroke();
    // Leaves hanging down along it, to about eye height, swaying a little.
    const sway = Math.sin((this.time || 0) * 2 + o.seed) * 0.06;
    const cols = ['#3f8f34', '#4fa83f', '#5cbf4a', '#367a2c'];
    for (let j = 0; j < 18; j++) {
      const x = -275 + j * 32 + ((o.seed * 7 + j * 13) % 12);
      const len = 36 + ((o.seed * 3 + j * 17) % 16); // down to about 70 px off the ground
      const ly = y + 8 - ((j * 5) % 9);
      for (const a of [-0.35, 0, 0.35]) this._leaf(x, ly, len * (a ? 0.8 : 1), Math.PI / 2 + a + sway, cols[(j + (a > 0 ? 1 : a < 0 ? 2 : 0)) % 4]);
    }
    // A couple of short twigs with leaves up top.
    for (const x of [-140, 60, 190]) {
      c.strokeStyle = this._col('#6b4423'); c.lineWidth = 5;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + 18, y - 34); c.stroke();
      this._leaf(x + 18, y - 34, 30, -1.2, '#4fa83f');
      this._leaf(x + 18, y - 34, 26, -0.4, '#5cbf4a');
    }
  },

  _croc(o, kt) {
    // A sleepy crocodile lying across the path, head on one side. Bump it and it wakes up and scuttles off.
    const c = this.ctx, h = o.h, f = o.side;
    const awake = kt > 0;
    c.scale(f * 0.75, 1); // head faces the side it will run off to; squeezed to stay on the path
    c.fillStyle = this._col('#4f7a30');
    c.beginPath(); c.moveTo(-120, -h + 6); c.quadraticCurveTo(-230, -10, -260, -2); c.lineTo(-120, 0); c.fill(); // tail
    this._rrect(-140, -h, 250, h, 18, '#5d8a3a');
    c.fillStyle = this._col('#4f7a30');
    for (let x = -130; x < 90; x += 22) { c.beginPath(); c.moveTo(x, -h + 2); c.lineTo(x + 10, -h - 12); c.lineTo(x + 20, -h + 2); c.fill(); }
    const step = awake ? Math.sin(kt * 30) * 6 : 0;
    for (const x of [-100, 60]) this._ellipse(x + step, -2, 20, 7, '#4f7a30');
    // Head and snout.
    this._rrect(90, -h + 4, 70, h - 4, 14, '#5d8a3a');
    const jaw = awake ? Math.min(1, kt * 4) * 0.35 : 0;
    this._rrect(150, -14, 100, 14, 7, '#5d8a3a');
    c.save(); c.translate(150, -h + 12); c.rotate(-jaw);
    this._rrect(0, -4, 104, 18, 9, '#6a9a43');
    c.fillStyle = this._col('#ffffff');
    for (let x = 10; x < 96; x += 12) { c.beginPath(); c.moveTo(x, 14); c.lineTo(x + 5, 21); c.lineTo(x + 10, 14); c.fill(); }
    this._circle(94, 0, 3.5, '#2d4a1b');
    c.restore();
    this._circle(130, -h + 2, 15, '#5d8a3a');
    if (awake) { this._circle(130, -h + 1, 9, '#ffffff'); this._circle(133, -h + 1, 4.5, '#222222'); }
    else {
      c.strokeStyle = this._col('#2d4a1b'); c.lineWidth = 3.5;
      c.beginPath(); c.arc(130, -h, 8, 0.2, Math.PI - 0.2); c.stroke();
      c.save(); c.scale(f / 0.75, 1);
      c.fillStyle = 'rgba(255,255,255,.9)'; c.font = 'bold 30px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
      for (let z = 0; z < 3; z++) {
        const ph = (this.time * 0.5 + z / 3) % 1;
        c.globalAlpha = (1 - ph) * c.globalAlpha; c.fillText('z', f * (120 + ph * 50) * 0.75 - 8, -h - 20 - ph * 70);
      }
      c.restore();
    }
  },

  _banana(it) {
    const c = this.ctx;
    const pulse = 0.25 + 0.1 * Math.sin(this.time * 5 + it.z * 0.01);
    c.save(); c.globalAlpha *= pulse;
    this._circle(0, 0, 22, '#fff59a');
    c.restore();
    this._drawBanana(0, 0, 1.1, it.z);
  },

  _drawBanana(x, y, s = 1, seed = x) {
    const c = this.ctx;
    c.save(); c.translate(x, y + Math.sin(this.time * 4 + seed * 0.05) * 3); c.scale(s, s);
    const img = bananaSprite();
    if (img) {
      // The picture is already tipped like the drawn one; it just sways.
      const w = 50, h = w * img.naturalHeight / img.naturalWidth;
      c.rotate(Math.sin(this.time * 2 + seed) * 0.2);
      c.drawImage(img, -w / 2, -h / 2, w, h);
      c.restore();
      return;
    }
    c.rotate(-0.3 + Math.sin(this.time * 2 + seed) * 0.2);
    c.lineCap = 'round';
    for (const [col, w] of [['#b07f00', 12], ['#ffd84d', 8]]) {
      c.strokeStyle = this._col(col); c.lineWidth = w;
      c.beginPath(); c.moveTo(-14, -8); c.quadraticCurveTo(-10, 14, 16, 8); c.stroke();
    }
    c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(-11, -4); c.quadraticCurveTo(-8, 8, 6, 7); c.stroke();
    this._circle(-14, -9, 2.8, '#6b4a12'); this._circle(16.5, 8, 2.3, '#6b4a12');
    c.restore();
  },

  // The frog, seen from behind as it hops down its lane.
  _frog() {
    const c = this.ctx;
    const hop = Math.abs(Math.sin(this.F.hop * Math.PI));
    this._ellipse(0, 0, 55 * (1 - hop * 0.4), 12, 'rgba(20,50,20,0.25)');
    c.translate(0, -hop * 55);
    const g = '#43a047', gD = '#2e7d32';
    if (hop > 0.25) {
      for (const s of [-1, 1]) { this._ellipse(s * 30, 4, 15, 30, gD, s * 0.3); this._ellipse(s * 38, 34, 20, 8, gD); }
    } else {
      for (const s of [-1, 1]) { this._ellipse(s * 40, -18, 28, 20, gD); this._ellipse(s * 56, -3, 22, 7, gD); }
    }
    this._ellipse(0, -42, 50, 40, g);
    this._ellipse(-16, -52, 9, 7, gD); this._ellipse(18, -36, 7, 5, gD); this._ellipse(4, -64, 6, 4, gD);
    // Little arms on the ground in front, peeking out.
    for (const s of [-1, 1]) this._ellipse(s * 44, -10, 10, 14, g);
    // Eye bumps on top, looking back over its shoulder at you.
    for (const s of [-1, 1]) {
      this._circle(s * 24, -80, 17, g);
      this._circle(s * 24, -83, 11, '#ffffff');
      this._circle(s * 22, -84, 5.5, '#222222');
    }
  },

  _finishArch() {
    const c = this.ctx, X = PATH + 50, top = 420, bh = 80;
    for (const s of [-1, 1]) {
      this._rrect(s * X - 9, -top, 18, top, 6, '#a3c94a');
      c.strokeStyle = this._col('#7d8f22'); c.lineWidth = 3;
      for (let y = -top + 40; y < 0; y += 46) { c.beginPath(); c.moveTo(s * X - 9, y); c.lineTo(s * X + 9, y); c.stroke(); }
      this._circle(s * X, -top - 10, 16, '#ffd23f');
    }
    const n = 14, cw = (X * 2) / n;
    for (let r = 0; r < 3; r++) for (let k = 0; k < n; k++) {
      const wave = Math.sin(this.time * 5 - k * 0.6) * 5;
      c.fillStyle = this._col((r + k) % 2 ? '#222222' : '#ffffff');
      c.fillRect(-X + k * cw, -top + 6 + (r * bh) / 3 + wave, cw + 0.8, bh / 3 + 0.8);
    }
    // Balloons.
    const cols = ['#ff6b8b', '#ffd23f', '#4fc3f7', '#7cdb5a'];
    for (let j = 0; j < 4; j++) {
      const s = j < 2 ? -1 : 1, bx = s * (X + 30 + (j % 2) * 36), by = -top - 40 - (j % 2) * 30 + Math.sin(this.time * 2 + j) * 6;
      c.strokeStyle = this._col('#ffffff'); c.lineWidth = 2;
      c.beginPath(); c.moveTo(s * X, -top + 10); c.lineTo(bx, by + 30); c.stroke();
      this._ellipse(bx, by, 24, 30, cols[j]);
      this._ellipse(bx - 8, by - 10, 6, 9, 'rgba(255,255,255,0.45)');
    }
  },

  // Screen-space dust, mud on the lens, sparkles, and bananas flying to the counter.
  _drawScreenFx() {
    const c = this.ctx, { W, H } = this;
    for (const s of this.splats) {
      c.globalAlpha = clamp(1 - (s.t - 0.6) / (s.life - 0.6), 0, 1) * 0.85;
      this._circle(s.x, s.y + s.t * H * 0.03, s.r, '#5c3a1c');
      for (let k = 0; k < 5; k++) { const a = s.seed + k * 1.3; this._circle(s.x + Math.cos(a) * s.r * 1.2, s.y + Math.sin(a) * s.r * 1.1 + s.t * H * 0.03, s.r * 0.35, '#6d4424'); }
      this._circle(s.x - s.r * 0.3, s.y - s.r * 0.35, s.r * 0.25, 'rgba(255,255,255,0.25)');
    }
    for (const p of this.parts) {
      c.globalAlpha = Math.max(0, 1 - p.t / p.life);
      if (p.star) this._star(p.x, p.y, p.r * 1.6, p.col); else this._circle(p.x, p.y, p.r, p.col);
    }
    c.globalAlpha = 1;
    const tx = 44 * this.SC, ty = 34 * this.SC;
    for (const f of this.flyers) {
      const k = clamp(f.t / 0.55, 0, 1), e = k * k;
      const x = f.x + (tx - f.x) * e, y = f.y + (ty - f.y) * e - Math.sin(k * Math.PI) * H * 0.12;
      this._drawBanana(x, y, this.SC * (2.4 - 1.2 * k), 0);
    }
  },

  // Results: your monkey, dancing along with you, on the path to the left of the results card.
  _drawMonkey(W, H) {
    if (!this.monkey) return;
    // The space left of the card (the whole width when the card is too wide to leave any).
    const left = this.resultsCard?.getBoundingClientRect().left ?? W / 2;
    const room = left > W * 0.2 ? left : W;
    const x = room / 2, ground = H * 0.9;
    // About 2.8 torso lengths tall (feet to the top of the head), arms reach about 1.6 out.
    const u = Math.min((H * 0.6) / 2.8, (room * 0.46) / 1.6);
    const k = clamp((this.time - this.resultsAt) / 0.4, 0, 1), pop = 1 - (1 - k) ** 3;
    this.monkey.draw(this.ctx, x, ground, u * (0.6 + 0.4 * pop), { lift: this.monkeyLift, t: this.time, alpha: pop });
  },

  // Your own monkey arms at the bottom of the view: pumping while running, flung up and out in a jump.
  _drawArms() {
    const c = this.ctx, { W, H } = this, P = this.P, A = this.arm, u = H / 100;
    const running = this.phase === 'run' || (this.phase === 'finish' && this.R.fin < 1.3);
    let lx, ly, rx, ry;
    if (P.stumble > 0) {
      lx = -38 + Math.sin(this.time * 31) * 6; ly = 78 + Math.cos(this.time * 27) * 6;
      rx = 38 + Math.cos(this.time * 29) * 6; ry = 78 + Math.sin(this.time * 33) * 6;
    } else if (!P.ground) {
      lx = -46; ly = 70; rx = 46; ry = 70;
    } else if (P.duckK > 0.5) {
      // Ducking: hands low and out wide.
      lx = -52; ly = 100; rx = 52; ry = 100;
    } else if (running) {
      const sw = Math.sin(P.phase);
      lx = -30; ly = 92 - sw * 8; rx = 30; ry = 92 + sw * 8;
    } else {
      lx = -30; ly = 104; rx = 30; ry = 104;
    }
    const k = this.phase === 'ready' || !this.lastArm ? 1 : clamp((this.time - this.lastArm) * 14, 0, 1);
    this.lastArm = this.time;
    A.lx += (lx - A.lx) * k; A.ly += (ly - A.ly) * k; A.rx += (rx - A.rx) * k; A.ry += (ry - A.ry) * k;
    const fur = '#7a4a24', skin = '#f0c99a';
    c.lineCap = 'round';
    for (const [hx, hy, s] of [[A.lx, A.ly, -1], [A.rx, A.ry, 1]]) {
      const x = W / 2 + hx * u, y = hy * u, sx = W / 2 + s * 26 * u, sy = 118 * u;
      c.strokeStyle = '#5b3519'; c.lineWidth = 11 * u;
      c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx + s * 6 * u, (sy + y) / 2 + 6 * u, x, y); c.stroke();
      c.strokeStyle = fur; c.lineWidth = 8.5 * u;
      c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx + s * 6 * u, (sy + y) / 2 + 6 * u, x, y); c.stroke();
      this._ellipse(x, y - 2 * u, 5.5 * u, 5 * u, skin);
      for (let f = 0; f < 3; f++) this._ellipse(x - s * (3 - f * 2.4) * u, y - 7 * u, 1.6 * u, 2.6 * u, skin);
      this._ellipse(x + s * 5 * u, y - 1 * u, 1.8 * u, 2.6 * u, skin, s * 0.6);
    }
  },

  // While the helper holds the race: a bouncing "JUMP!" with arrows pointing up.
  // At a branch: "DUCK!" low on the screen, bobbing down, with arrows pointing down.
  _drawHelp() {
    if (!this.helpOn) return;
    const c = this.ctx, duck = this.helpO?.type === 'branch';
    const b = Math.abs(Math.sin(this.time * 5)) * 18;
    const x = this.VW / 2, y = duck ? this.VH * 0.6 + b : this.VH * 0.26 - b;
    const d = duck ? -1 : 1; // arrows point up (jump) or down (duck)
    c.save();
    c.fillStyle = '#ffe066'; c.strokeStyle = '#2e6b1f'; c.lineWidth = 6; c.lineJoin = 'round';
    for (const dx of [-125, 125]) {
      c.beginPath();
      c.moveTo(x + dx, y - 6 - d * 28); c.lineTo(x + dx + 22, y - 6 - d * 2); c.lineTo(x + dx + 9, y - 6 - d * 2); c.lineTo(x + dx + 9, y - 6 + d * 26);
      c.lineTo(x + dx - 9, y - 6 + d * 26); c.lineTo(x + dx - 9, y - 6 - d * 2); c.lineTo(x + dx - 22, y - 6 - d * 2); c.closePath();
      c.stroke(); c.fill();
    }
    const word = duck ? 'DUCK!' : 'JUMP!';
    c.font = '800 52px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 10; c.strokeText(word, x, y - 4);
    c.fillText(word, x, y - 4);
    c.restore();
  },

  // Stopped running: a bouncing "RUN!" over two feet stepping in turn.
  _drawRunHint() {
    if (!this.runHint || this.helpOn) return;
    const c = this.ctx;
    const x = this.VW / 2, y = this.VH * 0.26 - Math.abs(Math.sin(this.time * 5)) * 12;
    const up = Math.sin(this.time * 9) > 0 ? 0 : 1;
    c.save();
    c.fillStyle = '#ffe066'; c.strokeStyle = '#2e6b1f'; c.lineWidth = 6; c.lineJoin = 'round';
    for (const [i, dx] of [[0, -130], [1, 130]]) {
      const fy = y + (i === up ? -18 : 8);
      c.beginPath(); c.ellipse(x + dx, fy, 17, 26, 0, 0, Math.PI * 2); c.stroke(); c.fill();
      for (let t = 0; t < 4; t++) { c.beginPath(); c.arc(x + dx - 12 + t * 8, fy - 34 + Math.abs(t - 1.5) * 3, 5, 0, Math.PI * 2); c.stroke(); c.fill(); }
    }
    c.font = '800 52px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 10; c.strokeText('RUN!', x, y - 4);
    c.fillText('RUN!', x, y - 4);
    c.restore();
  },

  _drawHUD() {
    const c = this.ctx, { VW, R, P, F } = this;
    this._drawBanana(44, 34, 1.05);
    c.font = '800 34px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.lineWidth = 6; c.strokeStyle = '#3b2a1a'; c.strokeText(R.got, 76, 36);
    c.fillStyle = '#fff'; c.fillText(R.got, 76, 36);
    // Race progress: monkey and frog heading for the flag. Leaves room for the prompt below it.
    const bw = Math.min(VW * 0.4, 420), bx = (VW - bw) / 2, by = 18;
    this._rrect(bx - 4, by - 4, bw + 8, 22, 11, 'rgba(0,0,0,.25)');
    this._rrect(bx, by, bw, 14, 7, 'rgba(255,255,255,.5)');
    const pp = clamp(P.x / R.L, 0, 1), fp = clamp(F.x / R.L, 0, 1);
    this._rrect(bx, by, Math.max(14, bw * pp), 14, 7, '#ffd23f');
    c.fillStyle = '#fff'; c.fillRect(bx + bw + 8, by - 12, 3, 32);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) { c.fillStyle = (r + k) % 2 ? '#222' : '#fff'; c.fillRect(bx + bw + 11 + k * 5, by - 12 + r * 5, 5, 5); }
    const fx = bx + bw * fp, mx = bx + bw * pp;
    this._circle(fx, by + 7, 10, '#43a047'); this._circle(fx - 4, by + 1, 4, '#fff'); this._circle(fx + 4, by + 1, 4, '#fff');
    this._circle(fx - 4, by + 1, 2, '#222'); this._circle(fx + 4, by + 1, 2, '#222');
    this._circle(mx, by + 7, 12, '#7a4a24'); this._ellipse(mx + 2, by + 10, 7, 6, '#f0c99a');
    this._circle(mx - 1, by + 4, 1.8, '#2a1608'); this._circle(mx + 5, by + 4, 1.8, '#2a1608');
    // Countdown before the start: each number pops in big and shrinks a little over its second.
    if (this.phase === 'ready' && this.countK >= 0) {
      const f = clamp(this.readyT - this.countAt - this.countK, 0, 1);
      const pop = f < 0.15 ? 0.6 + (f / 0.15) * 0.55 : 1.15 - (f - 0.15) * 0.25;
      this._bigWord(String(3 - this.countK), pop, f > 0.8 ? (1 - f) / 0.2 : 1);
    }
    if (this.phase === 'run' && this.time - this.goT < 0.8) {
      const k = this.time - this.goT;
      this._bigWord('GO!', 1 + k * 0.5, Math.max(0, 1 - k / 0.8));
    }
  },

  // A big yellow word in the middle of the screen (the countdown and GO!).
  _bigWord(text, scale, alpha) {
    const c = this.ctx;
    c.save(); c.globalAlpha = alpha;
    c.translate(this.VW / 2, this.VH * 0.32); c.scale(scale, scale);
    c.font = '800 150px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
    c.textAlign = 'center';
    c.lineWidth = 16; c.strokeStyle = '#2e6b1f'; c.strokeText(text, 0, 0);
    c.fillStyle = '#ffe066'; c.fillText(text, 0, 0);
    c.restore();
  },
};
