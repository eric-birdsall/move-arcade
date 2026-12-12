// Builds the engine's DOM layer: start screen, prompts, countdown, pause menu, settings, debug.

import { settings, setSetting, onSettingChange } from './settings.js';
import { say } from './voice.js';
import { buildSettingsScreen } from './settings-screen.js';
import { buildChangelogScreen, formatTime } from './changelog-screen.js';
import { GROWN_UP_CODE, activeIds, menuGames, releasedGames, saveReleasedGames, sessionShowAll, setSessionShowAll, devShowAll } from './released.js';

// Small gear drawn as SVG (no emoji).
const GEAR_SVG = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${(() => {
  let d = '';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, w = 0.32;
    const p = (r, t) => `${(12 + Math.cos(t) * r).toFixed(2)} ${(12 + Math.sin(t) * r).toFixed(2)}`;
    d += `${i ? 'L' : 'M'}${p(8, a - w)} L${p(10.5, a - w * 0.6)} L${p(10.5, a + w * 0.6)} L${p(8, a + w)} `;
  }
  return `${d}Z M12 8.6 A3.4 3.4 0 1 0 12.01 8.6 Z`;
})()}"/></svg>`;

const h = (tag, attrs = {}, html = '') => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.innerHTML = html;
  return el;
};

export function buildUI(root, { title, games = null, changelog = null }) {
  const ui = h('div', { class: 'ma-ui' });
  root.appendChild(ui);

  const start = h('div', { class: 'ma-start' }, `
    <div class="ma-card">
      <h1>${title}</h1>
      <p>Uses your webcam to see you move. Video stays on this computer and is never sent anywhere.</p>
      <button class="ma-btn ma-primary" id="ma-startBtn"><span>Start</span></button>
      <button class="ma-sim-btn" id="ma-simBtn" title="Simulator: play with the mouse and keyboard, no camera" aria-label="Start the simulator">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 3h6M10 3v6.2L4.6 18.4A1.7 1.7 0 0 0 6.1 21h11.8a1.7 1.7 0 0 0 1.5-2.6L14 9.2V3"/>
          <path d="M7.2 15h9.6" opacity=".7"/></svg>
      </button>
      <div class="ma-status"></div>
      ${changelog?.length ? `<div class="ma-start-updated">Last updated ${formatTime(changelog[0].time)}</div>` : ''}
    </div>`);
  const prompt = h('div', { class: 'ma-prompt ma-hidden', role: 'status' });
  const count = h('div', { class: 'ma-count ma-hidden' });
  // Too close / too far card: a top-down map of the camera's view (camera at the top, its view
  // widening toward the player). Orange near the camera is too close, white is the good spot.
  // The dot is you; the arrow shows which way to go. Tap it to hear the line again.
  const DIST_WARN = {
    forward: { label: 'Move forward', say: 'Come a little closer!' },
    back: { label: 'Move back', say: 'Step back a little!' },
    left: { label: 'Move left' },
    right: { label: 'Move right' },
  };
  const distWarn = h('div', { class: 'ma-distwarn ma-hidden', role: 'status' }, `
    <svg class="ma-distwarn-map" viewBox="0 0 200 200" aria-hidden="true">
      <path d="M58 8h84l-12 14H70z" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="4" stroke-linejoin="round"/>
      <path d="M100 34L136 92H64z" fill="#f2753a"/>
      <path d="M64 92h72l46 74H18z" fill="#fff6ee"/>
      <g class="ma-distwarn-you">
        <path class="ma-distwarn-arrow" d="M0 -20v-24m-12 12l12-14 12 14" fill="none" stroke="#111" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
        <circle r="13" fill="#fff" stroke="#111" stroke-width="3"/>
      </g>
    </svg>
    <div class="ma-distwarn-label"></div>`);
  let distWarnKind = null;
  let distWarnSpeak = false;
  distWarn.addEventListener('click', () => distWarnSpeak && distWarnKind && say(DIST_WARN[distWarnKind].say, { force: true }));
  // Big icons above the pause-menu labels, so non-readers can tell the buttons apart.
  const icon = (body) => `<svg class="ma-icon" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  const ICONS = {
    play: icon('<path fill="currentColor" d="M8 4.5v15a1 1 0 0 0 1.5.86l12-7.5a1 1 0 0 0 0-1.72l-12-7.5A1 1 0 0 0 8 4.5z"/>'),
    target: icon('<g fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="5.5"/></g><circle cx="12" cy="12" r="2" fill="currentColor"/>'),
    gear: GEAR_SVG.replace('width="22" height="22"', 'class="ma-icon"'),
    home: icon('<path fill="currentColor" d="M11.3 2.7a1 1 0 0 1 1.4 0l9 8.5a1 1 0 0 1-.7 1.8H19v7.5a1.5 1.5 0 0 1-1.5 1.5H14.5v-6h-5v6H6.5A1.5 1.5 0 0 1 5 20.5V13H3a1 1 0 0 1-.7-1.8z"/>'),
  };
  const pause = h('div', { class: 'ma-pause ma-hidden' }, `
    <div>
      <h2>Paused</h2>
      <div class="ma-pause-msg"></div>
      <div class="ma-menu">
        <button class="ma-btn ma-primary" data-hover data-say="Keep playing" id="ma-resume">${ICONS.play}<span>Keep playing</span></button>
        <button class="ma-btn" data-hover data-say="Check my spot" id="ma-recal">${ICONS.target}<span>Check my spot</span></button>
        <button class="ma-btn" data-hover data-say="Settings" data-settings>${ICONS.gear}<span>Settings</span></button>
        <button class="ma-btn${games ? '' : ' ma-hidden'}" data-hover data-say="Main menu" id="ma-home">${ICONS.home}<span>Main menu</span></button>
      </div>
    </div>`);
  // Main menu: game tiles in pages of 4 × 2, with big arrow buttons to flip pages (they wrap around).
  // Only the games released to the kids are shown (engine/released.js); four or fewer get bigger tiles.
  const PER_PAGE = 8;
  let pages = [];
  const arrow = (dir) => `<svg class="ma-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="${dir < 0 ? 'M15 4l-8 8 8 8' : 'M9 4l8 8-8 8'}"/></svg>`;
  const menu = h('div', { class: 'ma-hub ma-hidden' }, `
    <div class="ma-hub-title">${title}</div>
    <div class="ma-hub-tiles"></div>
    <div class="ma-hub-corner ma-hub-left">
      <button class="ma-btn" data-hover data-say="Settings" data-settings><span>Settings</span></button>
      <button class="ma-btn" data-hover data-say="Change view. Pick close or far." data-change-view><span>Change View</span></button>
    </div>
    ${changelog?.length ? `<div class="ma-hub-corner ma-hub-right"><button class="ma-btn ma-updated-btn" data-hover data-say="What's new" data-whatsnew>
      <span class="ma-bs-text"><span class="ma-bs-label">Last Updated</span><span class="ma-updated-time">${formatTime(changelog[0].time)}</span></span>
    </button></div>` : ''}`);
  // Setup screen: pick how far from the screen you'll stand. Each changes the outline you fit into.
  const FIGURE = '<circle cx="20" cy="7" r="4.2"/><rect x="13.5" y="12" width="13" height="13" rx="4"/>'
    + '<rect x="14.5" y="23" width="4.5" height="14" rx="2.2"/><rect x="21" y="23" width="4.5" height="14" rx="2.2"/>';
  const DISTANCES = [
    { id: 'near', name: 'Close', hint: 'Laptop', say: 'Close. Show your head and shoulders.', zoom: 2.7 },
    { id: 'far', name: 'Far', hint: 'Whole body', say: 'Far. Show your whole body.', zoom: 1 },
  ];
  const distPick = h('div', { class: 'ma-dist-pick ma-hidden' }, DISTANCES.map((d) => `
    <button class="ma-btn ma-dist-btn" data-hover data-say="${d.say}" data-distance="${d.id}">
      <svg class="ma-dist-icon" viewBox="0 0 40 40" aria-hidden="true"><g fill="currentColor" transform="translate(20 3) scale(${d.zoom}) translate(-20 -3)">${FIGURE}</g></svg>
      <span class="ma-bs-text"><span class="ma-bs-value">${d.name}</span><span class="ma-bs-label">${d.hint}</span></span>
    </button>`).join(''));
  // Below them, Kids or Grown-ups: switches Little-kid mode (the outline's size, and gentler games)
  // without opening the settings. Shows a small and a big figure, the current one bright.
  const KID_SAY = { true: 'Kids. Pick to switch to grown-ups.', false: 'Grown-ups. Pick to switch to kids.' };
  const kidBtn = h('button', { class: 'ma-btn ma-dist-btn ma-kid-btn', 'data-hover': '', 'data-kid-toggle': '' }, `
    <svg class="ma-dist-icon ma-kid-icon" viewBox="0 0 40 40" aria-hidden="true">
      <g class="ma-kid-small" fill="currentColor" transform="translate(-4 15) scale(0.62)">${FIGURE}</g>
      <g class="ma-kid-big" fill="currentColor" transform="translate(10 1)">${FIGURE}</g>
    </svg>
    <span class="ma-bs-text"><span class="ma-bs-value"></span><span class="ma-bs-label">Tap to switch</span></span>`);
  distPick.append(kidBtn);
  const syncKidBtn = () => {
    const kid = !!settings.kidMode;
    kidBtn.dataset.kid = String(kid);
    kidBtn.dataset.say = KID_SAY[kid];
    kidBtn.querySelector('.ma-bs-value').textContent = kid ? 'Kids' : 'Grown-ups';
  };
  kidBtn.addEventListener('click', () => {
    setSetting('kidMode', !settings.kidMode);
    say(settings.kidMode ? 'Kids.' : 'Grown-ups.', { force: true });
  });
  onSettingChange((key) => { if (key === 'kidMode') syncKidBtn(); });
  const syncDistancePick = () => {
    distPick.querySelectorAll('[data-distance]').forEach((b) => b.classList.toggle('ma-on', b.dataset.distance === settings.distance));
    syncKidBtn();
  };
  syncDistancePick();
  const toast = h('div', { class: 'ma-toast ma-hidden' });
  const camdot = h('div', { class: 'ma-camdot off', title: 'Camera on' });
  const gear = h('button', { class: 'ma-gear', title: 'Grown-ups settings', 'aria-label': 'Settings' }, GEAR_SVG);
  const panel = h('div', { class: 'ma-settings ma-hidden' }, `
    <h3>Grown-ups settings</h3>
    <label>Distance from camera
      <select data-key="distance">
        <option value="near">Close (laptop)</option>
        <option value="far">Far (TV, whole body)</option>
      </select></label>
    <label>Reach <span class="ma-hint" data-reach></span>
      <input type="range" min="0.7" max="1.4" step="0.05" data-key="reach"></label>
    <label class="ma-check"><input type="checkbox" data-key="kidMode"> Little-kid mode</label>
    <label class="ma-check"><input type="checkbox" data-key="voice"> Spoken prompts</label>
    <label class="ma-check"><input type="checkbox" data-key="announceButtons"> Announce buttons</label>
    <label>Voice
      <select data-key="voiceName">
        <option value="f">Female</option>
        <option value="m">Male</option>
      </select></label>
    <label class="ma-check"><input type="checkbox" data-key="music"> Menu music</label>
    <label class="ma-check"><input type="checkbox" data-key="fistSelect"> Fist moves</label>
    <label class="ma-check"><input type="checkbox" data-key="photos"> Race photos</label>
    <label>Camera picture
      <select data-key="feed">
        <option value="silhouette">Silhouette</option>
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
    <label class="ma-check"><input type="checkbox" data-key="debug"> Debug view</label>
    <button data-action="recal">Check my spot again</button>
    <button data-action="fullscreen">Full screen (F)</button>
    ${games ? `<div class="ma-games-section">
      <h3>Games</h3>
      <div data-games-locked>
        <label>Grown-up code
          <input type="password" inputmode="numeric" maxlength="4" autocomplete="off" data-games-code></label>
        <div class="ma-hint">Enter the code to choose which games show on the main menu.</div>
      </div>
      <div class="ma-games-open ma-hidden" data-games-open>
        ${devShowAll() ? '<div class="ma-hint">Every game shows here anyway (this computer, or ?all). Add ?kids to the address to see the kids\' menu.</div>' : ''}
        <label class="ma-check"><input type="checkbox" data-show-all> Show all games for now</label>
        <div class="ma-hint">Ticked games show on the main menu, on this device. Show all lasts until this tab closes.</div>
        ${games.filter((g) => !g.inactive && !g.dev).map((g) => `<label class="ma-check"><input type="checkbox" data-release="${g.id}"> ${g.title}</label>`).join('')}
        ${games.some((g) => g.inactive) ? `<div class="ma-hint">Inactive (too like another game; can't be released):</div>
        ${games.filter((g) => g.inactive).map((g) => `<label class="ma-check ma-inactive"><input type="checkbox" disabled> ${g.title} <span class="ma-tag">Inactive</span></label>`).join('')}` : ''}
      </div>
    </div>` : ''}
    <div class="ma-hint">Pause: cross your arms in an X, or Esc. Pick a button: point at it and close your hand into a fist. With fist moves off, hold an open hand on it instead. Air Paint: make a fist to paint.</div>`);
  const debug = h('div', { class: 'ma-debug ma-hidden' });

  // Games put their own buttons here; it sits under engine menus and is hidden unless playing.
  const gameLayer = h('div', { class: 'ma-game-layer ma-hidden' });
  const big = buildSettingsScreen({ cameraSelect: panel.querySelector('[data-camera]') });
  const news = buildChangelogScreen(changelog || []);
  ui.append(gameLayer, menu, distPick, prompt, distWarn, count, pause, big.el, news.el, toast, camdot, gear, panel, debug, start);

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
  gear.addEventListener('click', () => {
    panel.classList.toggle('ma-hidden');
    if (games && panel.classList.contains('ma-hidden')) lockGames();
  });
  // Menu and pause screens open the big hand-friendly settings screen.
  ui.querySelectorAll('[data-settings]').forEach((b) => b.addEventListener('click', () => big.open()));
  ui.querySelectorAll('[data-whatsnew]').forEach((b) => b.addEventListener('click', () => news.open()));

  // Menu tiles, rebuilt whenever a grown-up changes which games are released.
  const tiles = menu.querySelector('.ma-hub-tiles');
  let page = 0;
  let pickGame = null;
  let changeView = null;
  function renderMenu() {
    // Close (laptop) shows only the games that play with the head, shoulders, arms and hands.
    const all = games ? menuGames(games) : [];
    const shown = settings.distance === 'near' ? all.filter((g) => g.close) : all;
    pages = [];
    for (let i = 0; i < shown.length; i += PER_PAGE) pages.push(shown.slice(i, i + PER_PAGE));
    page = 0;
    const few = shown.length <= 4;
    tiles.innerHTML = `
      ${!shown.length && all.length ? `<div class="ma-hub-games ma-hub-few" style="--n:1">
        <button class="ma-btn ma-game-card ma-hub-none" data-hover data-say="These games need your whole body. Pick far." data-menu-far><span>These games need your whole body. Pick Far!</span></button>
      </div>` : ''}
      ${pages.map((pg, i) => `<div class="ma-hub-games${few ? ' ma-hub-few' : ''}${i ? ' ma-hidden' : ''}" data-page="${i}" style="--n:${pg.length}">
        ${pg.map((g) => `<button class="ma-btn ma-game-card" data-hover data-say="${g.say || g.title}" data-game="${g.id}">
          ${g.thumb ? `<img class="ma-game-thumb" src="${g.thumb}" alt="" loading="lazy">` : ''}<span>${g.title}</span>
        </button>`).join('')}
      </div>`).join('')}
      ${pages.length > 1 ? `
      <button class="ma-btn ma-page-btn ma-page-prev" data-hover data-say="Back" data-page-step="-1" aria-label="Previous page">${arrow(-1)}</button>
      <button class="ma-btn ma-page-btn ma-page-next" data-hover data-say="More games" data-page-step="1" aria-label="Next page">${arrow(1)}</button>
      <div class="ma-page-dots">${pages.map((_, i) => `<span${i ? '' : ' class="ma-on"'}></span>`).join('')}</div>` : ''}`;
  }
  renderMenu();
  tiles.addEventListener('click', (e) => {
    const step = e.target.closest('[data-page-step]');
    if (step) return showPage(page + Number(step.dataset.pageStep));
    const card = e.target.closest('[data-game]');
    if (card) pickGame?.(card.dataset.game);
    if (e.target.closest('[data-menu-far]')) changeView?.();
  });

  // Gear panel, Games section: behind the grown-up code each time the panel opens.
  const lockBox = panel.querySelector('[data-games-locked]');
  const openBox = panel.querySelector('[data-games-open]');
  const codeInput = panel.querySelector('[data-games-code]');
  const lockGames = () => {
    codeInput.value = '';
    lockBox.classList.remove('ma-hidden');
    openBox.classList.add('ma-hidden');
  };
  const syncGameBoxes = () => {
    const released = releasedGames(activeIds(games));
    openBox.querySelectorAll('[data-release]').forEach((b) => { b.checked = released.includes(b.dataset.release); });
    openBox.querySelector('[data-show-all]').checked = sessionShowAll();
  };
  if (games) {
    codeInput.addEventListener('input', () => {
      if (codeInput.value !== GROWN_UP_CODE) return;
      lockBox.classList.add('ma-hidden');
      openBox.classList.remove('ma-hidden');
      syncGameBoxes();
    });
    openBox.querySelector('[data-show-all]').addEventListener('change', (e) => {
      setSessionShowAll(e.target.checked);
      renderMenu();
    });
    openBox.querySelectorAll('[data-release]').forEach((b) => b.addEventListener('change', () => {
      const ids = [...openBox.querySelectorAll('[data-release]:checked')].map((x) => x.dataset.release);
      if (!ids.length) { b.checked = true; return; } // keep at least one game on the menu
      saveReleasedGames(ids);
      renderMenu();
    }));
  }

  // Menu pages: arrow buttons (hands, clicks) and the ← / → keys while the menu is up.
  const showPage = (n) => {
    if (pages.length < 2) return;
    page = (n + pages.length) % pages.length;
    menu.querySelectorAll('[data-page]').forEach((el) => el.classList.toggle('ma-hidden', Number(el.dataset.page) !== page));
    menu.querySelectorAll('.ma-page-dots span').forEach((d, i) => d.classList.toggle('ma-on', i === page));
  };
  addEventListener('keydown', (e) => {
    if (menu.classList.contains('ma-hidden') || e.target.closest?.('input, select, textarea')) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') showPage(page + 1);
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') showPage(page - 1);
  });

  // Shared ending card (see finish() below).
  const REPLAY = icon('<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4M4 3.5v4.5h4.5"/>');
  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"/></svg>';
  let finishEl = null;
  let howToEl = null;

  let promptText = '';
  let promptSpeak = true;
  prompt.addEventListener('click', () => promptSpeak && say(promptText, { force: true }));

  let toastTimer = 0;
  return {
    root: ui,
    gameLayer,
    start,
    startBtn: start.querySelector('#ma-startBtn'),
    simBtn: start.querySelector('#ma-simBtn'),
    status(msg, bad = false) {
      const s = start.querySelector('.ma-status');
      s.textContent = msg;
      s.classList.toggle('bad', bad);
    },
    prompt(text, { speak = true } = {}) {
      promptSpeak = speak;
      if (!text) { prompt.classList.add('ma-hidden'); promptText = ''; return; }
      if (text !== promptText) {
        promptText = text;
        prompt.textContent = text;
        if (speak) say(text);
      }
      prompt.classList.remove('ma-hidden');
    },
    // kind: 'forward' | 'back' | 'left' | 'right' | null. side: 'left' (in play) or 'right' (setup, clear of the distance buttons).
    distWarn(kind, { side = 'left', speak = false } = {}) {
      distWarnSpeak = speak;
      if (kind === distWarnKind && distWarn.dataset.side === side) return;
      distWarnKind = kind;
      distWarn.classList.toggle('ma-hidden', !kind);
      if (!kind) return;
      distWarn.dataset.kind = kind;
      distWarn.dataset.side = side;
      distWarn.querySelector('.ma-distwarn-label').textContent = DIST_WARN[kind].label;
      if (speak) say(DIST_WARN[kind].say);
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
    showDistancePick(on) {
      distPick.classList.toggle('ma-hidden', !on);
      if (on) syncDistancePick();
    },
    syncDistancePick,
    onPickDistance(fn) {
      distPick.querySelectorAll('[data-distance]').forEach((b) => b.addEventListener('click', () => fn(b.dataset.distance)));
    },
    // The same ending for every game: a cheer, optional stars, the game's own picture or list (body),
    // then Play again and Main menu in the same place, with icons for non-readers. Spoken when shown.
    // opts: { title, line, say, stars, body: Element, again: { label, say, onClick }, extra: [{ label, say, onClick }],
    //         onMenu, compact (a low bar instead of a dimmed full-screen card), buttons: false (a step before the
    //         buttons, e.g. picking a picture; call finish again to show them) }.  finish(null) hides it.
    finish(opts) {
      finishEl?.remove();
      finishEl = null;
      if (!opts) return null;
      const { title = 'Well done!', line = '', stars = 0, body = null, again = {}, extra = [], onMenu = null, compact = false, buttons = true } = opts;
      const el = h('div', { class: `ma-finish${compact ? ' ma-finish-compact' : ''}` }, `
        <div class="ma-finish-card">
          ${title ? `<h2 class="ma-finish-title"></h2>` : ''}
          ${stars ? `<div class="ma-finish-stars">${stars > 10 ? `${STAR}<b>× ${stars}</b>`
            : Array.from({ length: stars }, (_, i) => `<i style="animation-delay:${0.25 + i * 0.12}s">${STAR}</i>`).join('')}</div>` : ''}
          ${line ? '<p class="ma-finish-line"></p>' : ''}
          <div class="ma-finish-body"></div>
          <div class="ma-menu ma-finish-btns"></div>
        </div>`);
      if (title) el.querySelector('.ma-finish-title').textContent = title;
      if (line) el.querySelector('.ma-finish-line').textContent = line;
      const bodyBox = el.querySelector('.ma-finish-body');
      if (body) bodyBox.appendChild(body); else bodyBox.remove();
      const btns = el.querySelector('.ma-finish-btns');
      const add = (label, sayText, iconSvg, fn, primary) => {
        const b = h('button', { class: `ma-btn${primary ? ' ma-primary' : ''}`, 'data-hover': '', 'data-say': sayText || label },
          `${iconSvg || ''}<span></span>`);
        b.querySelector('span').textContent = label;
        b.addEventListener('click', fn);
        btns.appendChild(b);
      };
      if (buttons) {
        add(again.label || 'Play again', again.say, REPLAY, () => again.onClick?.(), true);
        for (const x of extra) add(x.label, x.say, x.icon, x.onClick, false);
        if (onMenu) add('Main menu', 'Main menu', ICONS.home, onMenu, false);
      } else btns.remove();
      gameLayer.appendChild(el);
      finishEl = el;
      const spoken = opts.say ?? [title, line].filter(Boolean).join(' ');
      if (spoken) say(spoken, { force: true });
      return el;
    },
    get finishOpen() { return !!finishEl?.isConnected; },
    // "How to play" card, shown when a game is picked from the menu (not on Play again): the game's
    // picture, name and instructions, read aloud. Tap the card to hear it again; the big Play button
    // (hover, fist or tap) starts the game. opts: { title, thumb, text, onPlay, onMenu }.  howTo(null) hides it.
    howTo(opts) {
      howToEl?.remove();
      howToEl = null;
      if (!opts) return null;
      const el = h('div', { class: 'ma-finish ma-howto', 'data-modal': '' }, `
        <div class="ma-finish-card">
          <div class="ma-howto-tap" role="button" title="Tap to hear it again">
            ${opts.thumb ? '<img class="ma-howto-pic" alt="">' : ''}
            <h2 class="ma-finish-title"></h2>
            <p class="ma-howto-text"></p>
          </div>
          <div class="ma-menu ma-finish-btns"></div>
        </div>`);
      if (opts.thumb) el.querySelector('img').src = opts.thumb;
      el.querySelector('.ma-finish-title').textContent = opts.title;
      el.querySelector('.ma-howto-text').textContent = opts.text;
      const read = () => say(opts.text, { force: true });
      el.querySelector('.ma-howto-tap').addEventListener('click', read);
      const btns = el.querySelector('.ma-finish-btns');
      const add = (label, iconSvg, fn, primary) => {
        const b = h('button', { class: `ma-btn${primary ? ' ma-primary' : ''}`, 'data-hover': '', 'data-say': label },
          `${iconSvg}<span></span>`);
        b.querySelector('span').textContent = label;
        b.addEventListener('click', fn);
        btns.appendChild(b);
      };
      add("Let's play!", ICONS.play, () => opts.onPlay?.(), true);
      if (opts.onMenu) add('Main menu', ICONS.home, () => opts.onMenu(), false);
      ui.appendChild(el);
      howToEl = el;
      read();
      return el;
    },
    get howToOpen() { return !!howToEl?.isConnected; },
    refreshMenu() { if (games) renderMenu(); },
    showMenu(on) {
      menu.classList.toggle('ma-hidden', !on);
    },
    onPickGame(fn) {
      pickGame = fn;
    },
    // Keep every control in step when a setting changes from somewhere else.
    bigSettings: big,
    changelog: news,
    syncSettings() {
      big.sync();
      panel.querySelector('[data-reach]').textContent = `${Math.round(settings.reach * 100)}%`;
      for (const el of panel.querySelectorAll('[data-key]')) {
        const v = settings[el.dataset.key];
        if (el.type === 'checkbox') el.checked = !!v;
        else el.value = String(v);
      }
    },
    recalBtn: pause.querySelector('#ma-recal'),
    panel,
    cameraSelect: panel.querySelector('[data-camera]'),
    onChangeView(fn) {
      changeView = fn;
      menu.querySelectorAll('[data-change-view]').forEach((b) => b.addEventListener('click', fn));
    },
    onAction(name, fn) {
      ui.querySelectorAll(`[data-action="${name}"]`).forEach((b) => b.addEventListener('click', fn));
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
