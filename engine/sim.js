// Mouse-driven fake body, for developing without a camera (open any page with ?sim=1).
// Mouse = right hand.  Hold L = left hand up too.  P = cross forearms in an X (pause gesture).
// J = jump.  C (hold) = squat.  ←/→ = step sideways.  , / . = lean.  A = leave / come back.
// [ / ] = step closer / further away.  U = step up onto / down off a pretend ottoman (J while up = jump off).  G (hold) = right hand makes a fist.  H (hold) = left hand makes a fist.

const VW = 1280, VH = 720;

export class SimBody {
  constructor(engine) {
    this.engine = engine;
    this.vw = VW;
    this.vh = VH;
    this.cx = VW / 2;
    this.scale = 110; // shoulder width in frame px (~2.5 m away)
    this.lean = 0;
    this.absent = false;
    this.jumpT = -1;
    this.squat = false;
    this.onStep = false; // standing on a pretend ottoman
    this.stepLift = 0; // frame px the whole body is raised by it
    this.stepOffAt = -1; // jump off: leave the ottoman at this time
    this._t = null;
    this.leftUp = false;
    this.rightUp = false;
    this.knee = [0, 0]; // left, right: 0 down, 1 lifted, 2 lifted high
    this.fist = { left: false, right: false };
    this.armsX = false;
    this.mouse = null; // screen px
    this.serial = 0;
    addEventListener('mousemove', (e) => { this.mouse = { x: e.clientX, y: e.clientY }; });
    addEventListener('keydown', (e) => this._key(e, true));
    addEventListener('keyup', (e) => this._key(e, false));
  }

  _key(e, down) {
    if (e.target.closest?.('input, select, textarea')) return;
    const k = e.key.toLowerCase();
    if (k === 'l') this.leftUp = down;
    if (k === 'r') this.rightUp = down;
    if (k === 'z') this.knee[0] = down ? (e.shiftKey ? 2 : 1) : 0;
    if (k === 'x') this.knee[1] = down ? (e.shiftKey ? 2 : 1) : 0;
    if (k === 'p') this.armsX = down;
    if (k === 'c') this.squat = down;
    if (k === 'g') this.fist.right = down;
    if (k === 'h') this.fist.left = down;
    if (!down) return;
    if (k === 'j') {
      this.jumpT = performance.now() / 1000;
      if (this.onStep) this.stepOffAt = this.jumpT + 0.25; // push off from the top, come down on the floor
    }
    if (k === 'u' && !e.repeat) this.onStep = !this.onStep;
    if (k === 'a') this.absent = !this.absent;
    if (k === 'arrowleft') this.cx -= 40;
    if (k === 'arrowright') this.cx += 40;
    if (k === ',') this.lean = Math.max(-1, this.lean - 0.25);
    if (k === '.') this.lean = Math.min(1, this.lean + 0.25);
    if (k === '[') this.scale *= 1.15;
    if (k === ']') this.scale /= 1.15;
  }

  // Produces MediaPipe-shaped output: normalized, UNmirrored landmarks.
  detect(t) {
    this.serial++;
    if (this.absent) return { landmarks: [], ms: 1 };
    const s = this.scale;
    let lift = 0;
    const jt = t - this.jumpT;
    if (jt >= 0 && jt < 0.5) lift = Math.sin((jt / 0.5) * Math.PI) * 0.6 * s;
    if (this.squat) lift = -0.7 * s;
    if (this.stepOffAt > 0 && t >= this.stepOffAt) { this.onStep = false; this.stepLift = 0; this.stepOffAt = -1; }
    const sdt = this._t === null ? 0 : Math.min(0.1, t - this._t);
    this._t = t;
    this.stepLift += ((this.onStep ? 1.0 * s : 0) - this.stepLift) * Math.min(1, sdt * 6);
    lift += this.stepLift;
    const sy = VH * 0.42 - lift;
    const tilt = this.lean * 0.35 * s;
    const P = {}; // mirrored frame px
    const put = (i, x, y) => { P[i] = { x, y }; };
    put(11, this.cx - s / 2 + tilt, sy); put(12, this.cx + s / 2 + tilt, sy);
    put(23, this.cx - s * 0.35, sy + s * 1.25); put(24, this.cx + s * 0.35, sy + s * 1.25);
    put(0, this.cx + tilt * 1.4, sy - s * 0.55);
    put(2, P[0].x - s * 0.1, P[0].y - s * 0.07); put(5, P[0].x + s * 0.1, P[0].y - s * 0.07);
    put(7, P[0].x - s * 0.2, P[0].y); put(8, P[0].x + s * 0.2, P[0].y);
    put(1, P[2].x + s * 0.03, P[2].y); put(3, P[2].x - s * 0.03, P[2].y);
    put(4, P[5].x - s * 0.03, P[5].y); put(6, P[5].x + s * 0.03, P[5].y);
    put(9, P[0].x - s * 0.06, P[0].y + s * 0.12); put(10, P[0].x + s * 0.06, P[0].y + s * 0.12);
    const knee = this.squat ? 0.55 : 0.9;
    const kneeAt = (i) => [knee, 0.5, 0.15][this.knee[i]]; // a lifted knee comes up toward hip height
    put(25, P[23].x - s * 0.05, P[23].y + s * kneeAt(0)); put(26, P[24].x + s * 0.05, P[24].y + s * kneeAt(1));
    put(27, P[25].x, P[25].y + s * (this.knee[0] ? 0.6 : 0.9)); put(28, P[26].x, P[26].y + s * (this.knee[1] ? 0.6 : 0.9));
    put(29, P[27].x - s * 0.05, P[27].y + s * 0.1); put(30, P[28].x + s * 0.05, P[28].y + s * 0.1);
    put(31, P[27].x + s * 0.12, P[27].y + s * 0.12); put(32, P[28].x - s * 0.12, P[28].y + s * 0.12);

    const arm = (sh, el, wr, pk, ix, th, hand) => {
      const S = P[sh];
      const dx = hand.x - S.x, dy = hand.y - S.y;
      const len = Math.hypot(dx, dy) || 1;
      const reach = Math.min(len, s * 1.5);
      const hx = S.x + (dx / len) * reach, hy = S.y + (dy / len) * reach;
      put(el, (S.x + hx) / 2 + (dy / len) * s * 0.05, (S.y + hy) / 2 - (dx / len) * s * 0.05);
      put(wr, hx, hy);
      put(pk, hx + (dx / len) * s * 0.15 - s * 0.05, hy + (dy / len) * s * 0.15);
      put(ix, hx + (dx / len) * s * 0.18 + s * 0.05, hy + (dy / len) * s * 0.18);
      put(th, hx + s * 0.08, hy);
    };
    const up = (S) => ({ x: S.x, y: S.y - s * 2 });
    const down = (S, side) => ({ x: S.x + side * s * 0.15, y: S.y + s * 2 });
    let rightHand;
    if (this.rightUp) rightHand = up(P[12]);
    else if (this.mouse && this.engine.view.box) rightHand = this.engine.view.toFrame(this.mouse);
    else rightHand = down(P[12], 1);
    const leftHand = this.leftUp ? up(P[11]) : down(P[11], -1);
    arm(11, 13, 15, 17, 19, 21, leftHand);
    arm(12, 14, 16, 18, 20, 22, rightHand);
    if (this.armsX) {
      // Forearms crossed in an X in front of the chest: elbows low at the sides, wrists past each other.
      const mid = (P[11].x + P[12].x) / 2;
      const side = Math.sign(P[12].x - P[11].x); // +1: right shoulder is to the right in this frame
      for (const [el, wr, pk, ix, th, sd] of [[13, 15, 17, 19, 21, -1], [14, 16, 18, 20, 22, 1]]) {
        put(el, mid + sd * side * s * 0.4, sy + s * 0.7);
        const wx = mid - sd * side * s * 0.35, wy = sy - s * 0.1;
        put(wr, wx, wy);
        put(pk, wx - sd * side * s * 0.1, wy - s * 0.15);
        put(ix, wx - sd * side * s * 0.05, wy - s * 0.18);
        put(th, wx, wy - s * 0.12);
      }
    }

    const landmarks = [];
    for (let i = 0; i < 33; i++) {
      const p = P[i];
      landmarks.push({ x: 1 - p.x / VW, y: p.y / VH, z: 0, visibility: 0.99 });
    }
    return { landmarks: [landmarks], ms: 1 };
  }
}
