import { newDuel, computerMove, playRound, otherElement, WIN_SCORE } from './rules.js';
import { DuelGestures } from './gestures.js';
import { HoverSelect } from '../../engine/hover.js';
import { say, hush } from '../../engine/voice.js';

const names = { ball: 'Shoot', reload: 'Reload', shield: 'Shield' };
const art = new Map();
function sprite(ctx, name, x, y, size, frame = null) {
  if (typeof Image === 'undefined') return false;
  let image = art.get(name);
  if (!image) {
    image = new Image();
    image.src = new URL(`./assets/${name}`, import.meta.url).href;
    art.set(name, image);
  }
  if (!image.complete || !image.naturalWidth) return false;
  if (frame === null) ctx.drawImage(image, x, y, size, size);
  else ctx.drawImage(image, frame * 384, 0, 384, 384, x, y, size, size);
  return true;
}
const buttonStyle = 'padding:12px 18px;border:1px solid #ffffff55;border-radius:14px;background:#253149;color:white;font:600 17px system-ui;cursor:pointer';
export const fireIce = {
  id: 'fire-ice', title: 'Fire & Ice', drawsHands: true, usesFingers: true,
  start(engine) {
    this.engine = engine;
    if (!engine.sim) {
      const preview = this.preview = document.createElement('div');
      preview.style.cssText = 'position:fixed;right:12px;bottom:12px;width:min(200px,20vw,24vh);aspect-ratio:4/3;border:2px solid #ffffff70;border-radius:12px;overflow:hidden;background:#101827;pointer-events:none;box-shadow:0 4px 20px #0007';
      const video = this.previewVideo = document.createElement('video');
      video.autoplay = true; video.muted = true; video.playsInline = true;
      video.setAttribute('aria-label', 'Your live camera preview');
      video.style.cssText = 'width:100%;height:100%;object-fit:contain;transform:scaleX(-1)';
      video.srcObject = engine.video.srcObject;
      preview.appendChild(video);
      const label = document.createElement('span');
      label.textContent = 'You · camera';
      label.style.cssText = 'position:absolute;left:6px;top:5px;background:#101827bb;border-radius:4px;padding:2px 5px;color:white;font:11px system-ui';
      preview.appendChild(label);
      engine.ui.gameLayer.appendChild(preview);
      video.play()?.catch(() => {});
    }
    this.duel = newDuel(); this.gestures = new DuelGestures();
    this.side = null; this.phase = 'pick'; this.anim = 0; this.last = null;
    const panel = this.panel = document.createElement('div');
    panel.className = 'fi-footer';
    panel.style.cssText = 'position:fixed;inset:auto 3vw 24px;display:flex;justify-content:center;gap:12px;flex-wrap:wrap;pointer-events:none;color:white;font:16px system-ui';
    panel.innerHTML = `<div style="width:100%;text-align:center" data-hint></div><button data-again data-hover class="ma-btn" style="${buttonStyle};pointer-events:auto" hidden>Play again</button>`;
    if (!engine.sim) panel.style.right = 'calc(min(200px,20vw,24vh) + 30px)';
    this.hint = panel.querySelector('[data-hint]');
    this.feedback = {}; this.pulse = 0; this.guideTime = 0;
    this._buildChoices(engine);
    panel.querySelector('[data-again]').onclick = () => { this.stop(); this.start(engine); };
    engine.ui.gameLayer.appendChild(panel);
    this._key = (e) => {
      if (!engine.sim || e.repeat || engine.state !== 'running') return;
      const move = { '1': 'ball', '2': 'reload', '3': 'shield' }[e.key];
      if (move && this.phase === 'ready' && (move !== 'ball' || this.duel.loaded[0])) this._resolveMove(move);
    };
    addEventListener('keydown', this._key);
  },
  _buildChoices(engine) {
    const style = this.gameStyle = document.createElement('style');
    style.textContent = `
      .fi-footer [hidden] {display:none!important}
      .fi-pick {position:fixed;inset:0;display:grid;place-items:center;background:#080d1edb;pointer-events:auto;z-index:3;color:white;font-family:system-ui}
      .fi-pick.ma-hidden {display:none}
      .fi-pick-card {width:min(620px,86vw);padding:28px;border-radius:28px;background:#18243b;border:1px solid #ffffff33;text-align:center;box-shadow:0 20px 80px #0008}
      .fi-pick-options {display:flex;gap:24px;justify-content:center;margin-top:24px}
      .fi-pick .ma-btn {width:44%;min-height:190px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;border-radius:24px;background:#253149;border:3px solid #ffffff33;font:700 26px system-ui;color:white;cursor:pointer}
      .fi-pick .ma-hover {border-color:#fff;box-shadow:0 0 35px #8bd9ff88;background:#3b4b65}
      .fi-pick img {width:min(130px,22vw);height:min(130px,22vw);pointer-events:none}
      .fi-actions {position:fixed;left:18%;right:calc(min(200px,20vw,24vh) + 30px);bottom:48px;height:clamp(78px,12vh,110px);display:flex;flex-direction:row;gap:14px;pointer-events:none;color:white;font-family:system-ui}
      .fi-action {color:white;font-family:system-ui;cursor:default;flex:1;min-height:0;border:2px solid #ffffff33;border-radius:20px;background:#101b30;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;transition:box-shadow .1s,background .1s,border-color .1s}
      .fi-action strong {font-size:clamp(16px,1.8vw,24px)}
      .fi-action small {font-size:clamp(10px,1vw,13px);text-align:center}
      .fi-action[data-active=true] {background:#245846;border-color:#a0ffd2;box-shadow:0 0 32px #73ffcaaa,inset 0 0 20px #73ffca44}
      .fi-read {height:5px;width:70%;background:#ffffff22;border-radius:4px;overflow:hidden}
      .fi-read span {display:block;height:100%;width:calc(var(--read,0)*100%);background:#a0ffd2}
    `;
    engine.ui.gameLayer.appendChild(style);
    const popup = this.popup = document.createElement('div');
    popup.className = 'fi-pick'; popup.dataset.modal = '';
    popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-modal', 'true'); popup.setAttribute('aria-label', 'Choose Fire or Ice');
    popup.innerHTML = `<div class="fi-pick-card"><h2 style="font-size:32px;margin:0 0 10px">Choose your power</h2><div>Hold your hand over a ball to choose,<br>or close your fist over it.</div><div class="fi-pick-options">${['fire', 'ice'].map((element) => `<button class="ma-btn" data-hover data-side="${element}" data-say="${element === 'fire' ? 'Fire' : 'Ice'}"><img alt="" src="${new URL(`./assets/${element}-ball.svg`, import.meta.url).href}"><span>${element === 'fire' ? 'Fire' : 'Ice'}</span></button>`).join('')}</div></div>`;
    popup.querySelectorAll('[data-side]').forEach((b) => { b.onclick = () => {
      if (this.phase !== 'pick') return;
      this.side = b.dataset.side; this.phase = 'ready'; popup.classList.add('ma-hidden');
      this._beginRound();
    }; });
    engine.ui.gameLayer.appendChild(popup);
    this.pickCursors = ['left', 'right'].map((side) => {
      const cursor = document.createElement('div');
      cursor.style.cssText = 'position:fixed;left:0;top:0;width:34px;height:34px;border:3px solid white;border-radius:50%;background:#56c8ff88;box-shadow:0 0 20px #83deff;pointer-events:none;transform:translate(-50%,-50%);display:none';
      cursor.dataset.side = side; popup.appendChild(cursor); return cursor;
    });
    this.pickHover = new HoverSelect(popup);
    this.pickGrips = {};
    engine._loadGrip?.();
    const icons = this.icons = document.createElement('div'); icons.className = 'fi-actions';
    icons.setAttribute('aria-label', 'Camera motion feedback');
    icons.innerHTML = ['ball', 'reload', 'shield'].map((action) => `<div class="fi-action" data-action="${action}"><strong>${names[action]}</strong><small>${action === 'ball' ? 'Arms right · swap higher arm 4 times' : action === 'reload' ? 'Circle either arm 3 times' : 'Stack forearms = · hold 3 seconds'}</small><small data-count></small><div class="fi-read" role="progressbar" aria-label="${names[action]} progress" aria-valuemin="0" aria-valuemax="100"><span></span></div></div>`).join('');
    if (engine.sim) icons.style.right = '18%';
    engine.ui.gameLayer.appendChild(icons);
    this._updateIcons();
  },
  _beginRound() {
    this.phase = 'ready'; this.feedback = {}; this.gestures.reset();
    this.opponentMove = computerMove(this.duel); // Commit before seeing the player's exercise.
    this._updateIcons();
  },
  _updateIcons() {
    this.icons?.querySelectorAll('[data-action]').forEach((el) => {
      const key = el.dataset.action, progress = this.feedback?.progress?.[key] || 0;
      el.dataset.active = String(this.pulse > 0 ? this.pulseAction === key : progress > 0);
      el.style.setProperty('--read', this.pulse > 0 && this.pulseAction === key ? 1 : progress);
      el.querySelector('[role=progressbar]').setAttribute('aria-valuenow', Math.round(progress * 100));
      const count = this.feedback?.counts?.[key] || 0;
      el.querySelector('[data-count]').textContent = key === 'ball' && !this.duel.loaded[0] ? 'Empty · reload first'
        : key === 'shield' ? `${count.toFixed(1)} / 3 seconds` : `${count} / ${key === 'reload' ? 3 : 4}`;
    });
  },
  _speak(text) { say(text, { force: true }); },
  _resolveMove(action) {
    if (this.phase !== 'ready' || (action === 'ball' && !this.duel.loaded[0])) return;
    const result = playRound(this.duel, action, this.opponentMove);
    this.last = { action, opponent: this.opponentMove, ...result };
    this.pulseAction = action; this.pulse = .8;
    this.phase = 'reveal'; this.anim = 0; this.gestures.reset();
    this.hint.textContent = ({ steam: 'The balls meet in a puff of steam!', blocked: 'Shield blocks the attack!', calm: 'Getting ready…', hit: result.by === 0 ? 'You score a point!' : 'Computer scores a point!' })[result.outcome];
    this._updateIcons();
  },
  update(dt, input) {
    this.pulse = Math.max(0, (this.pulse || 0) - dt);
    if (this.phase === 'pick') {
      this.hint.textContent = '';
      const points = Object.entries(input.hands || {}).filter(([, h]) => h.visible).map(([side, h]) => {
        const grip = this.engine.sim ? h.grip : this.engine.grip?.ready ? this.engine.grip.state(side) : h.grip;
        const grab = grip === 'fist' && this.pickGrips[side] === 'open';
        this.pickGrips[side] = grip;
        return { x: h.x, y: h.y, grab, fist: grip === 'fist' };
      });
      this.pickCursors?.forEach((cursor) => {
        const hand = input.hands?.[cursor.dataset.side];
        cursor.style.display = hand?.visible ? 'block' : 'none';
        if (hand?.visible) { cursor.style.left = `${hand.x}px`; cursor.style.top = `${hand.y}px`; }
      });
      this.pickHover?.update(points, dt);
      return;
    }
    if (this.phase === 'done') return;
    if (this.phase === 'reveal') {
      this.anim += dt;
      if (this.anim >= 2) {
        if (this.duel.winner !== null) {
          this.phase = 'done'; this.hint.textContent = this.duel.winner === 0 ? 'You win! Well played.' : 'Computer wins. Try another duel!';
          this.panel.querySelector('[data-again]').hidden = false;
        } else this._beginRound();
      }
      this._updateIcons(); return;
    }
    if (input.state !== 'running') return;
    this.guideTime = (this.guideTime || 0) + dt;
    this.feedback = this.gestures.sample(input.player, dt, { loaded: this.duel.loaded[0] });
    this.hint.textContent = !input.player?.present ? 'Step into view — seated or standing is fine.'
      : this.feedback.hint || 'Copy any guide: swap arms 4 times, circle 3 times, or hold shield for 3 seconds.';
    if (this.feedback.action) this._resolveMove(this.feedback.action);
    this._updateIcons();
  },
  onPause() { hush(); this.gestures.reset(); this.feedback = {}; this.pulse = 0; this._updateIcons(); this.pickHover?.reset(); this.pickGrips = {}; },
  onResume() { this.gestures.reset(); },
  stop() {
    hush();
    removeEventListener('keydown', this._key);
    this.panel?.remove();
    this.popup?.remove(); this.icons?.remove(); this.gameStyle?.remove();
    this.pickHover?.reset();
    if (this.previewVideo) { this.previewVideo.pause(); this.previewVideo.srcObject = null; }
    this.preview?.remove();
    this.preview = this.previewVideo = null;
  },
  _impactTime(side) {
    if (this.phase !== 'reveal' || this.last?.outcome !== 'hit' || this.last.by === side || this.anim < .8) return null;
    return this.anim - .8;
  },
  _drawImpact(ctx, x, y, H, time) {
    const fade = Math.max(0, 1 - time / 1.15);
    if (!fade) return;
    ctx.save(); ctx.translate(x, y);
    ctx.globalAlpha = fade;
    ctx.strokeStyle = '#ffe594'; ctx.lineWidth = H * .005 * fade;
    ctx.beginPath(); ctx.arc(0, 0, H * (.04 + time * .14), 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6, radius = H * (.025 + time * (.1 + i % 3 * .02));
      const px = Math.cos(angle) * radius, py = Math.sin(angle) * radius + H * time * time * .025;
      ctx.fillStyle = i % 2 ? '#fff5cd' : '#ffbc62';
      ctx.save(); ctx.translate(px, py); ctx.rotate(angle + time * 2);
      ctx.fillRect(-H * .006 * fade, -H * .012 * fade, H * .012 * fade, H * .024 * fade);
      ctx.restore();
    }
    ctx.restore();
  },
  _drawMotionGuide(ctx, W, H, action, x, y = H * .70) {
    const unit = Math.min(H * .065, W * .045);
    const time = this.guideTime || 0;
    const t = time % 1;
    ctx.save(); ctx.translate(x, y); ctx.scale(unit, unit);
    ctx.fillStyle = '#101b30ee'; ctx.beginPath(); ctx.roundRect(-2.4,-1.2,4.8,2.3,.25); ctx.fill();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = .085; ctx.strokeStyle = '#fff2bd';
    ctx.beginPath(); ctx.arc(0,-.65,.2,0,Math.PI*2); ctx.stroke();
    const line = (points) => {ctx.beginPath();points.forEach(([px,py],i)=>i?ctx.lineTo(px,py):ctx.moveTo(px,py));ctx.stroke();};
    line([[0,-.4],[0,.45],[-.25,.8]]); line([[0,.45],[.25,.8]]);
    if (action === 'reload') {
      const a = t * Math.PI * 2;
      line([[-.3,-.25],[-.5,.15],[-.45,.4]]);
      line([[.25,-.3],[.25+Math.cos(a)*.75,-.3+Math.sin(a)*.75]]);
      ctx.strokeStyle='#82dfff';ctx.lineWidth=.03;ctx.beginPath();ctx.arc(.25,-.3,.75,0,Math.PI*2);ctx.stroke();
    } else if (action === 'shield') {
      const lower = 0;
      const upperY = -.22 + lower * .45, lowerY = .18 + lower * .45;
      line([[-.22,-.3],[-.45,upperY],[.45,upperY]]);
      line([[.22,-.3],[.45,lowerY],[-.45,lowerY]]);
      ctx.strokeStyle='#82dfff';ctx.lineWidth=.045;
      line([[-.38,upperY],[.38,upperY]]);
      line([[.38,lowerY],[-.38,lowerY]]);
    } else {
      // Both arms stay rightward while alternating which wrist is higher.
      const swap = Math.sin(time * Math.PI * 1.5) * .35;
      line([[-.22,-.3],[.6,-.2-swap*.5],[1.35,-.2-swap]]);
      line([[.22,-.3],[.75,-.2+swap*.5],[1.45,-.2+swap]]);
    }
    ctx.restore();
  },
  render(ctx, { W, H }) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#47232b'); bg.addColorStop(.5, '#161c30'); bg.addColorStop(1, '#163c59');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const text = (s, x, y, size = 22, color = '#fff') => { ctx.fillStyle = color; ctx.font = `600 ${size}px system-ui`; ctx.textAlign = 'center'; ctx.fillText(s, x, y); };
    text('FIRE & ICE', W / 2, H * .1, Math.min(42, W * .06));
    text(`First to ${WIN_SCORE} · Copy a guide to make your move`, W / 2, H * .16, Math.min(20, W * .03), '#bac9db');
    for (let i = 0; i < 2; i++) {
      const x = W * (i ? .79 : .26), y = H * .37;
      const element = i ? otherElement(this.side || 'fire') : this.side || 'fire';
      const color = element === 'fire' ? '#ff9264' : '#80d9ff';
      const portraitSize = H * .32;
      const impact = this._impactTime(i);
      const kick = impact === null ? 0 : Math.sin(Math.min(1, impact / .45) * Math.PI) * Math.exp(-impact * 2);
      ctx.save(); ctx.translate(x + (i ? 1 : -1) * kick * H * .045, y - kick * H * .018);
      ctx.rotate((i ? 1 : -1) * kick * .2);
      if (impact !== null) {
        ctx.filter = `brightness(${1 + 1.8 * Math.max(0, 1 - impact / .22)})`;
        ctx.shadowColor = '#ffe8a3'; ctx.shadowBlur = H * .035 * Math.max(0, 1 - impact);
      }
      if (i === 1) ctx.scale(-1, 1);
      const drawn = sprite(ctx, 'characters.png', -portraitSize / 2, -portraitSize / 2, portraitSize, element === 'fire' ? 0 : 1);
      ctx.restore();
      if (impact !== null) this._drawImpact(ctx, x, y, H, impact);
      if (!drawn) {
        text('Loading character…', x, y, 18, color);
      }
      text(i ? 'Computer' : 'You', x, H * .23, 24, color);
      text(`${this.duel.score[i]} / ${WIN_SCORE}`, x, H * .56, 30, color);
      text(this.duel.loaded[i] ? 'Loaded' : 'Needs reload', x, H * .61, 18, '#c4d0df');
      if (this.last && ['reveal', 'done'].includes(this.phase)) text(names[i ? this.last.opponent : this.last.action], x, H * .52, 22);
      if (this.phase === 'reveal') {
        const action = i ? this.last.opponent : this.last.action;
        if (action === 'shield' && !sprite(ctx, `${element}-shield.svg`, x - H * .09, y - H * .02, H * .18)) { ctx.strokeStyle = color; ctx.lineWidth = 7; ctx.beginPath(); ctx.ellipse(x, y, H * .135, H * .16, 0, 0, 7); ctx.stroke(); }
        if (action === 'reload') sprite(ctx, 'reload.svg', x - H * .045, y + H * .07, H * .09);
        if (action === 'ball' && (this.last.outcome !== 'hit' || this.anim < .8)) {
          const t = Math.min(1, this.anim / .8), target = this.last.outcome === 'steam' ? W * .5 : W * (i ? .26 : .79);
          if (!sprite(ctx, `${element}-ball.svg`, x + (target - x) * t - H * .045, y - H * .045, H * .09)) {
            ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x + (target - x) * t, y, H * .035, 0, 7); ctx.fill();
          }
        }
      }
    }
    if (this.phase === 'reveal' && this.last?.outcome === 'hit' && this.anim >= .8) {
      const success = this.last.by === 0;
      text(success ? 'YOU HIT!  +1' : 'Opponent hit!  +1', W * .52, H * .34, Math.min(36, W * .045), success ? '#ffe594' : '#ffb7a2');
    }
    if (this.last?.outcome === 'steam' && this.phase === 'reveal' && this.anim > .65) text('STEAM!', W * .5, H * .37, 30, '#e4edf1');
    if (this.phase !== 'pick') {
      for (const [index, action] of ['ball', 'reload', 'shield'].entries()) {
        const rect = this.icons?.querySelector(`[data-action=${action}]`)?.getBoundingClientRect();
        this._drawMotionGuide(ctx, W, H, action, rect ? rect.left + rect.width / 2 : W * (.28 + index * .20),
          rect ? rect.top - Math.min(H * .065, W * .045) * 1.2 : H * .70);
      }
    }
  },
};
