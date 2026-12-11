// Test Lab: flashlight. Shows the camera with what the detector sees (games/test-lab/flashlight.js):
// hot pixels, blobs and why each was kept or dropped, the reach circle around each hand, on/off
// per hand, a 10-second chart, and an event log. Sliders tune the detector live (saved on this
// device). "Run accuracy test" beeps ON/OFF prompts and scores how quickly and cleanly the
// detector follows. Mouse only: the buttons are not hand-hover buttons, so waving the flashlight
// around never presses them.
//
// Simulator (?sim=1): there is no camera, so a made-up dark room is analysed instead, with a
// ceiling light (top left, learned as background) and a flashlight in the right hand that Q
// (or the Fake flashlight box) turns on and off.

import { FlashlightDetector, DEFAULTS } from './flashlight.js';

const STORE = 'moveArcade.testLab.flashlight';
const HISTORY = 10; // seconds of chart
const TRIALS = 10;
const TIMEOUT = 6; // s to follow a prompt before it counts as missed
const HOLD = 1.5; // s the state must then stay put (flips counted)

const SLIDERS = [
  ['hot', 'Hot luma', 200, 255, 1],
  ['tint', 'Colour slack', 0, 120, 5],
  ['minArea', 'Min area px', 1, 80, 1],
  ['maxFrac', 'Max area %', 0.005, 0.15, 0.005, (v) => (v * 100).toFixed(1)],
  ['minFill', 'Min fill', 0, 1, 0.05],
  ['contrast', 'Ring contrast', 0, 120, 5],
  ['reach', 'Hand reach', 0.3, 3, 0.1],
  ['onFrames', 'On after frames', 1, 10, 1],
  ['offFrames', 'Off after frames', 1, 20, 1],
  ['width', 'Analysis width', 160, 640, 32],
];

export const flashlightTest = {
  id: 'flashlight',
  title: 'Flashlight on / off',

  start(engine, layer) {
    this.engine = engine;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch {}
    this.det = new FlashlightDetector(saved);
    this.canvas = document.createElement('canvas');
    this.actx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.maskCanvas = document.createElement('canvas');
    this.res = null;
    this.history = [];
    this.log = [];
    this.lastSerial = -1;
    this.ms = 0;
    this.fps = 0;
    this._fpsN = 0;
    this._fpsT = 0;
    this.fake = false;
    this.run = null; // accuracy test in progress
    this.result = null;
    this.prev = { left: false, right: false, loose: false, on: false };
    this.guide = { step: 0, held: 0 };
    this._guideLast = null;
    this._buildPanel(layer);
    this._onKey = (e) => {
      if (engine.sim && (e.key === 'q' || e.key === 'Q') && !e.repeat) { this.fake = !this.fake; this.fakeBox.checked = this.fake; }
    };
    addEventListener('keydown', this._onKey);
  },

  stop() {
    removeEventListener('keydown', this._onKey);
    this._exposure(false);
    this.audio?.close?.();
  },

  // ---------- panel ----------
  _buildPanel(layer) {
    const p = this.det.p;
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;right:10px;top:66px;width:270px;max-height:calc(100vh - 76px);overflow:auto;' // below the gear
      + 'background:rgba(10,14,24,.86);border:1px solid rgba(255,255,255,.2);border-radius:12px;padding:10px 12px;'
      + 'font:13px/1.35 system-ui,sans-serif;color:#dfe6f3;pointer-events:auto';
    const btn = 'display:block;width:100%;margin:4px 0;padding:7px;border-radius:8px;border:1px solid rgba(255,255,255,.3);'
      + 'background:#1d2740;color:#fff;font:inherit;cursor:pointer';
    el.innerHTML = `
      <b style="font-size:15px">Flashlight test · hand-local v2</b>
      <section style="margin:10px 0;padding:10px;background:#101c32;border-radius:8px" aria-label="Flashlight calibration">
        <b data-guide-title></b>
        <p data-guide-text style="margin:8px 0"></p>
        <div data-guide-status role="status" style="color:#a7f3d0;min-height:36px"></div>
        <button data-act="guide" style="${btn}">Begin calibration</button>
        <button data-act="retry" style="${btn}" hidden>Repeat 10-prompt check</button>
      </section>
      <details><summary style="cursor:pointer;padding:8px 0">Advanced detector controls</summary>
      <button data-act="run" style="${btn};background:#2563eb">Run accuracy test</button>
      <button data-act="exposure" style="${btn}">Camera exposure: auto</button>
      <button data-act="relearn" style="${btn}">Forget background lights</button>
      <button data-act="clear" style="${btn}">Clear log</button>
      <label data-sim style="display:none;margin:4px 0"><input type="checkbox" data-fake> Fake flashlight (Q)</label>
      <div data-sliders></div>
      <button data-act="defaults" style="${btn}">Reset sliders</button>
      <div data-cam style="color:#8b97ad;margin-top:6px"></div></details>`;
    const box = el.querySelector('[data-sliders]');
    for (const [key, name, min, max, step, fmt = (v) => v] of SLIDERS) {
      const row = document.createElement('label');
      row.style.cssText = 'display:block;margin:6px 0 0';
      row.innerHTML = `<span style="display:flex;justify-content:space-between"><span>${name}</span><b></b></span>
        <input type="range" min="${min}" max="${max}" step="${step}" style="width:100%">`;
      const input = row.querySelector('input'), out = row.querySelector('b');
      const show = () => { out.textContent = fmt(p[key]); input.value = p[key]; };
      input.addEventListener('input', () => { p[key] = Number(input.value); show(); this._save(); });
      row._show = show;
      show();
      box.appendChild(row);
    }
    el.querySelector('[data-act=run]').onclick = () => this._startRun();
    el.querySelector('[data-act=relearn]').onclick = () => { this.det.static?.fill(0); this._note('Background lights forgotten'); };
    el.querySelector('[data-act=clear]').onclick = () => { this.log = []; this.result = null; };
    el.querySelector('[data-act=defaults]').onclick = () => {
      Object.assign(p, DEFAULTS);
      box.querySelectorAll('label').forEach((r) => r._show());
      this._save();
    };
    this.expBtn = el.querySelector('[data-act=exposure]');
    this.expBtn.onclick = () => this._exposure(!this.lowExposure);
    this.fakeBox = el.querySelector('[data-fake]');
    this.fakeBox.onchange = () => { this.fake = this.fakeBox.checked; };
    if (this.engine.sim) el.querySelector('[data-sim]').style.display = 'block';
    this.guideTitle = el.querySelector('[data-guide-title]');
    this.guideText = el.querySelector('[data-guide-text]');
    this.guideStatus = el.querySelector('[data-guide-status]');
    this.guideBtn = el.querySelector('[data-act=guide]');
    this.retryBtn = el.querySelector('[data-act=retry]');
    this.retryBtn.onclick = () => this._startRun();
    this.guideBtn.onclick = () => {
      if (this.guide.step === 0 || this.guide.step === 5) {
        this.run = null;
        this.result = null;
        const params = this.det.p;
        this.det = new FlashlightDetector(params);
        this.det.p = params;
        this.res = null;
        this.guide = { step: 1, held: 0 };
      } else if (this.guide.step === 4) {
        this.guide = { step: 5, held: 0 };
        this._startRun();
      }
      this._guideStep(0);
    };
    this._guideStep(0);
    this.camInfo = el.querySelector('[data-cam]');
    this._describeCamera();
    layer.appendChild(el);
    this.panel = el;
  },

  // Advance only on analysed frames; a stalled camera cannot complete a step.
  _guideStep(dt) {
    const g = this.guide, r = this.res;
    const steps = [
      ['Calibrate your flashlight', 'Keep your face, shoulders and flashlight hand in the picture. Use a dim room, with enough light for the camera to see your body. Start with the flashlight OFF.'],
      ['1 / 3 · Flashlight OFF', 'Keep the flashlight off and your hand visible for 2 seconds. Move away from windows or other bright lights if LIGHT ON appears.'],
      ['2 / 3 · Flashlight ON', 'Turn it on and aim the light roughly toward the camera, beside your visible hand. Hold for 2 seconds. Keep it away from your eyes.'],
      ['3 / 3 · Flashlight OFF again', 'Turn it off. Keep your hand in view for 2 seconds so we can check that detection switches off cleanly.'],
      ['Ready to test', 'The camera followed OFF → ON → OFF. Now try 10 on/off prompts to check reliability while you move the light.'],
      ['Calibration checked', 'Follow the large ON/OFF prompts. A high beep means ON; a low beep means OFF. Your score appears when the test ends. Restart calibration if you change the room or camera position.'],
    ];
    const tracked = this.hs?.some((h) => h.visible);
    if (g.step >= 1 && g.step <= 3) {
      const match = tracked && r && (g.step === 2
        ? (r.state.left || r.state.right)
        : !r.on);
      g.held = match ? g.held + Math.min(dt, 0.2) : 0;
      if (g.held >= 2) { g.step++; g.held = 0; }
    }
    let [title, text] = steps[g.step];
    if (this.result && !this.run) {
      const x = this.result;
      title = x.hits === x.n && !x.flips ? 'Check complete · flashlight detected' : 'Check complete · needs adjustment';
      text = `${x.hits}/${x.n} prompts detected; ${x.flips} flicker${x.flips === 1 ? '' : 's'}. `
        + (x.hits === x.n && !x.flips
          ? 'Next: turn the light on and slowly move your hand left, right, up and down. LIGHT ON should stay green. Turn it off: the status should switch off.'
          : 'Next: keep your flashlight hand visible and turn the light on. Slowly move left, right, up and down; LIGHT ON should stay green. If it flickers, adjust the angle toward the camera and avoid overlapping room lights. Then repeat the check.')
        + ' You can keep testing here. Calibration does not add flashlight controls to the other games.';
    } else if (this.run) {
      title = '10-prompt check in progress';
      text = this.run.phase === 'prep' ? 'Turn the flashlight OFF and hold steady to begin.'
        : `Prompt ${this.run.i + 1} / ${TRIALS}: turn the flashlight ${this.run.want ? 'ON' : 'OFF'}. Keep your hand visible and follow the large prompt below.`;
    }
    if (this.retryBtn) this.retryBtn.hidden = !this.result || !!this.run;
    this.guideTitle.textContent = title;
    this.guideText.textContent = text;
    this.guideBtn.hidden = g.step >= 1 && g.step <= 3;
    this.guideBtn.textContent = g.step === 0 ? 'Begin calibration' : g.step === 4 ? 'Run 10-prompt check' : 'Restart calibration';
    let status = '';
    if (g.step >= 1 && g.step <= 3) {
      if (!r) status = 'Waiting for camera frames…';
      else if (!tracked) status = 'No hand tracked. Step into view and show your hand.';
      else if (g.held) status = `Good — hold steady: ${g.held.toFixed(1)} / 2 seconds`;
      else if (g.step === 2) {
        const reasons = new Set(r.blobs.map((b) => b.why));
        status = reasons.has('big') ? 'Light patch too large: angle it slightly away or move farther back.'
          : reasons.has('static') ? 'Move the light beside your hand; it overlaps a learned background light.'
          : r.lamps.length ? 'Bring the light inside the dashed circle around your hand.'
          : 'No light detected. Adjust the angle toward the lens. If needed, lower Hot luma slightly in Advanced controls.';
      } else status = 'Still seeing a light. Turn the flashlight off; move away from bright background lights.';
    }
    if (this.result && !this.run) status = '';
    if (this.engine.sim) status = 'Simulator only: use Q or Fake flashlight. This does not calibrate your real camera. ' + status;
    this.guideStatus.textContent = status;
  },

  _save() {
    try { localStorage.setItem(STORE, JSON.stringify(this.det.p)); } catch {}
  },

  _track() {
    return this.engine.video?.srcObject?.getVideoTracks?.()[0] || null;
  },

  _describeCamera() {
    const tr = this._track();
    if (!tr) { this.camInfo.textContent = 'No camera track (simulator).'; this.expBtn.disabled = true; return; }
    const c = tr.getCapabilities?.() || {}, s = tr.getSettings();
    const bits = [`${s.width}×${s.height}`];
    bits.push(c.exposureMode ? `exposure modes: ${c.exposureMode.join(', ')}` : 'no exposure control');
    if (c.exposureCompensation) bits.push(`compensation ${c.exposureCompensation.min}…${c.exposureCompensation.max}`);
    if (c.exposureTime) bits.push(`time ${c.exposureTime.min}…${c.exposureTime.max}`);
    this.camInfo.textContent = bits.join(' · ');
    this.canLowExposure = !!(c.exposureCompensation || (c.exposureMode?.includes('manual') && c.exposureTime));
    if (!this.canLowExposure) { this.expBtn.disabled = true; this.expBtn.textContent = 'Camera exposure: not adjustable'; }
  },

  // Low exposure darkens everything but the lamp, which makes it much easier to find.
  async _exposure(low) {
    const tr = this._track();
    if (!tr || !this.canLowExposure) return;
    const c = tr.getCapabilities();
    try {
      if (low) {
        const adv = c.exposureCompensation ? { exposureCompensation: c.exposureCompensation.min }
          : { exposureMode: 'manual', exposureTime: Math.max(c.exposureTime.min, Math.min(c.exposureTime.max, 50)) };
        await tr.applyConstraints({ advanced: [adv] });
      } else {
        const adv = {};
        if (c.exposureMode?.includes('continuous')) adv.exposureMode = 'continuous';
        if (c.exposureCompensation) adv.exposureCompensation = Math.max(c.exposureCompensation.min, Math.min(c.exposureCompensation.max, 0));
        await tr.applyConstraints({ advanced: [adv] });
      }
      this.lowExposure = low;
      this._note(low ? 'Exposure set low' : 'Exposure back to auto');
    } catch (err) {
      this._note(`Exposure change failed: ${err.message}`);
    }
    if (this.expBtn) this.expBtn.textContent = `Camera exposure: ${this.lowExposure ? 'low' : 'auto'}`;
  },

  _note(text) {
    this.log.unshift({ t: this.engine.t, text });
    this.log.length = Math.min(this.log.length, 8);
  },

  // ---------- frames ----------
  _newFrame(t) {
    const e = this.engine;
    // One analysis per camera frame (or per simulator pose sample).
    const serial = e.sim ? e._simLast : e.tracker?.frameSerial ?? 0;
    if (serial === this.lastSerial || (!e.sim && e.video.readyState < 2)) return false;
    this.lastSerial = serial;
    return true;
  },

  // Fill the analysis canvas with what the screen shows (mirrored, cropped to the play box), small.
  _grab(input) {
    const { W, H, hands } = input;
    const aw = Math.round(this.det.p.width), ah = Math.max(1, Math.round(aw * H / W));
    const c = this.canvas, g = this.actx;
    if (c.width !== aw || c.height !== ah) { c.width = aw; c.height = ah; }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#000';
    g.fillRect(0, 0, aw, ah);
    if (this.engine.sim) this._drawFakeRoom(g, aw, ah, hands, W);
    else {
      g.setTransform(aw / W, 0, 0, ah / H, 0, 0);
      this.engine.view.drawFeed(g, this.engine.video);
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
    return g.getImageData(0, 0, aw, ah);
  },

  _drawFakeRoom(g, aw, ah, hands, W) {
    const k = aw / W;
    g.fillStyle = '#2a2f38';
    g.fillRect(0, 0, aw, ah);
    for (let i = 0; i < 300; i++) { // sensor noise
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`;
      g.fillRect(Math.random() * aw, Math.random() * ah, 2, 2);
    }
    const lamp = (x, y, r) => {
      const grd = g.createRadialGradient(x, y, 0, x, y, r * 3);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.3, 'rgba(255,255,255,1)');
      grd.addColorStop(0.45, 'rgba(255,240,200,0.6)');
      grd.addColorStop(1, 'rgba(255,240,200,0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(x, y, r * 3, 0, Math.PI * 2); g.fill();
    };
    lamp(aw * 0.12, ah * 0.1, aw * 0.012); // ceiling light
    const h = hands.right;
    if (this.fake && h.visible) lamp(h.x * k, h.y * k - aw * 0.02, aw * 0.01);
  },

  update(dt, input) {
    const { t, W, hands, view } = input;
    if (!this._newFrame(t)) { this._runStep(t); return; }
    const img = this._grab(input);
    const k = img.width / W;
    const scale = view.scale && view.box ? view.scale * (img.width / view.box.w) : img.height * 0.18;
    const hs = ['left', 'right'].map((side) => ({ side, x: hands[side].x * k, y: hands[side].y * k, visible: hands[side].visible }));
    const t0 = performance.now();
    this.res = this.det.analyze(img.data, img.width, img.height, hs, scale);
    this.ms = this.ms * 0.9 + (performance.now() - t0) * 0.1;
    this.k = k;
    this.scale = scale;
    this.hs = hs;
    this._fpsN++;
    if (t - this._fpsT >= 1) { this.fps = this._fpsN / (t - this._fpsT); this._fpsN = 0; this._fpsT = t; }
    this._drawMask(img.width, img.height);

    const st = this.res.state;
    for (const side of ['left', 'right', 'loose']) {
      if (st[side] !== this.prev[side]) this._note(`${side === 'loose' ? 'No hand' : side[0].toUpperCase() + side.slice(1) + ' hand'}: ${st[side] ? 'ON' : 'off'}`);
      this.prev[side] = st[side];
    }
    if (this.res.on !== this.prev.on && this.run?.phase === 'hold') this.run.flips++;
    this.prev.on = this.res.on;

    const area = (side) => this.det.hands[side].lamp?.area || 0;
    this.history.push({ t, l: area('left'), r: area('right'), x: area('loose'), on: this.res.on });
    while (this.history.length && this.history[0].t < t - HISTORY) this.history.shift();
    this._guideStep(this._guideLast == null ? 0 : t - this._guideLast);
    this._guideLast = t;
    this._runStep(t);
  },

  _drawMask(w, h) {
    const c = this.maskCanvas;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; this.maskImg = c.getContext('2d').createImageData(w, h); }
    const d = this.maskImg.data, m = this.det.mask, s = this.det.static;
    for (let i = 0, j = 0; i < m.length; i++, j += 4) {
      const bg = s[i] > 0.5;
      d[j] = m[i] ? 255 : bg ? 120 : 0;
      d[j + 1] = m[i] ? (bg ? 80 : 255) : 0;
      d[j + 2] = m[i] ? (bg ? 80 : 255) : 0;
      d[j + 3] = m[i] || bg ? 255 : 90;
    }
    c.getContext('2d').putImageData(this.maskImg, 0, 0);
  },

  // ---------- accuracy test ----------
  _beep(high) {
    try {
      this.audio ||= new AudioContext();
      const a = this.audio, o = a.createOscillator(), g = a.createGain();
      o.frequency.value = high ? 880 : 330;
      g.gain.setValueAtTime(0.0001, a.currentTime);
      g.gain.exponentialRampToValueAtTime(0.3, a.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.25);
      o.connect(g).connect(a.destination);
      o.start(); o.stop(a.currentTime + 0.3);
    } catch {}
  },

  _startRun() {
    this.result = null;
    this.run = { phase: 'prep', i: -1, want: false, since: this.engine.t, trials: [], flips: 0 };
    this._note('Accuracy test: turn the flashlight off to begin');
    this._guideStep(0);
  },

  _prompt(t) {
    const r = this.run;
    r.i++;
    if (r.i >= TRIALS) return this._finishRun();
    r.want = r.i % 2 === 0; // ON, OFF, ON, ...
    r.phase = 'wait';
    r.since = t;
    r.flips = 0;
    this._beep(r.want);
    this._guideStep(0);
  },

  _runStep(t) {
    const r = this.run;
    if (!r || !this.res) return;
    const on = this.res.on;
    if (r.phase === 'prep') {
      // Off and steady for a second, then the first prompt.
      if (on) r.since = t;
      else if (t - r.since > 1) this._prompt(t);
    } else if (r.phase === 'wait') {
      if (on === r.want) {
        r.trial = { want: r.want, latency: t - r.since, flips: 0 };
        r.phase = 'hold'; r.flips = 0; r.since = t;
      } else if (t - r.since > TIMEOUT) {
        r.trials.push({ want: r.want, latency: null, flips: 0 });
        r.phase = 'gap'; r.since = t; r.gap = 0.5;
      }
    } else if (r.phase === 'hold') {
      if (t - r.since > HOLD) {
        r.trial.flips = r.flips;
        r.trials.push(r.trial);
        r.phase = 'gap'; r.since = t; r.gap = 0.8 + Math.random() * 1.2;
      }
    } else if (r.phase === 'gap' && t - r.since > r.gap) this._prompt(t);
  },

  _finishRun() {
    const tr = this.run.trials;
    const hits = tr.filter((x) => x.latency != null);
    const lat = (want) => {
      const v = hits.filter((x) => x.want === want).map((x) => x.latency).sort((a, b) => a - b);
      return v.length ? v[(v.length - 1) >> 1] : null;
    };
    this.result = {
      hits: hits.length, n: tr.length,
      onMed: lat(true), offMed: lat(false),
      flips: tr.reduce((s, x) => s + x.flips, 0),
    };
    this.run = null;
    this._guideStep(0);
    const f = (v) => (v == null ? '–' : `${v.toFixed(2)} s`);
    this._note(`Result: ${this.result.hits}/${this.result.n} followed, median ON ${f(this.result.onMed)}, OFF ${f(this.result.offMed)}, flicker ${this.result.flips}`);
    console.log('Flashlight accuracy test', { params: { ...this.det.p }, trials: tr, result: this.result });
  },

  // ---------- drawing ----------
  render(ctx, input) {
    const { W, H } = input;
    const e = this.engine;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (e.sim) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.canvas, 0, 0, W, H);
    } else e.view.drawFeed(ctx, e.video);

    const res = this.res;
    if (!res) return;
    const s = 1 / this.k;
    ctx.save();
    ctx.lineWidth = 2;
    ctx.font = '13px system-ui, sans-serif';
    for (const b of res.blobs) {
      if (b.area < Math.max(3, this.det.p.minArea / 2)) continue;
      const x = b.x0 * s - 4, y = b.y0 * s - 4, w = (b.x1 - b.x0 + 1) * s + 8, h = (b.y1 - b.y0 + 1) * s + 8;
      const color = b.lamp ? (b.hand ? '#facc15' : '#fb923c') : 'rgba(160,170,190,.7)';
      ctx.strokeStyle = color;
      ctx.lineWidth = b.lamp ? 3 : 1;
      ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = color;
      const tag = b.lamp ? `${b.hand || 'no hand'} ${b.area}px` : `${b.why} ${b.area}px`;
      ctx.fillText(`${tag} fill ${b.fill.toFixed(2)} Δ${Math.round(b.luma - b.ring)}`, x, y - 4);
    }
    for (const h of this.hs) {
      if (!h.visible) continue;
      const on = this.det.hands[h.side].on;
      ctx.strokeStyle = on ? '#4ade80' : 'rgba(255,255,255,.45)';
      ctx.lineWidth = on ? 4 : 2;
      ctx.setLineDash(on ? [] : [8, 8]);
      ctx.beginPath();
      ctx.arc(h.x * s, h.y * s, this.det.reachPx * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = on ? '#4ade80' : '#fff';
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${h.side.toUpperCase()} ${on ? 'ON' : 'off'}`, h.x * s, h.y * s - this.det.reachPx * s - 8);
      ctx.textAlign = 'left';
      ctx.font = '13px system-ui, sans-serif';
    }
    ctx.restore();

    this._drawStatus(ctx, W, H);
    this._drawChart(ctx, W, H);
    this._drawPrompt(ctx, W, H);
  },

  _drawStatus(ctx, W, H) {
    const res = this.res, on = res.on;
    const st = res.state;
    ctx.save();
    ctx.fillStyle = on ? 'rgba(34,197,94,.9)' : 'rgba(30,41,59,.9)';
    ctx.beginPath(); ctx.roundRect(14, 14, 230, 64, 14); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(on ? 'LIGHT ON' : 'light off', 28, 58);
    const which = [st.left && 'left hand', st.right && 'right hand', st.loose && 'no hand tracked'].filter(Boolean).join(', ');
    ctx.font = '13px ui-monospace, monospace';
    const lines = [
      which ? `in: ${which}` : !this.hs?.some((h) => h.visible) ? 'Show your flashlight hand: no hand tracked' : '',
      `analysis ${this.canvas.width}×${this.canvas.height} @ ${this.fps.toFixed(0)} fps, ${this.ms.toFixed(1)} ms`,
      `hot px ${res.hot}   blobs ${res.blobs.length}   lamps ${res.lamps.length}`,
      '',
      ...this.log.map((l) => `${l.t.toFixed(1).padStart(7)}  ${l.text}`),
    ];
    const y0 = 98;
    ctx.fillStyle = 'rgba(10,14,24,.7)';
    ctx.fillRect(14, y0 - 16, 470, lines.length * 17 + 10);
    ctx.fillStyle = '#e2e8f0';
    lines.forEach((l, i) => ctx.fillText(l, 22, y0 + i * 17));
    // Hot-pixel map: white = hot, red = learned background light.
    const mw = 200, mh = mw * this.maskCanvas.height / this.maskCanvas.width;
    const my = y0 + lines.length * 17 + 4;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.maskCanvas, 14, my, mw, mh);
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.strokeRect(14, my, mw, mh);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('hot pixels (red: background)', 14, my + mh + 14);
    ctx.restore();
  },

  _drawChart(ctx, W, H) {
    const hist = this.history;
    if (hist.length < 2) return;
    const x0 = 14, w = Math.min(W - 310, 700), h = 90, y0 = H - h - 14;
    const tEnd = hist[hist.length - 1].t;
    const X = (t) => x0 + w * (1 - (tEnd - t) / HISTORY);
    const maxA = Math.max(20, ...hist.map((p) => Math.max(p.l, p.r, p.x)));
    ctx.save();
    ctx.fillStyle = 'rgba(10,14,24,.75)';
    ctx.fillRect(x0, y0, w, h);
    // On band
    ctx.fillStyle = 'rgba(74,222,128,.35)';
    for (let i = 1; i < hist.length; i++) if (hist[i].on) ctx.fillRect(X(hist[i - 1].t), y0, X(hist[i].t) - X(hist[i - 1].t) + 0.5, h);
    const line = (key, color) => {
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
      hist.forEach((p, i) => { const y = y0 + h - (p[key] / maxA) * (h - 8); i ? ctx.lineTo(X(p.t), y) : ctx.moveTo(X(p.t), y); });
      ctx.stroke();
    };
    line('l', '#60a5fa');
    line('r', '#f472b6');
    line('x', '#fb923c');
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`lamp area (max ${maxA}px): left blue, right pink, no-hand orange; green = ON. Last ${HISTORY} s`, x0 + 6, y0 + 14);
    ctx.restore();
  },

  _drawPrompt(ctx, W, H) {
    const r = this.run;
    let text = null, color = '#fff';
    if (r?.phase === 'prep') text = 'Turn the flashlight OFF to begin';
    else if (r && r.i >= 0) {
      text = `${r.i + 1}/${TRIALS}  Turn it ${r.want ? 'ON' : 'OFF'}`;
      color = r.want ? '#facc15' : '#93c5fd';
      if (r.phase === 'hold' || r.phase === 'gap') text += '  ✓';
    } else if (this.result) {
      const f = (v) => (v == null ? '–' : `${v.toFixed(2)} s`);
      const x = this.result;
      text = `${x.hits}/${x.n} followed · ON ${f(x.onMed)} · OFF ${f(x.offMed)} · flicker ${x.flips}`;
      color = x.hits === x.n && !x.flips ? '#4ade80' : '#fbbf24';
    }
    if (!text) return;
    ctx.save();
    // Bottom middle, above the chart: clear of the status box (top left) and the panel (right).
    const size = Math.round(Math.min(40, W / 26)), y = H - 130;
    ctx.font = `bold ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    const tw = ctx.measureText(text).width + 40, cx = Math.max(tw / 2 + 10, (W - 290) / 2);
    ctx.fillStyle = 'rgba(10,14,24,.85)';
    ctx.beginPath(); ctx.roundRect(cx - tw / 2, y - size * 1.1, tw, size * 1.6, 16); ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(text, cx, y + size * 0.15);
    ctx.restore();
  },
};
