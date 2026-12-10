// Race clips: short looping flipbooks of the runner at fun moments (GO, jumps, ducks, bumps, the
// finish), shown on the results card. A single photo of a jumping kid is blurry (the webcam's
// shutter is slow indoors), but in a moving clip the blur just reads as motion.
//
// How: while racing, small camera frames go into a rolling buffer (FPS a second, the last RING_S
// seconds). When a moment happens, the frames from a little before it to a little after it are
// kept as JPEGs, so a clip has the run-up as well as the jump. Nothing is encoded as video until a
// grown-up taps Save: then the browser's own recorder (MediaRecorder) plays the clips into a short
// video file (MP4 where the browser can, else WebM).
//
// Everything stays in this browser's memory, is never sent anywhere, and is dropped when the next
// race starts. Settings → Race photos turns it off.

import { settings } from '../../engine/settings.js';

const FPS = 12; // frames a second, captured and played back
const FW = 640; // frame width (height follows the camera's shape)
const RING_S = 1.0; // seconds of recent frames kept, for the run-up before a moment
// Seconds of clip before and after each moment (snap's time plus its delay).
const WINDOW = { go: [0.6, 0.9], jump: [0.7, 0.7], duck: [0.7, 0.6], bump: [0.6, 0.6], finish: [0.6, 0.8], win: [0.6, 1.0] };
const HOLD = 4; // frames to hold the last picture before a clip loops
const MAX_CLIPS = 24; // a long race keeps at most this many, then picks a few to show
const SHOW = 6;
const MIMES = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

const STYLE = `
.jr-photos { display: flex; flex-wrap: wrap; justify-content: center; gap: 1vh; margin-top: 1.5vh; max-width: min(46vw, 620px); }
.jr-photo { position: relative; padding: 0; border: 4px solid #fff; border-radius: 10px; background: #000; cursor: zoom-in;
  box-shadow: 0 4px 14px rgba(0,0,0,.45); transform: rotate(var(--r)); animation: jr-photo-in .5s cubic-bezier(.2,1.5,.4,1) both; }
.jr-photo img { display: block; height: min(9vh, 100px); min-width: min(12vh, 133px); width: auto; border-radius: 6px; }
.jr-photo:hover { transform: rotate(0) scale(1.06); z-index: 1; }
.jr-photo-tag, .jr-lightbox-tag { position: absolute; left: 6%; bottom: 8%; padding: .1em .45em; border-radius: .4em;
  background: rgba(20, 70, 30, .85); color: #ffe14d; font-weight: 800; font-size: min(1.8vh, 15px); pointer-events: none; }
.jr-photos-save { margin-top: 1.2vh; background: none; border: 0; color: var(--ma-muted, #b8c2d6); font: inherit;
  font-size: clamp(14px, 2vh, 20px); text-decoration: underline; cursor: pointer; }
.jr-photos-save:disabled { text-decoration: none; cursor: progress; }
.jr-lightbox { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; gap: 2vh; align-content: center;
  background: rgba(5, 8, 20, .88); animation: ma-finish-fade .2s ease-out; }
.jr-lightbox-pic { position: relative; }
.jr-lightbox img { display: block; max-width: 90vw; max-height: 74vh; border: 8px solid #fff; border-radius: 14px; box-shadow: 0 10px 40px rgba(0,0,0,.6); }
.jr-lightbox-tag { font-size: min(4vh, 34px); }
.jr-lightbox-btns { display: flex; gap: 16px; }
.jr-lightbox-btns button { font: inherit; font-size: clamp(18px, 2.6vh, 26px); font-weight: 700; padding: 12px 26px;
  border-radius: 999px; border: 0; cursor: pointer; color: #10202a; background: #dfe6ef; }
.jr-lightbox-btns button.jr-save { background: #ffe14d; }
.jr-lightbox-btns button:disabled { cursor: progress; opacity: .8; }
/* With clips on the card, a smaller medal and banana count leave room for the buttons. */
.ma-finish-card:has(.jr-photos) .jr-prize svg.medal { width: min(15vh, 140px); }
.ma-finish-card:has(.jr-photos) .jr-bn { font-size: min(10vh, 90px); }
.ma-finish-card:has(.jr-photos) .jr-bn img { width: min(10vh, 100px); }
@keyframes jr-photo-in { from { transform: scale(.3) rotate(0); opacity: 0; } }
`;

const CAPTION = { go: 'Go!', jump: 'Jump!', duck: 'Duck!', bump: 'Whoops!', finish: 'Finish!', win: 'I won!' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class RacePhotos {
  constructor(engine) {
    this.engine = engine;
    this.ring = []; // recent frames: { t, c (canvas), p (JPEG promise, once a clip keeps it) }
    this.pool = []; // spare frame canvases
    this.clips = []; // { kind, t, end, parts: [JPEG promises], urls, ready }
    this.pending = [];
    this.recording = true;
    this.lastGrab = -1;
    this.players = new Set(); // <img> loops on screen: { img, clip, i }
    this.timer = null;
    if (!document.querySelector('style[data-jr-photos]')) {
      const s = document.createElement('style');
      s.dataset.jrPhotos = '';
      s.textContent = STYLE;
      document.head.appendChild(s);
    }
  }

  get on() { return settings.photos !== false; }

  // A new race: forget the last race's clips and start filming again.
  reset() {
    this._stopPlayers();
    this.closeLightbox();
    for (const c of this.clips) for (const u of c.urls || []) URL.revokeObjectURL(u);
    for (const f of this.ring) this.pool.push(f.c);
    this.ring = [];
    this.clips = [];
    this.pending = [];
    this.recording = true;
    this.lastGrab = -1;
  }

  // Keep a clip around the moment `delay` seconds from now (game time), e.g. the top of a jump.
  // Unique kinds (go, finish) are only kept once.
  snap(kind, now, delay = 0) {
    if (!this.on || !this.recording || this.clips.length + this.pending.length >= MAX_CLIPS) return;
    if (['go', 'finish', 'win'].includes(kind) && [...this.clips, ...this.pending].some((s) => s.kind === kind)) return;
    this.pending.push({ kind, at: now + delay });
  }

  // Every frame: film, start the clips whose moment has come, and fill the open ones.
  update(now) {
    if (!this.on || !this.recording) return;
    let frame = null;
    if (now - this.lastGrab >= 1 / FPS - 0.004) frame = this._grab(now);
    for (const p of this.pending.filter((q) => q.at <= now)) {
      const [pre, post] = WINDOW[p.kind] || [0.6, 0.6];
      const clip = { kind: p.kind, t: p.at, end: p.at + post, parts: [], urls: null, ready: null };
      for (const f of this.ring) if (f.t >= p.at - pre && f !== frame) clip.parts.push(this._keep(f));
      this.clips.push(clip);
    }
    this.pending = this.pending.filter((q) => q.at > now);
    for (const clip of this.clips) {
      if (clip.ready) continue;
      if (frame && frame.t <= clip.end + 0.001) clip.parts.push(this._keep(frame));
      if (now >= clip.end) this._close(clip);
    }
  }

  _source() {
    const v = this.engine.video;
    if (v && v.readyState >= 2 && v.videoWidth) return { src: v, w: v.videoWidth, h: v.videoHeight, mirror: true };
    // No camera (the ?sim=1 test body): the game screen instead.
    const c = this.engine.canvas;
    return c?.width ? { src: c, w: c.width, h: c.height, mirror: false } : null;
  }

  _grab(now) {
    const s = this._source();
    if (!s) return null;
    this.lastGrab = now;
    const h = Math.round((FW * s.h) / s.w);
    const c = this.pool.pop() || document.createElement('canvas');
    if (c.width !== FW || c.height !== h) { c.width = FW; c.height = h; }
    const g = c.getContext('2d');
    g.save();
    if (s.mirror) { g.translate(FW, 0); g.scale(-1, 1); } // like a mirror, the way the kid sees themself
    g.drawImage(s.src, 0, 0, FW, h);
    g.restore();
    const f = { t: now, c, p: null };
    this.ring.push(f);
    // Frames older than the run-up go back to the pool (a kept frame's JPEG was already copied).
    while (this.ring.length && now - this.ring[0].t > RING_S) this.pool.push(this.ring.shift().c);
    return f;
  }

  // toBlob copies the canvas as it is now, so the canvas can be reused straight after.
  _keep(f) {
    if (!f.p) f.p = new Promise((res) => f.c.toBlob(res, 'image/jpeg', 0.85));
    return f.p;
  }

  _close(clip) {
    clip.ready = Promise.all(clip.parts).then((blobs) => {
      clip.parts = null;
      if (!this.clips.includes(clip)) return;
      clip.urls = blobs.filter(Boolean).map((b) => URL.createObjectURL(b));
    });
  }

  // Up to SHOW clips: the start and the finish, and action clips spread evenly between.
  pick() {
    const all = this.clips;
    const first = all.find((s) => s.kind === 'go');
    const last = all.find((s) => s.kind === 'win') || all.find((s) => s.kind === 'finish');
    const mid = all.filter((s) => s !== first && s !== last);
    const room = SHOW - (first ? 1 : 0) - (last ? 1 : 0);
    let chosen = mid;
    if (mid.length > room) {
      // One of each kind first (a duck, a bump…), then the rest spread evenly through the race.
      const kinds = new Set();
      chosen = mid.filter((s) => !kinds.has(s.kind) && kinds.add(s.kind)).slice(0, room);
      const rest = mid.filter((s) => !chosen.includes(s));
      const left = room - chosen.length;
      for (let i = 0; i < left; i++) chosen.push(rest[Math.round(((i + 0.5) * rest.length) / left - 0.5)]);
      chosen.sort((a, b) => a.t - b.t);
    }
    return [first, ...new Set(chosen), last].filter(Boolean);
  }

  // ---------- playback ----------
  // One timer steps every clip on screen; each holds its last picture a moment before looping.
  _play(img, clip) {
    const pl = { img, clip, i: 0 };
    this.players.add(pl);
    if (!this.timer) {
      this.timer = setInterval(() => {
        for (const q of this.players) {
          if (!q.img.isConnected) { this.players.delete(q); continue; }
          const u = q.clip.urls;
          if (!u?.length) continue;
          q.i = (q.i + 1) % (u.length + HOLD);
          const src = u[Math.min(q.i, u.length - 1)];
          if (q.img.src !== src) q.img.src = src;
        }
        if (!this.players.size) this._stopPlayers();
      }, 1000 / FPS);
    }
  }

  _stopPlayers() {
    clearInterval(this.timer);
    this.timer = null;
    this.players.clear();
  }

  // The strip of clips for the results card, or null when there are none. Filming stops here.
  buildGallery() {
    this.recording = false;
    this.pending = [];
    for (const c of this.clips) if (!c.ready) this._close(c);
    const clips = this.pick().filter((c) => c.parts?.length || c.urls?.length);
    if (!clips.length) return null;
    const box = document.createElement('div');
    const row = document.createElement('div');
    row.className = 'jr-photos';
    clips.forEach((s, i) => {
      const b = document.createElement('button');
      b.className = 'jr-photo';
      b.style.setProperty('--r', `${(i % 2 ? 1 : -1) * (2 + (i % 3))}deg`);
      b.style.animationDelay = `${0.4 + i * 0.12}s`;
      b.setAttribute('aria-label', `Photo: ${CAPTION[s.kind] || ''}`);
      const img = document.createElement('img');
      img.alt = '';
      const tag = document.createElement('span');
      tag.className = 'jr-photo-tag';
      tag.textContent = CAPTION[s.kind] || '';
      b.append(img, tag);
      s.ready.then(() => { if (s.urls?.length) { img.src = s.urls[0]; this._play(img, s); } });
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => { e.stopPropagation(); this.openLightbox(clips, i); });
      row.appendChild(b);
    });
    box.appendChild(row);
    if (this._mime()) {
      const save = document.createElement('button');
      save.className = 'jr-photos-save';
      save.textContent = 'Save race video';
      save.addEventListener('pointerdown', (e) => e.stopPropagation());
      save.addEventListener('click', (e) => {
        e.stopPropagation();
        this._save(clips, 2, save, 'race');
      });
      box.appendChild(save);
    }
    return box;
  }

  // ---------- saving ----------
  _mime() {
    if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) return null;
    return MIMES.find((m) => MediaRecorder.isTypeSupported(m)) || null;
  }

  // Plays the clips (each `loops` times) into a canvas the browser records, in real time.
  async _record(clips, loops, onProgress) {
    const mime = this._mime();
    if (!mime) return null;
    await Promise.all(clips.map((c) => c.ready));
    const seq = [];
    for (const clip of clips) {
      const imgs = await Promise.all((clip.urls || []).map((u) => { const im = new Image(); im.src = u; return im.decode().then(() => im, () => null); }));
      const ok = imgs.filter(Boolean);
      if (!ok.length) continue;
      for (let l = 0; l < loops; l++) for (let k = 0; k < ok.length + HOLD; k++) seq.push({ im: ok[Math.min(k, ok.length - 1)], kind: clip.kind });
    }
    if (!seq.length) return null;
    const c = document.createElement('canvas');
    c.width = seq[0].im.naturalWidth; c.height = seq[0].im.naturalHeight;
    const g = c.getContext('2d');
    this._drawFrame(g, seq[0], c.width, c.height);
    const stream = c.captureStream(FPS);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    const stopped = new Promise((r) => { rec.onstop = r; });
    rec.start();
    const t0 = performance.now();
    for (let i = 0; i < seq.length; i++) {
      this._drawFrame(g, seq[i], c.width, c.height);
      onProgress?.(i / seq.length);
      // Keep to the frame clock even if a timer runs late.
      await sleep(Math.max(0, t0 + ((i + 1) * 1000) / FPS - performance.now()));
    }
    rec.stop();
    await stopped;
    stream.getTracks().forEach((tr) => tr.stop());
    const type = mime.split(';')[0];
    return { blob: new Blob(chunks, { type }), ext: type === 'video/mp4' ? 'mp4' : 'webm' };
  }

  _drawFrame(g, { im, kind }, W, h) {
    g.drawImage(im, 0, 0, W, h);
    // A jungle-green caption tag in the corner, and the game's name.
    const text = CAPTION[kind] || '';
    const fs = Math.round(h * 0.075);
    g.font = `800 ${fs}px system-ui, sans-serif`;
    g.textAlign = 'left';
    const tw = g.measureText(text).width, pad = fs * 0.5;
    const bx = fs * 0.5, by = h - fs * 2.1;
    g.fillStyle = 'rgba(20, 70, 30, 0.85)';
    g.beginPath(); g.roundRect(bx, by, tw + pad * 2, fs * 1.5, fs * 0.4); g.fill();
    g.fillStyle = '#ffe14d';
    g.textBaseline = 'middle';
    g.fillText(text, bx + pad, by + fs * 0.78);
    g.font = `700 ${Math.round(fs * 0.5)}px system-ui, sans-serif`;
    g.textAlign = 'right';
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillText('Jungle Run', W - fs * 0.5, h - fs * 0.6);
  }

  // Records, then downloads. `btn` shows the progress and can't be pressed twice.
  async _save(clips, loops, btn, name) {
    if (this.saving) return;
    this.saving = true;
    const label = btn.textContent;
    btn.disabled = true;
    try {
      const out = await this._record(clips, loops, (k) => { btn.textContent = `Making video… ${Math.round(k * 100)}%`; });
      if (out) this._download(out.blob, `${this._stamp()}-${name}.${out.ext}`);
    } finally {
      this.saving = false;
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  _stamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `jungle-run-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  }

  _download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  // ---------- big view ----------
  openLightbox(clips, i) {
    this.closeLightbox();
    const s = clips[i];
    const el = document.createElement('div');
    el.className = 'jr-lightbox';
    el.dataset.modal = ''; // hands can't pick the race buttons behind it
    el.innerHTML = `<div class="jr-lightbox-pic"><img alt=""><span class="jr-lightbox-tag"></span></div>
      <div class="jr-lightbox-btns">${this._mime() ? '<button type="button" class="jr-save">Save video</button>' : ''}<button type="button" class="jr-close">Close</button></div>`;
    const img = el.querySelector('img');
    el.querySelector('.jr-lightbox-tag').textContent = CAPTION[s.kind] || '';
    s.ready.then(() => { if (s.urls?.length) { img.src = s.urls[0]; this._play(img, s); } });
    const save = el.querySelector('.jr-save');
    save?.addEventListener('click', (e) => { e.stopPropagation(); this._save([s], 3, save, s.kind); });
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('click', () => { if (!this.saving) this.closeLightbox(); });
    this.engine.ui.gameLayer.appendChild(el);
    this.lightbox = el;
  }

  closeLightbox() {
    this.lightbox?.remove();
    this.lightbox = null;
  }
}
