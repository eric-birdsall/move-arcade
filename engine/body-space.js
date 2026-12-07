// Where the player is on screen, so games can keep targets off their face and body.
//
// A game maps the tracked landmarks to its own screen space (the play box for most, the whole
// camera frame for some), so it passes that mapping in. Everything is in that game's screen px.
//
//   const b = this.room.update(input.player, (q) => input.view.toScreen(q), input.dt);
//   if (b && overlapsBody(b, { x0, y0, x1, y1 })) ... // keep this spot clear
//
// The same numbers work at every distance: Close fills the screen with head and shoulders, Far
// shows a small whole body, and the zones scale with the shoulder width either way.

const LM = { nose: 0, ls: 11, rs: 12, lh: 23, rh: 24 };

// One frame's body on screen, or null when the shoulders aren't seen.
//   hx, hy: the nose (or a guess above the shoulders); u: shoulder width; sy: shoulder line;
//   sl, sr: the shoulders' left and right x; headW: half the head box's width; headTop: its top.
export function bodyOnScreen(player, toScreen) {
  const lm = player?.present ? player.lm : null;
  if (!lm) return null;
  const ok = (i) => lm[i] && lm[i].v >= 0.5;
  if (!ok(LM.ls) || !ok(LM.rs)) return null;
  const ls = toScreen(lm[LM.ls]), rs = toScreen(lm[LM.rs]);
  const u = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  if (!(u > 10)) return null;
  const sy = (ls.y + rs.y) / 2, sx = (ls.x + rs.x) / 2;
  const nose = ok(LM.nose) ? toScreen(lm[LM.nose]) : { x: sx, y: sy - 0.55 * u };
  return withHead({ hx: nose.x, hy: nose.y, u, sy, sl: Math.min(ls.x, rs.x), sr: Math.max(ls.x, rs.x) });
}

function withHead(b) {
  b.headW = 0.42 * b.u; // a generous box round the head
  b.headTop = b.hy - 0.8 * b.u;
  return b;
}

// The head box and the torso (shoulders down to the bottom of the screen), as {x0, x1, y0, y1}.
export function bodyZones(b) {
  return [
    { x0: b.hx - b.headW, x1: b.hx + b.headW, y0: b.headTop, y1: b.sy },
    { x0: b.sl - 0.1 * b.u, x1: b.sr + 0.1 * b.u, y0: b.sy - 0.15 * b.u, y1: Infinity },
  ];
}

// Does a box {x0, x1, y0, y1} cover the player's head or body?
export function overlapsBody(b, box) {
  return bodyZones(b).some((z) => box.x0 < z.x1 && box.x1 > z.x0 && box.y0 < z.y1 && box.y1 > z.y0);
}

// The body, followed slowly (about a second) so targets placed round it don't slide away from a
// reaching hand. Holds the last place when tracking drops; forget() starts over.
export class BodyFollower {
  constructor(tau = 0.8) { this.tau = tau; this.b = null; }
  forget() { this.b = null; }
  update(player, toScreen, dt) {
    const now = bodyOnScreen(player, toScreen);
    if (now) {
      if (!this.b) this.b = now;
      else {
        const a = Math.min(1, (dt || 0) / this.tau);
        for (const k of ['hx', 'hy', 'u', 'sy', 'sl', 'sr']) this.b[k] += (now[k] - this.b[k]) * a;
        withHead(this.b);
      }
    }
    return this.b;
  }
}
