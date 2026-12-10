// Hover-and-hold buttons: hold either hand over any visible [data-hover] element to select it.
// The element gets a `--dwell` CSS variable (0..1) to draw progress, and `.ma-hover` while hovered.
// Closing an open hand into a fist over a button selects it straight away (when the hand tracker is on).
// A hand that is already a fist doesn't dwell, so painting or swiping with a fist never picks a button by accident.
// When fistOnly() says fist moves are working, there is no hover timer on any button: only closing a fist
// picks (the button still lights up and says its name). The hold timer is only a fallback for when fist
// moves are off or the hand tracker couldn't start, so hands can still pick buttons.
// Mouse clicks and taps still work normally because these are ordinary buttons.

const PAD = 14; // forgiving hit area around buttons (px)

export class HoverSelect {
  constructor(root, { dwell = 1.5, onEnter, fistOnly } = {}) {
    this.fistOnly = fistOnly;
    this.root = root;
    this.dwell = dwell;
    this.onEnter = onEnter;
    this.current = null;
    this.progress = 0;
    this.cooldown = 0;
  }

  _targets() {
    // An open [data-modal] screen (e.g. settings) owns the hands: buttons behind it can't be picked.
    const modal = [...this.root.querySelectorAll('[data-modal]')].find((m) => !m.closest('.ma-hidden'));
    return [...(modal || this.root).querySelectorAll('[data-hover]')].filter(
      (el) => !el.disabled && el.offsetParent !== null && !el.closest('.ma-hidden'),
    );
  }

  _hit(points) {
    for (const el of this._targets()) {
      const r = el.getBoundingClientRect();
      for (const p of points) {
        if (p.x >= r.left - PAD && p.x <= r.right + PAD && p.y >= r.top - PAD && p.y <= r.bottom + PAD) return { el, p };
      }
    }
    return null;
  }

  // points: visible hands in CSS px: { x, y, grab, fist } — grab = the hand just closed into a fist.
  update(points, dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    points = points.filter((p) => p.grab || !p.fist);
    const hit = points.length ? this._hit(points) : null;
    const el = hit?.el || null;
    // A fist closing over a button: select now, no waiting.
    const grab = points.find((p) => p.grab && hit && this._over(el, p));
    if (grab && this.cooldown <= 0) {
      if (el !== this.current) { this._clear(); this.current = el; el.classList.add('ma-hover'); }
      return this._select(el);
    }
    if (el !== this.current) {
      this._clear();
      this.current = el;
      this.progress = 0;
      if (el) {
        el.classList.add('ma-hover');
        this.onEnter?.(el);
      }
    }
    if (!el || this.cooldown > 0) return;
    if (this.fistOnly?.()) return;
    this.progress = Math.min(1, this.progress + dt / this.dwell);
    el.style.setProperty('--dwell', this.progress.toFixed(3));
    if (this.progress >= 1) this._select(el);
  }

  _over(el, p) {
    const r = el.getBoundingClientRect();
    return p.x >= r.left - PAD && p.x <= r.right + PAD && p.y >= r.top - PAD && p.y <= r.bottom + PAD;
  }

  _select(el) {
    this.cooldown = 1; // keep holding = no instant repeat
    this.progress = 0;
    el.style.setProperty('--dwell', '0');
    el.classList.add('ma-picked');
    setTimeout(() => el.classList.remove('ma-picked'), 250);
    el.click();
  }

  _clear() {
    if (this.current) {
      this.current.classList.remove('ma-hover');
      this.current.style.setProperty('--dwell', '0');
    }
  }

  reset() {
    this._clear();
    this.current = null;
    this.progress = 0;
  }
}
