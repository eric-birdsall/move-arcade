// Shoulder-relative exercises work seated or standing. All three are read together.
export const SHIELD_SECONDS = 3;
export const RELOAD_CIRCLES = 3;
export const SHOOT_SWAPS = 4;
export class DuelGestures {
  constructor() { this.reset(); }
  reset() { this.arcs = {}; this.circles = 0; this.swaps = 0; this.high = null; this.hold = 0; this.missing = 0; }
  sample(player, dt, { loaded = true } = {}) {
    const result = (action = null, hint = '') => ({ action, hint, progress: {
      shield: Math.min(1, this.hold / SHIELD_SECONDS), reload: this.circles / RELOAD_CIRCLES, ball: loaded ? this.swaps / SHOOT_SWAPS : 0,
    }, counts: { shield: this.hold, reload: this.circles, ball: this.swaps } });
    const lm = player?.present && player.lm;
    const visible = i => lm?.[i]?.v >= .5;
    if (![11,12].every(visible)) {
      this.hold = 0; this.missing += dt;
      if (this.missing > .45) this.reset();
      return result(null, 'Bring your shoulders into view.');
    }
    this.missing = 0;
    const [ls,rs,le,re,lw,rw] = [11,12,13,14,15,16].map(i=>lm[i]);
    const s = Math.hypot(ls.x-rs.x,ls.y-rs.y);
    if (s < 10) { this.reset(); return result(null,'Face the camera.'); }
    const both = [13,14,15,16].every(visible), dir = Math.sign(ls.x-rs.x);
    const crossed = both && (lw.x-rw.x)*dir < -.05*s && lw.y < le.y-.15*s && rw.y < re.y-.15*s;
    if (crossed) { this.reset(); return result(null,'X pauses. Stack forearms like = for shield.'); }
    const horizontal = (w,e) => Math.abs(w.y-e.y)<s*.22 && Math.abs(w.x-e.x)>s*.3;
    const shield = both && horizontal(lw,le) && horizontal(rw,re)
      && (lw.x-le.x)*dir < -s*.25 && (rw.x-re.x)*dir > s*.25
      && Math.abs((lw.y+le.y-rw.y-re.y)/2)>s*.18 && Math.abs((lw.y+le.y-rw.y-re.y)/2)<s*1.25;
    // A shield must be continuous, including through tracking losses.
    this.hold = shield ? this.hold + dt : 0;
    const shooting = !shield && loaded && both && [lw,rw].every(w=>w.x>Math.max(ls.x,rs.x)+s*.25 && (w.y-ls.y)/s > -1.3 && (w.y-ls.y)/s < .9);
    if (shooting) {
      const difference = (lw.y-rw.y)/s;
      const high = difference < -.3 ? 'left' : difference > .3 ? 'right' : null;
      if (high && high !== this.high) { if (this.high) this.swaps++; this.high = high; }
    } else { this.high = null; this.swaps = 0; }
    // Exclusive pose regions keep shield/shoot movements from counting as circles.
    if (shield || shooting) { this.arcs = {}; this.circles = 0; }
    else for (const [side,wi,shoulder] of [['left',15,ls],['right',16,rs]]) {
      const old = this.arcs[side];
      const w = lm[wi], radius = visible(wi) ? Math.hypot(w.x-shoulder.x,w.y-shoulder.y)/s : 0;
      if (radius <= .35 || radius >= 2.2) {
        if (old) { old.gap += dt; if (old.gap > .45) { delete this.arcs[side]; this.circles = 0; } }
        continue;
      }
      const angle = Math.atan2(w.y-shoulder.y,w.x-shoulder.x);
      let arc = 0;
      if (old && dt > 0 && dt < .2) {
        const delta = Math.atan2(Math.sin(angle-old.angle),Math.cos(angle-old.angle));
        if (Math.abs(delta)<(old.gap ? 1.8 : 1)) arc = old.arc && Math.sign(delta)!==Math.sign(old.arc) && Math.abs(delta)>.04 ? delta : old.arc+delta;
      }
      // Nearly a full revolution tolerates ordinary camera noise.
      if (Math.abs(arc)>=Math.PI*1.9) { this.circles++; arc = 0; }
      this.arcs[side] = {angle,arc,gap:0};
    }
    const action = this.hold+1e-7>=SHIELD_SECONDS ? 'shield' : this.swaps>=SHOOT_SWAPS ? 'ball' : this.circles>=RELOAD_CIRCLES ? 'reload' : null;
    const feedback = result(action);
    if (action) this.reset();
    return feedback;
  }
}
