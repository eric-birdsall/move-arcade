// Monster Soccer: two ways to play, picked from two big pictures when the game opens.
//   Keeper (keeper.js): a friendly monster kicks soft balls at your goal; get in the golden circle.
//   Striker (striker.js): kick the ball at the numbered target the voice calls.
// Striker needs your feet, so it plays only at Far distance: at Close or Middle its picture is
// greyed out and says to step back. The results card has a button to switch to the other one.
import { say } from '../../engine/voice.js';
import { settings } from '../../engine/settings.js';
import { keeper } from './keeper.js';
import { striker } from './striker.js';
import { text, drawFrontStadium, drawFrontGoal, drawFrontPosts } from './stadium.js';

const MODES = { keeper, striker };
// Picture icons for readers and non-readers alike: a keeper's glove and a soccer boot.
const GLOVE = (size) => `<svg viewBox="0 0 64 64" style="width:${size};height:${size};flex:none" aria-hidden="true">
  <path d="M18 58V34l-6-10c-2-3 2-6 4-3l6 8V10c0-3 5-3 5 0v16-20c0-3 5-3 5 0v20-18c0-3 5-3 5 0v19-13c0-3 5-3 5 0v26c0 8-3 12-6 15v3z"
    fill="#ffe39a" stroke="#20324a" stroke-width="2.4" stroke-linejoin="round"/>
  <rect x="16" y="50" width="26" height="9" rx="2" fill="#2f8fe0" stroke="#20324a" stroke-width="2.4"/></svg>`;
const BOOT = (size) => `<svg viewBox="0 0 64 64" style="width:${size};height:${size};flex:none" aria-hidden="true">
  <path d="M14 8h16v22c6 3 14 5 20 7 5 2 7 6 7 10v4H8V44c0-6 6-8 6-14z" fill="#e2534b" stroke="#20324a" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M30 30l-4 4M36 32l-4 4M42 34l-4 4" stroke="#fff8e7" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M8 51h49v4H8z" fill="#20324a"/><circle cx="16" cy="58" r="2.6" fill="#20324a"/><circle cx="30" cy="58" r="2.6" fill="#20324a"/><circle cx="46" cy="58" r="2.6" fill="#20324a"/></svg>`;

export const monsterSoccer = {
  title: 'Monster Soccer',
  get drawsHands() { return !!this.mode?.drawsHands; },
  start(engine) {
    this.engine = engine;
    engine.ui.prompt(null); // clear the setup screen's "Hold still…"; this game writes its own messages
    this.time = 0;
    this.pick();
  },
  stop() { this.mode?.stop?.(); this.picker?.remove(); this.mode = null; },
  _far() { return settings.distance === 'far'; },

  // ---------- the picker ----------
  pick() {
    this.mode?.stop?.(); this.mode = null;
    this.engine.finish(null);
    this.picker?.remove();
    const el = document.createElement('div');
    el.className = 'ma-menu';
    el.style.cssText = 'position:fixed;left:0;right:0;top:50%;transform:translateY(-35%);gap:6vw';
    el.innerHTML = `
      <button class="ma-btn" data-hover data-mode="keeper" data-say="Goalkeeper" style="min-width:min(34vw,360px);min-height:min(40vh,320px);font-size:clamp(26px,3vw,40px)">
        ${GLOVE('clamp(110px,16vh,180px)')}<span>Goalkeeper</span></button>
      <button class="ma-btn" data-hover data-mode="striker" data-say="Striker" style="min-width:min(34vw,360px);min-height:min(40vh,320px);font-size:clamp(26px,3vw,40px)">
        ${BOOT('clamp(110px,16vh,180px)')}<span>Striker</span></button>`;
    for (const b of el.querySelectorAll('button')) b.addEventListener('click', () => this.play(b.dataset.mode));
    this.engine.ui.gameLayer.appendChild(el);
    this.picker = el;
    this.strikerBtn = el.querySelector('[data-mode="striker"]');
    this._syncPicker(true);
    this.message = 'Pick goalkeeper or striker!';
    say(this.message, { force: true });
  },
  // Striker greys out (but still answers a hover, to say why) at Close and Middle.
  _syncPicker(force) {
    const far = this._far();
    if (!force && far === this._pickerFar) return;
    this._pickerFar = far;
    this.strikerBtn.style.opacity = far ? '' : '0.45';
    this.strikerBtn.dataset.say = far ? 'Striker' : 'Step back to play Striker.';
  },
  play(name) {
    if (name === 'striker' && !this._far()) { say('Step back to play Striker.', { force: true }); return; }
    this.picker?.remove(); this.picker = null;
    this.mode = MODES[name];
    this.mode.start(this.engine, this);
  },
  // For a mode's results card: a button to play the other mode (Striker only at Far).
  switchButtons(from) {
    if (from === 'striker') return [{ label: 'Goalkeeper', say: 'Play goalkeeper', icon: GLOVE("56px"), onClick: () => this.play('keeper') }];
    if (!this._far()) return [];
    return [{ label: 'Striker', say: 'Play striker', icon: BOOT("56px"), onClick: () => this.play('striker') }];
  },

  onPause() { this.mode?.onPause?.(); },
  onResume() { if (this.mode) this.mode.onResume?.(); else say(this.message, { force: true }); },
  update(dt, input) {
    this.time += dt;
    if (!this.mode) { this._syncPicker(false); return; }
    // Moved closer during Striker: it can't see your feet any more, so back to the pictures.
    if (this.mode === striker && !this._far()) {
      this.pick();
      say('Step back to play Striker.', { force: true });
      return;
    }
    this.mode.update(dt, input);
  },
  render(c, input) {
    if (this.mode) { this.mode.render(c, input); return; }
    const { W, H } = input;
    c.save(); c.scale(W / 1000, H / 650);
    if (!this._bg || this._bg.width !== Math.round(W) || this._bg.height !== Math.round(H)) {
      this._bg = document.createElement('canvas');
      this._bg.width = Math.round(W); this._bg.height = Math.round(H);
      const g = this._bg.getContext('2d'); g.scale(W / 1000, H / 650);
      drawFrontStadium(g); drawFrontGoal(g); drawFrontPosts(g);
      g.fillStyle = 'rgba(8,16,28,.45)'; g.fillRect(0, 0, 1000, 650);
    }
    c.drawImage(this._bg, 0, 0, 1000, 650);
    text(c, 'MONSTER SOCCER', 500, 60, 40);
    text(c, this.message, 500, 110, 26, '#b9f1ed');
    c.restore();
  },
};
