// Builds the engine's DOM layer: start screen, prompts, countdown, pause menu, settings, debug.

import { settings, setSetting } from './settings.js';
import { say } from './voice.js';

const h = (tag, attrs = {}, html = '') => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.innerHTML = html;
  return el;
};

export function buildUI(root, { title, games = null }) {
  const ui = h('div', { class: 'ma-ui' });
  root.appendChild(ui);

  const start = h('div', { class: 'ma-start' }, `
    <div class="ma-card">
      <h1>${title}</h1>
      <p>Uses your webcam to see you move. Video stays on this computer; nothing is recorded or sent.</p>
      <button class="ma-btn ma-primary" id="ma-startBtn"><span class="ma-icon">▶</span><span>Start</span></button>
      <div class="ma-status"></div>
    </div>`);
  const prompt = h('div', { class: 'ma-prompt ma-hidden', role: 'status' });
  const count = h('div', { class: 'ma-count ma-hidden' });
  const pause = h('div', { class: 'ma-pause ma-hidden' }, `
    <div>
      <h2>Paused</h2>
      <div class="ma-pause-msg"></div>
      <div class="ma-menu">
        <button class="ma-btn ma-primary" data-hover data-say="Keep playing" id="ma-resume"><span class="ma-icon">▶</span><span>Keep playing</span></button>
        <button class="ma-btn" data-hover data-say="Check my spot" id="ma-recal"><span class="ma-icon">🧍</span><span>Check my spot</span></button>
        <button class="ma-btn${games ? '' : ' ma-hidden'}" data-hover data-say="Main menu" id="ma-home"><span class="ma-icon">🏠</span><span>Main menu</span></button>
      </div>
    </div>`);
  // Main menu: one big card per game, plus the little-kid switch and grown-ups settings.
  const menu = h('div', { class: 'ma-hub ma-hidden' }, `
    <div class="ma-hub-inner">
      <h1>${title}</h1>
      <div class="ma-hub-games">
        ${(games || []).map((g) => `
          <button class="ma-btn ma-game-card" data-hover data-say="${g.say || g.title}" data-game="${g.id}">
            <span class="ma-game-icon">${g.icon}</span><span>${g.title}</span>
          </button>`).join('')}
      </div>
      <div class="ma-hub-row">
        <button class="ma-btn ma-kid-toggle" data-hover data-kid><span class="ma-icon">🧸</span><span data-kid-label></span></button>
        <button class="ma-btn ma-small" data-settings><span class="ma-icon">⚙</span><span>Settings</span></button>
      </div>
    </div>`);
  const toast = h('div', { class: 'ma-toast ma-hidden' });
  const camdot = h('div', { class: 'ma-camdot off', title: 'Camera on' });
  const gear = h('button', { class: 'ma-gear', title: 'Grown-ups settings', 'aria-label': 'Settings' }, '⚙');
  const panel = h('div', { class: 'ma-settings ma-hidden' }, `
    <h3>Grown-ups settings</h3>
    <label>Distance from camera
      <select data-key="distance">
        <option value="auto">Auto (measured)</option>
        <option value="near">Near (laptop)</option>
        <option value="far">Far (TV)</option>
      </select></label>
    <label>Reach <span class="ma-hint" data-reach></span>
      <input type="range" min="0.7" max="1.4" step="0.05" data-key="reach"></label>
    <label class="ma-check"><input type="checkbox" data-key="kidMode"> Little-kid mode</label>
    <label class="ma-check"><input type="checkbox" data-key="voice"> Spoken prompts</label>
    <label>Camera picture
      <select data-key="feed">
        <option value="dim">Dimmed</option>
        <option value="full">Full brightness</option>
        <option value="off">Hidden</option>
      </select></label>
    <label>Tracking
      <select data-key="model">
        <option value="full">Accurate</option>
        <option value="lite">Fast (slower computers)</option>
      </select></label>
    <label>Camera <select data-camera></select></label>
    <label class="ma-check"><input type="checkbox" data-key="debug"> Debug view (D)</label>
    <button data-action="recal">Check my spot again</button>
    <button data-action="fullscreen">Full screen (F)</button>
    <div class="ma-hint">Pause: both hands above your head, or Esc.</div>`);
  const debug = h('div', { class: 'ma-debug ma-hidden' });

  // Games put their own buttons here; it sits under engine menus and is hidden unless playing.
  const gameLayer = h('div', { class: 'ma-game-layer ma-hidden' });
  ui.append(gameLayer, menu, prompt, count, pause, toast, camdot, gear, panel, debug, start);

  // Settings wiring
  for (const el of panel.querySelectorAll('[data-key]')) {
    const key = el.dataset.key;
    const sync = () => {
      if (el.type === 'checkbox') el.checked = !!settings[key];
      else el.value = String(settings[key]);
      if (key === 'reach') panel.querySelector('[data-reach]').textContent = `${Math.round(settings.reach * 100)}%`;
    };
    sync();
    el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
      const v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
      setSetting(key, v);
      sync();
    });
  }
  gear.addEventListener('click', () => panel.classList.toggle('ma-hidden'));
  menu.querySelector('[data-settings]').addEventListener('click', () => panel.classList.toggle('ma-hidden'));
  const kidBtn = menu.querySelector('[data-kid]');
  const syncKid = () => {
    kidBtn.querySelector('[data-kid-label]').textContent = settings.kidMode ? 'Little kids: on' : 'Little kids: off';
    kidBtn.dataset.say = settings.kidMode ? 'Little kids mode is on' : 'Little kids mode is off';
    kidBtn.classList.toggle('ma-on', !!settings.kidMode);
  };
  syncKid();
  kidBtn.addEventListener('click', () => {
    setSetting('kidMode', !settings.kidMode);
    say(settings.kidMode ? 'Little kids mode is on' : 'Little kids mode is off', { force: true });
  });

  let promptText = '';
  prompt.addEventListener('click', () => say(promptText, { force: true }));

  let toastTimer = 0;
  return {
    root: ui,
    gameLayer,
    start,
    startBtn: start.querySelector('#ma-startBtn'),
    status(msg, bad = false) {
      const s = start.querySelector('.ma-status');
      s.textContent = msg;
      s.classList.toggle('bad', bad);
    },
    prompt(text, { speak = true } = {}) {
      if (!text) { prompt.classList.add('ma-hidden'); promptText = ''; return; }
      if (text !== promptText) {
        promptText = text;
        prompt.textContent = text;
        if (speak) say(text);
      }
      prompt.classList.remove('ma-hidden');
    },
    count(n) {
      count.classList.toggle('ma-hidden', !n);
      if (n && count.textContent !== String(n)) {
        count.textContent = String(n);
        say(['', 'One', 'Two', 'Three'][n] || String(n), { force: true });
      }
    },
    pause,
    showPause(on, msg = '', menu = true) {
      pause.classList.toggle('ma-hidden', !on);
      pause.querySelector('.ma-pause-msg').textContent = msg;
      pause.querySelector('.ma-menu').classList.toggle('ma-hidden', !menu);
    },
    resumeBtn: pause.querySelector('#ma-resume'),
    homeBtn: pause.querySelector('#ma-home'),
    menu,
    showMenu(on) {
      menu.classList.toggle('ma-hidden', !on);
    },
    onPickGame(fn) {
      menu.querySelectorAll('[data-game]').forEach((b) => b.addEventListener('click', () => fn(b.dataset.game)));
    },
    // Keep every control in step when a setting changes from somewhere else.
    syncSettings() {
      syncKid();
      for (const el of panel.querySelectorAll('[data-key]')) {
        const v = settings[el.dataset.key];
        if (el.type === 'checkbox') el.checked = !!v;
        else el.value = String(v);
      }
    },
    recalBtn: pause.querySelector('#ma-recal'),
    panel,
    cameraSelect: panel.querySelector('[data-camera]'),
    onAction(name, fn) {
      panel.querySelector(`[data-action="${name}"]`).addEventListener('click', fn);
    },
    camera(on) {
      camdot.classList.toggle('off', !on);
    },
    toast(msg, ms = 4000) {
      toast.textContent = msg;
      toast.classList.remove('ma-hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.add('ma-hidden'), ms);
    },
    debug(text) {
      debug.classList.toggle('ma-hidden', text === null);
      if (text !== null) debug.textContent = text;
    },
  };
}
