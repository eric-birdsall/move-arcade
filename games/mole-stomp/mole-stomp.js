// Mole Stomp: step left and right along five holes and jump to stomp the mole the voice calls.
// Two moles (little kids) or three pop up at once, each with a coloured hard hat and a number
// sign; the voice calls one by number or colour (engine/callout.js). Stomping another one makes it
// giggle and hide while the voice says which one to find; if nobody finds it, it glows and the
// voice says which way to go. A one-minute round; little-kids mode has no clock and ends at ten.
import { say } from '../../engine/voice.js';
import { numberWord as word } from '../../engine/voice-key.js';
import { CallOut } from '../../engine/callout.js';
import { readFeet, StompJump } from './sense.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const laneX = (i) => 0.18 + i * 0.16;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const PRAISE = ['Great stomp!', 'You found it!', 'Stomp! Well done!'];
const ellipse = (c, x, y, rx, ry, color) => {
  c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
};

export const moleStomp = {
  title: 'Mole Stomp',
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
    this.co = new CallOut({ kid: this.kid });
    this.score = 0; this.time = 0; this.left = 60; this.done = false;
    this.x = 0.5; this.height = 0; this.airborne = false; this.jumpMoles = [];
    this.moles = []; this.roundT = 0;
    this.jumpSense = new StompJump();
    this.next = 3.5; this.flash = 0;
    this.engine.finish(null);
    this._prompt('Moles with numbers and colours! Step over the mole I call, then jump on it!');
  },
  _prompt(text) {
    this.engine.ui.prompt(text, { speak: false });
    say(text, { force: true });
  },
  // What the voice asks for, by the label it's calling this round.
  _call(t) {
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
  update(dt, input) {
    if (this.done) return;
    this.time += dt; this.flash = Math.max(0, this.flash - dt);
    const m = input.player?.present && input.player.metrics;
    if (m?.shoulderMid && input.view?.box) {
      this.x = clamp(input.view.toScreen(m.hipMid || m.shoulderMid).x / input.W, 0.1, 0.9);
    }
    const tol = this.kid ? 0.095 : 0.075;
    const up = (mole) => !mole.duck && mole.age >= 0.35;
    this.height = Math.max(0, input.signals?.height || 0);
    this.player = input.player?.present ? input.player : null;
    const jump = this.jumpSense.update(readFeet(input), input.signals?.height || 0, input.events || [], this.time, dt, { kid: this.kid });
    if (jump?.type === 'takeoff') {
      this.airborne = true;
      // Only moles already above ground at takeoff can be stomped.
      this.jumpMoles = this.moles.filter(up);
    }
    // A stomp needs both feet off the floor: stepping across to a hole never counts.
    if (jump?.type === 'land' && !jump.real) { this.airborne = false; this.jumpMoles = []; }
    if (jump?.type === 'land' && jump.real) {
      this.airborne = false;
      const mole = this.jumpMoles.find((q) => !q.duck && Math.abs(this.x - laneX(q.lane)) < tol);
      const t = this.co.target;
      if (mole && this.co.isTarget(mole.item)) {
        this.score++; this.flash = 0.8; this.hitLane = mole.lane;
        this.co.found();
        this.moles.forEach((q) => this._duck(q));
        mole.stomped = true;
        this.next = 1.4;
        this._prompt(this.score % 5 === 0 ? `${this.score} moles! Great jumping!` : pick(PRAISE));
      } else if (mole && t) {
        // Wrong mole: it giggles and hides, so there are fewer to choose from, and the voice redirects.
        this._duck(mole);
        mole.giggle = true;
        if (this.co.wrong()) {
          this._prompt(this.co.kind === 'number'
            ? `That's number ${word(mole.num)}. Find number ${word(t.num)}!`
            : `That's the ${mole.colour.name} mole. Find the ${t.colour.name} one!`);
        }
      } else if (t) this.engine.ui.prompt('Line up over a mole, then jump!');
      this.jumpMoles = [];
    }
    for (const q of this.moles) { q.age += dt; if (q.duck) q.duck += dt; }
    this.moles = this.moles.filter((q) => !q.duck || q.duck < 0.5);
    const t = this.co.target;
    if (t) {
      this.roundT += dt;
      if (this.co.update(dt)) {
        const tm = this.moles.find((q) => q.item === t);
        const dir = tm && CallOut.dir(laneX(tm.lane), this.x, tol);
        this._prompt(dir ? `${this._call(t)} It's to your ${dir}!` : `${this._call(t)} Jump!`);
      }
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
      this.engine.finish({
        title: 'Great stomping!',
        line: `${this.score} moles stomped!`,
        stars: this.score,
        again: { onClick: () => this.reset() },
      });
    }
  },
  // One mole in its hole: coloured hard hat, number sign. Rises, then sinks when it ducks;
  // a stomped mole squashes, a wrongly stomped one giggles (shakes) as it goes.
  _mole(c, x, q) {
    let rise = clamp(q.age / 0.35, 0, 1);
    if (q.duck) rise *= 1 - clamp(q.duck / 0.45, 0, 1);
    if (rise <= 0) return;
    c.save(); c.beginPath(); c.rect(x - 80, 250, 160, 260); c.clip();
    const squash = q.stomped && q.duck ? clamp(q.duck / 0.15, 0, 1) : 0;
    const shake = q.giggle && q.duck ? Math.sin(q.duck * 50) * 5 : 0;
    const y = 568 - 125 * rise;
    c.translate(x + shake, y); c.scale(1 + squash * 0.25, 1 - squash * 0.3);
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
  // The player's whole body, copied from the tracked pose: drawn opaque on a small canvas of its own,
  // then laid over the scene see-through, so the mole under your feet still shows. Feet stand on the
  // hole row (y 520); a jump lifts the figure. Sized by shoulder width so it fits the scene at any
  // distance from the camera.
  _drawPlayer(c, W, H) {
    const p = this.player, lm = p?.lm, s = p?.metrics?.scale;
    const px = this.x * 1000, lift = Math.min(140, this.height * 150);
    ellipse(c, px, 530, 46 * (1 - lift / 300), 9, 'rgba(30,50,40,.2)');
    if (!lm || !(s > 0)) return;
    const U = 46 * 2; // canvas px per shoulder width (the figure canvas is at twice scene units)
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
    // Lay it into the scene: equal x and y scale (the scene's own transform stretches x to fit).
    c.save();
    c.translate(px, 520 - lift);
    c.scale((H / 650) / (W / 1000), 1);
    c.globalAlpha = 0.78;
    c.drawImage(cv, -OX / 2, -OY / 2, FW / 2, FH / 2);
    c.restore();
  },
  render(c, { W, H, kidMode }) {
    c.save(); c.scale(W / 1000, H / 650);
    const sky = c.createLinearGradient(0, 0, 0, 650);
    sky.addColorStop(0, '#a7e3ed'); sky.addColorStop(0.65, '#e3f3c7'); sky.addColorStop(1, '#70b96d');
    c.fillStyle = sky; c.fillRect(0, 0, 1000, 650);
    ellipse(c, 865, 105, 48, 48, '#fff2ab');
    ellipse(c, 210, 475, 360, 155, '#99ca79'); ellipse(c, 800, 475, 420, 190, '#80bc6c');
    c.fillStyle = '#64a557'; c.fillRect(0, 480, 1000, 170);
    const glowLane = this.co.glow ? this.moles.find((q) => q.item === this.co.target)?.lane : null;
    for (let i = 0; i < 5; i++) {
      const x = laneX(i) * 1000;
      const aligned = Math.abs(this.x - laneX(i)) < (kidMode ? 0.095 : 0.075);
      if (glowLane === i && !this.done) {
        // Stuck help: a pulsing ring round the hole and a bouncing arrow over it.
        const k = 0.5 + 0.5 * Math.sin(this.time * 6);
        c.save(); c.globalAlpha = 0.35 + 0.35 * k; ellipse(c, x, 510, 86 + 8 * k, 36 + 4 * k, '#fff59a'); c.restore();
        const ay = 300 - Math.abs(Math.sin(this.time * 4)) * 18;
        c.fillStyle = '#ffe14d'; c.strokeStyle = '#6b4a12'; c.lineWidth = 5; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(x - 11, ay - 40); c.lineTo(x + 11, ay - 40); c.lineTo(x + 11, ay - 12); c.lineTo(x + 26, ay - 12);
        c.lineTo(x, ay + 14); c.lineTo(x - 26, ay - 12); c.lineTo(x - 11, ay - 12); c.closePath(); c.stroke(); c.fill();
      }
      ellipse(c, x, 510, 65, 24, aligned ? '#ffe687' : '#b98556');
      ellipse(c, x, 506, 53, 17, '#493527');
      const q = this.done ? null : this.moles.find((o) => o.lane === i);
      if (q) this._mole(c, x, q);
      if (this.flash > 0 && this.hitLane === i) {
        c.fillStyle = '#fff2aa'; c.font = 'bold 36px system-ui'; c.textAlign = 'center';
        c.fillText('+1', x, 330 - (0.8 - this.flash) * 55);
      }
    }
    // The player: a full-body outline standing on the hole row at their hip position, lifted on a jump.
    this._drawPlayer(c, W, H);
    // Score on the grass, clear of the spoken prompt at the top.
    c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = '800 30px system-ui';
    const score = `${this.score} ${kidMode ? '/ 10 moles' : (this.score === 1 ? 'mole' : 'moles') + '  •  ' + Math.ceil(this.left) + 's'}`;
    c.lineWidth = 6; c.strokeStyle = '#2f5d2b'; c.strokeText(score, 500, 618);
    c.fillStyle = '#fff'; c.fillText(score, 500, 618);
    c.restore();
  },
};
