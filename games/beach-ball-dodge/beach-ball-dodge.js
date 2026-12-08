import { wireSchedule, settleLane, waveAt, rng, wireAt, catches, inLane, shoveDistance } from './rules.js';
import { renderPool } from './scene.js';
// Beach Ball Dodge: mini-games' square pool float, scheduled waves and knockback.
// Normal mode ends on a splash or after 90 seconds. Little kids get three gentle
// 30-second waves (KID_WAVES), longer warnings and protected edges. Motion, touch and keyboard
// controls are retained; artwork is baked locally with no runtime 3D dependency.

import { say } from '../../engine/voice.js';
import { saveResult, topScores } from '../../engine/storage.js';
import { TouchStick } from '../../engine/touch-stick.js';

export const MAP = { id: 'crucible', pool: 13, float: 5 }; // metres
export const KIND = 'livewire';

const ID = 'beach-ball-dodge';
const ROUND = 90;
const HALF=MAP.pool/2,FR=MAP.float/2,BALL_R=.4;

// Little kids: three 30-second waves that get a bit harder, never as hard as normal mode
// (no crossing or three-ball throws, and the edges keep you on the float). Every single ball
// aims at the player, so each one needs a real dodge.
export const KID_WAVES = [
  { until: 30, speed: 3.0, warn: 2.0, gap: 3.5, axes: ['z'], doubles: 0 }, // up and down only
  { until: 60, speed: 3.4, warn: 1.7, gap: 3.2, axes: ['z', 'x'], doubles: 0 }, // from the sides too
  { until: 90, speed: 3.8, warn: 1.5, gap: 3.0, axes: ['z', 'x'], doubles: 0.35 }, // sometimes two at once
];
export const kidWaveAt = (t) => Math.min(KID_WAVES.length, KID_WAVES.findIndex((w) => t < w.until) + 1 || KID_WAVES.length);
export function kidSchedule(seed, until = ROUND) {
  const rand = rng(seed), side = () => (rand() < 0.5 ? -1 : 1), wires = [];
  let t = 2, id = 1;
  while (t < until) {
    const w = KID_WAVES[kidWaveAt(t) - 1];
    const axis = w.axes[Math.floor(rand() * w.axes.length) % w.axes.length], dir = side();
    const at = t, launch = t + w.warn, first = id;
    wires.push({ id: id++, axis, dir, speed: w.speed, at, launch, lane: 0, aim: true, target: 0 });
    // A second ball beside the first, at least 2 m away, so there's always a clear spot.
    if (rand() < w.doubles)
      wires.push({ id: id++, axis, dir, speed: w.speed, at, launch, lane: 0, partner: first,
        offset: side() * Math.round((2 + rand() * 0.6) * 100) / 100 });
    t += w.gap;
  }
  return wires;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

let AC = null;
function tone(f, d, { type = 'sine', vol = 0.12, slide = 0 } = {}) {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; } }
  if (AC.state === 'suspended') AC.resume();
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + d + 0.02);
}
const sfx = {
  throw: () => tone(500, 0.12, { type: 'triangle', slide: 900, vol: 0.06 }),
  bonk: () => { tone(220, 0.18, { type: 'square', slide: 140, vol: 0.07 }); tone(660, 0.12, { vol: 0.05 }); },
  splash: () => tone(900, 0.4, { type: 'sawtooth', slide: 120, vol: 0.05 }),
};

export const beachBallDodge = {
  title: 'Beach Ball Dodge',
  kind: KIND,
  map: MAP.id,
  // We draw no hand glows or skeleton over the pool while playing (pause screens still get them).
  get drawsHands() { return ['running', 'grace'].includes(this.engine?.state); },

  start(engine) {
    this.engine = engine;
    this.keys = new Set();
    this.onKey = (e) => {
      if (e.target.closest?.('input,select,textarea')) return;
      const k = e.key.toLowerCase();
      if (engine.sim && (k.startsWith('arrow') || 'wasd'.includes(k))) return; // the sim body moves itself: arrows, [ and ]
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { e.preventDefault(); this.keys.add(k); }
    };
    this.onUp = (e) => this.keys.delete(e.key.toLowerCase());
    this.onBlur = () => this.keys.clear();
    addEventListener('keydown', this.onKey); addEventListener('keyup', this.onUp); addEventListener('blur', this.onBlur);
    this.stick = new TouchStick(engine);
    this.reset();
  },

  stop() {
    removeEventListener('keydown', this.onKey); removeEventListener('keyup', this.onUp); removeEventListener('blur', this.onBlur);
    this.stick?.destroy(); this.stick = null;
  },

  onPause() { this.keys.clear(); this.stick?.release(); },

  reset() {
    this.kid = !!this.engine.input?.kidMode;
    this.phase = 'ready'; this.ready = 3.5; this.time = 0; this.left = ROUND;
    this.me = { grace: 0, stun: 0, trip: null, x: 0, y: 0, vx: 0, vy: 0, face: 0, wobble: 0, swim: null };
    this.balls = [];
    this.dodged = 0; this.bonks = 0; this.splashes = 0;
    this.base = null; this.manualT = Infinity; this.message = ''; this.msgT = 0;
    this.seed = (Math.random()*2**32)>>>0;
    this.schedule = this.kid ? kidSchedule(this.seed, ROUND) : wireSchedule(this.seed, ROUND);
    this.bots = []; this.wave = 1;
    this.engine.finish(null);
    say(this.kid
      ? 'Stay on the square float! Step out of the pink lanes to dodge the beach balls. The edges will keep you safe.'
      : 'Stay on the square float! Step left and right, or closer and back, to dodge the marked lanes. The beach balls get faster each wave.', { force: true });
  },

  _msg(s, speak = false) { this.message = s; this.msgT = 2.2; if (speak) say(s, { force: true }); },

  // ---------- movement ----------
  _move(dt, input) {
    const me = this.me;
    this.stick.tick(dt);
    let mx = 0, my = 0;
    if (this.stick.active) { mx = this.stick.value.x; my = this.stick.value.y; }
    const k = this.keys;
    if (k.has('a') || k.has('arrowleft')) mx -= 1;
    if (k.has('d') || k.has('arrowright')) mx += 1;
    if (k.has('w') || k.has('arrowup')) my -= 1;
    if (k.has('s') || k.has('arrowdown')) my += 1;
    const manual = mx !== 0 || my !== 0 || this.stick.active;
    if (manual) this.manualT = 0; else this.manualT += dt;

    const speed = this.kid ? 2.6 : 3.4; // m/s
    let tvx = 0, tvy = 0;
    if (manual) {
      const m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; }
      tvx = mx * speed; tvy = my * speed;
    } else if (this.manualT > 1.2) {
      // Body: hips across the screen → x; body size (closer = bigger) → toward the house. Recentred at the start.
      const p = input.player?.present && input.player.metrics;
      if (p?.shoulderMid && input.view?.box) {
        const fx = input.view.toScreen(p.hipMid || p.shoulderMid).x / input.W;
        if (!this.base) this.base = { fx, scale: p.scale };
        const tx = clamp((fx - this.base.fx) * 9 + (input.signals?.lean || 0) * 0.8, -2.2, 2.2);
        const ty = clamp(-Math.log(p.scale / this.base.scale) * 11, -2.2, 2.2);
        tvx = clamp((tx - me.x) * 5, -speed, speed);
        tvy = clamp((ty - me.y) * 5, -speed, speed);
      }
    }
    if (me.stun > 0) tvx = tvy = 0;
    const a = Math.min(1, dt * 10);
    me.vx += (tvx - me.vx) * a; me.vy += (tvy - me.vy) * a;
    if (Math.hypot(me.vx, me.vy) > 0.4) me.face = Math.atan2(me.vy, me.vx);
    me.x += me.vx * dt; me.y += me.vy * dt;
    const pushed = !!me.trip;
    if (me.trip) {
      const step = Math.min(dt, me.trip.left);
      me.x += me.trip.vx * step; me.y += me.trip.vy * step;
      me.trip.left -= step;
      if (me.trip.left <= 1e-8) me.trip = null;
    }
    me.wobble = Math.max(0, me.wobble-dt);
    const edge = FR-.25;
    if (Math.max(Math.abs(me.x),Math.abs(me.y)) > edge) {
      if (pushed && !this.kid && Math.max(Math.abs(me.x),Math.abs(me.y)) > FR+.1) this._fallIn();
      else if (!pushed || this.kid) {
        me.x=clamp(me.x,-edge,edge);me.y=clamp(me.y,-edge,edge);
        if (manual && me.wobble<=0) {me.wobble=.5;this._msg('Careful, the edge!');}
      }
    }
  },

  _fallIn() {
    const me = this.me, d = Math.hypot(me.x, me.y) || 1;
    this.phase = 'splash'; me.trip = null;
    const ux = me.x / d, uy = me.y / d;
    me.swim = { t: 0, x: ux * (FR + 0.7), y: uy * (FR + 0.7), ux, uy };
    me.vx = me.vy = 0;
    this.splashes++;
    sfx.splash();
    this._msg('Splash! Into the pool!', true);
  },

  _swim(dt) {
    const s = this.me.swim;
    s.t += dt;
    if (s.t > 1.2) this._end();
  },

  // ---------- bots and balls ----------
  // A bot's spot on the deck, in world metres.
  _botPos(b) {
    const deck = HALF + 0.75;
    if (b.side === 'top') return { x: b.at, y: -deck };
    if (b.side === 'bottom') return { x: b.at, y: deck };
    if (b.side === 'left') return { x: -deck, y: b.at };
    return { x: deck, y: b.at };
  },

  _bots(dt) {
    const wave = this.kid ? kidWaveAt(this.time) : waveAt(this.time);
    if (wave !== this.wave) { this.wave=wave;this._msg(`Wave ${wave}!`,true); }
    for (const w of this.schedule) {
      if (w.at > this.time) continue;
      if (!w.settled) {
        w.lane=settleLane(w,[{x:this.me.x,z:this.me.y}],this.schedule,w.at);w.settled=true;
      }
      if (!w.launched && this.time>=w.launch) {
        w.launched=true;
        const pos=wireAt(w,Math.max(w.launch,this.time-dt));
        this.balls.push({w,x:w.axis==='x'?pos:w.lane,y:w.axis==='z'?pos:w.lane,
          spin:0,hit:false,fade:1});
        sfx.throw();
      }
    }
    this.bots=this.schedule.filter(w=>w.settled&&this.time<w.launch+.6).map(w=>({
      side:w.axis==='z'?(w.dir>0?'top':'bottom'):(w.dir>0?'left':'right'),
      at:w.lane,to:w.lane,lane:w.lane,state:this.time<w.launch?'aim':'throw',
      t:Math.max(0,w.launch-this.time),aim:w.launch-w.at,hue:w.id%4,w,
    }));
  },

  _balls(dt) {
    const me=this.me,old=this.previousMe||{x:me.x,z:me.y};
    for (const ball of this.balls) {
      const w=ball.w,from=w.axis==='x'?ball.x:ball.y;
      const pos=wireAt(w,this.time);
      ball.x=w.axis==='x'?pos:w.lane;ball.y=w.axis==='z'?pos:w.lane;
      ball.spin+=w.speed*dt/BALL_R;
      if (!ball.hit&&!me.swim&&me.grace<=0&&
          inLane(w,old,{x:me.x,z:me.y})&&
          catches(w,from,pos,w.axis==='x'?old.x:old.z,w.axis==='x'?me.x:me.y)) {
        ball.hit=true;this.bonks++;me.grace=1.2;me.stun=.5;me.wobble=.7;
        const push=shoveDistance(w.speed)*(this.kid ? .5 : 1)/.25;
        me.trip={vx:w.axis==='x'?w.dir*push:0,vy:w.axis==='z'?w.dir*push:0,left:.25};
        me.vx=me.vy=0;sfx.bonk();this._msg('Bonk! Find a clear lane!',true);
      }
      if (Math.max(Math.abs(ball.x),Math.abs(ball.y))>HALF+.5) {
        if(!ball.counted){ball.counted=true;if(!ball.hit)this.dodged++;}
        ball.fade=0;
      }
    }
    this.balls=this.balls.filter(b=>b.fade>0);
  },

  _end() {
    this.phase = 'results';
    this.stick.release();
    for (const b of this.bots) if (b.state !== 'walk') { b.state = 'walk'; b.t = 99; }
    const oops = this.bonks + this.splashes * 2;
    const stars = this.kid ? (oops <= 4 ? 3 : oops <= 9 ? 2 : 1) : (this.time >= 60 ? 3 : this.time >= 30 ? 2 : 1);
    saveResult(ID, { score: this.dodged, stars, duration: this.time }, this.kid);
    const best = topScores(ID, this.kid)[0]?.score || this.dodged;
    this.engine.finish({
      title: this.splashes ? 'Splash! Nice dodging!' : 'You stayed dry!', stars,
      line: `${Math.floor(this.time)} seconds survived · ${this.dodged} dodged · Wave ${this.wave} · Best: ${best} dodged`,
      say: `What a pool party! You dodged ${this.dodged} beach balls!`,
      again: { label: 'Play again', onClick: () => this.reset() },
    });
  },

  update(dt, input) {
    this.msgT = Math.max(0, this.msgT - dt);
    if (this.phase === 'results') return;
    if (this.phase === 'splash') {this._swim(dt);return;}
    this.previousMe={x:this.me.x,z:this.me.y};
    this.me.grace=Math.max(0,this.me.grace-dt);
    this.me.stun=Math.max(0,this.me.stun-dt);
    this.time += this.phase === 'play' ? dt : 0;
    this._move(dt, input);
    if(this.phase==='splash') return;
    if (this.phase === 'ready') {
      this.ready -= dt;
      if (this.ready <= 0) { this.phase = 'play'; this._msg('Here they come!', true); }
      return;
    }
    this.left = Math.max(0, ROUND - this.time);
    this._bots(dt);
    this._balls(dt);
    if (this.left <= 0) this._end();
  },

  render(c, input) { renderPool(c, input, this); },
};
