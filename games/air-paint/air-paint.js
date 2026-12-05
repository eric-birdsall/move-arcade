// Air Paint: freeform painting with your hands. No score, no timer, no way to fail.
// Each hand is a brush. Touch a paint pot at the side of the screen to give that hand its colour.
// With hand shapes on (the "Fist moves" setting): make a fist to paint, open your hand to stop, and close
// your hand into a fist on a paint pot to dip the brush in it at once.
// Without them: every raised hand paints; lower a hand to your side to lift the brush.
// Buttons along the top (hover-and-hold): Clear (with Undo), brush size, Paper / See me.
// Mouse and touch paint too (with the right hand's colour), except in ?sim=1 where the mouse is the hand.

import { say } from '../../engine/voice.js';
import { LM } from '../../engine/skeleton.js';

const PICK_S = 0.35; // hold a hand on a paint pot this long to take its colour
const GRIP_HOLD_S = 0.3; // keep painting this long when the hand tracker briefly loses the fist (fast moves)
const REST_BELOW = 1.05; // wrist this many body-scale units below the shoulders…
const REST_SIDE = 1.0; // …and within this far of the body's middle = hand resting, brush up
const MAX_JUMP = 0.25; // a hand that moved more than this (screen heights) in one frame doesn't paint
const UNDO_S = 8;
const PAPER = '#fbf7ee';

const COLORS = [
  { id: 'red', name: 'Red', css: '#ff3b3b' },
  { id: 'orange', name: 'Orange', css: '#ff8a1f' },
  { id: 'yellow', name: 'Yellow', css: '#ffd400' },
  { id: 'green', name: 'Green', css: '#2fd44a' },
  { id: 'blue', name: 'Blue', css: '#2f7bff' },
  { id: 'purple', name: 'Purple', css: '#9b4dff' },
  { id: 'pink', name: 'Pink', css: '#ff5ac8' },
  { id: 'rainbow', name: 'Rainbow', css: null },
];
const RAINBOW = COLORS.length - 1;

const SIZES = [
  { name: 'Small brush', k: 0.016 },
  { name: 'Medium brush', k: 0.032 },
  { name: 'Big brush', k: 0.058 },
];

const STYLE = `
.ap-surface { position: fixed; inset: 0; touch-action: none; cursor: crosshair; }
.ap-pots { position: fixed; top: 19vh; bottom: 3vh; display: flex; flex-direction: column; justify-content: space-between; pointer-events: none !important; }
.ap-pots.ap-left { left: 1.5vw; }
.ap-pots.ap-right { right: 1.5vw; }
.ap-pot { --size: min(16vh, 12vw); width: var(--size); height: var(--size); border-radius: 50%; padding: 0; cursor: pointer;
  border: calc(var(--size) * 0.06) solid rgba(255,255,255,0.35); background: var(--c); position: relative;
  box-shadow: 0 6px 18px rgba(0,0,0,0.45), inset 0 -10px 18px rgba(0,0,0,0.22), inset 0 10px 14px rgba(255,255,255,0.35);
  transition: transform .15s, border-color .15s; }
.ap-pot.ap-rainbow { background: conic-gradient(#ff3b3b, #ffd400, #2fd44a, #2fdcff, #2f7bff, #9b4dff, #ff5ac8, #ff3b3b); }
.ap-pot::after { content: ''; position: absolute; inset: -14%; border-radius: 50%; pointer-events: none;
  background: conic-gradient(#fff calc(var(--fill, 0) * 360deg), transparent 0);
  -webkit-mask: radial-gradient(closest-side, transparent 84%, #000 86%); mask: radial-gradient(closest-side, transparent 84%, #000 86%); }
.ap-pot.ap-on { border-color: #fff; transform: scale(1.1); }
.ap-pot.ap-pop { animation: ap-pop .35s ease-out; }
@keyframes ap-pop { 0% { transform: scale(1.1); } 40% { transform: scale(1.35); } 100% { transform: scale(1.1); } }
.ap-bar { position: fixed; top: 2vh; display: flex; gap: 1.5vw; pointer-events: none !important; }
.ap-bar.ap-left { left: 1.5vw; }
.ap-bar.ap-right { right: 76px; }
.ap-btn { min-width: 0; min-height: 13vh; padding: 10px 26px; font-size: clamp(20px, 3.4vh, 30px); }
.ap-dot { display: inline-block; border-radius: 50%; background: currentColor; }
.ap-cursors { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none !important; }
`;

const rainbowCss = (hue) => `hsl(${hue % 360}, 95%, 58%)`;

export const airPaint = {
  title: 'Air Paint',

  // The engine's glowing hands are replaced by brush cursors while painting; paused screens get them back.
  get drawsHands() {
    const s = this.engine?.state;
    return s === 'running' || s === 'grace';
  },

  start(engine) {
    this.engine = engine;
    if (!document.querySelector('style[data-ap]')) {
      const s = document.createElement('style');
      s.dataset.ap = '';
      s.textContent = STYLE;
      document.head.appendChild(s);
    }
    const kid = !!engine.input?.kidMode;
    // The painting is kept while the arcade is open, so going to the menu and back doesn't lose it.
    this.paint ??= document.createElement('canvas');
    this.pctx = this.paint.getContext('2d');
    this.paper ??= false;
    this.sizeIdx ??= kid ? 2 : 1;
    this.brush = {
      left: { color: 6, hue: 300, wasDown: false, dwell: 0, pot: null, fistT: -9 },
      right: { color: 4, hue: 200, wasDown: false, dwell: 0, pot: null, fistT: -9 },
    };
    this.sparks = [];
    this.inked = this.inked ?? 0; // how much has been painted (screen heights of stroke)
    this.undo = null;
    this.undoT = 0;
    this.elapsed = 0;
    this.hinted = false;
    this.promptT = 5;
    this._buildUI();
    this._syncPots();
    this.fistMode = null; // set on the first update; the hand tracker may still be loading
  },

  // Says how to paint. Called at the start, and again if fist painting turns on or off mid-game.
  _intro(fist) {
    this.promptT = 5;
    if (fist) {
      this.engine.ui.prompt('Make a fist to paint! Open your hand to stop.', { speak: false });
      say('Make a fist to paint! Open your hand to stop. Squeeze a colour to change it.', { force: true });
    } else {
      this.engine.ui.prompt('Paint with your hands!', { speak: false });
      say('Paint with your hands! Touch a colour to change it.', { force: true });
    }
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

    // Mouse / touch painting surface, under everything else. In sim mode the mouse is the right hand instead.
    if (!this.engine.sim) {
      const surf = el('<div class="ap-surface"></div>');
      surf.addEventListener('pointerdown', (e) => {
        surf.setPointerCapture(e.pointerId);
        this.ptr = { x: e.clientX, y: e.clientY };
        this._dab(this.ptr.x, this.ptr.y, this.brush.right);
      });
      surf.addEventListener('pointermove', (e) => {
        if (!this.ptr) return;
        this._stroke(this.ptr.x, this.ptr.y, e.clientX, e.clientY, this.brush.right);
        this.ptr = { x: e.clientX, y: e.clientY };
      });
      const end = () => { this.ptr = null; };
      surf.addEventListener('pointerup', end);
      surf.addEventListener('pointercancel', end);
      layer.appendChild(surf);
    }

    // Paint pots: four on each side, so either hand can reach every colour by stretching out sideways.
    this.pots = [];
    for (const [cls, ids] of [['ap-left', [0, 1, 2, 3]], ['ap-right', [4, 5, 6, 7]]]) {
      const col = el(`<div class="ap-pots ${cls}"></div>`);
      for (const i of ids) {
        const c = COLORS[i];
        const pot = el(`<button class="ap-pot ${i === RAINBOW ? 'ap-rainbow' : ''}" aria-label="${c.name}"></button>`);
        if (c.css) pot.style.setProperty('--c', c.css);
        pot.dataset.idx = i;
        // A click or tap gives the colour to both hands.
        pot.addEventListener('click', () => { this._pick('left', i, false); this._pick('right', i, true); });
        col.appendChild(pot);
        this.pots.push(pot);
      }
      layer.appendChild(col);
    }

    const left = el('<div class="ap-bar ap-left"></div>');
    this.clearBtn = el('<button class="ma-btn ap-btn" data-hover data-say="Clear"><span>Clear</span></button>');
    this.undoBtn = el('<button class="ma-btn ap-btn ma-hidden" data-hover data-say="Undo"><span>Undo</span></button>');
    this.sizeBtn = el('<button class="ma-btn ap-btn" data-hover><span></span></button>');
    left.append(this.clearBtn, this.undoBtn, this.sizeBtn);
    const right = el('<div class="ap-bar ap-right"></div>');
    this.paperBtn = el('<button class="ma-btn ap-btn" data-hover><span></span></button>');
    right.append(this.paperBtn);
    layer.append(left, right);

    this.clearBtn.addEventListener('click', () => this._clear());
    this.undoBtn.addEventListener('click', () => this._undo());
    this.sizeBtn.addEventListener('click', () => {
      this.sizeIdx = (this.sizeIdx + 1) % SIZES.length;
      this._syncButtons();
      say(SIZES[this.sizeIdx].name, { force: true });
    });
    this.paperBtn.addEventListener('click', () => {
      this.paper = !this.paper;
      this._syncButtons();
      say(this.paper ? 'Paper!' : 'Now you can see yourself!', { force: true });
    });
    this._syncButtons();

    this.cursorCanvas = el('<canvas class="ap-cursors"></canvas>');
    this.cctx = this.cursorCanvas.getContext('2d');
    layer.appendChild(this.cursorCanvas);
  },

  _syncButtons() {
    const s = SIZES[this.sizeIdx];
    const d = Math.round(10 + this.sizeIdx * 9);
    this.sizeBtn.dataset.say = s.name;
    this.sizeBtn.innerHTML = `<span class="ap-dot" style="width:${d}px;height:${d}px"></span><span>Brush</span>`;
    this.paperBtn.dataset.say = this.paper ? 'See me' : 'Paper';
    this.paperBtn.innerHTML = `<span>${this.paper ? 'See me' : 'Paper'}</span>`;
  },

  _syncPots() {
    for (const pot of this.pots) {
      const i = +pot.dataset.idx;
      pot.classList.toggle('ap-on', this.brush.left.color === i || this.brush.right.color === i);
    }
  },

  _pick(side, idx, speak = true) {
    const b = this.brush[side];
    b.color = idx;
    this._syncPots();
    const pot = this.pots.find((p) => +p.dataset.idx === idx);
    pot.classList.remove('ap-pop');
    void pot.offsetWidth; // restart the pop animation
    pot.classList.add('ap-pop');
    if (speak) say(COLORS[idx].name, { force: true });
  },

  _clear() {
    if (this.inked < 0.05) { say('Paint something first!', { force: true }); return; }
    this.undo = document.createElement('canvas');
    this.undo.width = this.paint.width;
    this.undo.height = this.paint.height;
    this.undo.getContext('2d').drawImage(this.paint, 0, 0);
    this._wipe();
    this.undoInked = this.inked;
    this.inked = 0;
    this.undoT = UNDO_S;
    this.undoBtn.classList.remove('ma-hidden');
    // Burst of sparkles so clearing feels like magic, not a mistake.
    for (let i = 0; i < 60; i++) {
      this._spark(Math.random() * this.W, Math.random() * this.H, COLORS[(Math.random() * 7) | 0].css, 1.4);
    }
    say('All clean! Paint something new!', { force: true });
  },

  _undo() {
    if (!this.undo) return;
    this._wipe(this.undo);
    this.inked = this.undoInked;
    this.undo = null;
    this.undoT = 0;
    this.undoBtn.classList.add('ma-hidden');
    say("It's back!", { force: true });
  },

  // Clear the paint canvas (in device pixels, ignoring the CSS-pixel transform), optionally redrawing a copy.
  _wipe(copy = null) {
    const ctx = this.pctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.paint.width, this.paint.height);
    if (copy) ctx.drawImage(copy, 0, 0, this.paint.width, this.paint.height);
    ctx.restore();
  },

  // ---------- painting ----------
  _fitCanvases(W, H) {
    const dpr = this.engine.canvas.width / W;
    const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    if (this.paint.width !== pw || this.paint.height !== ph) {
      // Keep the picture when the window changes size (stretched to the new size).
      let old = null;
      if (this.paint.width && this.paint.height) {
        old = document.createElement('canvas');
        old.width = this.paint.width;
        old.height = this.paint.height;
        old.getContext('2d').drawImage(this.paint, 0, 0);
      }
      this.paint.width = pw;
      this.paint.height = ph;
      if (old) this.pctx.drawImage(old, 0, 0, pw, ph);
    }
    this.pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.cursorCanvas.width !== pw || this.cursorCanvas.height !== ph) {
      this.cursorCanvas.width = pw;
      this.cursorCanvas.height = ph;
    }
    this.cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  },

  _brushColor(b) {
    return b.color === RAINBOW ? rainbowCss(b.hue) : COLORS[b.color].css;
  },

  _width() {
    return SIZES[this.sizeIdx].k * (this.H || innerHeight);
  },

  _stroke(x0, y0, x1, y1, b) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const ctx = this.pctx;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = this._width();
    if (b.color === RAINBOW) {
      // Short pieces so the colour flows smoothly along the stroke.
      const steps = Math.max(1, Math.ceil(len / 6));
      for (let i = 0; i < steps; i++) {
        const a = i / steps, c = (i + 1) / steps;
        ctx.strokeStyle = rainbowCss(b.hue);
        ctx.beginPath();
        ctx.moveTo(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a);
        ctx.lineTo(x0 + (x1 - x0) * c, y0 + (y1 - y0) * c);
        ctx.stroke();
        b.hue += (len / steps) * 0.35;
      }
    } else {
      ctx.strokeStyle = COLORS[b.color].css;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    this.inked += len / (this.H || innerHeight);
    if (Math.random() < Math.min(0.9, len / 25)) this._spark(x1, y1, this._brushColor(b));
  },

  _dab(x, y, b) { this._stroke(x, y, x + 0.01, y, b); },

  _spark(x, y, color, big = 1) {
    if (this.sparks.length > 240) return;
    const a = Math.random() * Math.PI * 2, s = (40 + Math.random() * 120) * big;
    this.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, life: 0.5 + Math.random() * 0.4 * big, max: 0.9 * big, color, r: (3 + Math.random() * 4) * big });
  },

  // A hand hanging down by your side holds the brush up, so you can stop painting without hiding it.
  _resting(side, player) {
    const lm = player?.lm, m = player?.metrics;
    if (!lm || !m) return false;
    const w = lm[side === 'left' ? LM.leftWrist : LM.rightWrist];
    const s = m.scale;
    return w.y > m.shoulderMid.y + REST_BELOW * s && Math.abs(w.x - m.shoulderMid.x) < REST_SIDE * s;
  },

  update(dt, input) {
    const { W, H, hands, player, t } = input;
    this.W = W;
    this.H = H;
    this.elapsed += dt;
    if (input.gripOn !== this.fistMode) {
      this.fistMode = input.gripOn;
      this._intro(this.fistMode);
    }
    this._fitCanvases(W, H);

    const potRects = this.pots.map((p) => ({ p, r: p.getBoundingClientRect() }));
    const btnRects = [...this.engine.ui.gameLayer.querySelectorAll('[data-hover]')]
      .filter((b) => b.offsetParent !== null)
      .map((b) => b.getBoundingClientRect());
    const inside = (r, x, y, pad) => x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;

    const touched = new Set();
    for (const side of ['left', 'right']) {
      const h = hands[side], b = this.brush[side];
      let overPot = null, overBtn = false;
      if (h.visible) {
        overPot = potRects.find(({ r }) => inside(r, h.x, h.y, H * 0.04))?.p || null;
        overBtn = btnRects.some((r) => inside(r, h.x, h.y, 14));
      }
      // Choosing a colour: close the hand into a fist on a pot (instant), or hold the hand on it for a moment.
      if (overPot !== b.pot) { b.pot = overPot; b.dwell = 0; }
      if (overPot) {
        touched.add(overPot);
        const idx = +overPot.dataset.idx;
        if (h.grab) { b.dwell = PICK_S; this._pick(side, idx, b.color !== idx); }
        else if (b.color === idx) b.dwell = PICK_S;
        else if (this.fistMode && h.grip === 'fist') b.dwell = 0; // a painting fist sliding over a pot doesn't pick it
        else {
          b.dwell += dt;
          if (b.dwell >= PICK_S) this._pick(side, idx);
        }
        overPot.style.setProperty('--fill', Math.min(1, b.dwell / PICK_S).toFixed(3));
      }

      // Brush down: a fist (held through short tracker drop-outs), or any raised hand without hand shapes.
      if (h.grip === 'fist') b.fistT = t;
      else if (h.grip === 'open') b.fistT = -9;
      b.resting = h.visible && this._resting(side, player);
      const wantsPaint = this.fistMode ? t - b.fistT < GRIP_HOLD_S : !b.resting;
      const down = h.visible && wantsPaint && !overPot && !overBtn;
      if (down) {
        const jump = Math.hypot(h.x - h.px, h.y - h.py) / H;
        if (b.wasDown && jump < MAX_JUMP) this._stroke(h.px, h.py, h.x, h.y, b);
        else if (!b.wasDown) this._dab(h.x, h.y, b);
      }
      b.wasDown = down;
      b.down = down;
    }
    for (const p of this.pots) if (!touched.has(p)) p.style.setProperty('--fill', '0');

    for (const s of this.sparks) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 260 * dt; s.life -= dt;
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);

    if (this.undoT > 0) {
      this.undoT -= dt;
      if (this.undoT <= 0) { this.undo = null; this.undoBtn.classList.add('ma-hidden'); }
    }
    if (this.promptT > 0) {
      this.promptT -= dt;
      if (this.promptT <= 0) this.engine.ui.prompt(null);
    }
    // Gentle nudge if nothing has been painted after a while (e.g. hands stayed down).
    if (!this.hinted && this.elapsed > 8 && this.inked < 0.2) {
      this.hinted = true;
      say(this.fistMode ? 'Squeeze your hand into a fist, then move it to paint!' : 'Lift your hand up and wave it to paint!');
    }
  },

  // ---------- drawing ----------
  render(ctx, input) {
    const { W, H, hands } = input;
    if (this.paper) {
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.paint.width) ctx.drawImage(this.paint, 0, 0, W, H);

    for (const s of this.sparks) {
      ctx.globalAlpha = Math.max(0, Math.min(1, s.life / 0.3));
      ctx.fillStyle = s.color;
      this._star(ctx, s.x, s.y, s.r);
    }
    ctx.globalAlpha = 1;

    // Brush cursors, on their own canvas above the paint pots and buttons.
    const c = this.cctx;
    if (!c) return;
    c.clearRect(0, 0, W, H);
    const rad = this._width() / 2;
    for (const side of ['left', 'right']) {
      const h = hands[side], b = this.brush[side];
      if (!h.visible) continue;
      const color = this._brushColor(b);
      c.save();
      if (b.down) {
        c.fillStyle = color;
        c.beginPath();
        c.arc(h.x, h.y, rad, 0, Math.PI * 2);
        c.fill();
        c.lineWidth = 3;
        c.strokeStyle = this.paper ? 'rgba(0,0,0,0.5)' : '#fff';
        c.beginPath();
        c.arc(h.x, h.y, rad + 4, 0, Math.PI * 2);
        c.stroke();
      } else {
        // Brush lifted: a hollow ring in the brush colour.
        const r = Math.max(rad, H / 40) + 6;
        c.globalAlpha = 0.85;
        c.lineWidth = 6;
        c.strokeStyle = color;
        c.setLineDash([10, 8]);
        c.beginPath();
        c.arc(h.x, h.y, r, 0, Math.PI * 2);
        c.stroke();
        c.setLineDash([]);
        c.fillStyle = color;
        c.beginPath();
        c.arc(h.x, h.y, 5, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }
  },

  _star(ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, q = i % 2 ? r * 0.4 : r;
      ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    ctx.closePath();
    ctx.fill();
  },
};
