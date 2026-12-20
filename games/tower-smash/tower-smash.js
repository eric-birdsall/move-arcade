// Tower Smash: toy-block towers build up on both sides of you, from the floor to above your head.
// Punch, kick or knee the blocks to send them flying; the blocks above drop down into reach.
// Knock a whole tower down and a new one builds. 60-second rounds with a saved best.
// Coordinates use a 1000 × 650 playfield. At Far the playfield is the whole body (view.bodyBox),
// so the towers stand on the real floor by your feet; at Close (laptop) it is the waist-up play
// box and only hands count (the towers rise from the bottom of the screen).
// Hit tests live in smash.js (no DOM), so tools/test-tower-smash.mjs can check them.

import { settings } from '../../engine/settings.js';
import { say } from '../../engine/voice.js';
import { saveResult, topScores } from '../../engine/storage.js';
import { LIMBS, limbPoints, sweepHits, towerLayout } from './smash.js';

const ID = 'tower-smash', ROUND = 60, READY = 4;
const GRAVITY = 1700; // playfield px/s²
// Swing speed (shoulder widths per second) a fist or foot needs to knock a block out.
// Little kids can tap; big kids have to really strike.
const MODES = {
  normal: { speed: 1.5, size: 1, gap: 0.95, stars: [35, 65], gold: 0.06 },
  kid: { speed: 0.6, size: 1.25, gap: 0.8, stars: [20, 40], gold: 0 },
};
const COLORS = ['#ef5b5b', '#f5a524', '#ffd23f', '#3bb273', '#3a86ff', '#8e5cf7', '#ff70a6'];
const TOWER_DOWN = ['Tower down!', 'Crash!', 'Kaboom!', 'Down it goes!'];
const AWAY_LINE = 'Step into view to smash the towers.';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const oval = (c, x, y, rx, ry, color) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); };
function text(c, s, x, y, size, color = '#fff8e6') {
  c.font = `800 ${size}px ui-rounded, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillStyle = color; c.fillText(s, x, y);
}
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => clamp(Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k), 0, 255);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

let audio = null;
function thump(kind) {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
    const top = kind === 'gold' ? 880 : kind === 'down' ? 120 : 260 + Math.random() * 120;
    o.type = kind === 'gold' ? 'triangle' : 'square';
    o.frequency.setValueAtTime(top, t);
    o.frequency.exponentialRampToValueAtTime(kind === 'gold' ? 1760 : 60, t + (kind === 'down' ? 0.45 : 0.16));
    g.gain.setValueAtTime(kind === 'down' ? 0.22 : 0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'down' ? 0.5 : 0.2));
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.55);
  } catch { /* no audio: play on silently */ }
}

export const towerSmash = {
  title: 'Tower Smash',
  get drawsHands() { return this.phase !== 'results'; },
  get wantsMask() { return settings.feed !== 'off'; },

  start(engine) {
    this.engine = engine;
    engine.ui.prompt(null);
    this.reset();
  },

  reset() {
    this.kid = !!this.engine.input?.kidMode;
    this.cfg = this.kid ? MODES.kid : MODES.normal;
    this.close = settings.distance !== 'far';
    this.phase = 'ready'; this.ready = READY; this.left = ROUND; this.time = 0;
    this.score = 0; this.smashed = 0; this.kicks = 0; this.towersDown = 0; this.best = 0;
    this.towers = [null, null]; this.rebuild = [0.2, 0.55];
    this.debris = []; this.chips = []; this.fx = []; this.prev = {}; this.body = null; this.room = null;
    this.away = 0; this.quiet = 0; this.shake = 0;
    this.engine.finish(null);
    say(this.close ? 'Smash the towers! Punch the blocks!' : 'Smash the towers! Punch and kick the blocks!', { force: true });
  },

  onPause() { this.prev = {}; },
  onResume() { this.prev = {}; },

  // The crop of the camera frame the playfield shows: the whole body at Far, waist-up at Close.
  _box(view) { return this.close ? view.box : view.bodyBox(); },

  // Where the body is this frame, in playfield px, and the slowly followed "room" (floor, middle,
  // shoulder width) that new towers are placed around.
  _track(input, dt) {
    this.body = null;
    const p = input.player, m = p?.metrics, view = input.view;
    if (!p?.present || !m?.shouldersOk || !view?.box) return;
    const box = this._box(view);
    const to = (q) => ({ x: ((q.x - box.x) / box.w) * 1000, y: ((q.y - box.y) / box.h) * 650, v: q.v });
    const lm = p.lm.map(to);
    const u = (m.scale / box.w) * 1000;
    if (!(u > 5)) return;
    const mid = to(m.shoulderMid);
    const seen = (i) => lm[i]?.v >= 0.5;
    const nose = seen(0) ? lm[0] : { x: mid.x, y: mid.y - 0.6 * u };
    let floor = 650;
    if (!this.close) {
      const feet = [27, 28, 31, 32].filter(seen).map((i) => lm[i].y);
      floor = feet.length ? Math.max(...feet) + 0.08 * u : mid.y + 3.3 * u;
      floor = clamp(floor, 380, 640);
    }
    this.body = { lm, u, mid, nose, floor, seen };
    const now = { x: mid.x, u, floor, top: nose.y - 0.85 * u };
    if (!this.room) this.room = now;
    else {
      const a = Math.min(1, dt / 0.8);
      for (const k of Object.keys(now)) this.room[k] += (now[k] - this.room[k]) * a;
    }
  },

  _build(side) {
    const r = this.room;
    if (!r) return;
    const lay = towerLayout({ ...r, side, close: this.close, size: this.cfg.size });
    const blocks = [];
    for (let i = 0; i < lay.count; i++) {
      const gold = Math.random() < this.cfg.gold;
      blocks.push({
        x: lay.x, w: lay.w, h: lay.h,
        y: -lay.h * (1 + i * 1.6), vy: 0, // they drop in from the sky one after another
        color: gold ? '#ffcf33' : COLORS[(Math.random() * COLORS.length) | 0],
        gold, mark: (Math.random() * 4) | 0, squash: 0,
      });
    }
    this.towers[side < 0 ? 0 : 1] = { side, x: lay.x, base: lay.base, w: lay.w, blocks };
  },

  // A block is struck: it flies off in the direction of the swing, spinning.
  _smash(tower, block, limb, hit) {
    tower.blocks.splice(tower.blocks.indexOf(block), 1);
    const u = this.body?.u || 80;
    const sp = Math.hypot(hit.vx, hit.vy) || 1;
    const fling = clamp(sp * 0.45, 380, 1000);
    const out = tower.side; // away from the body
    this.debris.push({
      ...block, vx: (hit.vx / sp) * fling * 0.7 + out * fling * 0.6, vy: (hit.vy / sp) * fling * 0.5 - 420 - Math.random() * 200,
      rot: 0, spin: (Math.random() - 0.5) * 14, life: 2.2, floor: tower.base,
    });
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, s = 120 + Math.random() * 320;
      this.chips.push({ x: hit.x, y: hit.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 150, life: 0.6, color: block.color, r: 3 + Math.random() * 5 });
    }
    const leg = limb.kind !== 'hand';
    const points = (block.gold ? 3 : 1) + (leg ? 1 : 0);
    this.score += points; this.smashed++;
    if (leg) this.kicks++;
    this.fx.push({ x: hit.x, y: hit.y - 20, life: 0.9, label: block.gold ? `GOLD +${points}` : leg ? `KICK +${points}` : `+${points}`, gold: block.gold, size: block.gold || leg ? 34 : 30 });
    this.shake = Math.min(0.25, this.shake + 0.08 + u * 0.0005);
    thump(block.gold ? 'gold' : 'hit');
    if (this.time >= this.quiet && (block.gold || (leg && this.kicks % 5 === 1))) {
      say(block.gold ? 'Gold block!' : 'Great kick!');
      this.quiet = this.time + 1.2;
    }
    if (!tower.blocks.length) {
      this.towersDown++;
      this.score += 3;
      this.fx.push({ x: tower.x, y: tower.base - 120, life: 1.4, label: 'TOWER DOWN! +3', gold: true, size: 40 });
      this.towers[tower.side < 0 ? 0 : 1] = null;
      this.rebuild[tower.side < 0 ? 0 : 1] = this.cfg.gap;
      thump('down');
      if (this.time >= this.quiet) { say(pick(TOWER_DOWN), { force: true }); this.quiet = this.time + 1.4; }
    }
  },

  _finish() {
    this.phase = 'results';
    const [two, three] = this.cfg.stars;
    const stars = this.score >= three ? 3 : this.score >= two ? 2 : 1;
    saveResult(ID, { score: this.score, stars, duration: ROUND }, this.kid);
    const best = topScores(ID, this.kid)[0]?.score ?? this.score;
    this.engine.finish({
      title: 'Towers smashed!', stars,
      line: `${this.score} points · ${this.smashed} blocks · ${this.towersDown} towers · Best: ${best}`,
      say: `You smashed ${this.smashed} blocks!`,
      again: { label: 'Smash again', onClick: () => this.reset() },
    });
  },

  update(dt, input) {
    // Picked the other distance mid-game: the towers and the limbs that count change, so start over.
    if ((settings.distance !== 'far') !== this.close) { this.reset(); return; }
    this._track(input, dt);
    this._physics(dt);
    if (this.phase === 'results') return;
    this.time += dt;

    if (this.body || this.phase !== 'play') this.away = 0;
    else {
      const was = this.away; this.away += dt;
      if (was < 1 && this.away >= 1 || was >= 1 && Math.floor((was - 1) / 8) < Math.floor((this.away - 1) / 8)) say(AWAY_LINE);
    }

    // Towers build during the countdown too, so there's something to smash at once.
    for (let i = 0; i < 2; i++) {
      if (this.towers[i] || !this.room) continue;
      this.rebuild[i] -= dt;
      if (this.rebuild[i] <= 0) this._build(i ? 1 : -1);
    }

    if (this.phase === 'ready') {
      this.ready -= dt;
      if (this.ready <= 0) this.phase = 'play';
      this._limbs(input, dt, false);
      return;
    }
    // The clock waits while you're out of view.
    if (!this.body) { this.prev = {}; return; }
    const was = this.left; this.left = Math.max(0, this.left - dt);
    if (was > 10 && this.left <= 10) { say('Ten seconds left!', { force: true }); this.quiet = this.time + 1.6; }
    for (let n = 5; n >= 1; n--) if (was > n && this.left <= n) { say(`${n}!`, { force: true }); this.quiet = Infinity; }
    if (this.left <= 0) { this._finish(); return; }
    this._limbs(input, dt, true);
  },

  // Fists, knees and feet sweep through the blocks between camera samples. Landmarks change only
  // when a new camera frame arrives (about 30 a second), so speed is measured over the time since
  // the limb last moved, not over one screen frame.
  _limbs(input, dt, scoring) {
    const b = this.body;
    if (!b) { this.prev = {}; this.limbsNow = null; return; }
    const now = limbPoints(b.lm, b.seen, this.close);
    this.limbsNow = now;
    for (const limb of LIMBS) {
      const p = now[limb.id], q = this.prev[limb.id];
      if (!p) { delete this.prev[limb.id]; continue; }
      if (q && p.x === q.x && p.y === q.y) continue; // no new camera sample yet
      const since = q ? this.time - q.t : Infinity;
      this.prev[limb.id] = { ...p, t: this.time };
      if (!scoring || since > 0.25) continue;
      const blocks = [];
      for (const t of this.towers) if (t) for (const blk of t.blocks) if (blk.y > 0) blocks.push({ t, blk });
      const hits = sweepHits(q, p, since, b.u, limb, this.cfg.speed, blocks.map((e) => e.blk), this.cfg.size);
      // Two blocks at most per limb per sample, so one big sweep can't flatten a whole tower.
      for (const h of hits.slice(0, 2)) this._smash(blocks[h.index].t, blocks[h.index].blk, limb, h);
    }
  },

  _physics(dt) {
    // Each tower's blocks stack: a block falls until it sits on the one below (or the floor).
    for (const t of this.towers) {
      if (!t) continue;
      let support = t.base;
      for (const blk of t.blocks) {
        const rest = support - blk.h / 2;
        if (blk.y < rest) {
          blk.vy += GRAVITY * dt; blk.y += blk.vy * dt;
          if (blk.y >= rest) { if (blk.vy > 300) blk.squash = 0.25; blk.y = rest; blk.vy = 0; }
        } else { blk.y = rest; blk.vy = 0; }
        blk.squash = Math.max(0, blk.squash - dt);
        support = blk.y - blk.h / 2;
      }
    }
    for (const d of this.debris) {
      d.vy += GRAVITY * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.rot += d.spin * dt; d.life -= dt;
      if (d.y > d.floor - d.h / 2 && d.vy > 0) { d.y = d.floor - d.h / 2; d.vy *= -0.35; d.vx *= 0.7; d.spin *= 0.6; }
    }
    this.debris = this.debris.filter((d) => d.life > 0 && d.x > -200 && d.x < 1200);
    for (const p of this.chips) { p.vy += GRAVITY * 0.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    this.chips = this.chips.filter((p) => p.life > 0);
    for (const f of this.fx) { f.y -= 45 * dt; f.life -= dt; }
    this.fx = this.fx.filter((f) => f.life > 0);
    this.shake = Math.max(0, this.shake - dt);
  },

  // ---------- drawing ----------
  _drawCutout(c, input) {
    const video = this.engine.video, mask = this.engine.tracker?.mask;
    if (this.engine.sim || settings.feed === 'off' || !input.player?.present || !video || video.readyState < 2 || !mask || !input.view?.box) return false;
    const { W, H, view } = input, box = this._box(view);
    this._cut ||= document.createElement('canvas');
    if (this._cut.width !== W || this._cut.height !== H) { this._cut.width = W; this._cut.height = H; }
    const g = this._cut.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    view.drawFeed(g, video, box);
    g.globalCompositeOperation = 'destination-in';
    view.drawCrop(g, mask.canvas, mask.w, mask.h, box);
    g.globalCompositeOperation = 'source-over';
    c.save(); c.globalAlpha = 0.85; c.drawImage(this._cut, 0, 0, 1000, 650); c.restore();
    return true;
  },

  _drawFigure(c) {
    const b = this.body;
    if (!b || settings.feed === 'off') return;
    const { lm, seen, u } = b;
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = 'rgba(235,246,255,0.55)'; c.lineWidth = clamp(u * 0.22, 8, 40);
    for (const [a, d] of [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]]) {
      if (!seen(a) || !seen(d)) continue;
      c.beginPath(); c.moveTo(lm[a].x, lm[a].y); c.lineTo(lm[d].x, lm[d].y); c.stroke();
    }
    if (seen(0)) oval(c, lm[0].x, lm[0].y, u * 0.28, u * 0.34, 'rgba(235,246,255,0.55)');
    c.restore();
  },

  _drawLimbGlows(c) {
    const b = this.body, now = this.limbsNow;
    if (!b || !now) return;
    for (const limb of LIMBS) {
      const p = now[limb.id];
      if (!p) continue;
      const r = limb.r * b.u * (this.cfg.size > 1 ? 1.15 : 1);
      const color = limb.kind === 'hand' ? '255,170,60' : '90,200,255';
      const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 1.8);
      g.addColorStop(0, `rgba(${color},0.95)`); g.addColorStop(0.45, `rgba(${color},0.55)`); g.addColorStop(1, `rgba(${color},0)`);
      c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, r * 1.8, 0, Math.PI * 2); c.fill();
    }
  },

  _drawBlock(c, blk, x, y, rot = 0) {
    const { w, h } = blk, sq = blk.squash || 0;
    c.save(); c.translate(x, y + (sq * h) / 4); c.rotate(rot); c.scale(1 + sq * 0.4, 1 - sq * 0.4);
    const r = Math.min(w, h) * 0.16;
    c.fillStyle = shade(blk.color, -0.3); c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, r); c.fill();
    c.fillStyle = blk.color; c.beginPath(); c.roundRect(-w / 2 + 3, -h / 2 + 2, w - 6, h - 7, r); c.fill();
    c.fillStyle = shade(blk.color, 0.35); c.beginPath(); c.roundRect(-w / 2 + 6, -h / 2 + 5, w - 12, h * 0.22, r * 0.6); c.fill();
    // A little picture on the front, like a toy block: star, dot, triangle or square.
    const s = Math.min(w, h) * 0.22;
    c.fillStyle = blk.gold ? '#fff6c7' : shade(blk.color, 0.55);
    c.beginPath();
    if (blk.gold || blk.mark === 0) {
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? s * 0.45 : s; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr + h * 0.05); }
    } else if (blk.mark === 1) c.arc(0, h * 0.05, s * 0.75, 0, Math.PI * 2);
    else if (blk.mark === 2) { c.moveTo(0, -s * 0.8 + h * 0.05); c.lineTo(s * 0.85, s * 0.65 + h * 0.05); c.lineTo(-s * 0.85, s * 0.65 + h * 0.05); }
    else c.rect(-s * 0.7, -s * 0.7 + h * 0.05, s * 1.4, s * 1.4);
    c.closePath(); c.fill();
    if (blk.gold) { c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 3; c.beginPath(); c.roundRect(-w / 2 + 3, -h / 2 + 2, w - 6, h - 7, r); c.stroke(); }
    c.restore();
  },

  render(c, input) {
    c.save(); c.scale(input.W / 1000, input.H / 650);
    if (this.shake > 0) c.translate((Math.random() - 0.5) * this.shake * 40, (Math.random() - 0.5) * this.shake * 40);
    const floor = this.room?.floor ?? (this.close ? 650 : 600);
    // A playroom: wallpaper with stripes, a skirting board and a wooden floor.
    const wall = c.createLinearGradient(0, 0, 0, floor);
    wall.addColorStop(0, '#2f3f78'); wall.addColorStop(1, '#5a5fa8');
    c.fillStyle = wall; c.fillRect(-40, -40, 1080, floor + 40);
    c.fillStyle = 'rgba(255,255,255,0.05)';
    for (let x = -40; x < 1040; x += 70) c.fillRect(x, -40, 32, floor + 40);
    for (let i = 0; i < 18; i++) { const x = (i * 137) % 1000, y = (i * 89) % Math.max(60, floor - 80); oval(c, x, y, 3, 3, 'rgba(255,240,200,0.35)'); }
    if (floor < 650) {
      c.fillStyle = '#e8d3a8'; c.fillRect(-40, floor - 14, 1080, 14);
      const wood = c.createLinearGradient(0, floor, 0, 650);
      wood.addColorStop(0, '#b7834e'); wood.addColorStop(1, '#8a5b31');
      c.fillStyle = wood; c.fillRect(-40, floor, 1080, 700 - floor);
      c.strokeStyle = 'rgba(80,45,20,0.35)'; c.lineWidth = 2;
      for (let y = floor + 18; y < 650; y += 22) { c.beginPath(); c.moveTo(-40, y); c.lineTo(1040, y); c.stroke(); }
    }

    if (!this._drawCutout(c, input)) this._drawFigure(c);

    for (const t of this.towers) {
      if (!t) continue;
      if (t.base < 650) oval(c, t.x, t.base, t.w * 0.7, 10, 'rgba(0,0,0,0.25)');
      for (const blk of t.blocks) this._drawBlock(c, blk, blk.x, blk.y);
    }
    for (const d of this.debris) { c.globalAlpha = clamp(d.life / 0.6, 0, 1); this._drawBlock(c, d, d.x, d.y, d.rot); }
    c.globalAlpha = 1;
    for (const p of this.chips) { c.globalAlpha = clamp(p.life / 0.6, 0, 1); oval(c, p.x, p.y, p.r, p.r, p.color); }
    c.globalAlpha = 1;
    if (this.phase !== 'results') this._drawLimbGlows(c);
    for (const f of this.fx) { c.globalAlpha = clamp(f.life * 2, 0, 1); text(c, f.label, f.x, f.y, f.size, f.gold ? '#ffe066' : '#ffffff'); }
    c.globalAlpha = 1;

    // HUD: points top left, clock top right.
    c.fillStyle = 'rgba(20,24,60,0.78)'; c.beginPath(); c.roundRect(24, 20, 230, 66, 20); c.fill();
    text(c, `${this.score} points`, 139, 64, 32);
    c.fillStyle = 'rgba(20,24,60,0.78)'; c.beginPath(); c.roundRect(806, 20, 170, 66, 20); c.fill();
    text(c, `${Math.ceil(this.left)}s left`, 891, 63, 28, this.left <= 10 ? '#ffb4a8' : '#fff8e6');

    if (this.phase === 'ready' || (!this.body && this.phase === 'play')) {
      c.fillStyle = 'rgba(20,24,60,0.88)'; c.beginPath(); c.roundRect(170, 240, 660, 130, 24); c.fill();
      if (this.phase === 'ready') {
        text(c, 'Smash the towers!', 500, 292, 36);
        text(c, `${this.close ? 'Punch the blocks' : 'Punch and kick the blocks'} · ${Math.ceil(this.ready)}`, 500, 340, 24, '#d6dcff');
      } else {
        text(c, 'Step into view to smash the towers', 500, 296, 28);
        text(c, this.close ? 'Keep your head and arms in view' : 'Keep your whole body in view', 500, 340, 22, '#d6dcff');
      }
    }
    if (this.engine.sim && this.phase === 'play') text(c, 'Simulator: swing the mouse · K kicks · Z / X knees', 500, 630, 16, '#d6dcff');
    c.restore();
  },
};
