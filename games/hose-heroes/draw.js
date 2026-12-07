// Hose Heroes: everything drawn on screen (the street, fires, friends, water, cannon, HUD).

import { settings } from '../../engine/settings.js';
import { clamp, lerp, hash, ROAD, WALK, HOUSE_X, HOUSE_D, SPACING, HOUSE_L, DRAW, NEAR, HAZE, HOUSE_COLORS, ROOF_COLORS, houseH, rgbOf, fogged } from './world.js';

// ---------- small drawing helpers (screen space) ----------
function oval(c, x, y, rx, ry, color) { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2); c.fill(); }
function rbox(c, x, y, w, h, color, r = 6) { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); c.fill(); }
function starPath(c, x, y, r) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
}
function flame(c, x, y, r, t, seed) {
  // Three flickering tongues from a base point (x, y), about 1.8 r tall.
  const tongue = (dx, h, w, col, ph) => {
    const fl = Math.sin(t * 9 + seed + ph) * 0.12, sw = Math.sin(t * 6 + seed * 2 + ph) * w * 0.25;
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(x + dx - w, y);
    c.quadraticCurveTo(x + dx - w * 1.15, y - h * 0.55, x + dx + sw, y - h * (1 + fl));
    c.quadraticCurveTo(x + dx + w * 1.15, y - h * 0.55, x + dx + w, y);
    c.closePath();
    c.fill();
  };
  oval(c, x, y - r * 0.15, r * 1.1, r * 0.35, 'rgba(255,140,40,0.35)');
  tongue(-r * 0.45, r * 1.3, r * 0.45, '#f0612f', 0);
  tongue(r * 0.45, r * 1.4, r * 0.45, '#f0612f', 2);
  tongue(0, r * 1.85, r * 0.6, '#f68a33', 1);
  tongue(0, r * 1.3, r * 0.42, '#ffc94a', 3);
  tongue(0, r * 0.7, r * 0.25, '#fff2b0', 4);
}
function person(c, x, y, s, shirt, t, wave = true) {
  // A friendly person waving, feet at (x, y), about 60 s tall.
  c.save(); c.translate(x, y); c.scale(s, s);
  c.lineCap = 'round'; c.lineWidth = 7; c.strokeStyle = shirt;
  const w = wave ? Math.sin(t * 8) * 0.5 : 0;
  c.beginPath(); c.moveTo(10, -38); c.lineTo(24 + w * 6, -62 + Math.abs(w) * 4); c.stroke();
  c.beginPath(); c.moveTo(-10, -38); c.lineTo(-18, -22); c.stroke();
  rbox(c, -13, -44, 26, 32, shirt, 8);
  c.strokeStyle = '#4a5878'; c.beginPath(); c.moveTo(-6, -14); c.lineTo(-7, 0); c.moveTo(6, -14); c.lineTo(7, 0); c.stroke();
  oval(c, 0, -54, 12, 12, '#eac6a3');
  oval(c, -4, -56, 1.8, 2.4, '#2d3a48'); oval(c, 4, -56, 1.8, 2.4, '#2d3a48');
  c.strokeStyle = '#2d3a48'; c.lineWidth = 1.8; c.beginPath(); c.arc(0, -52, 5, 0.2, Math.PI - 0.2); c.stroke();
  c.restore();
}
function cat(c, x, y, s, color, t) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.strokeStyle = color; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(16, -8); c.quadraticCurveTo(34, -14 + Math.sin(t * 4) * 6, 28, -34); c.stroke();
  oval(c, 0, -12, 18, 14, color);
  oval(c, 0, -32, 14, 12, color);
  c.fillStyle = color; c.beginPath(); c.moveTo(-13, -36); c.lineTo(-12, -50); c.lineTo(-3, -42); c.moveTo(13, -36); c.lineTo(12, -50); c.lineTo(3, -42); c.fill();
  oval(c, -5, -33, 2, 2.6, '#314657'); oval(c, 5, -33, 2, 2.6, '#314657'); oval(c, 0, -28, 2.4, 1.6, '#f6a1a0');
  c.restore();
}
function puppy(c, x, y, s, t) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.strokeStyle = '#a8794c'; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-18, -16); c.lineTo(-28 + Math.sin(t * 14) * 5, -28); c.stroke();
  oval(c, 0, -14, 20, 13, '#d9a66b');
  oval(c, 14, -32, 14, 12, '#d9a66b');
  oval(c, 4, -30, 5, 11, '#a8794c'); oval(c, 25, -30, 5, 11, '#a8794c');
  oval(c, 11, -34, 2, 2.5, '#2d3a48'); oval(c, 18, -34, 2, 2.5, '#2d3a48'); oval(c, 15, -27, 3, 2.2, '#2d3a48');
  c.restore();
}
function bird(c, x, y, s, t) {
  c.save(); c.translate(x, y); c.scale(s, s);
  oval(c, 0, -12, 12, 10, '#5fa8e8');
  oval(c, 8, -22, 8, 8, '#5fa8e8');
  c.fillStyle = '#f2b13b'; c.beginPath(); c.moveTo(15, -23); c.lineTo(22, -21); c.lineTo(15, -19); c.fill();
  oval(c, 10, -24, 1.6, 1.8, '#203040');
  c.fillStyle = '#3f86c8'; c.beginPath(); c.moveTo(-4, -14); c.lineTo(-14, -26 + Math.sin(t * 16) * 8); c.lineTo(4, -16); c.fill();
  c.restore();
}

// Drawing methods of the game object (mixed into it in hose-heroes.js, so `this` is the game).
export const drawing = {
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
    c.closePath();
    c.fill();
  },

  _drawFriends(cv) {
    const c = cv.getContext('2d');
    c.clearRect(0, 0, cv.width, cv.height);
    const n = this.saved.length, rows = n <= 7 ? 1 : n <= 16 ? 2 : 3, cols = Math.max(1, Math.ceil(n / rows));
    const cw = cv.width / cols, ch = cv.height / rows;
    const s = Math.min(cw / 70, ch / 95, 1.6);
    this.saved.forEach((f, i) => {
      const x = (i % cols + 0.5) * cw, y = (Math.floor(i / cols) + 1) * ch - 10;
      oval(c, x, y, 26 * s, 6 * s, 'rgba(0,0,0,0.12)');
      if (f.friend === 'person') person(c, x, y, s, f.shirt, 0.3 + i);
      else if (f.friend === 'cat') cat(c, x, y, s, f.color, i);
      else if (f.friend === 'puppy') puppy(c, x - 10 * s, y, s, i);
      else bird(c, x, y, s * 1.3, i);
      c.fillStyle = '#ffcc33'; starPath(c, x + 24 * s, y - 62 * s, 10 * s); c.fill();
      c.fillStyle = '#7a5a2a'; c.font = `800 ${Math.round(16 * s)}px ui-rounded, system-ui, sans-serif`; c.textAlign = 'center';
      c.fillText(String(i + 1), x + 24 * s, y - 56 * s);
    });
  },

  render(ctx, input) {
    if (!this.stops) return;
    const { W, H } = input;
    this.ctx = ctx;
    this._camera(W, H);
    for (const s of this.stops) for (const f of s.fires) f.scr = this._fireScreen(f);
    this._drawSky();
    this._drawGround();
    this._drawThings();
    this._silhouette(ctx, input);
    this._drawStream();
    this._drawParts();
    this._drawBadges();
    this._drawForeground();
    this._drawHelp();
    this._drawReticle();
    this._drawHUD();
  },

  _drawSky() {
    const c = this.ctx, C = this.cam, { W, H } = C;
    const g = c.createLinearGradient(0, 0, 0, C.hy);
    g.addColorStop(0, '#6db3e6'); g.addColorStop(1, `rgb(${HAZE.join(',')})`);
    c.fillStyle = g; c.fillRect(0, 0, W, C.hy + 2);
    // Soft clouds drifting with the street.
    for (let i = 0; i < 6; i++) {
      const x = ((hash(i, 9) * 1.6 - 0.3) * W - this.truckZ * 0.02 * (0.5 + hash(i, 10))) % (W * 1.4);
      const xx = x < -W * 0.2 ? x + W * 1.4 : x, y = H * (0.06 + hash(i, 11) * 0.18);
      for (let k = 0; k < 3; k++) oval(c, xx + k * H * 0.05, y - (k === 1 ? H * 0.02 : 0), H * 0.05, H * 0.03, 'rgba(255,255,255,0.85)');
    }
    oval(c, W * 0.86, H * 0.1, H * 0.05, H * 0.05, '#fff6c8');
  },

  _drawGround() {
    const c = this.ctx, C = this.cam, { W, H } = C, z0 = C.z + NEAR, z1 = C.z + DRAW;
    c.fillStyle = this._fogGrad(C.hy, C.y * C.f, H * 1.1, false, '#7dbb5c');
    c.fillRect(0, C.hy, W, H);
    const quad = (xa, xb, col) => {
      c.save();
      this._poly([[xa, 0, z0], [xb, 0, z0], [xb, 0, z1], [xa, 0, z1]], this._fogGrad(C.hy, C.y * C.f, H * 1.1, false, col));
      c.restore();
    };
    quad(-ROAD, ROAD, '#68717c');
    for (const s of [-1, 1]) {
      quad(s * ROAD, s * (ROAD + 8), '#e9ecef');
      quad(s * (ROAD + 8), s * WALK, '#c8c2b6');
    }
    // Dashed middle line.
    const step = 140;
    for (let z = Math.floor(z0 / step) * step; z < Math.min(z1, C.z + 2200); z += step) {
      if (this.stationZ && z > this.stationZ) break;
      this._poly([[-5, 0, z], [5, 0, z], [5, 0, z + 65], [-5, 0, z + 65]], fogged('#f4e29a', z - C.z));
    }
    // Sidewalk joints.
    for (let z = Math.floor(z0 / 100) * 100; z < Math.min(z1, C.z + 1600); z += 100)
      for (const s of [-1, 1]) this._poly([[s * (ROAD + 8), 0, z], [s * WALK, 0, z], [s * WALK, 0, z + 4], [s * (ROAD + 8), 0, z + 4]], fogged('#aea798', z - C.z));
  },

  _drawThings() {
    const C = this.cam, list = [];
    const zMax = Math.min(C.z + DRAW, this.stationZ - 40);
    const i0 = Math.floor((C.z - HOUSE_L) / SPACING), i1 = Math.floor((zMax - 100) / SPACING);
    const usedGaps = new Set();
    for (const s of this.stops) for (const f of s.fires) if (f.host !== 'window' && f.host !== 'roof') usedGaps.add(`${Math.round(f.z)}:${f.side}`);
    for (let i = i1; i >= i0; i--) {
      for (const side of [-1, 1]) {
        const zc = SPACING * i + 100;
        if (zc + HOUSE_L / 2 < C.z + NEAR) continue;
        // Sort a house by its far end: trees, lamps and yard things in front of it draw after it.
        list.push({ d: zc + HOUSE_L / 2 - C.z, f: () => this._house(i, side) });
        const zg = zc + SPACING / 2;
        if (zg < zMax && zg > C.z + NEAR && !usedGaps.has(`${Math.round(zg)}:${side}`) && hash(i, side + 20) < 0.7)
          list.push({ d: zg - C.z, f: () => this._tree(side * 330, zg, i) });
        if (i % 2 === 0 && zg < zMax) list.push({ d: zc - C.z, f: () => this._lamp(side * (ROAD + 18), zc) });
      }
    }
    for (const s of this.stops) for (const f of s.fires) {
      if (f.z < C.z + NEAR || f.z > C.z + DRAW) continue;
      // Window and roof fires burn on a house, so draw them just after it.
      const onHouse = f.host === 'window' || f.host === 'roof';
      const d = onHouse ? Math.round((f.z - 100) / SPACING) * SPACING + 100 + HOUSE_L / 2 - C.z - 0.5 : f.z - C.z;
      list.push({ d, f: () => this._fire(f, s) });
    }
    if (this.stationZ - C.z < DRAW) list.push({ d: this.stationZ - C.z, f: () => this._station() });
    list.sort((a, b) => b.d - a.d);
    for (const it of list) it.f();
  },

  _house(i, side) {
    const C = this.cam, c = this.ctx;
    const zc = SPACING * i + 100, z0 = zc - HOUSE_L / 2, z1 = zc + HOUSE_L / 2;
    const x0 = side * HOUSE_X, x1 = side * (HOUSE_X + HOUSE_D), xr = side * (HOUSE_X + HOUSE_D / 2);
    const h = houseH(i, side), d = z0 - C.z;
    const wall = HOUSE_COLORS[Math.floor(hash(i, side + 5) * HOUSE_COLORS.length)];
    const roof = ROOF_COLORS[Math.floor(hash(i, side + 7) * ROOF_COLORS.length)];
    // Lawn in front.
    this._poly([[side * WALK, 0.5, z0 - 40], [x0, 0.5, z0 - 40], [x0, 0.5, z1 + 40], [side * WALK, 0.5, z1 + 40]], fogged('#86c463', d));
    if (z0 > C.z + NEAR) {
      this._poly([[x0, 0, z0], [x1, 0, z0], [x1, h, z0], [x0, h, z0]], fogged(this._shade(wall, 0.85), d));
      this._poly([[x0, h, z0], [x1, h, z0], [xr, h + 90, z0]], fogged(this._shade(wall, 0.85), d));
    }
    this._poly([[x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0]], fogged(wall, d));
    // Door and two windows on the street side.
    this._poly([[x0, 0, zc - 22], [x0, 0, zc + 22], [x0, 80, zc + 22], [x0, 80, zc - 22]], fogged('#8a5a3a', d));
    for (const wz of [zc - 60, zc + 60]) {
      const fireHere = this._fireAt(x0, wz);
      this._poly([[x0, 100, wz - 32], [x0, 100, wz + 32], [x0, 170, wz + 32], [x0, 170, wz - 32]], fogged('#fff6e0', d));
      this._poly([[x0, 106, wz - 26], [x0, 106, wz + 26], [x0, 164, wz + 26], [x0, 164, wz - 26]], fogged(fireHere && !fireHere.out ? '#3a2a2a' : '#7cb6d8', d));
      if (fireHere?.out) {
        const p = this._proj(x0, 106, wz);
        if (p) { c.save(); this._clipWindow(x0, wz); person(c, p.x, p.y + 8 * p.s, p.s * 1.05, fireHere.shirt, this.time); c.restore(); }
      }
    }
    // Roof slope facing the street, with a chimney.
    this._poly([[x0 - side * 12, h - 6, z0 - 12], [x0 - side * 12, h - 6, z1 + 12], [xr, h + 90, z1 + 12], [xr, h + 90, z0 - 12]], fogged(roof, d));
    const cz = zc + 50, cx = side * (HOUSE_X + 80);
    this._poly([[cx, h + 30, cz], [cx, h + 30, cz + 26], [cx, h + 105, cz + 26], [cx, h + 105, cz]], fogged('#9a5544', d));
  },

  _clipWindow(x0, wz) {
    const c = this.ctx, pts = [[x0, 106, wz - 26], [x0, 106, wz + 26], [x0, 164, wz + 26], [x0, 164, wz - 26]].map((q) => this._proj(...q));
    if (pts.some((p) => !p)) return;
    c.beginPath(); pts.forEach((p) => c.lineTo(p.x, p.y)); c.closePath(); c.clip();
  },

  _shade(hex, k) {
    const [r, g, b] = rgbOf(hex);
    const h2 = (v) => Math.round(v * k).toString(16).padStart(2, '0');
    return `#${h2(r)}${h2(g)}${h2(b)}`;
  },

  _tree(x, z, i) {
    const p = this._proj(x, 0, z); if (!p) return;
    const c = this.ctx, k = p.s, d = p.d;
    rbox(c, p.x - 9 * k, p.y - 120 * k, 18 * k, 120 * k, fogged('#7a5236', d), 4 * k);
    const g = fogged(hash(i, 30) < 0.5 ? '#4f9a46' : '#5caa4e', d);
    oval(c, p.x, p.y - 150 * k, 62 * k, 55 * k, g);
    oval(c, p.x - 35 * k, p.y - 125 * k, 40 * k, 34 * k, g);
    oval(c, p.x + 35 * k, p.y - 128 * k, 42 * k, 36 * k, g);
  },

  _lamp(x, z) {
    const p = this._proj(x, 0, z); if (!p) return;
    const c = this.ctx, k = p.s, d = p.d;
    rbox(c, p.x - 3 * k, p.y - 190 * k, 6 * k, 190 * k, fogged('#4c5560', d), 2 * k);
    oval(c, p.x, p.y - 192 * k, 10 * k, 8 * k, fogged('#fff2b8', d));
  },

  _station() {
    const C = this.cam, c = this.ctx, Z = this.stationZ, d = Z - C.z;
    this._poly([[-520, 0, Z], [520, 0, Z], [520, 300, Z], [-520, 300, Z]], fogged('#d2483c', d));
    this._poly([[-540, 300, Z - 5], [540, 300, Z - 5], [540, 330, Z - 5], [-540, 330, Z - 5]], fogged('#f4efe6', d));
    for (const x of [-300, 0, 300]) {
      this._poly([[x - 110, 0, Z - 2], [x + 110, 0, Z - 2], [x + 110, 190, Z - 2], [x - 110, 190, Z - 2]], fogged('#f4efe6', d));
      for (let r = 0; r < 4; r++) this._poly([[x - 100, 20 + r * 42, Z - 3], [x + 100, 20 + r * 42, Z - 3], [x + 100, 50 + r * 42, Z - 3], [x - 100, 50 + r * 42, Z - 3]], fogged('#c9d6de', d));
    }
    const p = this._proj(0, 250, Z - 4);
    if (p) {
      rbox(c, p.x - 200 * p.s, p.y - 34 * p.s, 400 * p.s, 68 * p.s, fogged('#f4efe6', d), 10 * p.s);
      c.fillStyle = fogged('#c0392b', d); c.font = `800 ${Math.round(46 * p.s)}px ui-rounded, system-ui, sans-serif`; c.textAlign = 'center';
      c.fillText('FIRE STATION', p.x, p.y + 16 * p.s);
    }
  },

  // A fire and the thing that is burning (trash can, doghouse, car). Window and roof fires burn on the house.
  _fire(f, stop) {
    const p = this._proj(f.x, f.y, f.z); if (!p) return;
    const c = this.ctx, k = p.s, d = p.d;
    const g = this._proj(f.x, 0, f.z);
    if (f.host === 'trash' && g) {
      rbox(c, g.x - 24 * k, g.y - 70 * k, 48 * k, 70 * k, fogged('#5f8f73', d), 5 * k);
      rbox(c, g.x - 28 * k, g.y - 76 * k, 56 * k, 10 * k, fogged('#4d7560', d), 4 * k);
      for (const dx of [-12, 0, 12]) rbox(c, g.x + (dx - 2) * k, g.y - 62 * k, 4 * k, 52 * k, fogged('#527d66', d), 2 * k);
    } else if (f.host === 'doghouse' && g) {
      rbox(c, g.x - 40 * k, g.y - 55 * k, 80 * k, 55 * k, fogged('#c9874f', d), 3 * k);
      c.fillStyle = fogged('#9a4c3a', d); c.beginPath(); c.moveTo(g.x - 50 * k, g.y - 52 * k); c.lineTo(g.x, g.y - 90 * k); c.lineTo(g.x + 50 * k, g.y - 52 * k); c.fill();
      oval(c, g.x, g.y - 18 * k, 16 * k, 20 * k, fogged('#3a2a22', d));
      rbox(c, g.x - 16 * k, g.y - 18 * k, 32 * k, 18 * k, fogged('#3a2a22', d), 0);
    } else if (f.host === 'car' && g) {
      const col = fogged(f.side < 0 ? '#3f86c8' : '#f2c14e', d);
      rbox(c, g.x - 62 * k, g.y - 56 * k, 124 * k, 44 * k, col, 12 * k);
      rbox(c, g.x - 44 * k, g.y - 84 * k, 88 * k, 34 * k, col, 12 * k);
      rbox(c, g.x - 36 * k, g.y - 78 * k, 72 * k, 22 * k, fogged('#bfe2f2', d), 6 * k);
      oval(c, g.x - 40 * k, g.y - 34 * k, 8 * k, 6 * k, fogged('#ff6a5a', d)); oval(c, g.x + 40 * k, g.y - 34 * k, 8 * k, 6 * k, fogged('#ff6a5a', d));
      for (const dx of [-44, 44]) rbox(c, g.x + (dx - 12) * k, g.y - 16 * k, 24 * k, 16 * k, '#2b333b', 5 * k);
    }
    // Flames, shrinking as water hits them, or a puff of smoke and a friend when out.
    if (!f.out) {
      const scr = f.scr;
      flame(c, p.x, p.y, f.R * k * scr.scale, this.time, f.seed);
    } else {
      const t = this.time - f.outT;
      if (t < 2.5) {
        const a = clamp(1 - t / 2.5, 0, 1);
        oval(c, p.x, p.y - f.R * k * (0.6 + t * 0.6), f.R * k * (0.5 + t * 0.3), f.R * k * (0.4 + t * 0.25), `rgba(220,225,230,${0.6 * a})`);
      }
      const tt = this.time;
      if (f.friend === 'cat') cat(c, p.x, p.y + 4 * k, k * 1.2, f.color, tt);
      else if (f.friend === 'puppy' && g) puppy(c, g.x + 46 * k, g.y, k * 1.1, tt);
      else if (f.friend === 'bird') bird(c, p.x, p.y - 2 * k, k * 1.3, tt);
      else if (f.host === 'car' && g) person(c, g.x + f.side * -80 * k, g.y, k * 1.2, f.shirt, tt);
      if (t < 2.8 && t > 0.3) this._bubble(p.x, p.y - f.R * k * 1.6, f.thanks);
    }
  },

  _bubble(x, y, text) {
    const c = this.ctx, fs = Math.round(clamp(this.cam.H * 0.032, 14, 40));
    c.font = `800 ${fs}px ui-rounded, system-ui, sans-serif`;
    const w = c.measureText(text).width + fs, h = fs * 1.6;
    rbox(c, x - w / 2, y - h, w, h, 'rgba(255,255,255,0.95)', h / 2);
    c.fillStyle = 'rgba(255,255,255,0.95)'; c.beginPath(); c.moveTo(x - 6, y - 1); c.lineTo(x, y + 9); c.lineTo(x + 6, y - 1); c.fill();
    c.fillStyle = '#c0392b'; c.textAlign = 'center'; c.fillText(text, x, y - h * 0.3);
  },

  // Each burning fire wears a big number badge with that many dots; the one to do next glows.
  _drawBadges() {
    const stop = this.stops[this.stopIdx];
    if (!stop) return;
    const c = this.ctx, H = this.cam.H;
    for (const f of stop.fires) {
      if (f.out || !f.scr) continue;
      if (f.scr.by > H * 1.1 || f.z - this.cam.z > 1700) continue;
      const cur = this.phase === 'stop' && f.num === stop.next;
      const rb = clamp(f.R * f.scr.r / f.R * 0.62, H * 0.045, H * 0.085);
      const x = f.scr.x, y = Math.max(H * 0.13 + rb, f.scr.by - f.scr.r * 1.95 - rb);
      if (cur) {
        const pulse = 1 + Math.sin(this.time * 6) * 0.08;
        oval(c, x, y, rb * 1.35 * pulse, rb * 1.35 * pulse, 'rgba(255,214,64,0.55)');
      }
      oval(c, x, y, rb, rb, cur ? '#ffd640' : '#ffffff');
      c.lineWidth = rb * 0.12; c.strokeStyle = cur ? '#c0392b' : '#4c6175';
      c.beginPath(); c.arc(x, y, rb, 0, Math.PI * 2); c.stroke();
      c.fillStyle = '#23303d'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      c.font = `900 ${Math.round(rb * 1.15)}px ui-rounded, system-ui, sans-serif`;
      c.fillText(String(f.num), x, y + rb * 0.22);
      // Dots under the numeral: as many as the number.
      const dr = rb * 0.13, gap = dr * 2.7, n = f.num;
      for (let i = 0; i < n; i++) oval(c, x + (i - (n - 1) / 2) * gap, y + rb * 0.62, dr, dr, cur ? '#c0392b' : '#4c6175');
    }
  },

  _silhouette(c, input) {
    const player = input.player;
    const { vw, vh } = input.view || {};
    if (settings.feed === 'off' || !player?.present || !player.lm || !(vw > 0 && vh > 0)) return;
    const { W, H } = this.cam;
    const scale = Math.min(W * 0.8 / vw, H * 0.8 / vh);
    const ox = (W - vw * scale) / 2, oy = H * 0.12 + (H * 0.8 - vh * scale) / 2;
    const pts = player.lm.map((p) => ({ x: ox + p.x * scale, y: oy + p.y * scale, ok: p.v >= 0.5 && Number.isFinite(p.x) && Number.isFinite(p.y) }));
    const ok = (i) => pts[i]?.ok;
    const width = Math.max(10, Math.min(34, (player.metrics?.scale || 80) * scale * 0.32));
    c.save(); c.globalAlpha = 0.22; c.fillStyle = '#1f3a52'; c.strokeStyle = '#1f3a52';
    c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    for (const [a, b] of [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]]) {
      if (!ok(a) || !ok(b)) continue;
      c.moveTo(pts[a].x, pts[a].y); c.lineTo(pts[b].x, pts[b].y);
    }
    c.stroke();
    if ([11, 12, 24, 23].every(ok)) { c.beginPath(); [11, 12, 24, 23].forEach((i) => c.lineTo(pts[i].x, pts[i].y)); c.closePath(); c.fill(); }
    if (ok(0)) { c.beginPath(); c.ellipse(pts[0].x, pts[0].y, width * 0.8, width, 0, 0, Math.PI * 2); c.fill(); }
    c.restore();
  },

  _drawStream() {
    if (this.spray < 0.05 || !this.hit) return;
    const c = this.ctx, H = this.cam.H, can = this._cannon();
    const hx = this.hit.x, hy = this.hit.y;
    const dist = Math.hypot(hx - can.tx, hy - can.ty);
    const cx = (can.tx + hx) / 2, cy = Math.min(can.ty, hy) - dist * 0.25;
    const a = this.spray;
    c.save();
    c.lineCap = 'round';
    for (const [w, col] of [[H * 0.032, `rgba(120,200,255,${0.35 * a})`], [H * 0.018, `rgba(170,230,255,${0.75 * a})`], [H * 0.006, `rgba(255,255,255,${0.8 * a})`]]) {
      c.lineWidth = w; c.strokeStyle = col;
      c.beginPath(); c.moveTo(can.tx, can.ty); c.quadraticCurveTo(cx, cy, hx, hy); c.stroke();
    }
    // Droplets running along the stream and a splash where it lands.
    for (let i = 0; i < 16; i++) {
      const t = ((this.time * 1.8 + i / 16) % 1), u = 1 - t;
      const x = u * u * can.tx + 2 * u * t * cx + t * t * hx, y = u * u * can.ty + 2 * u * t * cy + t * t * hy;
      oval(c, x + Math.sin(i * 7) * H * 0.008, y + Math.cos(i * 5) * H * 0.008, H * 0.006, H * 0.006, `rgba(235,250,255,${0.85 * a})`);
    }
    const sr = this.M.splash * H;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + this.time * 3, rr = sr * (0.4 + ((this.time * 2 + i * 0.37) % 1) * 0.7);
      oval(c, hx + Math.cos(ang) * rr, hy + Math.sin(ang) * rr * 0.7, H * 0.007, H * 0.01, `rgba(220,245,255,${0.7 * a})`);
    }
    oval(c, hx, hy, sr * 0.45, sr * 0.35, `rgba(200,240,255,${0.35 * a})`);
    c.restore();
  },

  _drawParts() {
    const c = this.ctx;
    for (const p of this.parts) oval(c, p.x, p.y, p.r, p.r * 0.8, `rgba(235,238,242,${0.55 * p.life})`);
    // Stars flying up to the counter.
    const { W, H } = this.cam;
    for (const s of this.fly) {
      const t = s.t, e = t * t * (3 - 2 * t);
      const x = lerp(s.x, H * 0.07, e), y = lerp(s.y, H * 0.25, e) - Math.sin(t * Math.PI) * H * 0.12;
      c.fillStyle = '#ffcc33'; starPath(c, x, y, H * (0.05 - t * 0.02)); c.fill();
    }
  },

  _drawForeground() {
    const c = this.ctx, { W, H } = this.cam;
    const sway = this.v > 5 ? Math.sin(this.time * 11) * H * 0.003 : 0;
    c.save(); c.translate(0, sway + (this.brakeDip || 0) * H * 0.01);
    // Deck of the truck.
    c.fillStyle = '#c9cdd2';
    c.beginPath(); c.moveTo(W * 0.08, H * 1.02); c.lineTo(W * 0.2, H * 0.84); c.lineTo(W * 0.8, H * 0.84); c.lineTo(W * 0.92, H * 1.02); c.fill();
    c.strokeStyle = '#a7adb4'; c.lineWidth = H * 0.004;
    for (let i = 1; i < 6; i++) { const y = H * (0.84 + i * 0.033); const k = (y - H * 0.84) / (H * 0.18); c.beginPath(); c.moveTo(W * (0.2 - 0.12 * k), y); c.lineTo(W * (0.8 + 0.12 * k), y); c.stroke(); }
    // Red side rails.
    c.strokeStyle = '#d8382e'; c.lineWidth = H * 0.022; c.lineCap = 'round';
    for (const s of [-1, 1]) {
      const bx = W / 2 + s * W * 0.43, tx = W / 2 + s * W * 0.31;
      c.beginPath(); c.moveTo(bx, H * 1.02); c.lineTo(bx, H * 0.86); c.lineTo(tx, H * 0.74); c.lineTo(tx, H * 0.84); c.stroke();
    }
    c.beginPath(); c.moveTo(W * 0.42, H * 0.84); c.lineTo(W * 0.42, H * 0.76); c.lineTo(W * 0.58, H * 0.76); c.lineTo(W * 0.58, H * 0.84); c.stroke();
    // Coiled hose on the deck.
    c.strokeStyle = '#e8c481'; c.lineWidth = H * 0.012;
    for (let r = 0; r < 3; r++) { c.beginPath(); c.ellipse(W * 0.66, H * 0.93, H * (0.06 + r * 0.02), H * (0.025 + r * 0.008), 0, 0, Math.PI * 2); c.stroke(); }
    // Spare cannon on the right, resting.
    this._cannonArt(W * 0.75, H * 0.88, -Math.PI / 2 - 0.3, H * 0.12, false);
    // The working cannon follows the aim.
    const can = this._cannon();
    this._cannonArt(can.px, can.py, can.ang, Math.hypot(can.tx - can.px, can.ty - can.py), true);
    // The firefighter, seen from behind, hands on the cannon.
    this._firefighter(can);
    c.restore();
  },

  _cannonArt(px, py, ang, L, main) {
    const c = this.ctx, H = this.cam.H;
    rbox(c, px - H * 0.025, py, H * 0.05, H * 0.16, '#a32a24', H * 0.01);
    oval(c, px, py, H * 0.045, H * 0.03, '#b8322b');
    c.save(); c.translate(px, py); c.rotate(ang);
    rbox(c, -H * 0.03, -H * 0.028, L + H * 0.03, H * 0.056, '#d8382e', H * 0.02);
    rbox(c, L - H * 0.01, -H * 0.034, H * 0.035, H * 0.068, '#b8bec4', H * 0.01);
    rbox(c, L * 0.35, -H * 0.04, H * 0.025, H * 0.08, '#b8322b', H * 0.008);
    c.restore();
    oval(c, px, py - H * 0.035, H * 0.016, H * 0.009, '#d9dde1');
    if (main && this.spray > 0.05) {
      const tx = px + Math.cos(ang) * L, ty = py + Math.sin(ang) * L;
      oval(c, tx, ty, H * 0.02 * this.spray, H * 0.02 * this.spray, 'rgba(220,245,255,0.8)');
    }
  },

  _firefighter(can) {
    const c = this.ctx, { W, H } = this.cam;
    const fx = W * 0.32 + Math.cos(can.ang) * H * 0.02, fy = H * 0.98;
    const u = H / 650;
    c.save(); c.translate(fx, fy); c.scale(u, u);
    // Arms reaching to the cannon's handles.
    const hx = (can.px - fx) / u, hy = (can.py - fy) / u;
    const hx2 = hx + Math.cos(can.ang) * 30, hy2 = hy + Math.sin(can.ang) * 30;
    c.lineCap = 'round'; c.lineWidth = 22; c.strokeStyle = '#e8b93a';
    c.beginPath(); c.moveTo(30, -120); c.quadraticCurveTo(hx * 0.6, hy - 10, hx - 8, hy - 18); c.stroke();
    c.beginPath(); c.moveTo(-30, -118); c.quadraticCurveTo(hx * 0.3, hy + 40, hx2 - 10, hy2 + 4); c.stroke();
    oval(c, hx - 8, hy - 18, 12, 12, '#4a3a2e'); oval(c, hx2 - 10, hy2 + 4, 12, 12, '#4a3a2e');
    // Coat with reflective stripes.
    rbox(c, -52, -150, 104, 160, '#f0be3a', 30);
    rbox(c, -52, -60, 104, 14, '#f7f4d8', 0); rbox(c, -52, -36, 104, 8, '#8a8f95', 0);
    rbox(c, -6, -150, 12, 150, '#d9a62e', 0);
    // Head and helmet from behind.
    oval(c, 0, -168, 30, 30, '#eac6a3');
    oval(c, 0, -178, 62, 16, '#c8322a');
    oval(c, 0, -190, 40, 36, '#e8483c');
    rbox(c, -6, -224, 12, 46, '#c8322a', 6);
    c.restore();
  },

  _drawHelp() {
    const stop = this.stops[this.stopIdx];
    if (this.phase !== 'stop' || !stop || this.stuck < 5) return;
    const cur = stop.fires.find((f) => f.num === stop.next && !f.out);
    if (!cur?.scr) return;
    const c = this.ctx, H = this.cam.H;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
    c.save();
    c.strokeStyle = `rgba(255,220,70,${0.5 + 0.5 * pulse})`; c.lineWidth = H * 0.012;
    c.beginPath(); c.arc(cur.scr.x, cur.scr.y, cur.scr.hitR * (1.2 + pulse * 0.2), 0, Math.PI * 2); c.stroke();
    const from = this.hit || { x: this.cam.W / 2, y: H * 0.6 };
    const dx = cur.scr.x - from.x, dy = cur.scr.y - from.y, d = Math.hypot(dx, dy);
    if (d > cur.scr.hitR * 2) {
      const ux = dx / d, uy = dy / d, x0 = from.x + ux * H * 0.06, x1 = cur.scr.x - ux * cur.scr.hitR * 1.5;
      const y0 = from.y + uy * H * 0.06, y1 = cur.scr.y - uy * cur.scr.hitR * 1.5;
      c.strokeStyle = 'rgba(255,214,64,0.9)'; c.lineWidth = H * 0.02; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      c.fillStyle = 'rgba(255,214,64,0.95)'; c.beginPath();
      c.moveTo(x1 + ux * H * 0.04, y1 + uy * H * 0.04);
      c.lineTo(x1 - uy * H * 0.035, y1 + ux * H * 0.035);
      c.lineTo(x1 + uy * H * 0.035, y1 - ux * H * 0.035);
      c.fill();
    }
    c.restore();
  },

  _drawReticle() {
    if (!this.aim) return;
    const c = this.ctx, H = this.cam.H;
    const r = H * 0.035;
    c.save();
    c.strokeStyle = this.spray > 0.5 ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.6)';
    c.lineWidth = H * 0.006;
    c.setLineDash(this.spray > 0.5 ? [] : [H * 0.012, H * 0.01]);
    c.beginPath(); c.arc(this.aim.x, this.aim.y, r, 0, Math.PI * 2); c.stroke();
    c.restore();
  },

  _drawHUD() {
    // One column down the left edge: stars collected, then a dot per stop and the fire station.
    const c = this.ctx, { H } = this.cam;
    const n = this.stops.length, gap = H * 0.05, x = H * 0.07, top = H * 0.25;
    rbox(c, x - H * 0.05, top - H * 0.05, H * 0.1, H * 0.12 + gap * (n + 1), 'rgba(20,30,50,0.55)', H * 0.05);
    c.fillStyle = '#ffcc33'; starPath(c, x, top, H * 0.035); c.fill();
    c.fillStyle = '#fff'; c.font = `800 ${Math.round(H * 0.04)}px ui-rounded, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(this.stars), x, top + H * 0.055);
    c.textBaseline = 'alphabetic';
    const y0 = top + H * 0.12;
    this.stops.forEach((s, i) => {
      oval(c, x, y0 + i * gap, H * 0.014, H * 0.014, s.done ? '#ffcc33' : i === this.stopIdx ? '#ff6a4a' : 'rgba(255,255,255,0.5)');
    });
    rbox(c, x - H * 0.015, y0 + n * gap - H * 0.015, H * 0.03, H * 0.03, this.phase === 'finish' ? '#ffcc33' : '#e8483c', H * 0.005);
  },
};
