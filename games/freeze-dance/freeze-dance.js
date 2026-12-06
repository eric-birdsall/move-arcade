// Freeze Dance Party: dance while the music plays; when it stops, freeze! An ice block forms around
// a snapshot of you in your frozen pose (your camera picture when Camera picture is Dimmed or Bright,
// your silhouette otherwise). When the music starts again the ice shatters and the statue goes up on
// the shelf. After the last song, all your ice statues are shown together. No-fail: moving in a
// freeze only cracks the ice a little and the voice says "Freeze!".

import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { LM } from '../../engine/skeleton.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const rand = (a, b) => a + Math.random() * (b - a);

const MODES = {
  kid: { rounds: 6, dance: [8, 12], freeze: [4, 4.5], react: 0.9, still: 0.75 },
  normal: { rounds: 8, dance: [7, 13], freeze: [3.5, 5], react: 0.55, still: 0.45 },
};
// Joints used to measure how much you move (body-scale units per second).
const MOVERS = [LM.nose, LM.leftShoulder, LM.rightShoulder, LM.leftElbow, LM.rightElbow, LM.leftWrist, LM.rightWrist,
  LM.leftHip, LM.rightHip, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle];
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [11, 23], [12, 24], [23, 24]];
const MOVES = ['Wave your arms!', 'Jump, jump, jump!', 'Wiggle your hips!', 'Spin around!', 'Stomp your feet!',
  'Shake your hands!', 'Dance like a robot!', 'Hop like a bunny!', 'March, march, march!', 'Reach up high, then touch the floor!'];
const LIGHTS = ['#ff4fa3', '#3ee6ff', '#ffd23e', '#7c5cff', '#4ade80', '#ff8a3d'];

// ---------- music: a small synthesized dance band (no audio files) ----------
const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);
const SONGS = [
  { key: 60, bpm: 122, prog: [0, 7, 9, 5] },
  { key: 62, bpm: 126, prog: [0, 5, 7, 5] },
  { key: 57, bpm: 118, prog: [0, 9, 5, 7] },
  { key: 65, bpm: 124, prog: [0, 4, 9, 7] },
  { key: 55, bpm: 128, prog: [0, 7, 5, 7] },
];
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];

class Band {
  constructor() {
    try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { this.ac = null; return; }
    const a = this.ac;
    this.out = a.createDynamicsCompressor();
    this.out.connect(a.destination);
    this.music = a.createGain();
    this.music.gain.value = 0;
    this.music.connect(this.out);
    this.sfx = a.createGain();
    this.sfx.gain.value = 0.5;
    this.sfx.connect(this.out);
    this.noise = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const ch = this.noise.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    this.playing = false;
    this.beat = 0; // last scheduled step, for the lights
  }

  song(i) {
    const s = SONGS[i % SONGS.length];
    let seed = i * 9301 + 49297;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    // A two-bar tune that repeats, on the pentatonic scale.
    const tune = [];
    for (let k = 0; k < 32; k++) tune.push(k % 2 === 0 && rnd() < 0.55 || rnd() < 0.12 ? PENTA[(rnd() * PENTA.length) | 0] : null);
    this.cur = { ...s, tune };
  }

  play(vol = 0.42) {
    if (!this.ac) return;
    if (this.ac.state === 'suspended') this.ac.resume();
    const t = this.ac.currentTime;
    this.music.gain.cancelScheduledValues(t);
    this.music.gain.setValueAtTime(0.0001, t);
    this.music.gain.exponentialRampToValueAtTime(vol, t + 0.08);
    this.playing = true;
    this.step = 0;
    this.next = t + 0.06;
  }

  // Music stops: quick fade with a falling "power down" sweep.
  stop(withSweep = true) {
    if (!this.ac || !this.playing) return;
    this.playing = false;
    const t = this.ac.currentTime;
    this.music.gain.cancelScheduledValues(t);
    this.music.gain.setValueAtTime(this.music.gain.value, t);
    this.music.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    if (withSweep) this._osc('sawtooth', 320, 0.4, 0.18, { slide: 40, lp: 900 });
  }

  pause() { this.ac?.suspend(); }
  resume() { if (this.ac?.state === 'suspended') this.ac.resume(); }
  close() { this.stop(false); this.ac?.close(); this.ac = null; }

  // Schedule notes a little ahead of the clock. Called every frame.
  tick() {
    if (!this.ac || !this.playing || !this.cur) return;
    const spb = 60 / this.cur.bpm / 4; // one 16th note
    while (this.next < this.ac.currentTime + 0.12) {
      this._step(this.step, this.next, spb);
      this.beat = this.step;
      this.step++;
      this.next += spb;
    }
  }

  _step(n, t, spb) {
    const s = this.cur, k = n % 16, bar = Math.floor(n / 16) % 4;
    const root = s.key + s.prog[bar];
    const minor = s.prog[bar] === 9 || s.prog[bar] === 4;
    const chord = [0, minor ? 3 : 4, 7];
    if (k % 4 === 0) this._kick(t);
    if (k === 4 || k === 12) this._noise(t, 0.16, 1800, 'bandpass', 0.5);
    if (k % 2 === 0) this._noise(t, k % 4 === 2 ? 0.07 : 0.025, 8000, 'highpass', k % 4 === 2 ? 0.22 : 0.1);
    if (k % 2 === 0) this._osc('square', midiHz(root - 24 + (k % 8 === 6 ? 12 : 0)), spb * 1.6, 0.13, { lp: 700, t });
    if (k % 4 === 2) chord.forEach((c) => this._osc('triangle', midiHz(root + c), spb * 1.2, 0.05, { t }));
    // The tune comes in after two bars of beat.
    const note = s.tune[n % 32];
    if (note !== null && n >= 32) this._osc('square', midiHz(s.key + 12 + note), spb * 1.7, 0.045, { lp: 2600, t });
  }

  _kick(t) {
    const a = this.ac, o = a.createOscillator(), g = a.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g); g.connect(this.music);
    o.start(t); o.stop(t + 0.25);
  }

  _noise(t, d, f, type, vol, dest = this.music) {
    const a = this.ac, src = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain();
    src.buffer = this.noise;
    fl.type = type; fl.frequency.value = f;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(fl); fl.connect(g); g.connect(dest);
    src.start(t, Math.random() * 0.5); src.stop(t + d + 0.02);
  }

  _osc(type, f, d, vol, { slide = 0, lp = 0, t = this.ac.currentTime, dest = null } = {}) {
    const a = this.ac, o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    let node = o;
    if (lp) { const fl = a.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); node = fl; }
    node.connect(g); g.connect(dest || (slide ? this.sfx : this.music));
    o.start(t); o.stop(t + d + 0.03);
  }

  // Sound effects.
  ice() {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    for (let i = 0; i < 7; i++) this._osc('sine', rand(1800, 4200), 0.25, 0.08, { t: t + i * 0.045, dest: this.sfx });
    this._noise(t, 0.35, 5000, 'highpass', 0.25, this.sfx);
  }
  shatter() {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    this._noise(t, 0.45, 3000, 'highpass', 0.6, this.sfx);
    for (let i = 0; i < 5; i++) this._osc('triangle', rand(1500, 3500), 0.18, 0.07, { t: t + i * 0.03, dest: this.sfx });
  }
  star() {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    [72, 76, 79, 84].forEach((m, i) => this._osc('triangle', midiHz(m + 12), 0.22, 0.12, { t: t + i * 0.07, dest: this.sfx }));
  }
}

// ---------- the game ----------
export const freezeDance = {
  title: 'Freeze Dance Party',

  get drawsHands() {
    const s = this.engine?.state;
    return (s === 'running' || s === 'grace') && this.phase !== 'gallery';
  },

  start(engine) {
    this.engine = engine;
    this.band = new Band();
    this._buildUI();
    this.reset();
  },

  stop() {
    this.band?.close();
    this.engine?.ui.prompt(null);
  },
  onPause() { this.band?.pause(); },
  onResume() { this.band?.resume(); },

  reset() {
    this.mode = settings.kidMode ? MODES.kid : MODES.normal;
    this.saidFreeze = false;
    this.round = 0;
    this.stars = 0;
    this.starFlash = 0;
    this.statues = [];
    this.block = null;
    this.shards = [];
    this.sparks = [];
    this.energy = 0;
    this.prevPts = null;
    this.moveIdx = (Math.random() * MOVES.length) | 0;
    this.againBox.classList.add('ma-hidden');
    this.band.stop(false);
    this._phase('intro', 3.5);
    this.engine.ui.prompt('Dance when the music plays. When it stops, freeze!');
  },

  _buildUI() {
    const bar = document.createElement('div');
    bar.className = 'ma-hidden';
    bar.style.cssText = 'position:fixed;left:50%;bottom:5vh;transform:translateX(-50%);pointer-events:none';
    bar.innerHTML = '<button class="ma-btn ma-primary" data-hover data-say="Dance again" style="pointer-events:auto"><span>Dance again</span></button>';
    bar.querySelector('button').addEventListener('click', () => this.reset());
    this.againBox = bar;
    this.engine.ui.gameLayer.appendChild(bar);
  },

  _phase(name, dur = 0) {
    this.phase = name;
    this.phaseT = 0;
    this.phaseDur = dur;
    const ui = this.engine.ui;
    if (name === 'dance') {
      this.band.song(this.round);
      this.band.play();
      this.calledMove = false;
      this.lazy = 0;
      ui.prompt(this.round === 0 ? 'Dance!' : 'Dance again!');
    } else if (name === 'freeze') {
      this.band.stop();
      this.moving = 0;
      this.stillT = 0;
      this.block = null;
      ui.prompt('Freeze!', { speak: false });
      say('Freeze!', { force: true });
    } else if (name === 'gallery') {
      this.band.song(SONGS.length - 1);
      this.band.play(0.18);
      const n = this.statues.length;
      ui.prompt(null);
      say(`You made ${n} ice statues and got ${this.stars} stars! Wonderful dancing!`, { force: true });
      this.againBox.classList.remove('ma-hidden');
    }
  },

  update(dt, input) {
    const { W, H } = input;
    this.W = W; this.H = H;
    this._map(input);
    this.phaseT += dt;
    this._measure(dt, input);
    this.band.tick();
    this.starFlash = Math.max(0, this.starFlash - dt);
    const m = this.mode;

    switch (this.phase) {
      case 'intro':
        if (this.phaseT >= this.phaseDur) this._phase('dance', rand(5, 7));
        break;
      case 'dance':
        if (this.phaseDur === 0) this.phaseDur = rand(...m.dance);
        // Call out a dance move partway through, or sooner if you're standing still.
        this.lazy = this.energy < 0.6 ? this.lazy + dt : 0;
        if (!this.calledMove && (this.phaseT > this.phaseDur * 0.35 || this.lazy > 2)) {
          this.calledMove = true;
          this.engine.ui.prompt(MOVES[this.moveIdx++ % MOVES.length]);
        }
        if (this.phaseT >= this.phaseDur) this._phase('freeze', rand(...m.freeze));
        break;
      case 'freeze': {
        // The ice forms once you've had a moment to stop.
        if (!this.block && this.phaseT >= m.react) {
          const b = this._snapshot(input);
          if (b) { this.block = b; this.band.ice(); }
        }
        if (this.block) {
          const still = this.energy < m.still;
          if (still) this.stillT += dt;
          else {
            this.moving += dt;
            this.block.crack = Math.min(6, this.block.crack + dt * 5);
            if (this.moving > 0.5 && !this.saidFreeze) { this.saidFreeze = true; say('Freeze! Like ice!', { force: true }); }
          }
          this.block.shake = still ? 0 : 1;
        }
        if (this.phaseT >= this.phaseDur) this._thaw();
        break;
      }
      case 'thaw':
        if (this.phaseT >= this.phaseDur) {
          this.round++;
          if (this.round >= m.rounds) this._phase('gallery');
          else this._phase('dance', 0);
        }
        break;
    }

    for (const s of this.shards) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += H * 1.4 * dt; s.rot += s.spin * dt; s.life -= dt;
    }
    this.shards = this.shards.filter((s) => s.life > 0);
    for (const s of this.sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += H * 0.3 * dt; s.life -= dt; }
    this.sparks = this.sparks.filter((s) => s.life > 0);
  },

  _thaw() {
    this.saidFreeze = false;
    const b = this.block;
    if (b) {
      const good = b.crack < 2.5 || this.stillT > (this.phaseDur - this.mode.react) * 0.6;
      let got = 0;
      if (good) got++;
      if (b.pose.bonus) got++;
      this.stars += got;
      if (got) { this.starFlash = 0.6; setTimeout(() => this.band?.star(), 350); }
      const line = good ? `${b.pose.name}! ${b.pose.bonus ? 'Two stars!' : 'Great freeze!'}` : `${b.pose.name}! Next time, freeze like ice!`;
      say(line, { force: true });
      this.statues.push({ img: b.img, w: b.w, h: b.h, name: b.pose.name, good });
      this._shatter(b);
      this.band.shatter();
    }
    this.block = null;
    this._phase('thaw', 1.4);
    this.engine.ui.prompt(null);
  },

  // Camera frame (mirrored px) → screen: the whole frame fits the screen, so feet stay in view.
  _map(input) {
    const v = input.view, W = input.W, H = input.H;
    const vw = v?.vw || 1280, vh = v?.vh || 720;
    const s = Math.min(W / vw, H / vh);
    this.fm = { s, ox: (W - vw * s) / 2, oy: (H - vh * s) / 2, vw, vh };
  },
  _pt(q) { const f = this.fm; return { x: f.ox + q.x * f.s, y: f.oy + q.y * f.s, v: q.v }; },

  // How much you're moving: average joint speed in body units per second, smoothed.
  _measure(dt, input) {
    const p = input.player;
    if (!p?.present || !p.lm) { this.prevPts = null; this.energy *= Math.exp(-dt * 3); return; }
    const scale = p.metrics?.scale || 100;
    let sum = 0, n = 0;
    if (this.prevPts) {
      for (const i of MOVERS) {
        const a = p.lm[i], b = this.prevPts[i];
        if (a.v < 0.5 || !b || b.v < 0.5) continue;
        sum += Math.hypot(a.x - b.x, a.y - b.y) / scale;
        n++;
      }
    }
    // Landmarks arrive at camera rate, so most frames show no change; smoothing averages that out.
    const inst = n ? sum / n / Math.max(dt, 1e-3) : 0;
    if (this.prevPts) this.energy += (inst - this.energy) * (1 - Math.exp(-dt / 0.3));
    this.prevPts = p.lm.map((q) => ({ x: q.x, y: q.y, v: q.v }));

    // Sparkles fly off your hands while you dance.
    if (this.phase === 'dance' || this.phase === 'gallery') {
      for (const i of [LM.leftWrist, LM.rightWrist]) {
        const q = p.lm[i];
        if (q.v < 0.5) continue;
        const s = this._pt(q);
        const k = clamp(this.energy / 2, 0, 1) * dt * 40;
        const count = Math.floor(k) + (Math.random() < k % 1 ? 1 : 0);
        for (let j = 0; j < count; j++) {
          this.sparks.push({ x: s.x, y: s.y, vx: rand(-1, 1) * this.H * 0.15, vy: rand(-1, 0.3) * this.H * 0.15,
            life: 0.8, color: LIGHTS[(Math.random() * LIGHTS.length) | 0], r: rand(2, 5) * this.H / 600 });
        }
      }
    }
  },

  // Freeze the picture: crop around the body (with room for arms and hair) into a block canvas.
  _snapshot(input) {
    const p = input.player;
    if (!p?.present || !p.lm) return null;
    const vis = p.lm.filter((q) => q.v >= 0.5);
    if (vis.length < 6) return null;
    const scale = p.metrics?.scale || 100;
    let x0 = Math.min(...vis.map((q) => q.x)), x1 = Math.max(...vis.map((q) => q.x));
    let y0 = Math.min(...vis.map((q) => q.y)), y1 = Math.max(...vis.map((q) => q.y));
    const pad = scale * 0.45;
    const f = this.fm;
    x0 = clamp(x0 - pad, 0, f.vw); x1 = clamp(x1 + pad, 0, f.vw);
    y0 = clamp(y0 - pad * 1.6, 0, f.vh); y1 = clamp(y1 + pad * 0.6, 0, f.vh);
    const fw = x1 - x0, fh = y1 - y0;
    if (fw < 10 || fh < 10) return null;

    const k = Math.min(1, 420 / fh); // keep the canvas small
    const cw = Math.round(fw * k), chh = Math.round(fh * k);
    const c = document.createElement('canvas');
    c.width = cw; c.height = chh;
    const g = c.getContext('2d');
    const video = this.engine.video;
    const photo = (settings.feed === 'full' || settings.feed === 'dim') && !this.engine.sim && video?.readyState >= 2;
    if (photo) {
      const kx = video.videoWidth / f.vw, ky = video.videoHeight / f.vh;
      g.save();
      g.translate(cw, 0); g.scale(-1, 1); // the camera is mirrored on screen
      g.drawImage(video, (f.vw - x1) * kx, y0 * ky, fw * kx, fh * ky, 0, 0, cw, chh);
      g.restore();
    } else {
      g.fillStyle = '#16336b';
      g.fillRect(0, 0, cw, chh);
      const pts = p.lm.map((q) => ({ x: (q.x - x0) * k, y: (q.y - y0) * k, v: q.v }));
      drawFigure(g, pts, scale * k, '#e8f6ff', 0);
    }
    frost(g, cw, chh);

    const tl = this._pt({ x: x0, y: y0 });
    return { img: c, x: tl.x, y: tl.y, w: fw * f.s, h: fh * f.s, t: 0, crack: 0, shake: 0,
      seed: Math.random() * 1000, pose: namePose(p.lm, scale, input.signals) };
  },

  _shatter(b) {
    const cols = 4, rows = 5;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const sw = b.w / cols, sh = b.h / rows;
        const cx = b.x + (i + 0.5) * sw, cy = b.y + (j + 0.5) * sh;
        const ang = Math.atan2(cy - (b.y + b.h / 2), cx - (b.x + b.w / 2));
        const sp = rand(0.3, 0.8) * this.H;
        this.shards.push({ img: b.img, sx: (i / cols) * b.img.width, sy: (j / rows) * b.img.height,
          sw: b.img.width / cols, sh: b.img.height / rows, w: sw, h: sh, x: cx, y: cy,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - this.H * 0.4, rot: 0, spin: rand(-6, 6), life: 1.1 });
      }
    }
  },

  // ---------- drawing ----------
  render(ctx, input) {
    const { W, H, t } = input;
    if (!this.fm) this._map(input);
    const freezing = this.phase === 'freeze' || this.phase === 'thaw';
    const party = this.phase === 'dance' || this.phase === 'gallery' || this.phase === 'intro';
    const beat = this.band?.playing ? this.band.beat : -1;
    const pulse = beat >= 0 && beat % 4 === 0 ? 1 : 0;

    // Room: the camera picture when allowed, otherwise a dark dance hall.
    const video = this.engine.video;
    const photo = (settings.feed === 'full' || settings.feed === 'dim') && !this.engine.sim && video?.readyState >= 2;
    ctx.fillStyle = freezing ? '#0c1d3a' : '#120a2c';
    ctx.fillRect(0, 0, W, H);
    if (photo) {
      const f = this.fm;
      ctx.save();
      ctx.translate(W, 0); ctx.scale(-1, 1);
      ctx.drawImage(video, W - f.ox - f.vw * f.s, f.oy, f.vw * f.s, f.vh * f.s);
      ctx.restore();
      ctx.fillStyle = settings.feed === 'dim' ? 'rgba(10,6,30,0.5)' : 'rgba(10,6,30,0.2)';
      ctx.fillRect(0, 0, W, H);
    } else {
      this._floor(ctx, W, H, t, beat, freezing);
    }

    // Spotlights sweeping with the music; brighter the more you dance.
    if (party) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = 0.1 + clamp(this.energy / 3, 0, 1) * 0.18 + pulse * 0.05;
      for (let i = 0; i < 4; i++) {
        const a = Math.sin(t * (0.6 + i * 0.17) + i * 2) * 0.6;
        const x0 = W * (0.15 + i * 0.23), len = H * 1.3;
        const grad = ctx.createLinearGradient(x0, 0, x0 + Math.sin(a) * len, Math.cos(a) * len);
        grad.addColorStop(0, LIGHTS[i] + 'cc'); grad.addColorStop(1, LIGHTS[i] + '00');
        ctx.globalAlpha = glow;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(x0, 0);
        ctx.lineTo(x0 + Math.sin(a - 0.18) * len, Math.cos(a - 0.18) * len);
        ctx.lineTo(x0 + Math.sin(a + 0.18) * len, Math.cos(a + 0.18) * len);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // You: a glowing dancer outline (unless the camera picture is shown or hidden).
    const p = input.player;
    if (!photo && settings.feed !== 'off' && p?.present && p.lm && this.phase !== 'gallery') {
      const pts = p.lm.map((q) => this._pt(q));
      const col = freezing ? '#bfe6ff' : `hsl(${(t * 60) % 360} 90% 65%)`;
      drawFigure(ctx, pts, (p.metrics?.scale || 100) * this.fm.s, col, freezing ? 0 : 18);
    }

    if (party) this._discoBall(ctx, W, H, t);

    for (const s of this.sparks) {
      ctx.globalAlpha = clamp(s.life / 0.8, 0, 1);
      ctx.fillStyle = s.color;
      star(ctx, s.x, s.y, s.r * 2, s.r * 0.8);
    }
    ctx.globalAlpha = 1;

    if (this.block) this._drawBlock(ctx, this.block, t);
    for (const s of this.shards) {
      ctx.save();
      ctx.globalAlpha = clamp(s.life / 0.5, 0, 1);
      ctx.translate(s.x, s.y); ctx.rotate(s.rot);
      ctx.drawImage(s.img, s.sx, s.sy, s.sw, s.sh, -s.w / 2, -s.h / 2, s.w, s.h);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
      ctx.strokeRect(-s.w / 2, -s.h / 2, s.w, s.h);
      ctx.restore();
    }

    if (this.phase === 'freeze') this._freezeText(ctx, W, H);
    if (freezing) this._frostEdges(ctx, W, H, this.phase === 'freeze' ? clamp(this.phaseT * 2, 0, 1) : 1 - clamp(this.phaseT * 2, 0, 1));

    if (this.phase === 'gallery') this._gallery(ctx, W, H, t);
    else this._shelf(ctx, W, H);
    this._starCount(ctx, W, H);
  },

  _floor(ctx, W, H, t, beat, freezing) {
    const top = H * 0.62, n = 8;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 3; j++) {
        const y0 = top + (H - top) * (j / 3) ** 1.3, y1 = top + (H - top) * ((j + 1) / 3) ** 1.3;
        const sk = (v, y) => W / 2 + (v - W / 2) * (0.75 + 0.5 * (y - top) / (H - top));
        const xa = (i / n) * W, xb = ((i + 1) / n) * W;
        const lit = !freezing && ((i + j + Math.floor(Math.max(0, beat) / 2)) % 3 === 0);
        ctx.fillStyle = freezing ? '#a9d8f5' : lit ? LIGHTS[(i + j) % LIGHTS.length] : '#2a1d55';
        ctx.globalAlpha = freezing ? 0.35 : lit ? 0.55 : 0.8;
        ctx.beginPath();
        ctx.moveTo(sk(xa, y0), y0); ctx.lineTo(sk(xb, y0), y0); ctx.lineTo(sk(xb, y1), y1); ctx.lineTo(sk(xa, y1), y1);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  },

  _discoBall(ctx, W, H, t) {
    const r = H * 0.055, x = W * 0.74, y = H * 0.08; // clear of the prompt (top middle) and stars (top right)
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y - r); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#8b93a8'; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    const tiles = 8;
    for (let i = 0; i < tiles; i++) {
      for (let j = 0; j < tiles; j++) {
        const b = 0.5 + 0.5 * Math.sin(t * 4 + i * 1.7 + j * 2.3);
        ctx.fillStyle = `rgba(255,255,255,${0.15 + b * 0.75})`;
        ctx.fillRect(x - r + (i * 2 * r) / tiles + 1, y - r + (j * 2 * r) / tiles + 1, (2 * r) / tiles - 2, (2 * r) / tiles - 2);
      }
    }
    ctx.restore();
  },

  _drawBlock(ctx, b, t) {
    b.t = this.phaseT - this.mode.react;
    const grow = clamp(b.t / 0.35, 0, 1); // the ice grows up from the feet
    const sx = b.shake ? Math.sin(t * 60) * this.H * 0.004 : 0;
    const x = b.x + sx, y = b.y, w = b.w, h = b.h;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 10, y + h * (1 - grow) - 10, w + 20, h * grow + 20);
    ctx.clip();
    ctx.shadowColor = 'rgba(160,220,255,0.9)';
    ctx.shadowBlur = 30;
    roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.06);
    ctx.fillStyle = 'rgba(200,235,255,0.3)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.save();
    roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.06);
    ctx.clip();
    ctx.globalAlpha = 0.95;
    ctx.drawImage(b.img, x, y, w, h);
    ctx.restore();
    ctx.lineWidth = Math.max(3, this.H * 0.006);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.06);
    ctx.stroke();
    // Cracks from moving during the freeze.
    if (b.crack > 0.2) {
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = Math.max(2.5, this.H * 0.005);
      ctx.shadowColor = 'rgba(20,60,110,0.9)';
      ctx.shadowBlur = 4;
      let s = b.seed;
      const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
      for (let i = 0; i < Math.floor(b.crack); i++) {
        let px = x + w * (0.2 + r() * 0.6), py = y + h * (0.15 + r() * 0.7);
        ctx.beginPath(); ctx.moveTo(px, py);
        for (let k = 0; k < 4; k++) { px += (r() - 0.5) * w * 0.25; py += (r() - 0.5) * h * 0.18; ctx.lineTo(px, py); }
        ctx.stroke();
      }
    }
    ctx.restore();
    // Twinkles on the ice.
    if (grow >= 1) {
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 3; i++) {
        const k = 0.5 + 0.5 * Math.sin(t * 3 + i * 2.1 + b.seed);
        ctx.globalAlpha = k;
        star(ctx, x + w * [0.18, 0.82, 0.6][i], y + h * [0.12, 0.3, 0.85][i], this.H * 0.018 * k, this.H * 0.004);
      }
      ctx.globalAlpha = 1;
    }
  },

  _freezeText(ctx, W, H) {
    const k = clamp(this.phaseT / 0.25, 0, 1);
    ctx.save();
    ctx.translate(W / 2, H * 0.2);
    ctx.scale(0.6 + k * 0.4, 0.6 + k * 0.4);
    ctx.font = `900 ${H * 0.13}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = H * 0.012;
    ctx.strokeStyle = '#0b3a66';
    ctx.strokeText('FREEZE!', 0, 0);
    const g = ctx.createLinearGradient(0, -H * 0.06, 0, H * 0.06);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#8fd3ff');
    ctx.fillStyle = g;
    ctx.fillText('FREEZE!', 0, 0);
    ctx.restore();
  },

  _frostEdges(ctx, W, H, k) {
    if (k <= 0) return;
    const d = Math.min(W, H) * 0.18 * k;
    ctx.save();
    for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [
      [0, 0, 0, d, 0, 0, W, d], [0, H, 0, H - d, 0, H - d, W, d],
      [0, 0, d, 0, 0, 0, d, H], [W, 0, W - d, 0, W - d, 0, d, H]]) {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(220,242,255,0.75)'); g.addColorStop(1, 'rgba(220,242,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rx, ry, rw, rh);
    }
    ctx.restore();
  },

  // Statues made so far, small along the top.
  _shelf(ctx, W, H) {
    const th = H * 0.11, gap = H * 0.015;
    let x = W * 0.02;
    for (const s of this.statues) {
      const tw = th * (s.w / s.h);
      drawStatue(ctx, s, x, H * 0.02, tw, th);
      x += tw + gap;
    }
  },

  // The finale: every ice statue in a row (or two), gently bobbing.
  _gallery(ctx, W, H, t) {
    const list = this.statues;
    ctx.fillStyle = 'rgba(8,16,40,0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.font = `800 ${H * 0.065}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Your ice statues!', W / 2, H * 0.1);
    if (!list.length) return;
    const rows = list.length > 4 ? 2 : 1, perRow = Math.ceil(list.length / rows);
    const cellW = (W * 0.9) / perRow, cellH = (H * 0.62) / rows;
    list.forEach((s, i) => {
      const r = Math.floor(i / perRow), c = i % perRow;
      const inRow = Math.min(perRow, list.length - r * perRow);
      const cx = W / 2 + (c - (inRow - 1) / 2) * cellW, cy = H * 0.2 + cellH * (r + 0.45);
      const sc = Math.min((cellW * 0.85) / s.w, (cellH * 0.78) / s.h);
      const w = s.w * sc, h = s.h * sc;
      const bob = Math.sin(t * 2 + i) * H * 0.006;
      drawStatue(ctx, s, cx - w / 2, cy - h / 2 + bob, w, h);
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${Math.min(H * 0.026, cellW * 0.09)}px ui-rounded, system-ui, sans-serif`;
      ctx.fillText(s.name, cx, cy + h / 2 + H * 0.025);
    });
  },

  _starCount(ctx, W, H) {
    ctx.save();
    const sc = 1 + this.starFlash * 0.8;
    ctx.translate(W - H * 0.06, H * 0.08);
    ctx.scale(sc, sc);
    ctx.fillStyle = '#ffd23e';
    star(ctx, 0, 0, H * 0.035, H * 0.015);
    ctx.fillStyle = '#fff';
    ctx.font = `800 ${H / 13}px ui-rounded, system-ui, sans-serif`;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 8;
    ctx.fillText(String(this.stars), -H * 0.05, H * 0.004);
    ctx.restore();
  },
};

// ---------- helpers ----------

// Guess a name for the frozen pose. `bonus` = a silly or hard pose worth an extra star.
function namePose(lm, scale, signals) {
  const v = (i) => lm[i].v >= 0.5;
  const nose = lm[LM.nose], lw = lm[LM.leftWrist], rw = lm[LM.rightWrist];
  const ls = lm[LM.leftShoulder], rs = lm[LM.rightShoulder];
  const upL = v(LM.leftWrist) && lw.y < nose.y, upR = v(LM.rightWrist) && rw.y < nose.y;
  const lk = lm[LM.leftKnee], rk = lm[LM.rightKnee];
  const kneeUp = v(LM.leftKnee) && v(LM.rightKnee) && Math.abs(lk.y - rk.y) > scale * 0.45;
  const wide = v(LM.leftWrist) && v(LM.rightWrist) && Math.abs(lw.x - rw.x) > scale * 2.6
    && Math.abs(lw.y - ls.y) < scale * 0.7 && Math.abs(rw.y - rs.y) < scale * 0.7;
  if (signals?.jumping) return { name: 'Jumping statue', bonus: true };
  if (kneeUp) return { name: 'Flamingo statue', bonus: true };
  if (signals?.squatting) return { name: 'Little frog statue', bonus: true };
  if (upL && upR) return { name: 'Reach for the sky statue', bonus: true };
  if (wide) return { name: 'Airplane statue', bonus: true };
  if (upL || upR) return { name: 'Superhero statue', bonus: true };
  return { name: 'Ice statue', bonus: false };
}

// A filled body figure from landmarks already in canvas coordinates.
function drawFigure(c, pts, scale, color, glow) {
  const vis = (i) => pts[i] && pts[i].v >= 0.5;
  const width = Math.max(6, scale * 0.32);
  c.save();
  c.fillStyle = color; c.strokeStyle = color;
  c.lineCap = 'round'; c.lineJoin = 'round';
  if (glow) { c.shadowColor = color; c.shadowBlur = glow; }
  if ([11, 12, 24, 23].every(vis)) {
    c.beginPath();
    [11, 12, 24, 23].forEach((i, n) => (n ? c.lineTo(pts[i].x, pts[i].y) : c.moveTo(pts[i].x, pts[i].y)));
    c.closePath(); c.fill();
  }
  c.lineWidth = width;
  c.beginPath();
  for (const [a, b] of BONES) {
    if (!vis(a) || !vis(b)) continue;
    c.moveTo(pts[a].x, pts[a].y); c.lineTo(pts[b].x, pts[b].y);
  }
  c.stroke();
  if (vis(0)) { c.beginPath(); c.ellipse(pts[0].x, pts[0].y, width * 0.85, width * 1.05, 0, 0, Math.PI * 2); c.fill(); }
  c.restore();
}

// Bake an icy look onto a snapshot: blue tint, frosty edges, shine streaks and little bubbles.
function frost(g, w, h) {
  g.save();
  g.fillStyle = 'rgba(120,200,255,0.38)';
  g.fillRect(0, 0, w, h);
  const e = Math.min(w, h) * 0.22;
  for (const [x0, y0, x1, y1] of [[0, 0, 0, e], [0, h, 0, h - e], [0, 0, e, 0], [w, 0, w - e, 0]]) {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, 'rgba(235,248,255,0.85)'); gr.addColorStop(1, 'rgba(235,248,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }
  g.globalAlpha = 0.35;
  g.fillStyle = '#fff';
  for (const [a, bw] of [[0.15, 0.08], [0.32, 0.04], [0.7, 0.06]]) {
    g.beginPath();
    g.moveTo(w * a, 0); g.lineTo(w * (a + bw), 0); g.lineTo(w * (a + bw) - h * 0.5, h); g.lineTo(w * a - h * 0.5, h);
    g.closePath(); g.fill();
  }
  g.globalAlpha = 0.5;
  for (let i = 0; i < 18; i++) {
    g.beginPath(); g.arc(Math.random() * w, Math.random() * h, Math.random() * Math.min(w, h) * 0.012 + 1, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

function drawStatue(ctx, s, x, y, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(160,220,255,0.8)';
  ctx.shadowBlur = 12;
  roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.06);
  ctx.fillStyle = 'rgba(200,235,255,0.4)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.save();
  roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.06);
  ctx.clip();
  ctx.drawImage(s.img, x, y, w, h);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.06);
  ctx.stroke();
  ctx.restore();
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function star(c, x, y, R, r) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? r : R;
    c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  c.closePath(); c.fill();
}
