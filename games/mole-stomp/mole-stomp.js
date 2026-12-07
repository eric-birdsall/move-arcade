// Mole Stomp: moles pop up from five holes and the voice calls the one to get (engine/callout.js).
// Two moles (little kids) or three come up at once, each with a coloured hard hat and a number
// sign, called by number or colour. Getting another one makes it giggle and hide while the voice
// says which one to find; if nobody finds it, it glows and the voice says which way to go.
// A one-minute round; little-kids mode has no clock and ends at ten.
//
// Two ways to play, from the distance picked at setup (settings.distance):
// - Far (TV, whole body): STOMP. The holes lie on the floor line under your real feet, across the
//   room; step over the mole and jump with both feet (sense.js) to stomp it.
// - Close (laptop) or Middle (waist up): WHACK. The holes float round your head and shoulders; swing
//   a hand into the mole to bonk it.
// Either way your camera picture is the background, so you can line up on the moles. (Not when the
// camera picture is set to Hidden, or in the simulator: then a meadow, and in stomp mode a drawn
// body outline, stand in for it.)
import { say } from '../../engine/voice.js';
import { numberWord as word } from '../../engine/voice-key.js';
import { CallOut } from '../../engine/callout.js';
import { segmentHitsCircle } from '../../engine/signals.js';
import { settings } from '../../engine/settings.js';
import { readFeet, StompJump } from './sense.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const laneX = (i) => 0.18 + i * 0.16;
// Whack mode: holes round the player's head and shoulders, as screen fractions (the play box keeps
// the player's shoulders in the middle). Each is the bottom of a mole, which rises above it.
const WHACK_HOLES = [[0.12, 0.93], [0.2, 0.55], [0.5, 0.42], [0.8, 0.55], [0.88, 0.93]];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const PRAISE = ['Great stomp!', 'You found it!', 'Stomp! Well done!'];
const PRAISE_W = ['Great whack!', 'You found it!', 'Bonk! Well done!'];
const ellipse = (c, x, y, rx, ry, color) => {
  c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
};
export const moleStomp = {
  title: 'Mole Stomp',
  // Hand glows: shown in whack mode (they sit on your real hands), hidden in stomp mode.
  get drawsHands() { return this.mode === 'stomp'; },
  start(engine) {
    this.engine = engine;
    this.reset();
  },
  stop() { this.engine?.ui.prompt(null); },
  onPause() {
    this.airborne = false;
    this.jumpSense?.reset();
    this.jumpMoles = [];
  },
  reset() {
    this.kid = !!this.engine.input?.kidMode;
    this.mode = settings.distance === 'far' ? 'stomp' : 'whack';
    this.co = new CallOut({ kid: this.kid });
    this.score = 0; this.time = 0; this.left = 60; this.done = false;
    this.x = 0.5; this.height = 0; this.airborne = false; this.jumpMoles = [];
    this.moles = []; this.roundT = 0; this.floorY = null; this.handCool = { left: 0, right: 0 };
    this.jumpSense = new StompJump();
    this.next = 3.5; this.flash = 0;
    this.engine.finish(null);
    this._prompt(this.mode === 'stomp'
      ? 'Moles with numbers and colours! Step over the mole I call, then jump on it!'
      : 'Moles with numbers and colours! Whack the mole I call with your hand!');
  },
  _prompt(text) {
    this.engine.ui.prompt(text, { speak: false });
    say(text, { force: true });
  },
  // What the voice asks for, by the label it's calling this round.
  _call(t) {
    if (this.mode === 'whack') return this.co.kind === 'number' ? `Whack number ${word(t.num)}!` : `Whack the ${t.colour.name} mole!`;
    return this.co.kind === 'number' ? `Stomp number ${word(t.num)}!` : `Stomp the ${t.colour.name} mole!`;
  },
  _deal() {
    const n = this.kid ? 2 : 3;
    const round = this.co.deal(n);
    const lanes = [0, 1, 2, 3, 4].sort(() => Math.random() - 0.5).slice(0, n);
    this.moles = round.items.map((it, i) => ({ ...it, item: it, lane: lanes[i], age: -i * 0.15, duck: 0 }));
    this.roundT = 0;
    this._prompt(this._call(round.target));
  },
  _duck(m) { if (!m.duck) m.duck = 0.001; },
  _up(m) { return !m.duck && m.age >= 0.35; },

  // Stomp mode maps the WHOLE camera frame onto the screen (so your feet are in the picture);
  // whack mode uses the engine's play box (so the hand glows line up).
  _cover(input) {
    const { W, H } = input, vw = input.view?.vw || 1280, vh = input.view?.vh || 720;
    const s = Math.max(W / vw, H / vh);
    return { s, vw, vh, ox: (W - vw * s) / 2, oy: (H - vh * s) / 2 };
  },
  _layout(input) {
    const { W, H } = input;
    if (this.mode === 'whack') {
      this.k = Math.min((H / 650) * 0.8, W / 900); // narrow screens: smaller, so neighbours don't overlap
      this.holes = WHACK_HOLES.map(([x, y]) => ({ x: x * W, y: y * H }));
      return;
    }
    // Holes on the floor line under the player's feet, followed slowly (and not mid-jump).
    const cv = this._cover(input);
    const lm = input.player?.present ? input.player.lm : null, sc = input.player?.metrics?.scale;
    let floor = this.jumpSense.floor;
    if (floor === null && lm && sc && lm[23]?.v >= 0.5 && lm[24]?.v >= 0.5) floor = Math.max(lm[23].y, lm[24].y) + 2.3 * sc;
    const target = floor === null ? H * 0.82 : clamp(cv.oy + floor * cv.s + H * 0.01, H * 0.6, H * 0.93);
    if (this.floorY === null) this.floorY = target;
    else if (!this.airborne) this.floorY += (target - this.floorY) * Math.min(1, input.dt / 0.5);
    this.k = Math.min(H / 650, (W * 0.16) / 170);
    this.holes = [0, 1, 2, 3, 4].map((i) => ({ x: laneX(i) * W, y: this.floorY }));
  },
  // The centre of a risen mole, where a hand hits it (whack mode), in screen px.
  _moleCentre(m) { const h = this.holes[m.lane]; return { x: h.x, y: h.y - 70 * this.k, r: 62 * this.k }; },

  update(dt, input) {
    if (this.done) return;
    if ((settings.distance === 'far' ? 'stomp' : 'whack') !== this.mode) { this.reset(); return; }
    this.time += dt; this.flash = Math.max(0, this.flash - dt);
    this.height = Math.max(0, input.signals?.height || 0);
    this.player = input.player?.present ? input.player : null;
    this._layout(input);
    const t = this.co.target;
    let hit = null; // the mole got this frame

    if (this.mode === 'stomp') {
      const lm = this.player?.lm, m = this.player?.metrics;
      const cv = this._cover(input);
      const seen = (i) => lm?.[i] && lm[i].v >= 0.5;
      const fx = seen(27) && seen(28) ? (lm[27].x + lm[28].x) / 2 : m?.hipMid?.x ?? m?.shoulderMid?.x;
      if (fx !== undefined) this.x = clamp((cv.ox + fx * cv.s) / input.W, 0.05, 0.95);
      const tol = this.kid ? 0.095 : 0.075;
      const jump = this.jumpSense.update(readFeet(input), input.signals?.height || 0, input.events || [], this.time, dt, { kid: this.kid });
      if (jump?.type === 'takeoff') {
        this.airborne = true;
        // Only moles already above ground at takeoff can be stomped.
        this.jumpMoles = this.moles.filter((q) => this._up(q));
      }
      if (jump?.type === 'land') {
        this.airborne = false;
        // A stomp needs both feet off the floor: stepping across to a hole never counts.
        if (jump.real) {
          hit = this.jumpMoles.find((q) => !q.duck && Math.abs(this.x - laneX(q.lane)) < tol) || null;
          if (!hit && t) this.engine.ui.prompt('Line up over a mole, then jump!');
        }
        this.jumpMoles = [];
      }
    } else {
      // A hand swung into a risen mole bonks it. A slow touch doesn't, so resting a hand on one never counts.
      const minSpeed = this.kid ? 0.25 : 0.55;
      const handR = input.H * 0.03;
      for (const side of ['left', 'right']) {
        this.handCool[side] = Math.max(0, this.handCool[side] - dt);
        const h = input.hands?.[side];
        if (!h?.visible || h.speed < minSpeed || this.handCool[side] > 0) continue;
        for (const q of this.moles) {
          if (!this._up(q)) continue;
          const mc = this._moleCentre(q);
          if (segmentHitsCircle(h.px, h.py, h.x, h.y, mc.x, mc.y, mc.r + handR)) { hit = q; this.handCool[side] = 0.4; break; }
        }
        if (hit) break;
      }
    }

    if (hit && this.co.isTarget(hit.item)) {
      this.score++; this.flash = 0.8; this.hitLane = hit.lane;
      this.co.found();
      this.moles.forEach((q) => this._duck(q));
      hit.stomped = true;
      this.next = 1.4;
      const praise = this.mode === 'stomp' ? PRAISE : PRAISE_W;
      if (this.score % 5) this._prompt(pick(praise));
      else this._prompt(this.mode === 'stomp' ? `${this.score} moles! Great jumping!` : `${this.score} moles! Great whacking!`);
    } else if (hit && t) {
      // Wrong mole: it giggles and hides, so there are fewer to choose from, and the voice redirects.
      this._duck(hit);
      hit.giggle = true;
      if (this.co.wrong()) {
        this._prompt(this.co.kind === 'number'
          ? `That's number ${word(hit.num)}. Find number ${word(t.num)}!`
          : `That's the ${hit.colour.name} mole. Find the ${t.colour.name} one!`);
      }
    }

    for (const q of this.moles) { q.age += dt; if (q.duck) q.duck += dt; }
    this.moles = this.moles.filter((q) => !q.duck || q.duck < 0.5);
    const target = this.co.target;
    if (target) {
      this.roundT += dt;
      if (this.co.update(dt)) this._nudge(target, input);
      // Big kids: a round nobody finds goes back down and a new one comes up. Little kids: it waits.
      if (!this.kid && this.roundT > 9 && !this.airborne) {
        this.moles.forEach((q) => this._duck(q));
        this.co.found();
        this.next = 1;
        this._prompt('Here come some more!');
      }
    } else if (!this.moles.length) {
      this.next -= dt;
      if (this.next <= 0 && !this.airborne) this._deal();
    }
    if (!this.kid) this.left = Math.max(0, this.left - dt);
    if ((!this.kid && this.left === 0) || (this.kid && this.score >= 10)) {
      this.done = true; this.airborne = false; this.height = 0;
      this.engine.ui.prompt(null);
      const stomp = this.mode === 'stomp';
      this.engine.finish({
        title: stomp ? 'Great stomping!' : 'Great whacking!',
        line: stomp ? `${this.score} moles stomped!` : `${this.score} moles whacked!`,
        stars: this.score,
        again: { onClick: () => this.reset() },
      });
    }
  },

  // Stuck: say the call again, and which way to go.
  _nudge(t, input) {
    const tm = this.moles.find((q) => q.item === t);
    if (!tm) return;
    const h = this.holes[tm.lane];
    if (this.mode === 'stomp') {
      const dir = CallOut.dir(laneX(tm.lane), this.x, this.kid ? 0.095 : 0.075);
      this._prompt(dir ? `${this._call(t)} It's to your ${dir}!` : `${this._call(t)} Jump!`);
      return;
    }
    if (h.y < input.H * 0.45) { this._prompt(`${this._call(t)} It's up high!`); return; }
    const m = this.player?.metrics;
    const px = m?.shoulderMid && input.view?.box ? input.view.toScreen(m.shoulderMid).x / input.W : 0.5;
    const dir = CallOut.dir(h.x / input.W, px, 0.1) || (h.x < input.W / 2 ? 'left' : 'right');
    this._prompt(`${this._call(t)} It's to your ${dir}!`);
  },

  // One mole in its hole: coloured hard hat, number sign. Rises, then sinks when it ducks;
  // a stomped mole squashes, a wrongly stomped one giggles (shakes) as it goes.
  _mole(c, q) {
    let rise = clamp(q.age / 0.35, 0, 1);
    if (q.duck) rise *= 1 - clamp(q.duck / 0.45, 0, 1);
    if (rise <= 0) return;
    c.save(); c.beginPath(); c.rect(-80, -260, 160, 260); c.clip();
    const squash = q.stomped && q.duck ? clamp(q.duck / 0.15, 0, 1) : 0;
    const shake = q.giggle && q.duck ? Math.sin(q.duck * 50) * 5 : 0;
    const y = 58 - 125 * rise;
    c.translate(shake, y); c.scale(1 + squash * 0.25, 1 - squash * 0.3);
    ellipse(c, -34, -24, 14, 17, '#866047'); ellipse(c, 34, -24, 14, 17, '#866047');
    ellipse(c, 0, 0, 47, 51, '#9e7354'); ellipse(c, 0, 15, 31, 23, '#eacaa0');
    if (q.giggle) {
      c.strokeStyle = '#292936'; c.lineWidth = 4;
      for (const ex of [-16, 16]) { c.beginPath(); c.arc(ex, -8, 6, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
    } else { ellipse(c, -16, -10, 5, 7, '#292936'); ellipse(c, 16, -10, 5, 7, '#292936'); }
    ellipse(c, 0, 7, 10, 7, '#ed9ba6');
    c.fillStyle = '#fff8e8'; c.fillRect(-8, 22, 7, 10); c.fillRect(1, 22, 7, 10);
    // Hard hat in the mole's colour.
    c.fillStyle = q.colour.fill; c.strokeStyle = q.colour.dark; c.lineWidth = 4;
    c.beginPath(); c.ellipse(0, -38, 42, 30, 0, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.roundRect(-52, -42, 104, 12, 6); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(-14, -56, 10, 6, -0.4, 0, Math.PI * 2); c.fill();
    // Number sign held up beside the face.
    c.fillStyle = '#7a5530'; c.fillRect(48, -40, 7, 90);
    c.fillStyle = '#fffdf3'; c.strokeStyle = '#7a5530'; c.lineWidth = 4;
    c.beginPath(); c.roundRect(28, -96, 50, 56, 10); c.fill(); c.stroke();
    c.fillStyle = '#2b2b3a'; c.font = '800 42px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(q.num), 53, -66);
    c.restore();
  },

  // Background: the camera picture (stomp: the whole frame; whack: the play box), else a meadow.
  _drawBackground(c, input) {
    const { W, H } = input;
    const video = this.engine.video;
    this.hasVideo = !this.engine.sim && settings.feed !== 'off' && video?.readyState >= 2 && !!input.view?.box;
    if (this.hasVideo) {
      if (this.mode === 'whack') input.view.drawFeed(c, video);
      else {
        const cv = this._cover(input);
        const kx = (video.videoWidth || cv.vw) / cv.vw, ky = (video.videoHeight || cv.vh) / cv.vh;
        c.save(); c.translate(W, 0); c.scale(-1, 1);
        c.drawImage(video, 0, 0, cv.vw * kx, cv.vh * ky, cv.ox, cv.oy, cv.vw * cv.s, cv.vh * cv.s);
        c.restore();
      }
      return;
    }
    const sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#a7e3ed'); sky.addColorStop(0.65, '#e3f3c7'); sky.addColorStop(1, '#70b96d');
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    ellipse(c, W * 0.865, H * 0.16, H * 0.074, H * 0.074, '#fff2ab');
    if (this.mode === 'stomp') {
      const gy = (this.floorY ?? H * 0.82) - H * 0.05;
      ellipse(c, W * 0.21, gy, W * 0.36, H * 0.24, '#99ca79'); ellipse(c, W * 0.8, gy, W * 0.42, H * 0.29, '#80bc6c');
      c.fillStyle = '#64a557'; c.fillRect(0, gy, W, H - gy);
    }
  },

  // The player's whole body, copied from the tracked pose, for when there's no camera picture
  // (stomp mode): drawn opaque on a small canvas of its own, then laid over the scene see-through,
  // so the mole under your feet still shows. Feet stand on the hole row; a jump lifts the figure.
  _drawPlayer(c, input) {
    const p = this.player, lm = p?.lm, s = p?.metrics?.scale;
    const k = this.k, px = this.x * input.W, gy = this.floorY + 10 * k, lift = Math.min(140, this.height * 150) * k;
    ellipse(c, px, gy + 10 * k, 46 * k * (1 - lift / (300 * k)), 9 * k, 'rgba(30,50,40,.2)');
    if (!lm || !(s > 0)) return;
    const U = 46 * 2; // figure-canvas px per shoulder width (the canvas is at twice scene units)
    const FW = 560, FH = 780, OX = FW / 2, OY = FH - 50;
    const cv = (this._fig ||= document.createElement('canvas'));
    if (cv.width !== FW) { cv.width = FW; cv.height = FH; }
    const f = cv.getContext('2d');
    f.clearRect(0, 0, FW, FH);
    const seen = (i) => lm[i] && lm[i].v >= 0.5;
    const hip = seen(23) && seen(24) ? (lm[23].x + lm[24].x) / 2 : (lm[11].x + lm[12].x) / 2;
    const feetY = seen(27) && seen(28) ? Math.max(lm[27].y, lm[28].y)
      : seen(23) && seen(24) ? Math.max(lm[23].y, lm[24].y) + 2.3 * s : (lm[11].y + lm[12].y) / 2 + 3.6 * s;
    const pt = (i) => ({ x: OX + ((lm[i].x - hip) / s) * U, y: OY + ((lm[i].y - feetY) / s) * U });
    const bones = [[11, 12], [11, 23], [12, 24], [23, 24], [11, 24], [12, 23], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];
    const path = new Path2D();
    for (const [a, b] of bones) {
      if (!seen(a) || !seen(b)) continue;
      const A = pt(a), B = pt(b);
      path.moveTo(A.x, A.y); path.lineTo(B.x, B.y);
    }
    const head = seen(0) ? pt(0) : seen(11) && seen(12) ? { x: (pt(11).x + pt(12).x) / 2, y: (pt(11).y + pt(12).y) / 2 - 0.55 * U } : null;
    const limb = 0.34 * U;
    f.lineCap = 'round'; f.lineJoin = 'round';
    // Dark outline first, then the light body on top of it.
    for (const [col, grow] of [['#2c2a4a', 14], ['#fff4d2', 0]]) {
      f.strokeStyle = col; f.fillStyle = col;
      f.lineWidth = limb + grow; f.stroke(path);
      if (head) { f.beginPath(); f.ellipse(head.x, head.y, 0.36 * U + grow / 2, 0.44 * U + grow / 2, 0, 0, Math.PI * 2); f.fill(); }
    }
    // Purple boots on the feet.
    for (const i of [27, 28]) {
      if (!seen(i)) continue;
      const A = pt(i);
      f.fillStyle = '#2c2a4a'; f.beginPath(); f.roundRect(A.x - 34, A.y - 10, 68, 44, 16); f.fill();
      f.fillStyle = '#6756ae'; f.beginPath(); f.roundRect(A.x - 28, A.y - 4, 56, 32, 12); f.fill();
    }
    c.save();
    c.globalAlpha = 0.78;
    c.drawImage(cv, px - (OX / 2) * k, gy - lift - (OY / 2) * k, (FW / 2) * k, (FH / 2) * k);
    c.restore();
  },

  render(c, input) {
    const { W, H, kidMode } = input;
    if (!this.holes) this._layout({ ...input, dt: 0 });
    this._drawBackground(c, input);
    const k = this.k;
    const glowLane = this.co.glow ? this.moles.find((q) => q.item === this.co.target)?.lane : null;
    const near = (i) => {
      if (this.mode === 'stomp') return Math.abs(this.x - laneX(i)) < (kidMode ? 0.095 : 0.075);
      const hs = input.hands || {}, h = this.holes[i];
      return ['left', 'right'].some((s) => hs[s]?.visible && Math.hypot(hs[s].x - h.x, hs[s].y - (h.y - 70 * k)) < 110 * k);
    };
    for (let i = 0; i < 5; i++) {
      const { x, y } = this.holes[i];
      c.save(); c.translate(x, y); c.scale(k, k);
      if (glowLane === i && !this.done) {
        // Stuck help: a pulsing ring round the hole and a bouncing arrow over it.
        const g = 0.5 + 0.5 * Math.sin(this.time * 6);
        c.save(); c.globalAlpha = 0.35 + 0.35 * g; ellipse(c, 0, 0, 86 + 8 * g, 36 + 4 * g, '#fff59a'); c.restore();
        const ay = -230 - Math.abs(Math.sin(this.time * 4)) * 18;
        c.fillStyle = '#ffe14d'; c.strokeStyle = '#6b4a12'; c.lineWidth = 5; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(-11, ay - 40); c.lineTo(11, ay - 40); c.lineTo(11, ay - 12); c.lineTo(26, ay - 12);
        c.lineTo(0, ay + 14); c.lineTo(-26, ay - 12); c.lineTo(-11, ay - 12); c.closePath(); c.stroke(); c.fill();
      }
      ellipse(c, 0, 0, 65, 24, near(i) ? '#ffe687' : '#b98556');
      ellipse(c, 0, -4, 53, 17, '#493527');
      const q = this.done ? null : this.moles.find((o) => o.lane === i);
      if (q) this._mole(c, q);
      if (this.flash > 0 && this.hitLane === i) {
        c.fillStyle = '#fff2aa'; c.strokeStyle = '#6b4a12'; c.lineWidth = 6; c.font = '800 40px system-ui'; c.textAlign = 'center';
        const ty = -190 - (0.8 - this.flash) * 55;
        c.strokeText('+1', 0, ty); c.fillText('+1', 0, ty);
      }
      c.restore();
    }
    if (this.mode === 'stomp' && !this.hasVideo) this._drawPlayer(c, input);
    // Score, top left on two short lines, clear of the spoken prompt in the middle.
    const fs = Math.round(Math.min(H * 0.045, W * 0.035));
    c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.font = `800 ${fs}px system-ui`;
    c.lineWidth = fs * 0.2; c.lineJoin = 'round'; c.strokeStyle = '#2f5d2b'; c.fillStyle = '#fff';
    const lines = [kidMode ? `${this.score} / 10` : this.score + (this.score === 1 ? ' mole' : ' moles')]; // HUD, not speech
    if (!kidMode) lines.push(`${Math.ceil(this.left)}s`);
    lines.forEach((t, i) => { c.strokeText(t, fs * 0.6, fs * (1.5 + i * 1.25)); c.fillText(t, fs * 0.6, fs * (1.5 + i * 1.25)); });
  },
};
