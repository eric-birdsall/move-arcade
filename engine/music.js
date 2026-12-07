// Background music for the main menu: plays the given tracks in a shuffled order, one after another,
// reshuffling each time through (never the same track twice in a row). Fades in and out.

const VOLUME = 0.35;
const FADE_S = 0.8;

export class MenuMusic {
  constructor(tracks = []) {
    this.tracks = tracks;
    this.queue = [];
    this.last = null;
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.volume = 0;
    this.audio.addEventListener('ended', () => this._next());
    this.wanted = false;
    this._fade = 0;
  }

  _shuffle() {
    const q = [...this.tracks];
    for (let i = q.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [q[i], q[j]] = [q[j], q[i]];
    }
    if (q.length > 1 && q[0] === this.last) q.push(q.shift());
    this.queue = q;
  }

  _next() {
    if (!this.tracks.length) return;
    if (!this.queue.length) this._shuffle();
    this.last = this.queue.shift();
    this.audio.src = this.last;
    if (this.wanted) this.audio.play().catch(() => {});
  }

  // Start (or keep) playing, fading up.
  play() {
    if (!this.tracks.length) return;
    this.wanted = true;
    if (!this.audio.src) this._next();
    else this.audio.play().catch(() => {});
    this._fadeTo(VOLUME);
  }

  // Fade out and pause where it is; play() carries on from there.
  stop() {
    if (!this.wanted) return;
    this.wanted = false;
    this._fadeTo(0, () => this.audio.pause());
  }

  _fadeTo(target, done) {
    cancelAnimationFrame(this._fade);
    const from = this.audio.volume, t0 = performance.now();
    const step = (now) => {
      const k = Math.max(0, Math.min(1, (now - t0) / (FADE_S * 1000))); // rAF time can trail t0
      this.audio.volume = from + (target - from) * k;
      if (k < 1) this._fade = requestAnimationFrame(step);
      else done?.();
    };
    this._fade = requestAnimationFrame(step);
  }
}
