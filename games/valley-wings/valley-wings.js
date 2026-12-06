import { say } from '../../engine/voice.js';
import { saveResult, topScores } from '../../engine/storage.js';
import { wingPose, FlapTracker } from './movement.js';
import { settings } from '../../engine/settings.js';

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const mix = (a, b, t) => a + (b - a) * t;
const oval = (c, x, y, rx, ry, color) => {
  c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
};
const box = (c, x, y, w, h, color, r = 8) => {
  c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
};
function text(c, s, x, y, size, color = '#fff4d8') {
  c.fillStyle = color; c.font = `800 ${size}px ui-rounded, system-ui, sans-serif`;
  c.textAlign = 'center'; c.fillText(s, x, y);
}
function star(c, x, y, r, color) {
  c.fillStyle = color; c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5 - Math.PI / 2, d = i % 2 ? r * 0.46 : r;
    c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  c.closePath(); c.fill();
}

export const valleyWings = {
  title: 'Valley Wings',
  get drawsHands() {
    return ['running', 'grace'].includes(this.engine?.state) && this.phase !== 'results';
  },
  start(engine) {
    this.engine = engine;
    engine.ui.prompt(null);
    this.keys = new Set();
    this.results = document.createElement('div');
    this.results.style.cssText = 'position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:#15394ed9;text-align:center';
    this.results.innerHTML = `<div style="background:#fff6e2;color:#244354;border:6px solid #ffc57c;border-radius:32px;padding:28px;max-width:85vw">
      <h2>Welcome home, pilot!</h2><p data-summary style="font-size:24px"></p>
      <div style="display:flex;gap:18px;justify-content:center;flex-wrap:wrap">
        <button class="ma-btn" data-hover data-say="Fly again">Fly again</button>
        <button class="ma-btn" data-hover data-say="Main menu">Main menu</button>
      </div></div>`;
    const [again, menu] = this.results.querySelectorAll('button');
    again.addEventListener('click', () => this.reset());
    menu.addEventListener('click', () => engine.toMenu());
    engine.ui.gameLayer.appendChild(this.results);
    this.onKey = e => {
      if (!['running', 'grace'].includes(engine.state) || this.phase === 'results' || e.target.closest?.('input,select,textarea')) return;
      const k = e.key.toLowerCase();
      if (![' ', 'm', 'a', 'd', 'g', 's', 'arrowdown'].includes(k)) return;
      e.preventDefault(); this.keys.add(k);
      if (!e.repeat && (k === ' ' || k === 'm')) this.keyFlap = true;
    };
    this.onUp = e => this.keys.delete(e.key.toLowerCase());
    this.onBlur = () => { this.keys.clear(); this.keyFlap = false; };
    addEventListener('keydown', this.onKey); addEventListener('keyup', this.onUp); addEventListener('blur', this.onBlur);
    this.reset();
  },
  stop() {
    removeEventListener('keydown', this.onKey); removeEventListener('keyup', this.onUp); removeEventListener('blur', this.onBlur);
    this.results?.remove();
  },
  onPause() {
    this.onBlur(); this.flaps = new FlapTracker(); this.landHold = 0;
    if (this.phase === 'gear') { this.gearSquat = false; this.gearKeyboard = false; }
  },
  onResume() { say(this.message, { force: true }); },
  reset() {
    this.kid = !!this.engine.input?.kidMode;
    this.phase = 'runway'; this.phaseTime = 0; this.time = 0;
    this.takeoffNeed = this.kid ? 4 : 8; this.takeoffFlaps = 0;
    this.totalFlaps = 0; this.stars = 0; this.passes = 0;
    this.x = 0; this.altitude = 0; this.flex = 0; this.bank = 0;
    this.travel = 0; this.flapFlash = 0; this.celebrate = 0;
    this.landHold = 0; this.gearSquat = false; this.gearReady = false; this.gearKeyboard = false;
    this.route = 1;
    try { this.route = Math.max(1, Math.min(6, Number(localStorage.getItem('moveArcade.valleyWings.route')) || 1)); } catch {}
    this.flaps = new FlapTracker(); this.keys.clear(); this.keyFlap = false;
    this.pose = null; this.guiding = false; this.finished = false;
    const length = this.kid ? 4 : 6;
    this.gates = Array.from({ length }, (_, i) => ({
      z: 1250 + i * 1500,
      x: (i % 2 ? 1 : -1) * Math.min(this.kid ? 0.38 : 0.5 + (this.route - 1) * 0.025, 0.65),
      height: i % 2 ? 0.4 : Math.min(0.55 + (this.route - 1) * 0.035 + i * 0.015, 0.78),
      kind: i % 2 ? 'glide' : 'ridge',
      done: false, announced: false,
    }));
    this.finish = this.gates.at(-1).z + 900;
    this.starTrail = this.gates.flatMap(g => [-400, -180, 0].map(d => ({ z: g.z + d, x: g.x, height: g.height, done: false })));
    this.results.style.display = 'none';
    this._cue('Flap both arms down, then up, to build speed and take off!');
  },
  _cue(message) {
    if (message === this.message) return;
    this.message = message; say(message, { force: true });
  },
  _phase(phase, message) {
    this.phase = phase; this.phaseTime = 0; this.landHold = 0; this.keyFlap = false;
    this._cue(message);
  },
  _aligned(g) {
    return Math.abs(this.x - g.x) < (this.kid ? 0.42 : 0.3);
  },
  _finish() {
    if (this.finished) return;
    this.finished = true;
    const stars = this.passes >= this.gates.length - 1 ? 3 : this.passes >= this.gates.length / 2 ? 2 : 1;
    saveResult('valley-wings', { score: this.stars, stars, duration: this.time }, this.kid);
    const best = topScores('valley-wings', this.kid)[0]?.score || this.stars;
    try { localStorage.setItem('moveArcade.valleyWings.route', String(Math.min(6, this.route + 1))); } catch {}
    this.results.querySelector('[data-summary]').textContent = `${this.stars} stars · ${this.totalFlaps} flaps · ${this.passes} / ${this.gates.length} passes · Best: ${best} stars`;
    this.results.style.display = 'flex';
    this._phase('results', 'Beautiful landing! Welcome home, pilot!');
  },
  update(dt, input) {
    if (this.phase === 'results') return;
    this.time += dt; this.phaseTime += dt;
    this.flapFlash = Math.max(0, this.flapFlash - dt); this.celebrate = Math.max(0, this.celebrate - dt);
    this.pose = wingPose(input);
    const flap = this.flaps.update(this.pose, dt) || this.keyFlap;
    this.keyFlap = false;
    const glide = !!this.pose?.glide || this.keys.has('g');
    let lean = input.player?.present ? (input.signals?.lean || 0) : 0;
    if (this.keys.has('a')) lean = -0.85;
    if (this.keys.has('d')) lean = 0.85;
    this.bank += (lean - this.bank) * Math.min(1, dt * 6);
    this.flex += ((this.pose?.flex || (this.flapFlash > 0 ? 0.8 : 0)) - this.flex) * Math.min(1, dt * 10);
    if (flap && ['runway', 'flight'].includes(this.phase)) {
      this.totalFlaps++; this.flapFlash = 0.45;
      if (this.phase === 'runway') this.takeoffFlaps++;
      else this.altitude = clamp(this.altitude + (this.kid ? 0.24 : 0.16), 0.18, 0.95);
    }
    if (this.phase === 'runway') {
      if (this.takeoffFlaps >= this.takeoffNeed) this._phase('takeoff', 'We have lift-off! Spread your wings!');
      return;
    }
    if (this.phase === 'takeoff') {
      this.altitude = Math.min(0.42, this.phaseTime * 0.17);
      if (this.phaseTime > 2.5) this._phase('flight', 'Follow the valley! Lean to bank. Flap to climb!');
      return;
    }
    if (this.phase === 'flight') {
      this.x = clamp(this.x + lean * dt * (this.kid ? 0.6 : 0.85), -1, 1);
      const gate = this.gates.find(g => !g.done);
      const distance = gate ? gate.z - this.travel : Infinity;
      this.guiding = !!gate && this.kid && distance < 750;
      if (this.guiding) this.x += (gate.x - this.x) * Math.min(1, dt * (Math.abs(lean) < 0.12 ? 0.3 : 0.12));
      this.altitude = Math.max(0.18, this.altitude - dt * (glide ? 0.006 : 0.024));
      let advance = dt * (this.kid ? 160 : 205);
      if (gate) {
        if (distance < 1100 && !gate.announced) {
          gate.announced = true;
          this._cue(gate.kind === 'ridge' ? `Mountain pass! Flap to climb and bank ${gate.x < 0 ? 'left' : 'right'}!` : `Gliding break! Arms out. Bank ${gate.x < 0 ? 'left' : 'right'} through the valley!`);
        }
        const highEnough = this.altitude >= gate.height - 0.08;
        const ready = this._aligned(gate) && (gate.kind === 'ridge' ? highEnough : glide);
        // Hold before a low ridge so there is always time to flap over it. Kids get
        // the same help with turns and gliding, without a failure countdown.
        const waiting = gate.kind === 'ridge' ? !highEnough : this.kid && !ready;
        if (distance <= 100 && waiting) {
          advance = 0;
          this._cue(gate.kind === 'ridge' ? 'Flap up high to clear the ridge!' : 'Arms out like wings. Lean toward the golden ring!');
        } else if (distance > 100 && distance - advance < 100 && waiting) advance = distance - 100;
      }
      this.travel += advance;
      for (const g of this.gates) {
        if (g.done || g.z > this.travel) continue;
        g.done = true;
        const cleared = this._aligned(g) && (g.kind === 'ridge' ? this.altitude >= g.height - 0.08 : glide);
        if (cleared) { this.passes++; this.celebrate = 1; this._cue('Beautiful flying!'); }
        else { this._cue('A little bumpy! Keep flying!'); this.celebrate = 0; }
      }
      for (const s of this.starTrail) {
        if (s.done || s.z > this.travel) continue;
        s.done = true;
        // Gliding trails are generous vertically: these sections are arm-rest breaks.
        const near = this._aligned(s) && Math.abs(this.altitude - s.height) < (this.kid ? 0.35 : 0.26);
        if (near) { this.stars++; this.celebrate = 0.7; }
      }
      if (this.travel >= this.finish) this._phase('gear', 'Airfield ahead! Squat gently, then stand to lower your landing gear!');
      return;
    }
    if (this.phase === 'gear') {
      const squat = (input.player?.present && input.signals?.squatting) || this.keys.has('s') || this.keys.has('arrowdown');
      if (squat) this.gearSquat = true;
      if (this.gearSquat && !squat && (input.player?.present || this.gearKeyboard)) {
        this.gearReady = true;
        this._phase('landing', 'Wings out and level! Hold steady for a gentle landing!');
      }
      if (this.keys.has('s') || this.keys.has('arrowdown')) this.gearKeyboard = true;
      return;
    }
    if (this.phase === 'landing') {
      const level = glide && Math.abs(lean) < (this.kid ? 0.35 : 0.2);
      this.landHold = level ? this.landHold + dt : Math.max(0, this.landHold - dt * 0.5);
      this.x += (0 - this.x) * Math.min(1, dt * 2);
      this.altitude = Math.max(0, 0.42 * (1 - this.landHold / (this.kid ? 2 : 3)));
      if (this.landHold >= (this.kid ? 2 : 3)) this._phase('touchdown', 'Touchdown! What a flight!');
    } else if (this.phase === 'touchdown' && this.phaseTime > 2.5) this._finish();
  },
  _project(z, x = 0, height = 0) {
    const q = clamp(1 - (z - this.travel) / 2100, 0, 1.12), p = q * q;
    return { x: 500 + x * (40 + 260 * p), y: 242 + 290 * p - height * 220 * p, s: 0.12 + p * 0.88 };
  },
  _plane(c, x, y) {
    c.save(); c.translate(x, y); c.rotate(this.bank * 0.28);
    const lift = this.flex * 26;
    oval(c, 0, 35 + this.altitude * 90, 47, 9, '#234c5e22');
    c.fillStyle = '#f2a55d'; c.beginPath();
    c.moveTo(-15, -8); c.lineTo(-118, lift + 14); c.lineTo(-112, lift + 31); c.lineTo(-12, 18);
    c.lineTo(12, 18); c.lineTo(112, lift + 31); c.lineTo(118, lift + 14); c.lineTo(15, -8); c.closePath(); c.fill();
    c.strokeStyle = '#ffe0a3'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(-105, lift + 18); c.lineTo(-24, 2); c.moveTo(105, lift + 18); c.lineTo(24, 2); c.stroke();
    oval(c, 0, 0, 18, 52, '#fff1c6'); oval(c, 0, -19, 11, 20, '#6bbcd1');
    c.fillStyle = '#e37559'; c.beginPath(); c.moveTo(-9, 29); c.lineTo(-44, 48); c.lineTo(-44, 57); c.lineTo(44, 57); c.lineTo(44, 48); c.lineTo(9, 29); c.fill();
    box(c, -5, 19, 10, 39, '#f4ad64', 5);
    if (this.gearReady || this.phase === 'runway') {
      box(c, -23, 28, 8, 16, '#355367', 3); box(c, 15, 28, 8, 16, '#355367', 3);
    }
    c.save(); c.translate(0, -54); c.rotate(this.time * 35); box(c, -26, -3, 52, 6, '#deeff1aa', 3); c.restore();
    c.restore();
  },
  _silhouette(c, input) {
    const player = input.player;
    const { vw, vh } = input.view || {};
    if (settings.feed === 'off' || !player?.present || !player.lm || !(vw > 0 && vh > 0)) return;
    // Use the entire mirrored camera frame so wings and feet remain visible,
    // even when the engine's hand-selection play box is cropped around the torso.
    const scale = Math.min(920 / vw, 420 / vh);
    const ox = (1000 - vw * scale) / 2, oy = 174 + (420 - vh * scale) / 2;
    const points = player.lm.map(p => ({ x: ox + p.x * scale, y: oy + p.y * scale,
      visible: p.v >= 0.5 && Number.isFinite(p.x) && Number.isFinite(p.y) }));
    const visible = i => points[i]?.visible;
    const width = Math.max(12, Math.min(30, (player.metrics?.scale || 80) * scale * 0.32));
    c.save(); c.globalAlpha = 0.28; c.fillStyle = '#173e56'; c.strokeStyle = '#173e56';
    c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    for (const [a,b] of [[11,12],[11,23],[12,24],[23,24],[11,13],[13,15],[12,14],[14,16],[23,25],[25,27],[24,26],[26,28]]) {
      if (!visible(a) || !visible(b)) continue;
      c.moveTo(points[a].x, points[a].y); c.lineTo(points[b].x, points[b].y);
    }
    c.stroke();
    if ([11,12,24,23].every(visible)) {
      c.beginPath();
      [11,12,24,23].forEach((i,n) => n ? c.lineTo(points[i].x,points[i].y) : c.moveTo(points[i].x,points[i].y));
      c.closePath(); c.fill();
    }
    if (visible(0)) {
      c.beginPath(); c.ellipse(points[0].x, points[0].y, width * 0.8, width, 0, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  },
  render(c, input) {
    const { W, H } = input;
    c.save(); c.scale(W / 1000, H / 650);
    const sky = c.createLinearGradient(0, 0, 0, 650);
    sky.addColorStop(0, '#547f9e'); sky.addColorStop(0.55, '#c8e2e3'); sky.addColorStop(1, '#f7dfb0');
    c.fillStyle = sky; c.fillRect(0, 0, 1000, 650);
    oval(c, 825, 181, 43, 43, '#fff0bd');
    for (let i = 0; i < 6; i++) {
      const x = (i * 197 - this.time * 4 + 1200) % 1200 - 100;
      oval(c, x, 200 + i % 2 * 40, 50, 12, '#edf6ee99'); oval(c, x + 25, 195 + i % 2 * 40, 31, 17, '#edf6ee99');
    }
    // Distant alpine peaks sit behind a winding valley and river.
    for (let i = -1; i < 9; i++) {
      const x = i * 155 - this.bank * 12, h = 85 + (i * i % 4) * 24;
      c.fillStyle = i % 2 ? '#7198a6' : '#88acb5'; c.beginPath(); c.moveTo(x - 105, 345); c.lineTo(x, 272 - h); c.lineTo(x + 140, 345); c.fill();
      c.fillStyle = '#e1eef0'; c.beginPath(); c.moveTo(x - 29, 272 - h + 39); c.lineTo(x, 272 - h); c.lineTo(x + 33, 272 - h + 43); c.lineTo(x + 8, 272 - h + 31); c.lineTo(x - 7, 272 - h + 43); c.fill();
    }
    c.fillStyle = '#6b9b8e'; c.fillRect(0, 300, 1000, 350);
    const centerAt = z => Math.sin(z / 1500) * 0.25;
    // Valley strips widen toward the player; their centre bends along the route.
    for (let i = 0; i < 28; i++) {
      const q = i / 28, next = (i + 1) / 28, p = q * q, pn = next * next;
      const center = 500 + centerAt(this.travel + (1 - q) * 2100) * 250 * p;
      const cn = 500 + centerAt(this.travel + (1 - next) * 2100) * 250 * pn;
      const w = 30 + p * 400, wn = 30 + pn * 400;
      c.fillStyle = i % 2 ? '#98b99a' : '#9cbb9d'; c.beginPath();
      c.moveTo(center - w, 285 + p * 365); c.lineTo(center + w, 285 + p * 365);
      c.lineTo(cn + wn, 285 + pn * 365); c.lineTo(cn - wn, 285 + pn * 365); c.fill();
      c.strokeStyle = '#97d1d5'; c.lineWidth = 3 + p * 37; c.beginPath(); c.moveTo(center, 285 + p * 365); c.lineTo(cn, 285 + pn * 365 + 1); c.stroke();
    }
    // Mountains frame the corridor, leaving the star route visible between them.
    for (let i = 9; i >= 0; i--) {
      const d = ((i * 245 - this.travel % 245 + 2450) % 2450), p = this._project(this.travel + d);
      for (const side of [-1, 1]) {
        const x = 500 + side * (95 + p.s * 490), y = p.y + 95 * p.s;
        c.fillStyle = side < 0 ? '#538478' : '#47796f'; c.beginPath();
        c.moveTo(x - 160 * p.s, y); c.lineTo(x + side * 28 * p.s, y - 270 * p.s); c.lineTo(x + 180 * p.s, y + 30 * p.s); c.closePath(); c.fill();
        c.fillStyle = '#b5d4c7'; c.beginPath(); c.moveTo(x + side * 28 * p.s, y - 270 * p.s); c.lineTo(x - 13 * p.s, y - 205 * p.s); c.lineTo(x + 61 * p.s, y - 210 * p.s); c.closePath(); c.fill();
      }
    }
    const runway = ['runway', 'takeoff', 'gear', 'landing', 'touchdown', 'results'].includes(this.phase);
    if (runway) {
      const landing = !['runway', 'takeoff'].includes(this.phase);
      c.fillStyle = '#576e75'; c.beginPath(); c.moveTo(474, 277); c.lineTo(526, 277); c.lineTo(690, 650); c.lineTo(310, 650); c.closePath(); c.fill();
      const scroll = this.phase === 'runway' ? this.time * (15 + this.takeoffFlaps * 12) : this.time * 120;
      for (let i = 0; i < 10; i++) {
        const q = ((i * 0.11 + scroll / 1400) % 1), p = q * q;
        box(c, 500 - (2 + p * 6), 280 + p * 370, 4 + p * 12, 4 + p * 34, '#f5edc9', 1);
      }
      if (landing) { box(c, 723, 327, 90, 63, '#f3d6a2'); box(c, 740, 305, 58, 28, '#bb6c54'); box(c, 748, 313, 42, 13, '#cbe9eb', 2); }
    }
    this._silhouette(c, input);
    if (this.phase === 'flight') {
      for (const g of [...this.gates].reverse()) {
        if (g.done || g.z - this.travel > 2100) continue;
        const p = this._project(g.z, g.x, g.height);
        if (g.kind === 'ridge') {
          c.fillStyle = '#8b9e86'; c.beginPath(); c.moveTo(p.x - 160 * p.s, p.y + 170 * p.s); c.lineTo(p.x - 65 * p.s, p.y + 53 * p.s); c.lineTo(p.x, p.y + 80 * p.s); c.lineTo(p.x + 75 * p.s, p.y + 47 * p.s); c.lineTo(p.x + 170 * p.s, p.y + 170 * p.s); c.closePath(); c.fill();
        }
        c.save(); c.strokeStyle = g.kind === 'ridge' ? '#ffe0a0' : '#c8f7ed'; c.lineWidth = Math.max(2, 6 * p.s);
        c.setLineDash(g.kind === 'glide' ? [10 * p.s, 8 * p.s] : []); c.beginPath(); c.ellipse(p.x, p.y, 65 * p.s, 50 * p.s, 0, 0, Math.PI * 2); c.stroke(); c.restore();
      }
      for (const s of this.starTrail) {
        if (s.done || s.z - this.travel > 2100) continue;
        const p = this._project(s.z, s.x, s.height); star(c, p.x, p.y, 16 * p.s, '#ffe0a0');
      }
    }
    if (this.phase === 'runway' || (this.phase === 'flight' && this.message.includes('Flap'))) {
      box(c, 91, 252, 178, 135, '#34586acc', 18);
      text(c, 'DOWN, THEN UP', 180, 276, 14);
      const arm = Math.sin(this.time * 2.8) * 39;
      oval(c, 180, 305, 10, 10, '#ffe0a0');
      c.strokeStyle = '#ffe0a0'; c.lineWidth = 7; c.lineCap = 'round';
      c.beginPath(); c.moveTo(180, 322); c.lineTo(180, 356);
      c.moveTo(180, 325); c.lineTo(135, 325 + arm);
      c.moveTo(180, 325); c.lineTo(225, 325 + arm); c.stroke();
    }
    const planeY = this.phase === 'takeoff' ? mix(540, 425, clamp(this.phaseTime / 2.5, 0, 1)) : 532 - this.altitude * 220;
    this._plane(c, 500 + this.x * 300, planeY);
    if (this.celebrate > 0) {
      for (let i = 0; i < 6; i++) star(c, 500 + this.x * 300 + Math.cos(i) * 83, planeY + Math.sin(i) * 55, 6 * this.celebrate, '#fff0b4');
    }
    text(c, 'VALLEY WINGS', 500, 43, 34);
    const hud = this.phase === 'runway' ? `${this.takeoffFlaps} / ${this.takeoffNeed} TAKEOFF FLAPS` : `${this.stars} STARS  ·  ${this.totalFlaps} FLAPS  ·  ROUTE ${this.route}`;
    text(c, hud, 500, 80, 20, '#d8f2ec');
    box(c, 300, 96, 400, 7, '#34586a');
    const progress = this.phase === 'runway' ? this.takeoffFlaps / this.takeoffNeed : this.travel / this.finish;
    box(c, 300, 96, Math.max(1, 400 * clamp(progress, 0, 1)), 7, '#ffcf85');
    const words = this.message.split(' '); const lines = [''];
    for (const word of words) { const i = lines.length - 1; if ((lines[i] + ' ' + word).length > 61) lines.push(word); else lines[i] += (lines[i] ? ' ' : '') + word; }
    lines.forEach((line, i) => text(c, line, 500, 139 + i * 28, 23));
    if (this.phase === 'flight') {
      box(c, 37, 246, 29, 155, '#31586b');
      const h = this.altitude * 145; box(c, 42, 396 - h, 19, Math.max(1, h), '#ffe0a0', 3);
      text(c, 'HEIGHT', 53, 427, 13, '#eff8e8');
      if (this.guiding) text(c, 'Gentle steering assist', 500, 568, 18, '#fff4d8');
      else if (this.pose?.glide || this.keys.has('g')) text(c, 'GLIDING — let your wings rest', 500, 568, 20, '#fff4d8');
    }
    if (this.phase === 'landing') text(c, `Steady wings: ${Math.ceil(clamp(this.landHold / (this.kid ? 2 : 3), 0, 1) * 100)}%`, 500, 568, 22);
    text(c, 'Keyboard: Space/M flap · A/D bank · G glide · S squat', 500, 622, 17, '#244354');
    c.restore();
  },
};
