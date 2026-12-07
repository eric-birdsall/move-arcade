import { artRevision } from '../../engine/reused-art.js';
// Scratch Magic: like a black scratch-art pad. Wave a hand (your wooden stick) to scratch away the black
// and find the rainbow picture hidden underneath. No score, no timer, no way to fail.
// Any raised hand scratches; a hand hanging by your side lifts the stick. Mouse and touch scratch too
// (except in ?sim=1, where the mouse is the hand).
// When most of the black is gone, the rest melts away, the picture is named, and a Next picture button appears.
// If scratching stalls, a twinkle points at a patch that is still black.

import { say } from '../../engine/voice.js';
import { LM } from '../../engine/skeleton.js';
import { PICTURES, drawUnder } from './pictures.js';

const GX = 64, GY = 36; // coverage grid: how much of the black is gone
const REST_BELOW = 1.05; // wrist this far (body units) below the shoulders and…
const REST_SIDE = 1.0; // …this close to the body's middle = hand resting, stick up
const MAX_JUMP = 0.25; // a hand that moved more than this (screen heights) in one frame doesn't scratch
const STALL_S = 6; // no progress for this long → point at a black patch
const COVER = '#0c0b10';

const TOOLS = [
  { name: 'Thin stick', k: 0.03 },
  { name: 'Big stick', k: 0.055 },
  { name: 'Scraper', k: 0.09 },
];

const STYLE = `
.sm-surface { position: fixed; inset: 0; touch-action: none; cursor: crosshair; }
.sm-bar { position: fixed; top: 2vh; left: 1.5vw; display: flex; gap: 1.5vw; pointer-events: none !important; }
.sm-btn { min-width: 0; min-height: 13vh; padding: 10px 26px; font-size: clamp(20px, 3.4vh, 30px); }
.sm-next { position: fixed; left: 50%; bottom: 5vh; transform: translateX(-50%); min-height: 16vh; padding: 14px 44px;
  font-size: clamp(26px, 4.4vh, 40px); pointer-events: auto; }
.sm-dot { display: inline-block; border-radius: 50%; background: #c99a5b; border: 2px solid #fff; }
.sm-cursors { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none !important; }
`;

const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export const scratchMagic = {
  title: 'Scratch Magic',

  // The engine's hand glows are replaced by wooden sticks while playing; paused screens get them back.
  get drawsHands() {
    const s = this.engine?.state;
    return s === 'running' || s === 'grace';
  },

  start(engine) {
    this.engine = engine;
    if (!document.querySelector('style[data-sm]')) {
      const s = document.createElement('style');
      s.dataset.sm = '';
      s.textContent = STYLE;
      document.head.appendChild(s);
    }
    this.kid = !!engine.input?.kidMode;
    this.under ??= document.createElement('canvas');
    this.cover ??= document.createElement('canvas');
    this.uctx = this.under.getContext('2d');
    this.cvx = this.cover.getContext('2d');
    this.toolIdx ??= this.kid ? 2 : 1;
    this.order ??= shuffle([...PICTURES.keys()]);
    this.picN ??= 0;
    this.sticks = { left: { was: false }, right: { was: false } };
    this.sparks = [];
    this.flakes = [];
    this._buildUI();
    this._newPicture(false);
    this.engine.ui.prompt('Scratch off the black!', { speak: false });
    say('Scratch away the black to find the hidden picture!', { force: true });
    this.promptT = 5;
  },

  stop() {
    this.engine?.ui.prompt(null);
    this.ptr = null;
  },

  // ---------- DOM ----------
  _buildUI() {
    const layer = this.engine.ui.gameLayer;
    const el = (html) => {
      const d = document.createElement('div');
      d.innerHTML = html.trim();
      return d.firstChild;
    };

    if (!this.engine.sim) {
      const surf = el('<div class="sm-surface"></div>');
      surf.addEventListener('pointerdown', (e) => {
        surf.setPointerCapture(e.pointerId);
        this.ptr = { x: e.clientX, y: e.clientY };
        this._scratch(this.ptr.x, this.ptr.y, this.ptr.x + 0.01, this.ptr.y);
      });
      surf.addEventListener('pointermove', (e) => {
        if (!this.ptr) return;
        this._scratch(this.ptr.x, this.ptr.y, e.clientX, e.clientY);
        this.ptr = { x: e.clientX, y: e.clientY };
      });
      const end = () => { this.ptr = null; };
      surf.addEventListener('pointerup', end);
      surf.addEventListener('pointercancel', end);
      layer.appendChild(surf);
    }

    const bar = el('<div class="sm-bar"></div>');
    this.toolBtn = el('<button class="ma-btn sm-btn" data-hover><span></span></button>');
    bar.append(this.toolBtn);
    layer.append(bar);
    this.toolBtn.addEventListener('click', () => {
      this.toolIdx = (this.toolIdx + 1) % TOOLS.length;
      this._syncTool();
      say(TOOLS[this.toolIdx].name, { force: true });
    });
    this._syncTool();

    this.nextBtn = el('<button class="ma-btn sm-next ma-hidden" data-hover data-say="Next picture"><span>Next picture</span></button>');
    this.nextBtn.addEventListener('click', () => this._newPicture(true));
    layer.append(this.nextBtn);

    this.cursorCanvas = el('<canvas class="sm-cursors"></canvas>');
    this.cctx = this.cursorCanvas.getContext('2d');
    layer.appendChild(this.cursorCanvas);
  },

  _syncTool() {
    const t = TOOLS[this.toolIdx];
    const d = Math.round(10 + this.toolIdx * 9);
    this.toolBtn.dataset.say = t.name;
    this.toolBtn.innerHTML = `<span class="sm-dot" style="width:${d}px;height:${d}px"></span><span>Stick</span>`;
  },

  // ---------- picture ----------
  _newPicture(advance) {
    if (advance) this.picN++;
    this.pic = PICTURES[this.order[this.picN % this.order.length]];
    this.grid = new Uint8Array(GX * GY);
    this.done = 0;
    this.phase = 'scratch'; // → 'reveal' (black melting) → 'shown'
    this.revealT = 0;
    this.lastGain = 0;
    this.stallT = 0;
    this.hint = null;
    this.saidHalf = false;
    this.saidAlmost = false;
    this.nudged = false;
    this.elapsed = 0;
    this.dirtyUnder = true;
    this.dirtyCover = true;
    this.nextBtn?.classList.add('ma-hidden');
    this.toolBtn?.classList.remove('ma-hidden');
    if (advance) say('A new picture! Scratch, scratch, scratch!', { force: true });
  },

  _fit(W, H) {
    const dpr = this.engine.canvas.width / W;
    const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    if (this.under.width !== pw || this.under.height !== ph) {
      this.under.width = pw;
      this.under.height = ph;
      this.dirtyUnder = true;
      // Keep what's been scratched when the window changes size (stretched to the new size).
      if (!this.dirtyCover && this.cover.width) {
        const old = document.createElement('canvas');
        old.width = this.cover.width;
        old.height = this.cover.height;
        old.getContext('2d').drawImage(this.cover, 0, 0);
        this.cover.width = pw;
        this.cover.height = ph;
        this.cvx.drawImage(old, 0, 0, pw, ph);
      } else {
        this.cover.width = pw;
        this.cover.height = ph;
        this.dirtyCover = true;
      }
    }
    if (this.cursorCanvas.width !== pw || this.cursorCanvas.height !== ph) {
      this.cursorCanvas.width = pw;
      this.cursorCanvas.height = ph;
    }
    for (const c of [this.uctx, this.cvx, this.cctx]) c.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Refresh cached artwork after an SVG loads, preserving the scratch cover.
    if (this.artRevision !== artRevision()) {
      this.artRevision = artRevision(); this.dirtyUnder = true;
    }
    if (this.dirtyUnder) {
      this.dirtyUnder = false;
      this.uctx.clearRect(0, 0, W, H);
      drawUnder(this.uctx, W, H, this.pic, this.order[this.picN % this.order.length] + 1);
    }
    if (this.dirtyCover) {
      this.dirtyCover = false;
      const c = this.cvx;
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = COVER;
      c.fillRect(0, 0, W, H);
      // A soft sheen, like the waxy black coating.
      const g = c.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.07)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.02)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
    }
  },

  _width() {
    return TOOLS[this.toolIdx].k * (this.H || innerHeight) * (this.kid ? 1.2 : 1);
  },

  // Scratch a line through the black, mark the grid cells it cleared and throw off a few black flakes.
  _scratch(x0, y0, x1, y1) {
    if (this.phase !== 'scratch' || !this.W) return;
    const w = this._width();
    const c = this.cvx;
    c.globalCompositeOperation = 'destination-out';
    c.lineCap = 'round';
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
    c.globalCompositeOperation = 'source-over';

    const r = w / 2, cw = this.W / GX, ch = this.H / GY;
    const gx0 = Math.max(0, Math.floor((Math.min(x0, x1) - r) / cw));
    const gx1 = Math.min(GX - 1, Math.floor((Math.max(x0, x1) + r) / cw));
    const gy0 = Math.max(0, Math.floor((Math.min(y0, y1) - r) / ch));
    const gy1 = Math.min(GY - 1, Math.floor((Math.max(y0, y1) + r) / ch));
    const dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy || 1;
    const reach = r + Math.min(cw, ch) * 0.25;
    let gained = 0;
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const i = gy * GX + gx;
        if (this.grid[i]) continue;
        const px = (gx + 0.5) * cw, py = (gy + 0.5) * ch;
        const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len2));
        if (Math.hypot(px - x0 - dx * t, py - y0 - dy * t) <= reach) {
          this.grid[i] = 1;
          gained++;
        }
      }
    }
    if (gained) {
      this.done += gained;
      this.lastGain = this.elapsed;
      if (this.hint && this.grid[this.hint.i]) this.hint = null;
    }
    const len = Math.sqrt(len2);
    if (gained && Math.random() < Math.min(0.9, len / 20)) this._flake(x1, y1);
  },

  _flake(x, y) {
    if (this.flakes.length > 200) return;
    const a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 90;
    this.flakes.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.6 + Math.random() * 0.5,
      r: 2 + Math.random() * 3.5, rot: Math.random() * 6 });
  },

  _spark(x, y, big = 1) {
    if (this.sparks.length > 260) return;
    const a = Math.random() * Math.PI * 2, s = (60 + Math.random() * 180) * big;
    this.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: 0.7 + Math.random() * 0.6,
      color: `hsl(${(Math.random() * 360) | 0}, 95%, 65%)`, r: (4 + Math.random() * 5) * big });
  },

  // A hand hanging down by your side holds the stick up.
  _resting(side, player) {
    const lm = player?.lm, m = player?.metrics;
    if (!lm || !m) return false;
    const w = lm[side === 'left' ? LM.leftWrist : LM.rightWrist];
    const s = m.scale;
    return w.y > m.shoulderMid.y + REST_BELOW * s && Math.abs(w.x - m.shoulderMid.x) < REST_SIDE * s;
  },

  // The still-black spot with the most black around it.
  _blackestSpot() {
    let best = -1, bi = -1;
    for (let gy = 0; gy < GY; gy++) {
      for (let gx = 0; gx < GX; gx++) {
        if (this.grid[gy * GX + gx]) continue;
        let n = 0;
        for (let y = Math.max(0, gy - 4); y <= Math.min(GY - 1, gy + 4); y++) {
          for (let x = Math.max(0, gx - 4); x <= Math.min(GX - 1, gx + 4); x++) if (!this.grid[y * GX + x]) n++;
        }
        n += Math.random() * 0.5;
        if (n > best) { best = n; bi = gy * GX + gx; }
      }
    }
    if (bi < 0) return null;
    return { i: bi, x: ((bi % GX) + 0.5) / GX, y: (Math.floor(bi / GX) + 0.5) / GY, t: 0 };
  },

  update(dt, input) {
    const { W, H, hands, player } = input;
    this.W = W;
    this.H = H;
    this.elapsed += dt;
    this._fit(W, H);

    if (this.phase === 'scratch') {
      for (const side of ['left', 'right']) {
        const h = hands[side], st = this.sticks[side];
        const down = h.visible && !this._resting(side, player);
        if (down) {
          const jump = Math.hypot(h.x - h.px, h.y - h.py) / H;
          if (st.was && jump < MAX_JUMP) this._scratch(h.px, h.py, h.x, h.y);
          else if (!st.was) this._scratch(h.x, h.y, h.x + 0.01, h.y);
        }
        st.was = down;
        st.down = down;
      }

      const frac = this.done / (GX * GY);
      const goal = this.kid ? 0.75 : 0.88;
      if (!this.saidHalf && frac > 0.35) { this.saidHalf = true; say('What could it be? Keep scratching!'); }
      if (!this.saidAlmost && frac > goal - 0.15) { this.saidAlmost = true; say('Almost there!'); }
      if (!this.nudged && this.elapsed > 8 && frac < 0.02) {
        this.nudged = true;
        say('Lift your hand up and wave it to scratch!');
      }
      if (frac >= goal) {
        this.phase = 'reveal';
        this.revealT = 0;
        this.hint = null;
        this.toolBtn.classList.add('ma-hidden');
        for (let i = 0; i < 90; i++) this._spark(Math.random() * W, Math.random() * H, 1.2);
        say(`You found ${this.pic.a}! Hooray!`, { force: true });
      } else if (frac > 0.25 && this.elapsed - this.lastGain > STALL_S && !this.hint) {
        this.hint = this._blackestSpot();
        if (this.hint) say('Scratch over here!');
      }
      if (this.hint) {
        this.hint.t += dt;
        if (this.hint.t > 7) { this.hint = null; this.lastGain = this.elapsed; }
      }
    } else {
      this.revealT += dt;
      if (this.phase === 'reveal' && this.revealT > 1.6) {
        this.phase = 'shown';
        this.nextBtn.classList.remove('ma-hidden');
      }
      if (Math.random() < dt * 6) this._spark(W * (0.25 + Math.random() * 0.5), H * (0.25 + Math.random() * 0.6), 0.7);
    }

    for (const p of this.sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 240 * dt; p.life -= dt; }
    this.sparks = this.sparks.filter((p) => p.life > 0);
    for (const f of this.flakes) { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 520 * dt; f.life -= dt; f.rot += dt * 8; }
    this.flakes = this.flakes.filter((f) => f.life > 0);

    if (this.promptT > 0) {
      this.promptT -= dt;
      if (this.promptT <= 0) this.engine.ui.prompt(null);
    }
  },

  // ---------- drawing ----------
  render(ctx, input) {
    const { W, H, hands, t } = input;
    if (!this.under.width) {
      ctx.fillStyle = COVER;
      ctx.fillRect(0, 0, W, H);
      return;
    }
    ctx.drawImage(this.under, 0, 0, W, H);
    if (this.phase !== 'shown') {
      ctx.globalAlpha = this.phase === 'reveal' ? Math.max(0, 1 - this.revealT / 1.2) : 1;
      ctx.drawImage(this.cover, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    for (const f of this.flakes) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, f.life / 0.3);
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.fillStyle = COVER;
      ctx.fillRect(-f.r, -f.r * 0.5, f.r * 2, f.r);
      ctx.restore();
    }
    for (const p of this.sparks) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 0.3));
      ctx.fillStyle = p.color;
      this._star(ctx, p.x, p.y, p.r);
    }
    ctx.globalAlpha = 1;

    // Twinkle on a patch that is still black.
    if (this.hint) {
      const x = this.hint.x * W, y = this.hint.y * H, pulse = 1 + 0.18 * Math.sin(t * 7);
      ctx.save();
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(255,230,120,0.9)';
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(x, y, H * 0.07 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffe680';
      this._star(ctx, x, y, H * 0.028 * pulse);
      ctx.restore();
    }

    // Wooden sticks, on their own canvas above the buttons.
    const c = this.cctx;
    if (!c) return;
    c.clearRect(0, 0, W, H);
    if (this.phase !== 'scratch') return;
    const rad = this._width() / 2;
    for (const side of ['left', 'right']) {
      const h = hands[side], st = this.sticks[side];
      if (!h.visible) continue;
      this._drawStick(c, h.x, h.y, H, side === 'left' ? -1 : 1, st.down, rad);
    }
  },

  _drawStick(c, x, y, H, dir, down, rad) {
    const len = H * 0.16, ang = -Math.PI / 2 + dir * 0.55;
    const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
    c.save();
    c.globalAlpha = down ? 1 : 0.6;
    if (down) {
      c.lineWidth = 3;
      c.strokeStyle = 'rgba(255,255,255,0.7)';
      c.beginPath();
      c.arc(x, y, rad + 3, 0, Math.PI * 2);
      c.stroke();
    }
    c.lineCap = 'round';
    c.lineWidth = H * 0.026;
    c.strokeStyle = '#5a3a1a';
    c.beginPath(); c.moveTo(x, y); c.lineTo(ex, ey); c.stroke();
    c.lineWidth = H * 0.018;
    c.strokeStyle = '#d9a66b';
    c.beginPath(); c.moveTo(x, y); c.lineTo(ex, ey); c.stroke();
    c.lineWidth = H * 0.005;
    c.strokeStyle = 'rgba(255,255,255,0.45)';
    c.beginPath();
    c.moveTo(x + dir * H * 0.003, y - H * 0.01);
    c.lineTo(ex + dir * H * 0.003, ey);
    c.stroke();
    c.fillStyle = '#f4dcb4';
    c.beginPath();
    c.arc(x, y, H * 0.009, 0, Math.PI * 2);
    c.fill();
    c.restore();
  },

  _star(ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r;
      ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    ctx.closePath();
    ctx.fill();
  },
};
