// Big Step Adventure: help a fox along a forest trail by climbing on a real ottoman (or step).
// Climb up and down to get the fox over a wall, jump (or climb) off to drop it from a rock into
// leaves, and stay up high on a stump while a crocodile swims by. Sensing lives in sense.js.
// No-fail: every obstacle waits; reminders, a hint arrow and a "Help the fox" button get you unstuck.

import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { readBody, StepSense } from './sense.js';

const STORE = 'moveArcade.bigStep';
const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } };
const savePrefs = (p) => { try { localStorage.setItem(STORE, JSON.stringify(p)); } catch {} };

const VH = 650; // virtual screen height; width follows the window's shape
const G = 520; // ground line
const GAP = 520; // trail between obstacles
const REPEAT_S = 6, HINT_S = 12;
const SPAN = { wall: 170, ledge: 380, stump: 440 };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, u) => a + (b - a) * u;
const ease = (u) => u * u * (3 - 2 * u);
const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

const LINES = {
  wall: 'A wall! Climb up on your ottoman!',
  ledge: 'A big rock! Climb up on your ottoman!',
  stump: 'A river! Climb up on the stump, and stay up high!',
};

export const bigStep = {
  title: 'Big Step Adventure',

  start(engine) {
    this.engine = engine;
    this.prefs = loadPrefs();
    if (this.prefs.jumps === undefined) this.prefs.jumps = true;
    this.sense = new StepSense();
    if (this.prefs.top) this.sense.top = this.prefs.top;
    this.keys = new Set();
    const L = engine.ui.gameLayer;

    // Prompt bubble: tap to hear it again.
    this.bubble = document.createElement('div');
    this.bubble.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);max-width:70vw;' +
      'padding:14px 30px;border-radius:999px;background:#fff8e6;color:#4a2b12;border:5px solid #f0a64a;' +
      'font:800 clamp(20px,3.2vw,38px) ui-rounded,system-ui,sans-serif;text-align:center;cursor:pointer;' +
      'box-shadow:0 6px 0 #0002';
    this.bubble.addEventListener('click', () => say(this.prompt, { force: true }));
    L.appendChild(this.bubble);

    // Help the fox: a grown-up (or a hovering hand) does the current step.
    const help = document.createElement('div');
    help.style.cssText = 'position:fixed;left:18px;bottom:18px';
    help.innerHTML = '<button class="ma-btn" data-hover data-say="Help the fox">Help the fox</button>';
    help.firstChild.addEventListener('click', () => this._help());
    L.appendChild(help);
    this.helpEl = help;

    // Setup card: grown-up notes and the jumping switch.
    this.card = document.createElement('div');
    this.card.style.cssText = 'position:fixed;left:18px;top:110px;width:min(440px,40vw);padding:20px 24px;' +
      'border-radius:24px;background:#fffaf0ee;color:#4a2b12;font:500 clamp(14px,1.5vw,19px)/1.4 system-ui,sans-serif;' +
      'border:4px solid #e0b27a';
    this.card.innerHTML = `
      <div style="font:800 clamp(22px,2.4vw,32px) ui-rounded,system-ui,sans-serif;margin-bottom:8px">Big Step Adventure</div>
      <div><b>For grown-ups:</b> use a low, sturdy ottoman or step with clear floor all around it.
      Place it where the camera can see it, and stand back so the camera sees you from head to feet.</div>
      <div data-tip style="margin-top:10px;color:#a3410f;font-weight:700"></div>
      <div style="margin-top:14px"><button class="ma-btn" data-hover data-jumps></button></div>`;
    this.tipEl = this.card.querySelector('[data-tip]');
    this.jumpBtn = this.card.querySelector('[data-jumps]');
    this.jumpBtn.addEventListener('click', () => {
      this.prefs.jumps = !this.prefs.jumps;
      savePrefs(this.prefs);
      this._jumpLabel();
      say(this.prefs.jumps ? 'Jumping off is on' : 'Jumping off is off', { force: true });
    });
    this._jumpLabel();
    L.appendChild(this.card);

    // The den: the end of the trail.
    this.results = document.createElement('div');
    this.results.style.cssText = 'position:fixed;left:50%;bottom:40px;transform:translateX(-50%);display:none;gap:18px';
    this.results.innerHTML = '<button class="ma-btn ma-primary" data-hover data-say="Play again">Play again</button>' +
      '<button class="ma-btn" data-hover data-say="Main menu">Main menu</button>';
    const [again, menu] = this.results.querySelectorAll('button');
    again.addEventListener('click', () => this.reset(false));
    menu.addEventListener('click', () => engine.toMenu());
    L.appendChild(this.results);

    this.onKey = (e) => {
      if (e.target.closest?.('input,select,textarea') || !['running', 'grace'].includes(engine.state)) return;
      const k = e.key;
      if (!['ArrowUp', 'ArrowDown', ' '].includes(k)) return;
      e.preventDefault();
      if (e.repeat) return;
      if (k === 'ArrowUp') this._act({ type: 'up' });
      if (k === 'ArrowDown') this._act({ type: 'down' });
      if (k === ' ' && this.up) this._act({ type: 'down', jumped: true });
    };
    addEventListener('keydown', this.onKey);
    this.reset(true);
  },

  stop() {
    removeEventListener('keydown', this.onKey);
  },

  onPause() {
    this.sense.clearTimers();
    this.floorSamples = [];
  },

  _jumpLabel() {
    this.jumpBtn.textContent = this.prefs.jumps ? 'Jumping off: On' : 'Jumping off: Off';
    this.jumpBtn.dataset.say = this.jumpBtn.textContent;
  },

  reset(first) {
    this.kid = !!settings.kidMode;
    this.t = 0;
    this.up = this.sense.on;
    this.fox = { x: 120, y: G, pose: 'idle', face: 1, anim: null };
    this.parts = [];
    this.sparkles = [];
    this.pending = null;
    this.croc = null;
    this.results.style.display = 'none';
    this.helpEl.style.display = 'block';
    // Course: an equal share of each type, the first always a wall, never the same twice in a row.
    const n = this.kid ? 6 : 9;
    let types;
    do {
      const left = { wall: n / 3 - 1, ledge: n / 3, stump: n / 3 };
      types = ['wall'];
      while (types.length < n) {
        const opts = Object.keys(left).filter((x) => left[x] > 0 && x !== types.at(-1));
        if (!opts.length) break;
        const pick = opts[Math.floor(Math.random() * opts.length)];
        left[pick]--;
        types.push(pick);
      }
    } while (types.length < n);
    let x = 520;
    this.obs = types.map((type) => {
      const o = { type, x, done: false };
      x += SPAN[type] + GAP;
      return o;
    });
    this.denX = x + 80;
    this.idx = 0;
    // Setup runs on the first start; "Play again" goes straight to the trail.
    if (first || !this.sense.floor) {
      this.phase = 'setup';
      this.setupStep = 'floor';
      this.floorSamples = [];
      this.card.style.display = 'block';
      this._prompt('Stand next to your ottoman, so I can see you from head to feet.');
    } else this._startTrail();
  },

  _startTrail() {
    this.phase = 'trail';
    this.step = 'walk';
    this.card.style.display = 'none';
    this._prompt('Let’s help the fox get home! Here we go!');
  },

  _prompt(text, speak = true) {
    this.prompt = text;
    this.bubble.textContent = text;
    this.wait = 0;
    this.nextRepeat = REPEAT_S;
    if (speak) say(text, { force: true });
  },

  get obstacle() { return this.obs[this.idx]; },

  // ---------- input: sensed or keyboard climb events ----------
  _act(ev) {
    this.up = ev.type === 'up';
    if (this.phase === 'setup') return this._setupEvent(ev);
    if (this.phase !== 'trail') return;
    const o = this.obstacle;
    switch (this.step) {
      case 'needDown':
        if (ev.type === 'down') { this.step = 'needUp'; this._prompt(LINES[o.type]); }
        break;
      case 'needUp':
        if (ev.type === 'up') this._climbUp(o);
        break;
      case 'climbing':
        this.pending = ev.type === 'down' ? ev : null;
        break;
      case 'top':
        if (ev.type === 'down') this._climbDown(o, ev);
        break;
      case 'hold':
        if (ev.type === 'up') this._prompt('Stay up high! Here comes the crocodile!');
        else if (this.holdLeft > 0) this._prompt('Back up high! The crocodile is waiting.');
        else this._climbDown(o, ev);
        break;
    }
  },

  _setupEvent(ev) {
    if (this.setupStep === 'climb' && ev.type === 'up') {
      this.setupStep = 'measure';
      this.measure = [];
      this.measureT = 0;
      this._prompt('Great! Stand still on top.');
    } else if (this.setupStep === 'measure' && ev.type === 'down') {
      this._finishMeasure();
      this._startTrail();
    } else if (this.setupStep === 'down' && ev.type === 'down') {
      this._startTrail();
    }
  },

  _finishMeasure() {
    const m = this.measure.slice().sort((a, b) => a - b);
    if (m.length >= 5) {
      this.sense.top = clamp(m[Math.floor(m.length / 2)], 0.6, 3);
      this.prefs.top = this.sense.top;
      savePrefs(this.prefs);
    }
  },

  _help() {
    if (this.phase === 'setup') {
      if (this.setupStep === 'floor') {
        const b = this._body();
        if (b) this.sense.setFloor({ footY: b.footY, hipY: b.hipY, scale: b.scale, x: b.x });
        this.setupStep = 'climb';
        this._prompt('Climb up and stand on top of your ottoman!');
      } else if (this.setupStep === 'climb') this._startTrail();
      else this._act({ type: 'down' });
      return;
    }
    if (this.phase !== 'trail') return;
    if (this.step === 'needDown') this._act({ type: 'down' });
    else if (this.step === 'needUp') this._act({ type: 'up' });
    else if (this.step === 'top') this._act({ type: 'down', jumped: this.prefs.jumps && this.obstacle.type === 'ledge' });
    else if (this.step === 'hold') { this.holdLeft = 0; this.up = true; this._act({ type: 'down' }); }
    else if (this.step === 'climbing') this.pending = { type: 'down' };
  },

  _body() {
    const i = this.engine.input;
    const lm = i?.player?.present ? i.player.lm : null;
    return lm ? readBody(lm, i.view.vw, i.view.vh) : null;
  },

  // ---------- fox moves ----------
  _move(tx, ty, dur, arc, pose, done) {
    const f = this.fox;
    f.anim = { fx: f.x, fy: f.y, tx, ty, dur, arc, pose, t: 0, done };
  },

  _climbUp(o) {
    this.step = 'climbing';
    this.pending = null;
    const after = () => {
      if (o.type === 'stump') {
        this.step = 'hold';
        this.holdLeft = this.kid ? 2 : 3;
        this.holdTotal = this.holdLeft;
        this.croc = { x: o.x + SPAN.stump + 160 };
        this._prompt('Stay up high! Here comes the crocodile!');
      } else {
        this.step = 'top';
        this._prompt(o.type === 'wall' ? 'Now climb down the other side!'
          : this.prefs.jumps ? 'Now jump down into the leaves! Ready? Jump!' : 'Now climb down carefully.');
      }
      if (this.pending) {
        const p = this.pending;
        this.pending = null;
        if (o.type !== 'stump') this._climbDown(o, p);
        else this._prompt('Back up high! The crocodile is waiting.');
      }
    };
    if (o.type === 'wall') this._move(o.x + 25, G - 170, 0.9, 30, 'climb', after);
    else if (o.type === 'ledge') this._move(o.x + 150, G - 190, 1.2, 40, 'climb', after);
    else this._move(o.x + 220, G - 150, 0.9, 90, 'air', after);
  },

  _climbDown(o, ev) {
    this.step = 'descending';
    let line, done = () => this._cleared(line);
    if (o.type === 'wall') {
      line = ev.crossed ? 'Over the top! Wow!' : 'You climbed over the wall!';
      if (ev.crossed) this._sparkle(o.x + 120, G - 120, 26);
      this._move(o.x + 125, G, 0.8, 25, 'air', done);
    } else if (o.type === 'ledge') {
      if (ev.jumped && this.prefs.jumps) {
        line = 'Great jump!';
        this._move(o.x + 310, G - 12, 0.9, 120, 'air', () => { this._splash(o.x + 310); done(); });
      } else {
        line = this.prefs.jumps ? 'You climbed down! Next time, try a big jump!' : 'Nice climbing!';
        this._move(o.x + 215, G, 1.1, 8, 'climb', done);
      }
    } else {
      line = 'You crossed the river!';
      this._move(o.x + SPAN.stump + 20, G, 0.9, 90, 'air', done);
    }
  },

  _cleared(line) {
    this.obstacle.done = true;
    this.idx++;
    this.step = 'walk';
    this.croc = null;
    this._sparkle(this.fox.x, this.fox.y - 60, 14);
    this._prompt(line);
  },

  _splash(x) {
    const cols = ['#d9632b', '#e9a23b', '#b8431f', '#f2c14e', '#8c5a2b'];
    for (let i = 0; i < 34; i++) {
      this.parts.push({ x: x + (Math.random() - 0.5) * 60, y: G - 20, vx: (Math.random() - 0.5) * 420,
        vy: -200 - Math.random() * 360, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10,
        life: 1.6 + Math.random() * 0.6, col: cols[i % cols.length] });
    }
  },

  _sparkle(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 80 + Math.random() * 200;
      this.sparkles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: 0.9 + Math.random() * 0.5 });
    }
  },

  // ---------- update ----------
  update(dt, input) {
    this.t += dt;
    const b = input.player?.present ? readBody(input.player.lm, input.view.vw, input.view.vh) : null;
    this.lastBody = b;
    this.sense.update(dt, b, input.t);
    for (const ev of this.sense.events) this._act(ev);

    // Particles.
    for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; p.vx *= 0.98; p.rot += p.vr * dt; p.life -= dt; if (p.y > G + 10) { p.y = G + 10; p.vy = 0; p.vx *= 0.8; } }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const s of this.sparkles) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 120 * dt; s.life -= dt; }
    this.sparkles = this.sparkles.filter((s) => s.life > 0);

    // Fox animation.
    const f = this.fox;
    if (f.anim) {
      const a = f.anim;
      a.t += dt;
      const u = clamp(a.t / a.dur, 0, 1), e = ease(u);
      f.x = lerp(a.fx, a.tx, e);
      f.y = lerp(a.fy, a.ty, e) - Math.sin(u * Math.PI) * a.arc;
      f.pose = a.pose;
      if (u >= 1) { f.anim = null; f.pose = 'idle'; a.done?.(); }
    }

    if (this.phase === 'setup') this._updateSetup(dt, b);
    else if (this.phase === 'trail') this._updateTrail(dt);
    else if (this.phase === 'home') {
      this.homeT += dt;
      if (this.homeT > 2.2 && this.results.style.display === 'none') this.results.style.display = 'flex';
      if (Math.random() < dt * 3) this._sparkle(this.denX + (Math.random() - 0.5) * 200, G - 200 - Math.random() * 80, 6);
    }

    // Reminders while waiting on the player.
    const waiting = this.phase === 'setup' || ['needUp', 'needDown', 'top', 'hold'].includes(this.step);
    if (waiting && this.phase !== 'home') {
      this.wait += dt;
      if (this.wait >= this.nextRepeat) {
        this.nextRepeat += REPEAT_S;
        say(this.prompt, { force: true });
      }
    }
  },

  _updateSetup(dt, b) {
    if (this.setupStep === 'floor') {
      let line = 'Stand next to your ottoman, so I can see you from head to feet.';
      if (b && (b.feet < 2 || !b.head)) line = b.feet < 2 ? 'Step back so I can see your feet.' : 'Step back so I can see your head.';
      if (line !== this.prompt) this._prompt(line);
      if (!b || b.feet < 2 || !b.head || b.hipY == null) { this.floorSamples = []; return; }
      this.floorSamples.push({ ...b, dt });
      let tSum = 0;
      for (const s of this.floorSamples) tSum += s.dt;
      // Standing still for a second: the lower foot hasn't moved much.
      const ys = this.floorSamples.map((s) => s.footY);
      if (Math.max(...ys) - Math.min(...ys) > 0.12 * b.scale) this.floorSamples = this.floorSamples.slice(-3);
      else if (tSum >= 1) {
        const avg = (k) => this.floorSamples.reduce((a, s) => a + s[k], 0) / this.floorSamples.length;
        this.sense.setFloor({ footY: avg('footY'), hipY: avg('hipY'), scale: avg('scale'), x: avg('x') });
        this.sense.top = 0.7; // low bar while measuring the real height
        this.setupStep = 'climb';
        this._prompt('Climb up and stand on top of your ottoman!');
      }
      return;
    }
    if (this.setupStep === 'measure') {
      this.measureT += dt;
      if (b) this.measure.push(this.sense.elev);
      if (this.measureT >= 0.7) {
        this._finishMeasure();
        this.setupStep = 'down';
        this._prompt('Great! Now climb down.');
      }
    }
    // Head out of the top of the picture while up high: a tip for the grown-up (text only).
    const headTip = this.up && b && !b.head;
    this.tipEl.textContent = headTip ? 'Tip: tilt the camera down or move it back, so it can see your head when you stand on top.' : '';
  },

  _updateTrail(dt) {
    const f = this.fox, o = this.obstacle;
    if (this.step === 'walk') {
      const target = o ? o.x + (o.type === 'stump' ? -25 : -50) : this.denX - 70;
      const speed = this.kid ? 135 : 160;
      if (f.x < target) {
        f.x = Math.min(target, f.x + speed * dt);
        f.pose = 'walk';
      }
      if (f.x >= target) {
        f.pose = 'idle';
        if (!o) {
          this.phase = 'home';
          this.homeT = 0;
          this.helpEl.style.display = 'none';
          this._prompt('You made it home! The fox family says thank you! Hooray!');
          this._sparkle(this.denX, G - 140, 40);
          return;
        }
        if (this.up) { this.step = 'needDown'; this._prompt('Climb down first!'); }
        else { this.step = 'needUp'; this._prompt(LINES[o.type]); }
      }
    }
    if (this.step === 'hold' && this.croc) {
      if (this.up && this.holdLeft > 0) {
        this.holdLeft -= dt;
        if (this.holdLeft <= 0) this._prompt('The crocodile swam by! Now hop down.');
      }
      const u = 1 - Math.max(0, this.holdLeft) / this.holdTotal;
      this.croc.x = lerp(o.x + SPAN.stump + 160, o.x - 200, u);
    }
  },

  // ---------- drawing ----------
  render(c, input) {
    const { W, H } = input;
    const k = H / VH, VW = W / k;
    this.VW = VW;
    const camX = this.phase === 'home' ? this.denX - VW * 0.55 : Math.max(0, this.fox.x - VW * 0.33);
    c.save();
    c.scale(k, k);
    this._sky(c, VW, camX);
    c.save();
    c.translate(-camX, 0);
    this._ground(c, camX, VW);
    for (const [i, o] of this.obs.entries()) {
      if (o.x + SPAN[o.type] + 300 < camX || o.x - 300 > camX + VW) continue;
      this._obstacle(c, o, i);
    }
    this._den(c);
    this._drawFox(c, this.fox.x, this.fox.y, this.fox.pose, 1, 1);
    for (const p of this.parts) {
      c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.globalAlpha = clamp(p.life, 0, 1);
      c.fillStyle = p.col; c.beginPath(); c.ellipse(0, 0, 9, 5, 0, 0, Math.PI * 2); c.fill(); c.restore();
    }
    for (const s of this.sparkles) this._star(c, s.x, s.y, 9 * clamp(s.life, 0, 1), '#ffe066');
    if (this._needsArrow()) this._sceneArrow(c);
    c.restore();
    c.restore();
    this._selfView(c, input);
  },

  _needsArrow() {
    return this.wait > HINT_S && (this.phase === 'setup' ? ['climb', 'down'].includes(this.setupStep)
      : ['needUp', 'needDown', 'top', 'hold'].includes(this.step));
  },

  _sceneArrow(c) {
    const f = this.fox, bob = Math.sin(this.t * 6) * 10;
    const down = this.phase === 'setup' ? this.setupStep === 'down' : this.step !== 'needUp' && !(this.step === 'hold' && !this.up);
    this._arrow(c, f.x, f.y - 150 + bob, down, 1.2);
  },

  _arrow(c, x, y, down, s) {
    c.save(); c.translate(x, y); c.scale(s, down ? s : -s);
    c.fillStyle = '#ffd23f'; c.strokeStyle = '#7a4a10'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-14, -30); c.lineTo(14, -30); c.lineTo(14, 0); c.lineTo(30, 0); c.lineTo(0, 30);
    c.lineTo(-30, 0); c.lineTo(-14, 0); c.closePath(); c.fill(); c.stroke(); c.restore();
  },

  _sky(c, VW, camX) {
    const g = c.createLinearGradient(0, 0, 0, G);
    g.addColorStop(0, '#9fd8f2'); g.addColorStop(1, '#e8f5df');
    c.fillStyle = g; c.fillRect(0, 0, VW, VH);
    c.fillStyle = '#fff4b8'; c.beginPath(); c.arc(VW - 120, 90, 46, 0, Math.PI * 2); c.fill();
    // Far hills (slow parallax).
    c.fillStyle = '#a9d39a';
    c.beginPath(); c.moveTo(0, G);
    for (let x = 0; x <= VW + 40; x += 40) c.lineTo(x, G - 150 - Math.sin((x + camX * 0.2) / 170) * 45);
    c.lineTo(VW, G); c.fill();
    // Far trees.
    const off = camX * 0.45, step = 120;
    for (let i = Math.floor(off / step) - 1; i < (off + VW) / step + 1; i++) {
      const x = i * step - off + hash(i) * 50, h = 150 + hash(i + 9) * 90;
      c.fillStyle = '#6f4a2f'; c.fillRect(x - 6, G - 60 - h * 0.3, 12, h * 0.3 + 10);
      c.fillStyle = hash(i + 3) > 0.5 ? '#5d9e56' : '#4f8f4c';
      c.beginPath(); c.moveTo(x, G - 60 - h); c.lineTo(x + 48, G - 60 - h * 0.22); c.lineTo(x - 48, G - 60 - h * 0.22); c.fill();
    }
  },

  _ground(c, camX, VW) {
    c.fillStyle = '#6cab4f'; c.fillRect(camX - 10, G, VW + 20, VH - G);
    c.fillStyle = '#c99a62'; c.fillRect(camX - 10, G, VW + 20, 26); // trail
    c.fillStyle = '#b7884f';
    for (let i = Math.floor(camX / 70); i < (camX + VW) / 70 + 1; i++) {
      c.beginPath(); c.ellipse(i * 70 + hash(i) * 40, G + 12 + hash(i + 1) * 8, 6, 3, 0, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = '#4f8f3a';
    for (let i = Math.floor(camX / 45); i < (camX + VW) / 45 + 1; i++) {
      const x = i * 45 + hash(i + 5) * 30, y = G + 40 + hash(i + 2) * 70;
      c.beginPath(); c.moveTo(x - 7, y); c.lineTo(x - 2, y - 16); c.lineTo(x + 1, y); c.lineTo(x + 5, y - 13); c.lineTo(x + 8, y); c.fill();
    }
  },

  _obstacle(c, o, i) {
    const x = o.x, active = i === this.idx && this.phase === 'trail';
    const glow = active && ['needUp', 'top', 'hold'].includes(this.step);
    if (o.type === 'wall') {
      const h = 170, w = 50;
      if (glow) { c.shadowColor = '#ffe066'; c.shadowBlur = 25 + Math.sin(this.t * 5) * 10; }
      c.fillStyle = '#b5523b'; c.fillRect(x, G - h, w, h);
      c.shadowBlur = 0;
      c.strokeStyle = '#e8c9a8'; c.lineWidth = 2;
      for (let r = 0; r < h / 20; r++) {
        const y = G - h + r * 20;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.stroke();
        const sx = r % 2 ? x + 25 : x + 12;
        c.beginPath(); c.moveTo(sx, y); c.lineTo(sx, y + 20); c.stroke();
        if (r % 2 === 0) { c.beginPath(); c.moveTo(sx + 26, y); c.lineTo(sx + 26, y + 20); c.stroke(); }
      }
      c.fillStyle = '#8a3c2b'; c.fillRect(x - 6, G - h - 12, w + 12, 14);
      c.fillStyle = '#4f8f3a';
      c.beginPath(); c.ellipse(x + 8, G - h - 12, 14, 8, 0, 0, Math.PI * 2); c.ellipse(x + 40, G - h - 12, 12, 7, 0, 0, Math.PI * 2); c.fill();
    } else if (o.type === 'ledge') {
      const h = 190, w = 180;
      if (glow) { c.shadowColor = '#ffe066'; c.shadowBlur = 25 + Math.sin(this.t * 5) * 10; }
      c.fillStyle = '#8f8a86';
      c.beginPath(); c.moveTo(x - 10, G); c.lineTo(x + 8, G - h + 20); c.quadraticCurveTo(x + 20, G - h, x + 50, G - h);
      c.lineTo(x + w - 20, G - h); c.quadraticCurveTo(x + w, G - h + 4, x + w, G - h + 30); c.lineTo(x + w + 6, G); c.closePath(); c.fill();
      c.shadowBlur = 0;
      c.fillStyle = '#a7a29d';
      c.beginPath(); c.ellipse(x + 70, G - h + 50, 40, 20, -0.2, 0, Math.PI * 2); c.ellipse(x + 130, G - 70, 34, 18, 0.3, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#6cab4f'; c.fillRect(x + 30, G - h - 6, w - 50, 10);
      // Leaf pile below the far side.
      const lx = x + 310;
      const cols = ['#d9632b', '#e9a23b', '#b8431f', '#f2c14e'];
      for (let j = 0; j < 40; j++) {
        const a = hash(j + i * 50) * Math.PI, r = 75 * Math.sqrt(hash(j + 7 + i * 50));
        c.fillStyle = cols[j % 4];
        c.beginPath(); c.ellipse(lx + Math.cos(a) * r * 1.2, G - Math.sin(a) * r * 0.55, 12, 6, j, 0, Math.PI * 2); c.fill();
      }
    } else {
      const w = SPAN.stump;
      c.fillStyle = '#4fa3d1';
      c.beginPath(); c.moveTo(x, G); c.quadraticCurveTo(x + 20, G + 60, x + 60, G + 70);
      c.lineTo(x + w - 60, G + 70); c.quadraticCurveTo(x + w - 20, G + 60, x + w, G); c.closePath(); c.fill();
      c.strokeStyle = '#bfe7f7'; c.lineWidth = 3;
      for (let j = 0; j < 5; j++) {
        const wx = x + 60 + ((j * 80 + this.t * 30) % (w - 120));
        c.beginPath(); c.moveTo(wx, G + 30 + (j % 2) * 18); c.quadraticCurveTo(wx + 12, G + 24 + (j % 2) * 18, wx + 24, G + 30 + (j % 2) * 18); c.stroke();
      }
      if (active && this.croc) this._crocodile(c, this.croc.x, G + 34);
      const sx = x + 220;
      if (glow) { c.shadowColor = '#ffe066'; c.shadowBlur = 25 + Math.sin(this.t * 5) * 10; }
      c.fillStyle = '#7a4f2c'; c.fillRect(sx - 38, G - 150, 76, 220);
      c.shadowBlur = 0;
      c.fillStyle = '#d8b07c'; c.beginPath(); c.ellipse(sx, G - 150, 38, 11, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#a77d4c'; c.lineWidth = 2; c.beginPath(); c.ellipse(sx, G - 150, 22, 6, 0, 0, Math.PI * 2); c.stroke();
      c.fillStyle = '#4fa3d1'; c.fillRect(sx - 44, G + 40, 88, 30);
    }
  },

  _crocodile(c, x, y) {
    const sw = Math.sin(this.t * 4) * 4;
    c.fillStyle = '#4c8a3c';
    c.beginPath(); c.ellipse(x, y, 90, 18, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(x - 80, y - 4); c.lineTo(x - 150, y + 2 + sw); c.lineTo(x - 82, y + 10); c.fill(); // snout (facing left)
    c.beginPath(); c.moveTo(x + 80, y); c.quadraticCurveTo(x + 140, y - 6 + sw, x + 170, y + 4); c.quadraticCurveTo(x + 130, y + 12, x + 80, y + 10); c.fill();
    c.fillStyle = '#3c7330';
    for (let j = 0; j < 6; j++) { c.beginPath(); c.moveTo(x - 50 + j * 22, y - 14); c.lineTo(x - 40 + j * 22, y - 26); c.lineTo(x - 30 + j * 22, y - 14); c.fill(); }
    c.fillStyle = '#fff'; c.beginPath(); c.arc(x - 64, y - 16, 9, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#222'; c.beginPath(); c.arc(x - 67, y - 16, 4, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#2b4f24'; c.lineWidth = 3; c.beginPath(); c.arc(x - 110, y + 2, 20, 0.2, 1.2); c.stroke(); // smile
    c.fillStyle = '#bfe7f7'; c.fillRect(x - 160, y + 8, 340, 4);
  },

  _den(c) {
    const x = this.denX;
    c.fillStyle = '#7fb865';
    c.beginPath(); c.moveTo(x - 260, G); c.quadraticCurveTo(x, G - 330, x + 260, G); c.fill();
    c.fillStyle = '#3d2a1a'; c.beginPath(); c.ellipse(x + 20, G - 6, 60, 64, 0, Math.PI, 0); c.fill();
    if (this.phase === 'home') {
      const pop = clamp(this.homeT / 0.6, 0, 1);
      for (const [dx, s, ph] of [[-10, 0.65, 0], [55, 0.55, 1.3]]) {
        const hop = Math.abs(Math.sin(this.homeT * 5 + ph)) * 22 * pop;
        this._drawFox(c, x + dx, G - 2 - hop - (1 - pop) * -40, 'cheer', s, -1);
      }
      c.fillStyle = '#e8742c';
      for (let j = 0; j < 7; j++) {
        c.save(); c.translate(x - 150 + j * 50, G - 250 - Math.sin(this.homeT * 3 + j) * 12);
        c.fillStyle = ['#ff6b6b', '#ffd23f', '#4ecdc4', '#a78bfa'][j % 4];
        c.beginPath(); c.moveTo(0, 0); c.lineTo(20, 0); c.lineTo(10, 26); c.fill(); c.restore();
      }
    }
  },

  // The fox, feet at (x, y). face 1 = right. Poses: idle, walk, climb, air, cheer.
  _drawFox(c, x, y, pose, s, face) {
    const t = this.t;
    c.save();
    c.translate(x, y);
    c.scale(s * face, s);
    let tilt = 0, bob = 0, legA = 0;
    if (pose === 'walk') { legA = Math.sin(t * 12) * 0.6; bob = Math.abs(Math.sin(t * 12)) * 3; }
    if (pose === 'idle') bob = Math.sin(t * 2.5) * 1.5;
    if (pose === 'climb') { tilt = -0.55; legA = Math.sin(t * 14) * 0.5; }
    if (pose === 'air') { tilt = -0.15; legA = 0.8; }
    if (pose === 'cheer') { tilt = -0.25; legA = 0.3; }
    c.translate(0, -bob);
    c.rotate(tilt);
    // Tail.
    c.save(); c.translate(-30, -40); c.rotate(-0.5 + Math.sin(t * 3) * 0.15);
    c.fillStyle = '#e8742c'; c.beginPath(); c.ellipse(-26, 0, 32, 14, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff6ea'; c.beginPath(); c.ellipse(-50, 0, 12, 10, 0, 0, Math.PI * 2); c.fill();
    c.restore();
    // Legs.
    c.strokeStyle = '#3b2416'; c.lineWidth = 7; c.lineCap = 'round';
    const leg = (lx, a) => { c.beginPath(); c.moveTo(lx, -28); c.lineTo(lx + Math.sin(a) * 18, -28 + Math.cos(a) * 28); c.stroke(); };
    leg(-18, legA); leg(-10, -legA); leg(14, -legA); leg(22, legA);
    // Body.
    c.fillStyle = '#e8742c'; c.beginPath(); c.ellipse(0, -40, 34, 20, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff6ea'; c.beginPath(); c.ellipse(8, -33, 18, 10, 0, 0, Math.PI * 2); c.fill();
    // Head.
    c.save(); c.translate(30, -62);
    c.fillStyle = '#e8742c';
    c.beginPath(); c.moveTo(-12, -10); c.lineTo(-8, -36); c.lineTo(4, -14); c.fill();
    c.beginPath(); c.moveTo(2, -12); c.lineTo(12, -36); c.lineTo(16, -8); c.fill();
    c.fillStyle = '#3b2416';
    c.beginPath(); c.moveTo(-8, -14); c.lineTo(-7, -30); c.lineTo(0, -15); c.fill();
    c.fillStyle = '#e8742c'; c.beginPath(); c.arc(0, 0, 20, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff6ea';
    c.beginPath(); c.moveTo(4, 2); c.quadraticCurveTo(20, -4, 34, 6); c.quadraticCurveTo(20, 18, 2, 14); c.fill();
    c.fillStyle = '#2a1a10'; c.beginPath(); c.arc(34, 5, 4.5, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(9, -5, 3.6, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(10, -6.5, 1.3, 0, Math.PI * 2); c.fill();
    if (pose === 'cheer' || pose === 'air') { c.strokeStyle = '#2a1a10'; c.lineWidth = 2.5; c.beginPath(); c.arc(20, 10, 6, 0.2, Math.PI - 0.4); c.stroke(); }
    c.restore();
    // Little green backpack (an explorer).
    if (s === 1) { c.fillStyle = '#4f8f4c'; c.beginPath(); c.roundRect(-20, -66, 26, 22, 6); c.fill(); }
    c.restore();
  },

  _star(c, x, y, r, col) {
    if (r <= 0) return;
    c.fillStyle = col; c.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.fill();
  },

  // Bottom-right self view: a silhouette from the whole camera frame (no camera pixels),
  // with the floor line and the ottoman-top line. The top line glows green when you're up there.
  _selfView(c, input) {
    if (settings.feed === 'off') return;
    const { W, H } = input, view = input.view;
    const vw = view.vw || 1280, vh = view.vh || 720;
    const w = Math.min(W * 0.24, 380), h = (w * vh) / vw, x0 = W - w - 16, y0 = H - h - 16;
    const sx = (x) => x0 + (x / vw) * w, sy = (y) => y0 + (y / vh) * h;
    c.save();
    c.beginPath(); c.roundRect(x0, y0, w, h, 16);
    c.fillStyle = '#1d2b36e6'; c.fill(); c.clip();
    const f = this.sense.floor;
    if (f && f.footY != null) {
      const fy = sy(f.footY + 8), ty = sy(f.footY - this.sense.top * f.scale);
      c.fillStyle = '#8a6a4a'; c.fillRect(x0, fy, w, h);
      c.strokeStyle = '#d9c4a8'; c.lineWidth = 3; c.setLineDash([]);
      c.beginPath(); c.moveTo(x0, fy); c.lineTo(x0 + w, fy); c.stroke();
      c.strokeStyle = this.up ? '#5ef07a' : '#ffd23f'; c.lineWidth = this.up ? 6 : 3;
      if (this.up) { c.shadowColor = '#5ef07a'; c.shadowBlur = 16; }
      c.setLineDash(this.up ? [] : [10, 8]);
      c.beginPath(); c.moveTo(x0, ty); c.lineTo(x0 + w, ty); c.stroke();
      c.setLineDash([]); c.shadowBlur = 0;
      if (this._needsArrow()) {
        const down = this.phase === 'setup' ? this.setupStep === 'down' : this.step !== 'needUp' && !(this.step === 'hold' && !this.up);
        const bx = this.lastBody ? sx(this.lastBody.x) + w * 0.14 : x0 + w * 0.8;
        this._arrow(c, Math.min(bx, x0 + w - 24), (down ? fy : ty) - 36 + Math.sin(this.t * 6) * 6, down, 0.7);
      }
    }
    const lm = input.player?.present ? input.player.lm : null;
    if (lm) {
      const pts = lm.map((q) => ({ x: sx(q.x), y: sy(q.y), v: q.v }));
      const vis = (i) => pts[i] && pts[i].v >= 0.5;
      const lw = Math.max(5, Math.hypot(pts[11].x - pts[12].x, pts[11].y - pts[12].y) * 0.32);
      c.fillStyle = c.strokeStyle = this.up ? '#bdf5c8' : '#cfe3f0';
      c.lineCap = 'round'; c.lineJoin = 'round';
      if ([11, 12, 24, 23].every(vis)) {
        c.beginPath(); [11, 12, 24, 23].forEach((i, n) => (n ? c.lineTo : c.moveTo).call(c, pts[i].x, pts[i].y)); c.closePath(); c.fill();
      }
      c.lineWidth = lw;
      for (const [a, b] of [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]]) {
        if (!vis(a) || !vis(b)) continue;
        c.beginPath(); c.moveTo(pts[a].x, pts[a].y); c.lineTo(pts[b].x, pts[b].y); c.stroke();
      }
      if (vis(0)) { c.beginPath(); c.ellipse(pts[0].x, pts[0].y, lw * 0.8, lw, 0, 0, Math.PI * 2); c.fill(); }
    }
    // During setup, say what the camera can't see.
    const b = this.lastBody;
    let miss = '';
    if (this.phase === 'setup' && this.setupStep === 'floor') miss = !b ? 'Can’t see you' : b.feet < 2 ? 'Can’t see your feet' : !b.head ? 'Can’t see your head' : 'Hold still...';
    if (miss) {
      c.fillStyle = '#fff'; c.font = `700 ${Math.round(w / 16)}px system-ui,sans-serif`; c.textAlign = 'center';
      c.fillText(miss, x0 + w / 2, y0 + w / 12);
    }
    c.restore();
    c.strokeStyle = this.up ? '#5ef07a' : '#ffffffcc'; c.lineWidth = 4;
    c.beginPath(); c.roundRect(x0, y0, w, h, 16); c.stroke();
  },
};
