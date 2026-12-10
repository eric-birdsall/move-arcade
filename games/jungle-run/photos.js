// Race photos: camera snapshots of the runner at fun moments (GO, jumps, ducks, the finish),
// shown on the results card. They stay in this browser's memory only, are never sent anywhere,
// and are dropped when the next race starts; a grown-up can tap one to see it big and save it.
// Settings → Race photos turns them off.

import { settings } from '../../engine/settings.js';

const W = 960; // saved photo width (height follows the camera's shape)
const MAX_SHOTS = 24; // a long race keeps at most this many, then picks a few to show
const SHOW = 6;

const STYLE = `
.jr-photos { display: flex; flex-wrap: wrap; justify-content: center; gap: 1vh; margin-top: 1.5vh; max-width: min(46vw, 620px); }
.jr-photo { position: relative; padding: 0; border: 4px solid #fff; border-radius: 10px; background: #000; cursor: zoom-in;
  box-shadow: 0 4px 14px rgba(0,0,0,.45); transform: rotate(var(--r)); animation: jr-photo-in .5s cubic-bezier(.2,1.5,.4,1) both; }
.jr-photo img { display: block; height: min(9vh, 100px); width: auto; border-radius: 6px; }
.jr-photo:hover { transform: rotate(0) scale(1.06); z-index: 1; }
.jr-photos-save { margin-top: 1.2vh; background: none; border: 0; color: var(--ma-muted, #b8c2d6); font: inherit;
  font-size: clamp(14px, 2vh, 20px); text-decoration: underline; cursor: pointer; }
.jr-lightbox { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; gap: 2vh; align-content: center;
  background: rgba(5, 8, 20, .88); animation: ma-finish-fade .2s ease-out; }
.jr-lightbox img { max-width: 90vw; max-height: 74vh; border: 8px solid #fff; border-radius: 14px; box-shadow: 0 10px 40px rgba(0,0,0,.6); }
.jr-lightbox-btns { display: flex; gap: 16px; }
.jr-lightbox-btns a, .jr-lightbox-btns button { font: inherit; font-size: clamp(18px, 2.6vh, 26px); font-weight: 700; padding: 12px 26px;
  border-radius: 999px; border: 0; cursor: pointer; text-decoration: none; color: #10202a; background: #ffe14d; }
.jr-lightbox-btns button { background: #dfe6ef; }
/* With photos on the card, a smaller medal and banana count leave room for the buttons. */
.ma-finish-card:has(.jr-photos) .jr-prize svg.medal { width: min(15vh, 140px); }
.ma-finish-card:has(.jr-photos) .jr-bn { font-size: min(10vh, 90px); }
.ma-finish-card:has(.jr-photos) .jr-bn img { width: min(10vh, 100px); }
@keyframes jr-photo-in { from { transform: scale(.3) rotate(0); opacity: 0; } }
`;

const CAPTION = { go: 'Go!', jump: 'Jump!', duck: 'Duck!', bump: 'Whoops!', finish: 'Finish!', win: 'I won!' };

export class RacePhotos {
  constructor(engine) {
    this.engine = engine;
    this.shots = [];
    this.pending = [];
    if (!document.querySelector('style[data-jr-photos]')) {
      const s = document.createElement('style');
      s.dataset.jrPhotos = '';
      s.textContent = STYLE;
      document.head.appendChild(s);
    }
  }

  get on() { return settings.photos !== false; }

  // A new race: forget the last race's photos.
  reset() {
    for (const s of this.shots) URL.revokeObjectURL(s.url);
    this.shots = [];
    this.pending = [];
    this.closeLightbox();
  }

  // Take a photo `delay` seconds from now (game time), e.g. at the top of a jump.
  // Unique kinds (go, finish) are only taken once.
  snap(kind, now, delay = 0) {
    if (!this.on || this.shots.length + this.pending.length >= MAX_SHOTS) return;
    if (['go', 'finish', 'win'].includes(kind) && [...this.shots, ...this.pending].some((s) => s.kind === kind)) return;
    this.pending.push({ kind, at: now + delay });
  }

  update(now) {
    if (!this.pending.length) return;
    const due = this.pending.filter((p) => p.at <= now);
    if (!due.length) return;
    this.pending = this.pending.filter((p) => p.at > now);
    for (const p of due) this._take(p.kind, now);
  }

  _source() {
    const v = this.engine.video;
    if (v && v.readyState >= 2 && v.videoWidth) return { src: v, w: v.videoWidth, h: v.videoHeight, mirror: true };
    // No camera (the ?sim=1 test body): a picture of the game screen instead.
    const c = this.engine.canvas;
    return c?.width ? { src: c, w: c.width, h: c.height, mirror: false } : null;
  }

  _take(kind, now) {
    const s = this._source();
    if (!s) return;
    const h = Math.round((W * s.h) / s.w);
    const c = document.createElement('canvas');
    c.width = W; c.height = h;
    const g = c.getContext('2d');
    g.save();
    if (s.mirror) { g.translate(W, 0); g.scale(-1, 1); } // like a mirror, the way the kid sees themself
    g.drawImage(s.src, 0, 0, W, h);
    g.restore();
    // A jungle-green caption tag in the corner.
    const text = CAPTION[kind] || '';
    const fs = Math.round(h * 0.075);
    g.font = `800 ${fs}px system-ui, sans-serif`;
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
    const shot = { kind, t: now, url: null };
    this.shots.push(shot);
    c.toBlob((b) => {
      if (!b || !this.shots.includes(shot)) return;
      shot.url = URL.createObjectURL(b);
      shot.onReady?.();
    }, 'image/jpeg', 0.88);
  }

  // Up to SHOW photos: the start and the finish, and action shots spread evenly between.
  pick() {
    const all = this.shots;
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

  // The strip of photos for the results card, or null when there are none.
  buildGallery() {
    this.pending = [];
    const shots = this.pick();
    if (!shots.length) return null;
    const box = document.createElement('div');
    const row = document.createElement('div');
    row.className = 'jr-photos';
    shots.forEach((s, i) => {
      const b = document.createElement('button');
      b.className = 'jr-photo';
      b.style.setProperty('--r', `${(i % 2 ? 1 : -1) * (2 + (i % 3))}deg`);
      b.style.animationDelay = `${0.4 + i * 0.12}s`;
      b.setAttribute('aria-label', `Photo: ${CAPTION[s.kind] || ''}`);
      const img = document.createElement('img');
      img.alt = '';
      const show = () => { img.src = s.url; };
      if (s.url) show(); else s.onReady = show;
      b.appendChild(img);
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', (e) => { e.stopPropagation(); this.openLightbox(shots, i); });
      row.appendChild(b);
    });
    box.appendChild(row);
    const save = document.createElement('button');
    save.className = 'jr-photos-save';
    save.textContent = shots.length > 1 ? `Save all ${shots.length} photos` : 'Save photo';
    save.addEventListener('click', (e) => { e.stopPropagation(); this.saveAll(shots); });
    box.appendChild(save);
    return box;
  }

  _name(s, i) {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `jungle-run-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${i + 1}-${s.kind}.jpg`;
  }

  _download(s, i) {
    if (!s.url) return;
    const a = document.createElement('a');
    a.href = s.url;
    a.download = this._name(s, i);
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  saveAll(shots) {
    shots.forEach((s, i) => setTimeout(() => this._download(s, i), i * 250));
  }

  openLightbox(shots, i) {
    this.closeLightbox();
    const s = shots[i];
    const el = document.createElement('div');
    el.className = 'jr-lightbox';
    el.dataset.modal = ''; // hands can't pick the race buttons behind it
    el.innerHTML = `<img alt=""><div class="jr-lightbox-btns"><a href="#">Save photo</a><button type="button">Close</button></div>`;
    el.querySelector('img').src = s.url;
    const a = el.querySelector('a');
    a.href = s.url;
    a.download = this._name(s, i);
    a.addEventListener('click', (e) => e.stopPropagation());
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('click', () => this.closeLightbox());
    this.engine.ui.gameLayer.appendChild(el);
    this.lightbox = el;
  }

  closeLightbox() {
    this.lightbox?.remove();
    this.lightbox = null;
  }
}
