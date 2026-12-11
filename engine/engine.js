// Move Arcade engine: camera → body tracking → player lock → play space → body signals → game.
//
// Game interface (all optional except update/render):
//   { title, start(engine), update(dt, input), render(ctx, input), onPause(), onResume(), stop(), drawsHands }
// Two ways to run: `new Engine({ game })` plays one game; `new Engine({ games })` opens the main menu
// (games/index.js) and loads the picked game without restarting the camera.
// input = { t, dt, W, H, hands: {left, right}, signals, player, view, kidMode, events, state }

import { listCameras, startCamera, describeCameraError, describeCameraMode } from './camera.js';
import { PoseTracker } from './pose.js';
import { PlayerManager } from './players.js';
import { PlaySpace } from './view.js';
import { Signals } from './signals.js';
import { HoverSelect } from './hover.js';
import { MenuMusic } from './music.js';
import { say, setVoiceEnabled, initVoice, setVoiceName, setVoiceGame } from './voice.js';
import { settings, setSetting, onSettingChange } from './settings.js';
import { CONNECTIONS, LM } from './skeleton.js';
import { buildUI } from './ui.js';
import { SimBody } from './sim.js';
import { GripTracker } from './grip.js';
import { drawHandCursor } from './hand-cursor.js';
import { currentId } from './renamed.js';

const GRACE_S = 3; // player missing: game keeps running this long before auto-pause
const PAUSE_HOLD_S = 1; // forearms crossed in an X this long = pause
// Setup outlines per distance, in screen heights: u = one head-height, top = top of the head.
const GUIDES = {
  near: { u: 0.27, top: 0.15 }, // Close: head and shoulders (laptop)
  far: { u: 0.096, top: 0.155 }, // Far: whole body (TV)
};
const SHOULDERS_U = 1.8; // shoulder-joint width in head-heights, as drawn in the outline
const FIT_MIN = 0.72, FIT_MAX = 1.3; // how far off the outline's size still counts as fitting
// Kids mode: a child-size outline (a 4-year-old about 42" tall is about 0.62 of a grown-up), so a
// small child fills it at the usual spot. It keeps the line at the edge of the view where it was:
// the feet at Far, the shoulders at Close (in head-heights from the top).
const KID_SIZE = 0.62;
const KID_ANCHOR = { near: 1.34, far: 8 };
const DOTS = [LM.nose, LM.leftShoulder, LM.rightShoulder, LM.leftElbow, LM.rightElbow, LM.leftWrist, LM.rightWrist,
  LM.leftHip, LM.rightHip, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle];
const DOT_SET = new Set(DOTS);
const CAL_HOLD_S = 2; // hold still this long to finish the "stand in the box" check
const RETURN_HOLD_S = 1; // after auto-pause: visible this long before the countdown
const COUNT_STEP_S = 0.8;
const NUM_POSES = 2; // detect a second body so passers-by don't steal the lock
// Too close / too far card during play: body size vs. the size at the spot check.
const PLAY_CLOSE = 1.4, PLAY_CLOSE_OK = 1.2; // show "Move back" above this, clear below the second
const PLAY_FAR = 0.7, PLAY_FAR_OK = 0.83; // show "Move forward" below this, clear above the second
// Lost the player: if they were this much bigger than at the spot check (or their shoulders filled
// this share of the picture) just before, they walked up to the camera, so ask them to step back.
const LOST_CLOSE = 1.25, LOST_CLOSE_W = 0.45;
const NAME_REPEAT_S = 10; // hovering a button says its name, then not again for this long
const HAND_COLORS = { left: '#ff5ad1', right: '#3ee6ff' };

function ensureStyles() {
  if (document.querySelector('link[data-ma-ui]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./ui.css', import.meta.url).href;
  link.dataset.maUi = '';
  document.head.appendChild(link);
}

export class Engine {
  // voice: for a single-game page, the game's folder name, so its voice clips load (voice/<name>-*.mp3).
  constructor({ root = document.body, title = 'Move Arcade', game = null, games = null, changelog = null, music = null, voice = null } = {}) {
    ensureStyles();
    this.root = root;
    this.game = game;
    this.games = games;
    this.hasMenu = !!games;
    this.music = new MenuMusic(music || []); // main-menu background tracks, shuffled
    const params = new URLSearchParams(location.search);
    this.simMode = params.has('sim');
    this._camWide = params.get('cam') === 'wide'; // ?cam=wide: 16:9 camera picture only, to compare with 4:3
    this._autoGame = params.get('game') && currentId(params.get('game')); // ?game=fruit-swipe skips the menu once

    this.video = document.createElement('video');
    this.video.playsInline = true;
    this.video.muted = true;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'ma-canvas';
    root.append(this.canvas);
    this.ctx = this.canvas.getContext('2d');

    this.ui = buildUI(root, { title, games, changelog });
    // Hand glows get their own canvas on top of everything, so they show over menus and buttons.
    this.handCanvas = document.createElement('canvas');
    this.handCanvas.className = 'ma-canvas ma-hands';
    root.append(this.handCanvas);
    this.hctx = this.handCanvas.getContext('2d');
    this.tracker = new PoseTracker();
    this.playerManager = new PlayerManager({ maxPlayers: 1 });
    this.view = new PlaySpace();
    this.signals = new Signals();
    this.grip = new GripTracker();
    this._grip = { left: { prev: null, openAt: -9 }, right: { prev: null, openAt: -9 } };
    this._namesSaid = new Map(); // button name -> when it was last spoken (s)
    this.hover = new HoverSelect(this.ui.root, {
      // A hand drifting onto a button mustn't cut off the How to play card's instructions.
      onEnter: (el) => {
        if (!settings.announceButtons) return;
        if (this.state === 'howto' && el.classList.contains('ma-primary')) return;
        // Each button name is spoken at most once every NAME_REPEAT_S, so a hand hovering back and
        // forth over the buttons doesn't keep talking.
        const text = el.dataset.say || el.textContent.trim();
        const now = performance.now() / 1000, last = this._namesSaid.get(text);
        if (last != null && now - last < NAME_REPEAT_S) return;
        this._namesSaid.set(text, now);
        say(text);
      },
      fistOnly: () => this.gripOn,
    });

    this.state = 'boot';
    this.stateT = 0;
    this.t = 0;
    this.cal = null;
    this.started = false;
    this.pauseReason = null;
    this._calProgress = 0;
    this._calPrev = null;
    this._returnHold = 0;
    this.stats = { tick: 0, samples: 0, frames: 0, camFrames: 0, lastSerial: 0, trackFps: 0, camFps: 0, inferMs: 0, slowFor: 0, darkFor: 0, warnedDark: false };

    setVoiceEnabled(settings.voice);
    initVoice();
    if (game && voice) setVoiceGame(voice);
    this._resize();
    addEventListener('resize', () => this._resize());
    // Keyboard controls are for the simulator only. With the camera, keys reach nothing but
    // Esc (pause) and F (full screen); this runs first, so game key listeners never see the rest.
    const keyGate = (e) => {
      if (this.simMode || e.target.closest?.('input, select, textarea')) return;
      if (!['escape', 'f'].includes(e.key.toLowerCase())) e.stopImmediatePropagation();
    };
    addEventListener('keydown', keyGate, true);
    addEventListener('keyup', keyGate, true);
    addEventListener('keydown', (e) => this._key(e));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (this.state === 'running' || this.state === 'grace')) this.pause('menu');
      if (document.hidden) this.music.audio.pause();
      else this._syncMusic();
    });
    onSettingChange((k, v) => this._settingChanged(k, v));

    this.ui.startBtn.addEventListener('click', () => this._begin());
    this.ui.simBtn.addEventListener('click', () => { this.simMode = true; this._begin(); });
    this.ui.onPickDistance((d) => setSetting('distance', d));
    this.ui.onChangeView(() => this.recalibrate());
    this.ui.resumeBtn.addEventListener('click', () => this.resume());
    this.ui.recalBtn.addEventListener('click', () => this.recalibrate());
    this.ui.homeBtn.addEventListener('click', () => this.toMenu());
    this.ui.bigSettings.onClose = () => {
      // Distance/camera changes wait until the settings screen closes, then re-check the spot.
      if (this._recalAfterSettings) { this._recalAfterSettings = false; this.recalibrate(); }
    };
    this.ui.onPickGame((id) => this.selectGame(id));
    this.ui.onAction('recal', () => { this._recalAfterSettings = false; this.ui.bigSettings.close(); this.recalibrate(); });
    this.ui.onAction('fullscreen', () => this._fullscreen());
    this.ui.cameraSelect.addEventListener('change', () => setSetting('deviceId', this.ui.cameraSelect.value));
    if (location.protocol === 'file:') {
      this.ui.status('Open this through the local server (tools/serve.sh), not as a file.', true);
      this.ui.startBtn.disabled = true;
    }
    if (this.simMode) this.ui.status('Simulator mode: mouse = right hand, B both arms, O left hand, V feet wide, T turn, K kick, J jump, C squat, P pause. All keys: README.');
  }

  // ---------- public API ----------
  get players() { return this.playerManager.players; }
  get player() { return this.playerManager.primary; }
  get hands() { return this.signals.hands; }

  pause(reason = 'menu') {
    if (this.state === 'paused' || this.state === 'boot' || this.state === 'menu' || this.state === 'howto' || !this.game) return;
    this.pauseReason = reason;
    this._returnHold = 0;
    this.game?.onPause?.();
    this.ui.prompt(null);
    this.ui.count(0);
    const msg = reason !== 'lost' ? 'Take a break!'
      : this._seenClose ? 'Step back where the camera can see you!'
      : 'Come back and stand where the camera can see you!';
    this.ui.showPause(true, msg, true);
    say(msg);
    this._go('paused');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.ui.showPause(false);
    this.hover.reset();
    this._go('countdown');
  }

  recalibrate() {
    if (this.state === 'boot') return;
    this.ui.howTo(null);
    this.ui.showPause(false);
    this.ui.count(0);
    if (this.started && this.state !== 'paused') this.game?.onPause?.();
    this._go('calibrating');
  }

  // Main menu → load a game, show its How to play card (read aloud), then start it with a 3-2-1.
  // Play again never comes through here (each game restarts itself), so a replay skips the card.
  async selectGame(id) {
    const entry = this.games?.find((g) => g.id === id);
    if (!entry || this._loadingGame) return;
    if (this.badges && !entry.dev && !this.badges.canPlay(id)) {
      const message = 'Earn a star to play a bonus game!';
      this.ui.toast(message); say(message, { force: true }); return;
    }
    if (this.state === 'boot') { this._autoGame = id; return this._begin(); }
    this._loadingGame = true;
    try {
      const voiceReady = setVoiceGame(entry.dev ? null : id); // the game's voice clips, loaded alongside its code (dev tools have none)
      const game = await entry.load();
      await Promise.race([voiceReady, new Promise((r) => setTimeout(r, 1500))]);
      this._clearGame();
      this.game = game;
      this.grip.reset();
      if (game.usesFingers) this._loadGrip();
      this.gameId = id;
      this.started = false;
      this.ui.showMenu(false);
      this.ui.showPause(false);
      this.howToShown = !!entry.howTo; // games can skip their own spoken intro after the card
      if (entry.howTo) {
        this._go('howto');
        this.ui.howTo({
          title: entry.title, thumb: entry.thumb, text: entry.howTo,
          onPlay: () => this._playFromHowTo(),
          onMenu: this.hasMenu ? () => this.toMenu() : null,
        });
      } else this._playFromHowTo();
    } catch (err) {
      console.error(err);
      this.ui.toast(`Couldn't load that game: ${err.message}`);
    } finally {
      this._loadingGame = false;
    }
  }

  _playFromHowTo() {
    if (!this.game) return;
    this.ui.howTo(null);
    const dev = this.games?.find((g) => g.id === this.gameId)?.dev;
    if (this.badges && !dev && !this.badges.start(this.gameId)) { this.toMenu(); return; }
    if (!this.cal) this._quietCalNow();
    this._go(this.cal ? 'countdown' : 'calibrating');
  }

  // Back to the main menu (only when the engine was made with a game list).
  // Shared ending card for games (see ui.finish). Adds the Main menu button when there's a menu.
  finish(opts) {
    return this.ui.finish(opts && { ...opts, onMenu: this.hasMenu ? () => this.toMenu() : null });
  }

  toMenu() {
    if (!this.hasMenu || this.state === 'boot') return;
    if (this.started && (this.state === 'running' || this.state === 'grace')) this.game?.onPause?.();
    this._clearGame();
    setVoiceGame(null);
    this.ui.howTo(null);
    this.ui.showPause(false);
    this.ui.count(0);
    this._go('menu');
  }

  _clearGame() {
    this.game?.stop?.();
    this.ui.gameLayer.innerHTML = '';
    this.game = null;
    this.gameId = null;
    this.started = false;
  }

  // ---------- startup ----------
  async _begin() {
    this.ui.startBtn.disabled = true;
    this.ui.simBtn.disabled = true;
    try {
      if (this.simMode) {
        this.sim = new SimBody(this);
      } else {
        this.ui.status('Starting camera…');
        await this._openCamera();
        this.ui.status('Loading body tracker…');
        await this.tracker.load(settings.model, NUM_POSES);
        if (settings.fistSelect || this.game?.usesFingers) this._loadGrip();
      }
      this.ui.start.classList.add('ma-hidden');
      // The setup screen comes first, once per session: pick Close or Far and fit the outline. Then
      // the menu (or the game a link named). Change View on the menu runs it again.
      this._go('calibrating');
      requestAnimationFrame((now) => this._frame(now));
    } catch (err) {
      console.error(err);
      this.ui.status(err instanceof DOMException ? describeCameraError(err) : `Body tracker failed to load: ${err.message}`, true);
      this.ui.startBtn.disabled = false;
      this.ui.simBtn.disabled = false;
    }
  }

  // The hand tracker is optional: it loads in the background and the game never waits for it.
  _loadGrip() {
    if (this.sim || this.grip.ready) return;
    this.grip.load()?.catch((err) => {
      console.error(err);
      this.ui.toast(this.game?.usesFingers ? "Finger tracking could not load. Reopen the game to retry." : "Fist moves couldn't start; holding an open hand on a button still works.");
    });
  }

  // Hand shapes are in use: the setting is on and the hand tracker is running (always, in sim).
  get gripOn() {
    return !!settings.fistSelect && (!!this.sim || this.grip.ready);
  }

  // Sets on each hand: grip ('open' | 'fist' | null), grab (just closed into a fist after being open
  // within the last second) and release (just opened from a fist). Returns hover points.
  _updateGrip(t, newSample, p) {
    const on = settings.fistSelect;
    const fingersOn = !!this.game?.usesFingers;
    if ((on || fingersOn) && newSample && !this.sim && this.grip.ready) this.grip.update(this.video, p, this.view);
    const pts = [];
    for (const side of ['left', 'right']) {
      const h = this.signals.hands[side];
      const g = this._grip[side];
      let state = null;
      if (on) state = this.sim ? (this.sim.fist[side] ? 'fist' : 'open') : this.grip.state(side);
      h.grip = h.visible ? state : null;
      h.fingers = !this.sim && p?.present && h.visible && this.grip.sides[side].found && performance.now() - (this.grip.sides[side].fingers?.updatedAt ?? 0) < 350 ? this.grip.sides[side].fingers : null;
      if (h.grip === 'open') g.openAt = t;
      h.grab = h.grip === 'fist' && g.prev !== 'fist' && t - g.openAt < 1;
      h.release = h.grip === 'open' && g.prev === 'fist';
      g.prev = h.grip;
      if (h.visible) pts.push({ x: h.x, y: h.y, grab: h.grab, fist: h.grip === 'fist' });
    }
    return pts;
  }

  async _openCamera() {
    try {
      await startCamera(this.video, { deviceId: settings.deviceId || undefined, fps: 60, wide: this._camWide });
    } catch (err) {
      if (!settings.deviceId) throw err;
      setSetting('deviceId', ''); // remembered camera is gone
      await startCamera(this.video, { fps: 60, wide: this._camWide });
    }
    this.ui.camera(true);
    const cams = await listCameras();
    const sel = this.ui.cameraSelect;
    sel.innerHTML = '';
    cams.forEach((c, i) => sel.add(new Option(c.label || `Camera ${i + 1}`, c.deviceId)));
    const current = this.video.srcObject?.getVideoTracks()[0]?.getSettings().deviceId;
    if (current) sel.value = current;
    this.ui.syncSettings();
  }

  // ---------- state machine ----------
  _go(state) {
    this.state = state;
    this.stateT = this.t;
    this.ui.gameLayer.classList.toggle('ma-hidden', !(state === 'running' || state === 'grace'));
    this.ui.showMenu(state === 'menu');
    this.ui.showDistancePick(state === 'calibrating');
    this._syncMusic();
    if (state === 'menu') this.ui.prompt(this.gripOn ? 'Point, then make a fist!' : 'Pick a game!');
    else if (this._wasMenu) this.ui.prompt(null);
    this._wasMenu = state === 'menu';
    this.hover.reset();
    this._dw = null; // too close / too far card starts fresh in every state
    if (state === 'calibrating') {
      this.cal = null;
      this._calProgress = 0;
      this._calPrev = null;
      this.playerManager.release();
    }
  }

  _updateState(t, dt, p) {
    this._stepState(t, dt, p);
    // Too close / too far card: on the setup screen it follows the outline check (right side, the
    // prompt already speaks); in play it compares body size with the spot check and speaks once.
    const play = this.state === 'running';
    const raw = this.state === 'calibrating' ? this._calDistKind : play ? this._playDistKind(p) : null;
    const kind = this._debounceDistWarn(raw, dt, play ? (raw ? 1 : 0.5) : 0.35);
    this.ui.distWarn(kind, { side: this.state === 'calibrating' ? 'right' : 'left', speak: play });
  }

  // Raw too close / too far guess this frame, with a gap between the show and clear sizes.
  _playDistKind(p) {
    const m = p?.present ? p.metrics : null;
    if (!m || !this.cal?.scale) return null;
    const r = m.scale / this.cal.scale, shown = this._dw?.kind;
    if (r > (shown === 'back' ? PLAY_CLOSE_OK : PLAY_CLOSE)) return 'back';
    // Too far needs the hips in view (as at the spot check), so turning sideways at a laptop,
    // where only shoulder width gives the size, doesn't look like walking away.
    if (this.cal.useHips && m.hipsOk && r < (shown === 'forward' ? PLAY_FAR_OK : PLAY_FAR)) return 'forward';
    return null;
  }

  // Is the player close to the camera this frame? Remembered while they're seen, so when they're lost
  // the prompt can say whether to step back (too close: shoulders spill out of the picture) or come back.
  _isClose(p) {
    const m = p.metrics;
    if (!m) return false;
    if (this.cal?.scale && m.scale / this.cal.scale > LOST_CLOSE) return true;
    return m.shoulderWidth > (this.view.vw || 1280) * LOST_CLOSE_W;
  }

  // A new answer must hold for `hold` seconds before the card changes, so it doesn't flicker.
  _debounceDistWarn(raw, dt, hold) {
    const w = this._dw || (this._dw = { kind: null, cand: null, t: 0 });
    if (raw === w.kind) { w.cand = null; return w.kind; }
    if (w.cand !== raw) { w.cand = raw; w.t = 0; }
    w.t += dt;
    if (w.t >= hold) { w.kind = raw; w.cand = null; }
    return w.kind;
  }

  _stepState(t, dt, p) {
    const present = !!p?.present;
    switch (this.state) {
      case 'menu':
        if (!this.cal) this._quietCalStep(dt, p);
        break;
      case 'calibrating':
        this._calibrateStep(t, dt, p);
        break;
      case 'countdown': {
        // A game with its own 3-2-1 (ownCountdown) starts at once the first time; resuming from a
        // pause still gets the engine's countdown.
        const n = !this.started && this.game?.ownCountdown ? 0 : 3 - Math.floor((t - this.stateT) / COUNT_STEP_S);
        if (n > 0) {
          this.ui.count(n);
        } else {
          this.ui.count(0);
          this._go('running');
          if (!this.started) { this.started = true; this.game?.start?.(this); }
          else this.game?.onResume?.();
        }
        break;
      }
      case 'running':
        if (present) this._seenClose = this._isClose(p);
        if (!present) {
          this._go('grace');
          this.ui.prompt(this._seenClose ? 'Step back a little!' : 'Come back!');
        } else if (this.signals.armsCrossed >= PAUSE_HOLD_S) {
          this.pause('menu');
        }
        break;
      case 'grace':
        if (present) {
          this.ui.prompt(null);
          this._go('running');
        } else if (t - this.stateT > GRACE_S) {
          this.pause('lost');
        }
        break;
      case 'paused':
        if (this.pauseReason === 'lost' && !this.ui.bigSettings.isOpen) {
          this._returnHold = present ? this._returnHold + dt : 0;
          if (this._returnHold >= RETURN_HOLD_S) this.resume();
        }
        break;
    }
  }

  _calibrateStep(t, dt, p) {
    const m = p?.present ? p.metrics : null;
    const g = this._calGuide();
    let msg, ok = false;
    this._calFit = false;
    this._calDistKind = null;
    if (!m) {
      msg = 'Stand where the camera can see you!';
    } else {
      // Fit the outline: shoulders about as wide as the outline's, and roughly in the middle.
      const ls = this.view.toScreen(p.lm[LM.leftShoulder]), rs = this.view.toScreen(p.lm[LM.rightShoulder]);
      const ratio = Math.hypot(ls.x - rs.x, ls.y - rs.y) / (SHOULDERS_U * g.u);
      const offCentre = Math.abs((ls.x + rs.x) / 2 - g.cx) / g.u;
      const head = p.lm[LM.nose];
      const motion = this._calPrev ? Math.hypot(m.shoulderMid.x - this._calPrev.x, m.shoulderMid.y - this._calPrev.y) / Math.max(dt, 1e-3) / m.scale : 0;
      this._calPrev = m.shoulderMid;
      // Kids mode: anyone from child size up to the grown-up outline's size fits (grown-ups play too).
      const fitMax = g.kid ? FIT_MAX / KID_SIZE : FIT_MAX;
      if (head.v < 0.5 || head.y < 0 || ratio > fitMax) { msg = 'Step back a little!'; this._calDistKind = 'back'; }
      else if (ratio < FIT_MIN) { msg = 'Come a little closer!'; this._calDistKind = 'forward'; }
      else if (g.dist !== 'near' && !m.hipsOk) { msg = 'Step back a little!'; this._calDistKind = 'back'; }
      else if (offCentre > 1.3) msg = 'Move to the middle!';
      else if (motion > 0.8) { this._calFit = true; msg = 'Now stand still!'; }
      else { this._calFit = true; ok = true; msg = 'Hold still…'; }
      this._calNear = g.dist === 'near';
    }
    this._calProgress = Math.max(0, Math.min(CAL_HOLD_S, this._calProgress + (ok ? dt : -2 * dt)));
    this.ui.prompt(this._calProgress > 0.15 && !ok ? 'Hold still…' : msg);

    if (this._calProgress >= CAL_HOLD_S) {
      this._setCal(m, this._calNear);
      this.ui.prompt(null);
      say('Great!', { force: true });
      if (this.game) this._go('countdown');
      else if (this._autoGame) { const id = this._autoGame; this._autoGame = null; this.selectGame(id); }
      else this._go('menu');
    }
  }

  // ---------- main loop ----------
  _frame(now) {
    requestAnimationFrame((n) => this._frame(n));
    const t = now / 1000;
    const dt = this.t ? Math.min(0.1, t - this.t) : 1 / 60;
    this.t = t;

    let res = null;
    if (this.sim) {
      if (!this._simLast || now - this._simLast >= 33) { this._simLast = now; res = this.sim.detect(t); }
    } else {
      // The menu and setup screens show the player cut out of the camera picture (green-screen style).
      const menuCutout = (this.state === 'menu' || this.state === 'calibrating') && settings.feed !== 'off';
      this.tracker.setMask(menuCutout || (this.started && !!this.game?.wantsMask));
      res = this.tracker.detect(this.video, now);
    }
    const vw = this.sim ? this.sim.vw : this.video.videoWidth || 1280;
    const vh = this.sim ? this.sim.vh : this.video.videoHeight || 720;
    if (res) {
      this.stats.samples++;
      this.stats.inferMs = this.stats.inferMs ? this.stats.inferMs * 0.9 + res.ms * 0.1 : res.ms;
      this.playerManager.update(res.landmarks, t, vw, vh);
    }
    const p = this.player;

    this.view.update({
      player: p, vw, vh, W: this.W, H: this.H, dt,
      full: !this.cal,
      reach: settings.reach,
      maxZoom: this.cal?.mode === 'near' ? 1.25 : 3,
    });
    this.signals.update(p, this.view, t, dt, !!res);
    this._updateState(t, dt, p);
    const hoverPts = this._updateGrip(t, !!res, p);

    this.input = {
      t, dt, W: this.W, H: this.H,
      hands: this.signals.hands,
      signals: this.signals,
      player: p,
      view: this.view,
      kidMode: settings.kidMode,
      gripOn: this.gripOn,
      events: this.signals.events,
      state: this.state,
    };
    if (this.game && this.started && (this.state === 'running' || this.state === 'grace')) {
      this.game.update?.(dt, this.input);
    }

    this._render();

    this.hover.update(hoverPts, dt);
    this._updateStats(now, t, dt);
  }

  _updateStats(now, t, dt) {
    const s = this.stats;
    s.frames++;
    if (now - s.tick < 1000) return;
    const secs = (now - s.tick) / 1000;
    s.trackFps = s.samples / secs;
    const serial = this.tracker.frameSerial || 0;
    s.camFps = (serial - s.lastSerial) / secs;
    s.lastSerial = serial;
    s.renderFps = s.frames / secs;
    s.samples = 0;
    s.frames = 0;
    s.tick = now;
    if (this.sim) return;
    // Slow computer → faster model.
    s.slowFor = s.inferMs > 25 ? s.slowFor + secs : 0;
    if (s.slowFor > 3 && settings.model === 'full') {
      setSetting('model', 'lite');
      this.ui.toast('Switched to fast tracking for this computer.');
    }
    // Fist moves are a nice-to-have: switch it off rather than slow the game down.
    s.gripSlowFor = settings.fistSelect && this.grip.ms > 20 ? (s.gripSlowFor || 0) + secs : 0;
    if (s.gripSlowFor > 3) {
      setSetting('fistSelect', false);
      this.ui.toast('Fist moves were too slow on this computer, so they are off. Holding a hand on a button still works.', 6000);
    }
    // Cameras drop their frame rate in dim rooms.
    s.darkFor = this.state !== 'boot' && s.camFps > 0 && s.camFps < 20 ? s.darkFor + secs : 0;
    if (s.darkFor > 3 && !s.warnedDark) {
      s.warnedDark = true;
      this.ui.toast('Tip: more light in the room helps the camera see you.', 6000);
    }
  }

  // ---------- drawing ----------
  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = innerWidth;
    this.H = innerHeight;
    for (const [c, x] of [[this.canvas, this.ctx], [this.handCanvas, this.hctx]]) {
      c.width = Math.round(this.W * dpr);
      c.height = Math.round(this.H * dpr);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  _render() {
    const { ctx, W, H } = this;
    ctx.fillStyle = '#05070d';
    ctx.fillRect(0, 0, W, H);
    // Setup shows the player like the menu does, so they can see themselves to line up.
    const onMenu = this.state === 'menu' || (this.state === 'calibrating' && !this.sim);
    if (onMenu) this._drawMenuBackdrop();
    else if (settings.feed !== 'off' && settings.feed !== 'silhouette' && this.view.box) {
      this.view.drawFeed(ctx, this.video);
      if (settings.feed === 'dim') {
        ctx.fillStyle = 'rgba(5, 7, 13, 0.45)';
        ctx.fillRect(0, 0, W, H);
      }
    }
    if (this.sim && !onMenu) this._drawSimBackdrop();
    if (onMenu) {
      // The player, cut out of the camera picture; the pose silhouette until the mask is ready.
      if (settings.feed !== 'off' && !this._drawMenuCutout()) this._drawSilhouette();
    } else if (settings.feed === 'silhouette') this._drawSilhouette();
    if (this.game && this.started) this.game.render?.(ctx, this.input);
    if (settings.debug || (this.sim && !onMenu)) this._drawSkeleton();
    if (this.state === 'calibrating') this._drawCalibration();
    this.hctx.clearRect(0, 0, W, H);
    if (!this.game?.drawsHands || this.ui.finishOpen) this.drawHands(this.hctx);
    if (settings.debug) { this._drawMinimap(); this._drawGripCrops(); }
    this.ui.debug(settings.debug ? this._debugText() : null);
  }

  // Main menu backdrop: a night-sky gradient with slow drifting colour blobs and twinkling stars,
  // instead of the camera picture. Only the hand glows show where the player is.
  _drawMenuBackdrop() {
    const { ctx, W, H, t } = this;
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#1b1046');
    g.addColorStop(0.55, '#2a1a6e');
    g.addColorStop(1, '#0b3d5c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const blobs = [
      ['#ff4fa3', 0.18, 0.25, 0.32, 0.05], ['#3ee6ff', 0.82, 0.3, 0.3, 0.04],
      ['#ffd23e', 0.7, 0.85, 0.28, 0.06], ['#7c5cff', 0.25, 0.8, 0.34, 0.035],
    ];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const [c, bx, by, r, sp] of blobs) {
      const x = W * (bx + 0.06 * Math.sin(t * sp * 6 + bx * 9));
      const y = H * (by + 0.06 * Math.cos(t * sp * 5 + by * 7));
      const rad = Math.max(W, H) * r;
      const rg = ctx.createRadialGradient(x, y, 0, x, y, rad);
      rg.addColorStop(0, c + '55');
      rg.addColorStop(1, c + '00');
      ctx.fillStyle = rg;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 70; i++) {
      const sx = ((i * 0.6180339) % 1) * W, sy = ((i * 0.7548777 + 0.13) % 1) * H;
      ctx.globalAlpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 2.1));
      ctx.beginPath();
      ctx.arc(sx, sy, 1 + (i % 3) * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Hand cursors (open hand / fist) with glowing trails. Games may call this themselves (set drawsHands: true).
  drawHands(ctx, { radius = Math.max(10, this.H / 45) } = {}) {
    for (const h of Object.values(this.signals.hands)) {
      if (!h.visible || !h.trail.length) continue;
      const color = HAND_COLORS[h.side];
      const now = this.t;
      ctx.lineCap = 'round';
      for (let i = 1; i < h.trail.length; i++) {
        const a = h.trail[i - 1], b = h.trail[i];
        const age = (now - b.t) / 0.22;
        ctx.globalAlpha = Math.max(0, 1 - age) * 0.9;
        ctx.strokeStyle = color;
        ctx.lineWidth = radius * 0.9 * (1 - age) + 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // An open hand, or a fist when the hand closes (open while fist moves are off).
      drawHandCursor(ctx, h.x, h.y, { size: radius * 3.4, color, side: h.side, fist: h.grip === 'fist' });
    }
  }

  // Main menu: the camera picture kept only where the person mask says the player is, with a
  // feathered edge and a soft glow, over the night sky. False when there's no mask yet (or sim).
  _drawMenuCutout() {
    const mask = this.tracker?.mask, video = this.video;
    if (this.sim || !mask || !video || video.readyState < 2 || !this.view.box) return false;
    // Setup shows whoever the mask finds, so a player can see themselves before lock-on.
    if (this.state !== 'calibrating' && !this.player?.present) return false;
    const c = this.ctx, cw = c.canvas.width, ch = c.canvas.height;
    if (!this._cut) this._cut = document.createElement('canvas');
    if (this._cut.width !== cw || this._cut.height !== ch) { this._cut.width = cw; this._cut.height = ch; }
    const g = this._cut.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cw, ch);
    g.setTransform(c.getTransform());
    this.view.drawFeed(g, video);
    g.globalCompositeOperation = 'destination-in';
    g.filter = `blur(${Math.max(4, ch / 110).toFixed(1)}px)`;
    this.view.drawCrop(g, mask.canvas, mask.w, mask.h);
    g.filter = 'none';
    g.globalCompositeOperation = 'source-over';
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.shadowColor = 'rgba(160, 220, 255, 0.55)';
    c.shadowBlur = ch / 40;
    c.drawImage(this._cut, 0, 0);
    c.restore();
    return true;
  }

  // Filled pose silhouette: no camera pixels are shown in this mode.
  _drawSilhouette() {
    const p = this.player;
    if (!p?.present || !p.lm || !this.view.box) return;
    const c = this.ctx;
    const pts = p.lm.map((q) => ({ ...this.view.toScreen(q), v: q.v }));
    const visible = (i) => pts[i] && pts[i].v >= 0.5;
    const width = Math.max(12, Math.min(this.H * 0.12,
      Math.hypot(pts[11].x - pts[12].x, pts[11].y - pts[12].y) * 0.32));
    c.save(); c.fillStyle = '#82a8bd'; c.strokeStyle = '#82a8bd';
    c.globalAlpha = 0.65; c.lineCap = 'round'; c.lineJoin = 'round';
    if ([11, 12, 24, 23].every(visible)) {
      c.beginPath();
      [11, 12, 24, 23].forEach((i, n) => n ? c.lineTo(pts[i].x, pts[i].y) : c.moveTo(pts[i].x, pts[i].y));
      c.closePath(); c.fill();
    }
    for (const [a, b] of [[11,12],[11,13],[13,15],[12,14],[14,16],[23,25],[25,27],[24,26],[26,28]]) {
      if (!visible(a) || !visible(b)) continue;
      c.lineWidth = width; c.beginPath(); c.moveTo(pts[a].x, pts[a].y); c.lineTo(pts[b].x, pts[b].y); c.stroke();
    }
    if (visible(0)) {
      c.beginPath(); c.ellipse(pts[0].x, pts[0].y, width * 0.8, width, 0, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }

  _drawSkeleton() {
    const p = this.player;
    if (!p?.lm) return;
    const { ctx } = this;
    const pts = p.lm.map((q) => ({ ...this.view.toScreen(q), v: q.v }));
    ctx.strokeStyle = p.present ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.15)';
    ctx.lineWidth = Math.max(2, this.H / 250);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, b] of CONNECTIONS) {
      if (pts[a].v < 0.5 || pts[b].v < 0.5) continue;
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
    }
    ctx.stroke();
  }

  _drawSimBackdrop() {
    const { ctx, W, H } = this;
    // Floor line + grid so camera zoom/pan is visible without a real feed.
    const b = this.view.box;
    if (!b) return;
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 1280; x += 80) {
      const s = this.view.toScreen({ x, y: 0 });
      ctx.beginPath(); ctx.moveTo(s.x, 0); ctx.lineTo(s.x, H); ctx.stroke();
    }
    for (let y = 0; y <= 720; y += 80) {
      const s = this.view.toScreen({ x: 0, y });
      ctx.beginPath(); ctx.moveTo(0, s.y); ctx.lineTo(W, s.y); ctx.stroke();
    }
  }

  // Where to stand: a dashed body outline sized for the chosen distance (Close = head and shoulders,
  // Far = whole body). The player's tracked joints show as dots, green when inside it.
  _calGuide(dist = settings.distance) {
    const { W, H } = this;
    if (!GUIDES[dist]) dist = 'far';
    const kid = !!settings.kidMode;
    const key = `${W}x${H}:${dist}:${kid ? 'kid' : 'big'}`;
    this._guides = this._guides || {};
    if (!this._guides[key]) {
      const gd = GUIDES[dist];
      let u = Math.min(gd.u * H, (W * 0.3) / 1.7); // keep the arms clear of the distance buttons
      let top = gd.top * H;
      if (kid) { top += KID_ANCHOR[dist] * u * (1 - KID_SIZE); u *= KID_SIZE; }
      const cx = W / 2;
      this._guides[key] = { key, dist, kid, cx, top, u, path: bodyOutline(cx, top, u) };
    }
    return this._guides[key];
  }

  _setCal(m, near) {
    this.cal = {
      mode: near ? 'near' : 'far',
      scale: m.scale,
      useHips: m.hipsOk,
      refY: m.hipsOk ? m.hipMid.y : m.shoulderMid.y,
    };
    this.view.lock(m);
    this.signals.calibrate(this.cal);
  }

  // Can this frame stand in for the setup screen's spot check? Head in view and, except at Close,
  // hips too (they set the jump and squat baseline).
  _quietCalOk(p) {
    const m = p?.present ? p.metrics : null;
    if (!m) return null;
    const head = p.lm[LM.nose];
    if (head.v < 0.5 || head.y < 0) return null;
    if (settings.distance !== 'near' && !m.hipsOk) return null;
    return m;
  }

  // On the menu, with no setup screen: once the player has stood fairly still in view for a moment,
  // take the spot check from them without a word, so the view zooms to fit them.
  _quietCalStep(dt, p) {
    const m = this._quietCalOk(p);
    const q = this._qc || (this._qc = { t: 0, prev: null });
    if (!m) { q.t = 0; q.prev = null; return; }
    const motion = q.prev ? Math.hypot(m.shoulderMid.x - q.prev.x, m.shoulderMid.y - q.prev.y) / Math.max(dt, 1e-3) / m.scale : 0;
    q.prev = m.shoulderMid;
    q.t = motion > 0.8 ? 0 : q.t + dt;
    if (q.t >= 1) { this._qc = null; this._setCal(m, settings.distance === 'near'); this.hover.reset(); }
  }

  // A game was picked before the quiet check finished: use this frame if it will do.
  _quietCalNow() {
    const m = this._quietCalOk(this.player);
    if (m) this._setCal(m, settings.distance === 'near');
  }

  _drawCalibration() {
    const { ctx, W, H } = this;
    const g = this._calGuide();
    const k = this._calProgress / CAL_HOLD_S;
    ctx.save();
    if (k > 0) {
      ctx.save();
      ctx.clip(g.path);
      ctx.fillStyle = 'rgba(74, 222, 128, 0.22)';
      const bottom = Math.min(H, g.top + 8.1 * g.u), y = bottom - (bottom - g.top) * k;
      ctx.fillRect(0, y, W, H - y);
      ctx.restore();
    }
    ctx.setLineDash([16, 12]);
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = this._calFit ? '#4ade80' : 'rgba(255,255,255,0.75)';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 8;
    ctx.stroke(g.path);
    ctx.restore();

    // Tracked body parts: dots joined by thin lines.
    const p = this.player;
    if (!p?.lm) return;
    const pts = p.lm.map((q) => ({ ...this.view.toScreen(q), v: q.v }));
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = Math.max(2, H / 300);
    ctx.beginPath();
    for (const [a, b] of CONNECTIONS) {
      if (!DOT_SET.has(a) || !DOT_SET.has(b) || pts[a].v < 0.5 || pts[b].v < 0.5) continue;
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
    }
    ctx.stroke();
    const sx = this.canvas.width / W, sy = this.canvas.height / H;
    const r = Math.max(6, H / 70);
    for (const i of DOTS) {
      const q = pts[i];
      if (q.v < 0.5) continue;
      const inside = ctx.isPointInPath(g.path, q.x * sx, q.y * sy);
      ctx.fillStyle = inside ? '#4ade80' : '#fbbf24';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(q.x, q.y, i === LM.nose ? r * 1.4 : r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Debug: the zoomed hand crops the fist detector sees, with what it decided.
  _drawGripCrops() {
    if (this.sim || !this.grip.ready) return;
    const { ctx, W, H } = this;
    const size = 120;
    ['left', 'right'].forEach((side, i) => {
      const s = this.grip.sides[side];
      const x = W - (2 - i) * (size + 10), y = H - size - 34;
      ctx.save();
      ctx.translate(x + size, y);
      ctx.scale(-1, 1); // mirror, like the screen
      ctx.drawImage(s.canvas, 0, 0, size, size);
      ctx.restore();
      ctx.strokeStyle = s.state === 'fist' ? '#fbbf24' : s.state === 'open' ? '#4ade80' : 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, size, size);
      ctx.fillStyle = '#fff';
      ctx.font = '600 13px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const r = s.ratios ? s.ratios.map((v) => v.toFixed(1)).join(' ') : '';
      ctx.fillText(`${side[0].toUpperCase()} ${s.state ?? (s.found ? '?' : 'no hand')} ${r}`, x, y + size + 4);
    });
  }

  _drawMinimap() {
    const { ctx, H } = this;
    const mw = 240, mh = (mw * this.view.vh) / this.view.vw;
    const ox = 14, oy = H - mh - 14;
    const sx = mw / this.view.vw;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(ox, oy, mw, mh);
    if (this.video.readyState >= 2) {
      ctx.globalAlpha = 0.5;
      ctx.translate(ox + mw, oy);
      ctx.scale(-1, 1);
      ctx.drawImage(this.video, 0, 0, mw, mh);
      ctx.setTransform(this.canvas.width / this.W, 0, 0, this.canvas.height / this.H, 0, 0);
      ctx.globalAlpha = 1;
    }
    const b = this.view.box;
    if (b) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + b.x * sx, oy + b.y * sx, b.w * sx, b.h * sx);
    }
    const p = this.player;
    if (p?.lm) {
      ctx.fillStyle = p.present ? '#3ee6ff' : '#475069';
      for (const q of p.lm) if (q.v > 0.5) ctx.fillRect(ox + q.x * sx - 1.5, oy + q.y * sx - 1.5, 3, 3);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.strokeRect(ox, oy, mw, mh);
    ctx.restore();
  }

  _debugText() {
    const s = this.stats, sig = this.signals, p = this.player;
    const bar = (v, n = 10) => {
      const i = Math.round(((Math.max(-1, Math.min(1, v)) + 1) / 2) * n * 2);
      return '[' + Array.from({ length: n * 2 + 1 }, (_, k) => (k === n ? '|' : k === i ? '●' : '·')).join('') + ']';
    };
    const pose = sig.bestPose ? `${sig.bestPose} (${sig.poses[sig.bestPose].score.toFixed(2)})` : '–';
    const hand = (h) => (h.visible ? `${h.speed.toFixed(1)} H/s` : 'hidden');
    return [
      `state      ${this.state}${this.pauseReason && this.state === 'paused' ? ` (${this.pauseReason})` : ''}`,
      `calibrated ${this.cal ? `${this.cal.mode}, ${this.cal.useHips ? 'full body' : 'upper body'}` : 'no'}   zoom ${this.view.zoom.toFixed(2)}x`,
      `tracking   ${s.trackFps?.toFixed(0) ?? '–'} fps  camera ${this.sim ? 'sim' : s.camFps?.toFixed(0)} fps  screen ${s.renderFps?.toFixed(0) ?? '–'} fps`,
      `camera     ${this.sim ? 'sim' : describeCameraMode(this.video)}`,
      `inference  ${s.inferMs.toFixed(1)} ms  model ${this.sim ? 'sim' : `${this.tracker.model} ${this.tracker.delegate}`}`,
      `player     ${p ? (p.present ? 'locked' : 'missing') : 'none'}   other bodies ${this.playerManager.others}`,
      `lean       ${bar(sig.lean)} ${sig.lean >= 0 ? '+' : ''}${sig.lean.toFixed(2)}`,
      `height     ${bar(sig.height)} ${sig.height >= 0 ? '+' : ''}${sig.height.toFixed(2)}`,
      `jumps ${sig.counts.jump}  squats ${sig.counts.squat}  ${sig.jumping ? 'JUMPING' : sig.squatting ? 'SQUATTING' : ''}`,
      `hands      L ${hand(sig.hands.left)}   R ${hand(sig.hands.right)}`,
      `pose       ${pose}`,
      `pause X    ${sig.armsCrossed.toFixed(1)} s`,
      `hands      L ${sig.hands.left.grip ?? '–'}   R ${sig.hands.right.grip ?? '–'}   ${!settings.fistSelect ? '(fist moves off)' : this.sim ? '(sim: hold G / H)' : this.grip.ready ? `${this.grip.ms.toFixed(1)} ms` : this.grip.failed ? 'failed' : 'loading…'}`,
      this.game?.debugText?.() ?? null,
    ].filter((l) => l !== null).join('\n');
  }

  // ---------- input & settings ----------
  _key(e) {
    if (e.target.closest?.('input, select, textarea')) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && this.ui.bigSettings.isOpen) return this.ui.bigSettings.close();
    if (k === 'escape' && this.ui.changelog.isOpen) return this.ui.changelog.close();
    if (k === 'escape') {
      if (this.state === 'running' || this.state === 'grace') this.pause('menu');
      else if (this.state === 'paused') this.resume();
    }
    if (k === 'd') setSetting('debug', !settings.debug);
    if (k === 'f') this._fullscreen();
  }

  _fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => this.ui.toast('Full screen needs a mouse click or the F key.'));
  }

  async _settingChanged(key, value) {
    if (key === 'voice') setVoiceEnabled(value);
    if (key === 'voiceName') setVoiceName(value);
    this.ui.syncSettings();
    if (key === 'model' && !this.sim && this.tracker.ready) {
      await this.tracker.load(value, NUM_POSES);
      this.stats.slowFor = 0;
    }
    if (key === 'deviceId' && !this.sim && this.state !== 'boot') {
      await this._openCamera();
      this._recalSoon();
    }
    if (key === 'distance') this.ui.refreshMenu(); // Close shows only the upper-body games
    if (key === 'distance' && this.state === 'calibrating') { this._calProgress = 0; this.ui.syncDistancePick(); }
    else if (key === 'distance' && this.state !== 'boot') this._recalSoon();
    if (key === 'fistSelect' && value && this.state !== 'boot') this._loadGrip();
    if (key === 'music') this._syncMusic();
  }

  // Menu music plays only on the main menu, when the Music setting is on.
  _syncMusic() {
    if (this.state === 'menu' && settings.music && !document.hidden) this.music.play();
    else this.music.stop();
  }

  _recalSoon() {
    if (this.ui.bigSettings.isOpen) this._recalAfterSettings = true;
    else this.recalibrate();
  }
}

// Standing-person outline (arms a little out), centred on cx with the top of the head at top; u = head height.
function bodyOutline(cx, top, u) {
  // Right half from the neck down round the arm and leg to the crotch, in head-heights.
  const half = [
    [0.22, 0.95], [0.26, 1.18], [0.95, 1.34], [1.22, 1.62], [1.38, 2.8], [1.62, 3.85], [1.6, 4.3], [1.32, 4.32],
    [1.2, 3.95], [1.02, 2.9], [0.86, 2.2], [0.8, 3.0], [0.92, 4.0], [0.82, 6.0], [0.72, 7.75], [0.9, 8.0],
    [0.26, 8.0], [0.3, 6.0], [0.0, 4.45],
  ];
  const pts = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])]
    .map(([x, y]) => [cx + x * u, top + y * u]);
  const path = new Path2D();
  // Smooth closed curve through the midpoints, using each point as the control point.
  const mid = (i) => { const a = pts[i % pts.length], b = pts[(i + 1) % pts.length]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const m0 = mid(0);
  path.moveTo(m0[0], m0[1]);
  for (let i = 1; i <= pts.length; i++) {
    const c = pts[i % pts.length], m = mid(i);
    path.quadraticCurveTo(c[0], c[1], m[0], m[1]);
  }
  path.closePath();
  path.moveTo(cx + 0.4 * u, top + 0.48 * u);
  path.ellipse(cx, top + 0.48 * u, 0.4 * u, 0.5 * u, 0, 0, Math.PI * 2);
  return path;
}
