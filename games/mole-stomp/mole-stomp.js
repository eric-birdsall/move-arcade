import { say } from '../../engine/voice.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const laneX = (i) => 0.18 + i * 0.16;
const ellipse = (c, x, y, rx, ry, color) => {
  c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
};

export const moleStomp = {
  title: 'Mole Stomp',
  start(engine) {
    this.engine = engine;
    this.reset();
    const bar = document.createElement('div');
    bar.style.cssText = 'position:fixed;bottom:18px;left:18px';
    bar.innerHTML = '<button class="ma-btn" data-hover data-say="Play again">Play again</button>';
    bar.firstChild.addEventListener('click', () => this.reset());
    engine.ui.gameLayer.appendChild(bar);
  },
  onPause() {
    this.airborne = false;
    this.jumpTarget = null;
  },
  reset() {
    this.score = 0; this.time = 0; this.left = 60; this.done = false;
    this.x = 0.5; this.height = 0; this.airborne = false; this.target = null;
    this.next = 2.5; this.flash = 0; this.message = 'Step sideways. Jump and land on a mole!';
    say(this.message, { force: true });
  },
  update(dt, input) {
    if (this.done) return;
    this.time += dt; this.flash = Math.max(0, this.flash - dt);
    const m = input.player?.present && input.player.metrics;
    if (m?.shoulderMid && input.view?.box) {
      this.x = clamp(input.view.toScreen(m.hipMid || m.shoulderMid).x / input.W, 0.1, 0.9);
    }
    const events = input.events || [];
    if (events.includes('jump') && !this.airborne) {
      this.airborne = true;
      // Only moles already above ground at takeoff can be stomped.
      this.jumpTarget = this.target?.age >= 0.35 ? this.target : null;
    }
    this.height = Math.max(0, input.signals?.height || 0);
    if (events.includes('land') && this.airborne) {
      this.airborne = false;
      const mole = this.target;
      if (mole && mole === this.jumpTarget && Math.abs(this.x - laneX(mole.lane)) < (input.kidMode ? 0.095 : 0.075)) {
        this.score++; this.flash = 0.8; this.hitLane = mole.lane;
        this.message = 'Great stomp!'; this.target = null; this.next = 1.2;
        say(this.score % 5 === 0 ? `${this.score} moles! Great jumping!` : 'Great stomp!', { force: true });
      } else this.message = 'Line up over a mole, then jump!';
      this.jumpTarget = null;
    }
    if (this.target) {
      this.target.age += dt;
      // Let an in-progress jump finish before a mole retreats.
      if (!input.kidMode && this.target.age > 5.5 && !this.airborne) {
        this.target = null; this.next = 0.9; this.message = 'Here comes another!';
      }
    } else {
      this.next -= dt;
      if (this.next <= 0 && !this.airborne) {
        let lane = Math.floor(Math.random() * 5);
        if (lane === this.lastLane) lane = (lane + 1) % 5;
        this.lastLane = lane; this.target = { lane, age: 0 };
        this.message = 'Move over the mole. Jump!';
      }
    }
    if (!input.kidMode) this.left = Math.max(0, this.left - dt);
    if ((!input.kidMode && this.left === 0) || (input.kidMode && this.score >= 10)) {
      this.done = true; this.airborne = false; this.height = 0;
      this.message = `Well done! ${this.score} moles stomped!`;
      say(this.message + ' Play again for another round.', { force: true });
    }
  },
  render(c, { W, H, kidMode }) {
    c.save(); c.scale(W / 1000, H / 650);
    const sky = c.createLinearGradient(0, 0, 0, 650);
    sky.addColorStop(0, '#a7e3ed'); sky.addColorStop(0.65, '#e3f3c7'); sky.addColorStop(1, '#70b96d');
    c.fillStyle = sky; c.fillRect(0, 0, 1000, 650);
    ellipse(c, 865, 105, 48, 48, '#fff2ab');
    ellipse(c, 210, 475, 360, 155, '#99ca79'); ellipse(c, 800, 475, 420, 190, '#80bc6c');
    c.fillStyle = '#64a557'; c.fillRect(0, 480, 1000, 170);
    for (let i = 0; i < 5; i++) {
      const x = laneX(i) * 1000;
      const aligned = Math.abs(this.x - laneX(i)) < (kidMode ? 0.095 : 0.075);
      ellipse(c, x, 510, 65, 24, aligned ? '#ffe687' : '#b98556');
      ellipse(c, x, 506, 53, 17, '#493527');
      if (this.target?.lane === i && !this.done) {
        const rise = Math.min(1, this.target.age / 0.35);
        c.save(); c.beginPath(); c.rect(x - 65, 330, 130, 180); c.clip();
        const y = 558 - 95 * rise;
        ellipse(c, x - 34, y - 24, 14, 17, '#866047'); ellipse(c, x + 34, y - 24, 14, 17, '#866047');
        ellipse(c, x, y, 47, 51, '#9e7354'); ellipse(c, x, y + 15, 31, 23, '#eacaa0');
        ellipse(c, x - 16, y - 10, 5, 7, '#292936'); ellipse(c, x + 16, y - 10, 5, 7, '#292936');
        ellipse(c, x, y + 7, 10, 7, '#ed9ba6');
        c.fillStyle = '#fff8e8'; c.fillRect(x - 8, y + 22, 7, 10); c.fillRect(x + 1, y + 22, 7, 10);
        c.restore();
      }
      if (this.flash > 0 && this.hitLane === i) {
        c.fillStyle = '#fff2aa'; c.font = 'bold 36px system-ui'; c.textAlign = 'center';
        c.fillText('+1', x, 390 - (0.8 - this.flash) * 55);
      }
    }
    // The player's boots track sideways motion; body height lifts them on a real jump.
    const px = this.x * 1000, py = 490 - Math.min(155, this.height * 190);
    ellipse(c, px, 535, 42, 9, 'rgba(30,50,40,.2)');
    for (const dx of [-19, 19]) {
      c.fillStyle = '#fff2b3'; c.fillRect(px + dx - 10, py - 40, 20, 28);
      c.fillStyle = '#6756ae'; c.beginPath(); c.roundRect(px + dx - 15, py - 19, 32, 23, 8); c.fill();
    }
    c.textAlign = 'center'; c.fillStyle = '#294a3c'; c.font = '800 40px system-ui';
    c.fillText('MOLE STOMP', 500, 65);
    c.font = '700 26px system-ui';
    c.fillText(`${this.score} ${kidMode ? '/ 10 moles' : 'moles  •  ' + Math.ceil(this.left) + 's'}`, 500, 110);
    c.font = '600 23px system-ui'; c.fillText(this.message, 500, 163);
    if (this.done) { c.font = '700 25px system-ui'; c.fillText('Play again below, or cross your arms for the menu.', 500, 220); }
    c.restore();
  },
};
