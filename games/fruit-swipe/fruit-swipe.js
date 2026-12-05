// Fruit Swipe: fruit flies up, swipe through it with your hands. 60-second rounds.
// Normal mode: bombs (−10 points, −3 s), combos, frost berry (freeze), gold star (frenzy).
// Little-kid mode (polished in milestone 4): bigger, slower fruit, gentle swipes count, no bombs.

import { segmentHitsCircle } from '../../engine/signals.js';
import { say } from '../../engine/voice.js';
import { topScores, qualifies, saveResult } from '../../engine/storage.js';
import { FRUITS, SPECIALS, drawFruit, drawHalf, drawBomb } from './art.js';
import { ANIMALS, ANIMAL_NAMES, animalId, animalImage } from './animals.js';

const ID = 'fruit-swipe';
const ROUND_S = 60;
const COMBO_GAP_S = 0.3; // slices closer together than this chain into a combo
const HUD_FRUIT = FRUITS.find((f) => f.id === 'melon');
const STAR_PATH = Array.from({ length: 10 }, (_, i) => {
  const ang = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.42 : 0.95;
  return `${i ? 'L' : 'M'}${(Math.cos(ang) * r).toFixed(3)} ${(Math.sin(ang) * r).toFixed(3)}`;
}).join(' ') + 'Z';

const MODES = {
  normal: { minSpeed: 0.9, gravity: 1.5, sizeK: 0.062, bombs: true, specials: true, gap: [1.7, 0.85], wave: [1.6, 4.6], stars: [25, 50] },
  kid: { minSpeed: 0.2, gravity: 0.95, sizeK: 0.085, bombs: false, specials: false, gap: [2.0, 1.3], wave: [1.3, 2.6], stars: [12, 25] },
};

const lerp = (a, b, k) => a + (b - a) * k;
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

const STYLE = `
.fs-results { position: fixed; inset: 0; display: grid; place-items: center; background: rgba(5,7,13,0.78); text-align: center; }
.fs-results h2 { font-size: 52px; margin: 0; }
.fs-score { font-size: 120px; font-weight: 800; line-height: 1; margin: 8px 0 0; text-shadow: 0 0 30px #3ee6ff; }
.fs-stars { font-size: 64px; letter-spacing: 8px; margin: 4px 0; }
.fs-stars { display: flex; justify-content: center; gap: 14px; }
.fs-stars svg { width: 72px; height: 72px; fill: #ffd34d; filter: drop-shadow(0 0 10px #ffb80080); }
.fs-stars .off { opacity: .2; filter: none; }
.fs-sub { font-size: 26px; color: var(--ma-muted); margin-bottom: 20px; }
.fs-sub.best { color: var(--ma-warn); font-weight: 700; }
.fs-icons { display: flex; gap: 18px; justify-content: center; flex-wrap: wrap; margin: 12px 0 24px; }
.fs-icons .ma-btn { min-width: 130px; min-height: 130px; padding: 0; }
.fs-icons .ma-btn img { width: 104px; height: 104px; }
.fs-board img { width: 40px; height: 40px; vertical-align: middle; margin-left: 6px; }
.fs-board { list-style: none; padding: 0; margin: 0 auto 24px; display: grid; gap: 6px; width: min(420px, 80vw); font-size: 30px; }
.fs-board li { display: flex; justify-content: space-between; padding: 6px 20px; border-radius: 14px; background: rgba(255,255,255,0.06); }
.fs-board li.me { background: color-mix(in srgb, var(--ma-accent) 30%, transparent); font-weight: 800; }
`;

export const fruitSwipe = {
  title: 'Fruit Swipe',
  drawsHands: false,

  start(engine) {
    this.engine = engine;
    if (!document.querySelector('style[data-fs]')) {
      const s = document.createElement('style');
      s.dataset.fs = '';
      s.textContent = STYLE;
      document.head.appendChild(s);
    }
    this._buildResults();
    this.reset();
  },

  reset() {
    this.kid = !!this.engine.input?.kidMode;
    this.cfg = this.kid ? MODES.kid : MODES.normal;
    this.items = [];
    this.halves = [];
    this.drops = [];
    this.splats = [];
    this.floaters = [];
    this.queue = [];
    this.score = 0;
    this.sliced = 0;
    this.bombsHit = 0;
    this.bestCombo = 0;
    this.timeLeft = ROUND_S;
    this.elapsed = 0;
    this.nextWave = 1.2;
    this.frozen = 0;
    this.frenzy = 0;
    this.frenzyNext = 0;
    this.shake = 0;
    this.flash = 0;
    this.hurt = 0;
    this.hitStop = 0;
    this.blasts = [];
    this.smoke = [];
    this.banner = null;
    this.bannerT = 0;
    this.warned = false;
    this.phase = 'play';
    this.combo = { left: { n: 0, last: -9 }, right: { n: 0, last: -9 } };
    this.resultsEl.classList.add('ma-hidden');
    say('Swipe the fruit!');
  },

  // ---------- update ----------
  update(dt, input) {
    const { W, H, t, hands } = input;
    this.W = W;
    this.H = H;
    this.t = t;
    this.hitStop = Math.max(0, this.hitStop - dt);
    // Brief slow motion right after a bomb, so the hit is unmistakable.
    const fdt = (this.frozen > 0 ? dt * 0.35 : dt) * (this.hitStop > 0 ? 0.15 : 1);

    if (this.phase === 'play') {
      this.elapsed += dt;
      if (this.frozen <= 0) this.timeLeft -= dt;
      this.frozen = Math.max(0, this.frozen - dt);
      this.frenzy = Math.max(0, this.frenzy - dt);
      if (this.timeLeft <= 10 && !this.warned) { this.warned = true; say('Ten seconds left!'); }
      if (this.timeLeft <= 0) this._end();
      else this._spawn(dt);
    }

    const g = this.cfg.gravity * H;
    for (const it of this.items) {
      it.vy += g * fdt;
      it.x += it.vx * fdt;
      it.y += it.vy * fdt;
      it.rot += it.spin * fdt;
    }

    if (this.phase === 'play') {
      for (const side of ['left', 'right']) {
        const h = hands[side];
        if (!h.visible || h.speed < this.cfg.minSpeed) continue;
        for (const it of this.items) {
          if (!it.dead && segmentHitsCircle(h.px, h.py, h.x, h.y, it.x, it.y, it.r * 1.1)) this._slice(it, h, side);
        }
      }
      for (const c of Object.values(this.combo)) if (c.n && t - c.last >= COMBO_GAP_S) this._closeCombo(c);
    }
    this.items = this.items.filter((it) => !it.dead && !(it.vy > 0 && it.y > H + it.r * 2));

    for (const p of this.halves) {
      p.vy += g * fdt; p.x += p.vx * fdt; p.y += p.vy * fdt; p.rot += p.spin * fdt;
    }
    this.halves = this.halves.filter((p) => p.y < H + p.r * 3);
    for (const d of this.drops) {
      d.vy += g * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.life -= dt;
    }
    this.drops = this.drops.filter((d) => d.life > 0);
    for (const s of this.splats) s.life -= dt;
    this.splats = this.splats.filter((s) => s.life > 0);
    for (const f of this.floaters) { f.y -= H * 0.12 * dt; f.life -= dt; }
    this.floaters = this.floaters.filter((f) => f.life > 0);

    for (const b of this.blasts) b.age += dt;
    this.blasts = this.blasts.filter((b) => b.age < 0.9);
    for (const m of this.smoke) { m.x += m.vx * dt; m.y += m.vy * dt; m.r += m.grow * dt; m.life -= dt; }
    this.smoke = this.smoke.filter((m) => m.life > 0);
    this.shake = Math.max(0, this.shake - dt);
    this.flash = Math.max(0, this.flash - dt * 1.2);
    this.hurt = Math.max(0, this.hurt - dt);
    this.bannerT -= dt;

    if (this.phase === 'over' && t >= this.endAt) {
      this.phase = 'results';
      this._showResults();
    }
  },

  _spawn(dt) {
    const { cfg } = this;
    for (const q of this.queue) {
      q.delay -= dt;
      if (q.delay <= 0) this._launch(q);
    }
    this.queue = this.queue.filter((q) => q.delay > 0);

    this.nextWave -= dt;
    if (this.nextWave <= 0) {
      const k = Math.min(1, this.elapsed / 45);
      this.nextWave = lerp(cfg.gap[0], cfg.gap[1], k) * (0.85 + Math.random() * 0.3);
      const n = 1 + Math.floor(Math.random() * lerp(cfg.wave[0], cfg.wave[1], k));
      let bombs = 0;
      for (let i = 0; i < n; i++) {
        let kind = 'fruit';
        const maxBombs = k > 0.7 ? 2 : 1;
        if (cfg.bombs && this.elapsed > 4 && bombs < maxBombs && n > 1 && Math.random() < lerp(0.1, 0.22, k)) {
          kind = 'bomb';
          bombs++;
        }
        this.queue.push({ kind, delay: i * 0.14 });
      }
      const specialActive = this.frozen || this.frenzy || this.items.some((it) => it.kind === 'frost' || it.kind === 'gold');
      if (cfg.specials && this.elapsed > 8 && !specialActive) {
        const r = Math.random();
        if (r < 0.07) this.queue.push({ kind: 'frost', delay: n * 0.14 });
        else if (r < 0.13 && this.elapsed > 15) this.queue.push({ kind: 'gold', delay: n * 0.14 });
      }
    }

    if (this.frenzy > 0) {
      this.frenzyNext -= dt;
      if (this.frenzyNext <= 0) {
        this.frenzyNext = 0.16;
        this._launch({ kind: 'fruit', side: Math.random() < 0.5 ? -1 : 1 });
      }
    }
  },

  _launch({ kind, side }) {
    const { W, H, cfg } = this;
    const def = kind === 'fruit' ? pick(FRUITS) : kind === 'bomb' ? { id: 'bomb', size: 1.1 } : SPECIALS[kind];
    const r = Math.max(28, H * cfg.sizeK * def.size);
    const g = cfg.gravity * H;
    let x, y, vx, vy;
    if (side) {
      // Frenzy: arcs in from the sides.
      x = side < 0 ? -r : W + r;
      y = H * (0.45 + Math.random() * 0.3);
      const apex = H * (0.15 + Math.random() * 0.2);
      vy = -Math.sqrt(2 * g * (y - apex));
      const T = (-2 * vy) / g;
      vx = (-side * W * (0.5 + Math.random() * 0.3)) / T;
    } else {
      x = W * (0.12 + Math.random() * 0.76);
      y = H + r;
      const apex = H * (0.12 + Math.random() * 0.33);
      vy = -Math.sqrt(2 * g * (y - apex));
      const T = (-2 * vy) / g;
      vx = (W * (0.2 + Math.random() * 0.6) - x) / T;
    }
    this.items.push({ kind, def, x, y, vx, vy, r, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 4 });
  },

  // ---------- slicing ----------
  _slice(it, h, side) {
    it.dead = true;
    if (it.kind === 'bomb') return this._bomb(it);
    const ang = Math.atan2(h.vy, h.vx);
    // Open hand = blade (clean cut in two); fist = punch (the fruit bursts). Same points either way.
    if (h.grip === 'fist') this._smash(it, h);
    else this._cut(it, ang, h);
    let pts = 1;
    if (it.kind === 'frost') {
      this.frozen = 4;
      pts = 2;
      this._banner('Freeze!');
      say('Freeze!', { force: true });
    } else if (it.kind === 'gold') {
      this.frenzy = 3;
      this.frenzyNext = 0;
      pts = 2;
      this._banner('Fruit frenzy!');
      say('Fruit frenzy!', { force: true });
    }
    this.score += pts;
    this.sliced++;
    this._float(it.x, it.y, `+${pts}`, '#ffffff');

    const c = this.combo[side];
    if (this.t - c.last >= COMBO_GAP_S) { this._closeCombo(c); c.n = 0; }
    c.n++;
    c.last = this.t;
    c.x = it.x;
    c.y = it.y;
  },

  _closeCombo(c) {
    if (c.n >= 3) {
      this.score += c.n;
      this.bestCombo = Math.max(this.bestCombo, c.n);
      this._float(c.x, c.y - this.H * 0.06, `${c.n} combo +${c.n}`, '#fbbf24', 1.4);
      this._banner(`${c.n} fruit combo!`);
      say('Combo!', { force: true });
    }
    c.n = 0;
  },

  _cut(it, ang, h) {
    const nx = -Math.sin(ang), ny = Math.cos(ang); // local +y after rotate(ang)
    const push = this.H * 0.22;
    for (const side of [-1, 1]) {
      this.halves.push({
        def: it.def, r: it.r, side,
        x: it.x + nx * side * it.r * 0.1, y: it.y + ny * side * it.r * 0.1,
        vx: it.vx * 0.6 + nx * side * push + h.vx * 0.05,
        vy: it.vy * 0.6 + ny * side * push + h.vy * 0.05,
        rot: ang, spin: side * (1.5 + Math.random() * 2),
      });
    }
    const juice = it.def.juice || '#fff';
    for (let i = 0; i < 16; i++) {
      const a = ang + (Math.random() - 0.5) * 2.2;
      const s = this.H * (0.3 + Math.random() * 0.6);
      this.drops.push({ x: it.x, y: it.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - this.H * 0.2, r: it.r * (0.06 + Math.random() * 0.08), life: 0.5 + Math.random() * 0.4, color: juice });
    }
    if (this.splats.length > 25) this.splats.shift();
    this.splats.push({ x: it.x, y: it.y, r: it.r * 1.5, color: juice, life: 3, seed: Math.random() * 100 });
  },

  _smash(it, h) {
    const juice = it.def.juice || '#fff';
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = this.H * (0.25 + Math.random() * 0.75);
      this.drops.push({ x: it.x, y: it.y, vx: Math.cos(a) * s + h.vx * 0.08, vy: Math.sin(a) * s - this.H * 0.15 + h.vy * 0.08, r: it.r * (0.07 + Math.random() * 0.12), life: 0.5 + Math.random() * 0.5, color: juice });
    }
    if (this.splats.length > 25) this.splats.shift();
    this.splats.push({ x: it.x, y: it.y, r: it.r * 2.3, color: juice, life: 3, seed: Math.random() * 100 });
    this.shake = Math.max(this.shake, 0.15);
  },

  _bomb(it) {
    this.score = Math.max(0, this.score - 10);
    this.timeLeft = Math.max(0, this.timeLeft - 3);
    this.bombsHit++;
    this.shake = 0.8;
    this.flash = 1;
    this.hurt = 1.4;
    this.hitStop = 0.3;
    this.blasts.push({ x: it.x, y: it.y, r: it.r, age: 0 });
    this._float(it.x, it.y - it.r * 1.6, '−10', '#ff5a5a', 1.6, 1.6);
    this._float(this.W / 2, this.H * 0.2, '−3 s', '#ff5a5a', 1.6, 1.2);
    this._banner('BOOM!');
    say('Oops! A bomb!', { force: true });
    for (let i = 0; i < 50; i++) {
      const a = Math.random() * Math.PI * 2, s = this.H * (0.4 + Math.random() * 1.2);
      this.drops.push({ x: it.x, y: it.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: it.r * (0.08 + Math.random() * 0.14), life: 0.5 + Math.random() * 0.4, color: ['#ffffff', '#ffd23f', '#ff8a00', '#ff3b3b'][i % 4] });
    }
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, s = this.H * (0.05 + Math.random() * 0.12);
      this.smoke.push({ x: it.x, y: it.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - this.H * 0.05, r: it.r * 0.6, grow: it.r * 1.4, life: 1.2, max: 1.2 });
    }
  },

  _float(x, y, text, color, life = 0.9, size = 1) {
    this.floaters.push({ x, y, text, color, life, max: life, size });
  },

  _banner(text) {
    this.banner = text;
    this.bannerT = 1.3;
  },

  _end() {
    this.timeLeft = 0;
    this.phase = 'over';
    this.endAt = this.t + 1.6;
    for (const c of Object.values(this.combo)) this._closeCombo(c);
    this._banner("Time's up!");
    say("Time's up!", { force: true });
  },

  // ---------- results ----------
  _buildResults() {
    const el = document.createElement('div');
    el.className = 'fs-results ma-hidden';
    el.innerHTML = `
      <div>
        <h2>Time's up!</h2>
        <div class="fs-score"></div>
        <div class="fs-stars"></div>
        <div class="fs-sub"></div>
        <div class="fs-pick">
          <div class="fs-sub">Pick your picture!</div>
          <div class="fs-icons">${ANIMALS.map((a) => `<button class="ma-btn" data-hover data-say="${ANIMAL_NAMES[a]}" data-icon="${a}"><img src="${animalImage(a)}" alt="${ANIMAL_NAMES[a]}"></button>`).join('')}</div>
        </div>
        <ol class="fs-board"></ol>
        <div class="ma-menu fs-actions">
          <button class="ma-btn ma-primary" data-hover data-say="Play again" data-act="again"><span>Play again</span></button>
          ${this.engine.hasMenu
            ? '<button class="ma-btn" data-hover data-say="Main menu" data-act="home"><span>Main menu</span></button>'
            : '<button class="ma-btn" data-hover data-say="Check my spot" data-act="spot"><span>My spot</span></button>'}
        </div>
      </div>`;
    el.querySelectorAll('[data-icon]').forEach((b) => b.addEventListener('click', () => this._pickIcon(b.dataset.icon)));
    el.querySelector('[data-act="again"]').addEventListener('click', () => this.reset());
    el.querySelector('[data-act="spot"]')?.addEventListener('click', () => { this.reset(); this.engine.recalibrate(); });
    el.querySelector('[data-act="home"]')?.addEventListener('click', () => this.engine.toMenu());
    this.engine.ui.gameLayer.appendChild(el);
    this.resultsEl = el;
  },

  _showResults() {
    const el = this.resultsEl;
    const [two, three] = this.cfg.stars;
    const stars = this.score >= three ? 3 : this.score >= two ? 2 : 1;
    this.result = { score: this.score, stars, duration: ROUND_S };
    const best = topScores(ID, this.kid)[0]?.score ?? 0;
    const newBest = this.score > best;
    el.querySelector('.fs-score').textContent = this.score;
    el.querySelector('.fs-stars').innerHTML = [1, 2, 3].map((i) => `<svg class="${i <= stars ? '' : 'off'}" viewBox="-1 -1 2 2"><path d="${STAR_PATH}"/></svg>`).join('');
    const sub = el.querySelector('.fs-sub');
    sub.textContent = newBest ? 'New best score!' : `Best: ${best}`;
    sub.classList.toggle('best', newBest);
    const canSave = qualifies(ID, this.score, this.kid);
    el.querySelector('.fs-pick').classList.toggle('ma-hidden', !canSave);
    el.querySelector('.fs-board').classList.toggle('ma-hidden', canSave);
    el.querySelector('.fs-actions').classList.toggle('ma-hidden', canSave);
    if (!canSave) this._renderBoard(-1);
    el.classList.remove('ma-hidden');
    say(`You got ${this.score}! ${newBest ? 'New best score!' : ''} ${canSave ? 'Pick your picture!' : ''}`, { force: true });
  },

  _pickIcon(icon) {
    const rank = saveResult(ID, { ...this.result, icon }, this.kid);
    const el = this.resultsEl;
    el.querySelector('.fs-pick').classList.add('ma-hidden');
    el.querySelector('.fs-board').classList.remove('ma-hidden');
    el.querySelector('.fs-actions').classList.remove('ma-hidden');
    this._renderBoard(rank);
  },

  _renderBoard(rank) {
    const list = topScores(ID, this.kid);
    this.resultsEl.querySelector('.fs-board').innerHTML = list
      .map((e, i) => `<li class="${i === rank ? 'me' : ''}"><span>${i + 1}.<img src="${animalImage(animalId(e.icon))}" alt=""></span><span>${e.score}</span></li>`)
      .join('');
  },

  // ---------- drawing ----------
  _drawBlast(ctx, b) {
    const k = b.age / 0.9;
    // Fireball
    if (b.age < 0.45) {
      const fr = b.r * (1.5 + b.age * 9);
      const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, fr);
      g.addColorStop(0, `rgba(255,255,255,${1 - b.age * 2})`);
      g.addColorStop(0.35, `rgba(255,210,60,${1 - b.age * 2})`);
      g.addColorStop(0.7, `rgba(255,80,20,${0.8 - b.age * 1.7})`);
      g.addColorStop(1, 'rgba(255,40,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, fr, 0, Math.PI * 2);
      ctx.fill();
    }
    // Shockwave rings
    for (const [delay, color] of [[0, '255,255,255'], [0.12, '255,90,40']]) {
      const a = b.age - delay;
      if (a <= 0) continue;
      ctx.strokeStyle = `rgba(${color},${Math.max(0, 1 - k * 1.2)})`;
      ctx.lineWidth = b.r * 0.35 * (1 - k);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * (1 + a * 14), 0, Math.PI * 2);
      ctx.stroke();
    }
  },

  render(ctx, input) {
    const { W, H, t } = input;
    if (!this.items) return;
    ctx.save();
    if (this.shake > 0) {
      const s = this.shake * H * 0.03;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }

    for (const s of this.splats) {
      ctx.globalAlpha = Math.min(1, s.life / 3) * 0.35;
      ctx.fillStyle = s.color;
      for (let i = 0; i < 6; i++) {
        const a = s.seed + i * 1.1, d = s.r * (0.3 + ((i * 7) % 5) / 8);
        ctx.beginPath();
        ctx.arc(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, s.r * (0.25 + (i % 3) * 0.1), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const it of this.items) {
      ctx.save();
      ctx.translate(it.x, it.y);
      if (it.kind === 'bomb') {
        ctx.rotate(it.rot * 0.3);
        drawBomb(ctx, it.r, t);
      } else {
        ctx.rotate(it.kind === 'fruit' ? it.rot : 0);
        drawFruit(ctx, it.def, it.r, t);
      }
      ctx.restore();
    }
    for (const p of this.halves) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      drawHalf(ctx, p.def, p.r, p.side, t);
      ctx.restore();
    }
    for (const d of this.drops) {
      ctx.globalAlpha = Math.min(1, d.life * 2);
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const m of this.smoke) {
      ctx.globalAlpha = (m.life / m.max) * 0.45;
      ctx.fillStyle = '#3b3f4a';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const b of this.blasts) this._drawBlast(ctx, b);
    ctx.restore();

    if (this.frozen > 0) {
      ctx.fillStyle = `rgba(140, 220, 255, ${0.12 + 0.05 * Math.sin(t * 4)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(200, 245, 255, 0.6)';
      ctx.lineWidth = 16;
      ctx.strokeRect(8, 8, W - 16, H - 16);
    }
    if (this.flash > 0) {
      // White-hot flash fading to red, then a red glow around the edges while `hurt` lasts.
      const f = this.flash;
      ctx.fillStyle = f > 0.75 ? `rgba(255, 245, 230, ${(f - 0.75) * 2.4})` : `rgba(255, 40, 30, ${f * 0.35})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.hurt > 0) {
      const k = Math.min(1, this.hurt) * (0.75 + 0.25 * Math.sin(t * 20));
      const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      v.addColorStop(0, 'rgba(255,0,0,0)');
      v.addColorStop(1, `rgba(255,20,20,${0.65 * k})`);
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, W, H);
    }

    const font = (px, w = 800) => `${w} ${px}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 10;
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.min(1, (f.life / f.max) * 2);
      ctx.fillStyle = f.color;
      ctx.font = font((H / 18) * f.size);
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    // HUD: score (left), timer ring (centre)
    ctx.textAlign = 'left';
    const hurtK = Math.min(1, this.hurt);
    ctx.font = font((H / 11) * (1 + hurtK * 0.25));
    ctx.fillStyle = hurtK > 0 ? '#ff6b6b' : '#fff';
    const fr = H * 0.034;
    ctx.save();
    ctx.translate(W * 0.03 + fr, H * 0.08);
    ctx.rotate(-0.3);
    drawFruit(ctx, HUD_FRUIT, fr, t);
    ctx.restore();
    ctx.fillText(String(this.score), W * 0.03 + fr * 2 + H * 0.02, H * 0.08);

    const cx = W / 2, cy = H * 0.085, rr = H * 0.06;
    const frac = Math.max(0, this.timeLeft / ROUND_S);
    ctx.lineWidth = rr * 0.22;
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = this.hurt > 0 || this.timeLeft <= 10 ? '#ff6b6b' : this.frozen > 0 ? '#9be8ff' : '#4ade80';
    ctx.beginPath();
    ctx.arc(cx, cy, rr, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = font(rr * 0.95);
    ctx.fillStyle = '#fff';
    ctx.fillText(Math.ceil(this.timeLeft), cx, cy + 2);

    if (this.bannerT > 0 && this.banner) {
      ctx.globalAlpha = Math.min(1, this.bannerT * 2);
      const boom = this.banner === 'BOOM!';
      ctx.font = font(H / (boom ? 5 : 8));
      ctx.fillStyle = boom ? '#ff4d4d' : '#fff';
      ctx.shadowColor = boom ? '#ff2a00' : '#3ee6ff';
      ctx.shadowBlur = 30;
      ctx.fillText(this.banner, W / 2, H * 0.32);
      ctx.globalAlpha = 1;
    }
    ctx.shadowBlur = 0;
  },
};
