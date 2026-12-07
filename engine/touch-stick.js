// Floating touch stick for games played on a touch screen (shared by Beach Ball Dodge and any
// later dodge game). A finger pressing anywhere on the play area makes a stick appear under it;
// dragging gives a direction. A round pause button sits bottom left.
//
//   const stick = new TouchStick(engine);   // in game.start(); adds itself to engine.ui.gameLayer
//   stick.value   -> { x, y } in -1..1 (0,0 when no finger is down)
//   stick.active  -> a finger is down
//   stick.used    -> seconds since a finger last moved the stick (Infinity if never)
//   stick.destroy()                          // in game.stop()
//
// Only touch and pen pointers drive it (the mouse is the sim body's hand in ?sim=1). The pause
// button shows on touch devices, or after the first touch.

const CSS = `
.ts-surface { position: fixed; inset: 0; touch-action: none; }
.ts-base, .ts-knob { position: fixed; border-radius: 50%; pointer-events: none !important; display: none; }
.ts-base { width: 150px; height: 150px; margin: -75px 0 0 -75px; background: rgba(255,255,255,.16);
  border: 4px solid rgba(255,255,255,.55); box-shadow: 0 0 24px rgba(0,0,0,.25); }
.ts-knob { width: 70px; height: 70px; margin: -35px 0 0 -35px; background: rgba(255,255,255,.85);
  box-shadow: 0 4px 14px rgba(0,0,0,.35); }
.ts-on .ts-base, .ts-on .ts-knob { display: block; }
.ts-pause { position: fixed; left: 22px; bottom: 22px; width: 92px; height: 92px; border-radius: 50%;
  border: 4px solid rgba(255,255,255,.8); background: rgba(16,22,40,.6); display: none; place-items: center;
  cursor: pointer; touch-action: manipulation; }
.ts-pause.ts-show { display: grid; }
.ts-pause svg { width: 40px; height: 40px; fill: #fff; }
`;

const REACH = 60; // px from the centre for a full push

export class TouchStick {
  constructor(engine, { layer = engine.ui.gameLayer } = {}) {
    this.engine = engine;
    this.value = { x: 0, y: 0 };
    this.active = false;
    this.used = Infinity;
    this.ptr = null;
    if (!document.getElementById('ts-css')) {
      const s = document.createElement('style');
      s.id = 'ts-css';
      s.textContent = CSS;
      document.head.appendChild(s);
    }
    this.root = document.createElement('div');
    this.root.innerHTML = `<div class="ts-surface"></div><div class="ts-base"></div><div class="ts-knob"></div>
      <button class="ts-pause" aria-label="Pause"><svg viewBox="0 0 24 24"><rect x="5" y="4" width="5" height="16" rx="1.5"/><rect x="14" y="4" width="5" height="16" rx="1.5"/></svg></button>`;
    this.surface = this.root.querySelector('.ts-surface');
    this.base = this.root.querySelector('.ts-base');
    this.knob = this.root.querySelector('.ts-knob');
    this.pauseBtn = this.root.querySelector('.ts-pause');
    if (navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches) this.pauseBtn.classList.add('ts-show');
    this.pauseBtn.addEventListener('click', (e) => { e.stopPropagation(); engine.pause('menu'); });

    this.surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || this.ptr !== null) return;
      e.preventDefault();
      this.pauseBtn.classList.add('ts-show');
      try { this.surface.setPointerCapture(e.pointerId); } catch {}
      this.ptr = e.pointerId;
      this.cx = e.clientX; this.cy = e.clientY;
      this.active = true;
      this.root.classList.add('ts-on');
      this._place(e.clientX, e.clientY);
    });
    this.surface.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.ptr) this._place(e.clientX, e.clientY);
    });
    const end = (e) => {
      if (e.pointerId !== this.ptr) return;
      this.release();
    };
    this.surface.addEventListener('pointerup', end);
    this.surface.addEventListener('pointercancel', end);
    this._t = performance.now();
    layer.prepend(this.root); // under the game's own buttons
  }

  _place(x, y) {
    let dx = x - this.cx, dy = y - this.cy;
    const d = Math.hypot(dx, dy);
    if (d > REACH) { dx *= REACH / d; dy *= REACH / d; }
    this.value = { x: dx / REACH, y: dy / REACH };
    this.used = 0;
    this.base.style.left = `${this.cx}px`; this.base.style.top = `${this.cy}px`;
    this.knob.style.left = `${this.cx + dx}px`; this.knob.style.top = `${this.cy + dy}px`;
  }

  // Call once per frame (keeps `used` counting while the finger is lifted).
  tick(dt) {
    if (this.active) this.used = 0;
    else this.used += dt;
  }

  release() {
    this.ptr = null;
    this.active = false;
    this.value = { x: 0, y: 0 };
    this.root.classList.remove('ts-on');
  }

  destroy() { this.release(); this.root.remove(); }
}
