// Mouse-driven fake body, for developing without a camera (open any page with ?sim=1).
// Arms: mouse = right hand.  R / L (hold) = right / left hand straight up.
//       B (hold) = both arms: the left hand mirrors the right (T, Y, star, flapping, jumping-jack arms).
//       O (hold) = the mouse moves the left hand; the right hand stays where it was.
//       N (hold) = strong arms: upper arms out to the sides, elbows bent, forearms up.
//       P (hold) = forearms crossed in an X (the pause gesture).  G / H (hold) = right / left fist.
// Legs: Z / X (hold) = lift the left / right knee (Shift = high).  V (hold) = feet wide apart.
//       K (hold) = kick out sideways with the leg on the mouse's side.  J = jump.  C (hold) = squat.
//       U = step up onto / down off a pretend ottoman (J while up = jump off).
// Body: ←/→ = step sideways.  [ / ] = step closer / further away.  , / . = lean.
//       T (hold) = turn sideways, facing the mouse's side.  A = leave / come back.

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
    this.bothArms = false; // left hand mirrors the right
    this.otherHand = false; // mouse moves the left hand
    this.rightHold = null; // where the right hand waits while the mouse moves the left
    this.lastRight = null;
    this.strong = false;
    this.knee = [0, 0]; // left, right: 0 down, 1 lifted, 2 lifted high
    this.wide = false;
    this.turn = 0; // 0 facing the camera, -1 / +1 turned to face screen left / right
    this.kicking = false;
    this.kickSide = 1;
    this.kickE = 0; // 0 leg down … 1 fully kicked out
    this.fist = { left: false, right: false };
    this.armsX = false;
    this.mouse = null; // screen px
    this.serial = 0;
    addEventListener('mousemove', (e) => { this.mouse = { x: e.clientX, y: e.clientY }; });
    addEventListener('keydown', (e) => this._key(e, true));
    addEventListener('keyup', (e) => this._key(e, false));
    addEventListener('blur', () => {
      this.leftUp = this.rightUp = this.bothArms = this.otherHand = this.strong = false;
      this.wide = this.kicking = this.squat = this.armsX = false;
      this.turn = 0; this.knee = [0, 0]; this.fist = { left: false, right: false };
    });
  }

  // The mouse in mirrored frame px, or null when it isn't over the view.
  _mouseFrame() {
    if (!this.mouse || !this.engine.view.box) return null;
    // A game that draws the player somewhere else (a split screen) maps the mouse itself.
    return this.engine.game?.mouseToFrame?.(this.mouse) ?? this.engine.view.toFrame(this.mouse);
  }

  // Which side of the body the mouse is on: -1 screen left, +1 screen right.
  _mouseSide() {
    const m = this._mouseFrame();
    return m && m.x < this.cx ? -1 : 1;
  }

  _key(e, down) {
    if (e.target.closest?.('input, select, textarea')) return;
    const k = e.key.toLowerCase();
    if (k === 'l') this.leftUp = down;
    if (k === 'r') this.rightUp = down;
    if (k === 'b') this.bothArms = down;
    if (k === 'o') {
      if (down && !this.otherHand) this.rightHold = this.lastRight;
      this.otherHand = down;
    }
    if (k === 'n') this.strong = down;
    if (k === 'z') this.knee[0] = down ? (e.shiftKey ? 2 : 1) : 0;
    if (k === 'x') this.knee[1] = down ? (e.shiftKey ? 2 : 1) : 0;
    if (k === 'v') this.wide = down;
    if (k === 't') this.turn = down ? this.turn || this._mouseSide() : 0;
    if (k === 'k') {
      if (down && !this.kicking) this.kickSide = this.turn || this._mouseSide();
      this.kicking = down;
    }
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
    const sdt = this._t === null ? 0 : Math.min(0.1, t - this._t);
    this._t = t;
    this.kickE += ((this.kicking ? 1 : 0) - this.kickE) * Math.min(1, sdt * 14);
    if (this.absent) return { landmarks: [], ms: 1 };
    const s = this.scale;
    let lift = 0;
    const jt = t - this.jumpT;
    if (jt >= 0 && jt < 0.5) lift = Math.sin((jt / 0.5) * Math.PI) * 0.6 * s;
    if (this.squat) lift = -0.7 * s;
    if (this.stepOffAt > 0 && t >= this.stepOffAt) { this.onStep = false; this.stepLift = 0; this.stepOffAt = -1; }
    this.stepLift += ((this.onStep ? 1.0 * s : 0) - this.stepLift) * Math.min(1, sdt * 6);
    lift += this.stepLift;
    const sy = VH * 0.42 - lift;
    const tilt = this.lean * 0.35 * s;
    const narrow = this.turn ? 0.3 : 1; // turned sideways, the shoulders and hips look narrow
    const P = {}; // mirrored frame px
    const put = (i, x, y) => { P[i] = { x, y }; };
    put(11, this.cx - (s / 2) * narrow + tilt, sy); put(12, this.cx + (s / 2) * narrow + tilt, sy);
    put(23, this.cx - s * 0.35 * narrow, sy + s * 1.25); put(24, this.cx + s * 0.35 * narrow, sy + s * 1.25);
    put(0, this.cx + tilt * 1.4 + this.turn * s * 0.22, sy - s * 0.55);
    put(2, P[0].x - s * 0.1, P[0].y - s * 0.07); put(5, P[0].x + s * 0.1, P[0].y - s * 0.07);
    put(7, P[0].x - s * 0.2, P[0].y); put(8, P[0].x + s * 0.2, P[0].y);
    put(1, P[2].x + s * 0.03, P[2].y); put(3, P[2].x - s * 0.03, P[2].y);
    put(4, P[5].x - s * 0.03, P[5].y); put(6, P[5].x + s * 0.03, P[5].y);
    put(9, P[0].x - s * 0.06, P[0].y + s * 0.12); put(10, P[0].x + s * 0.06, P[0].y + s * 0.12);

    // Legs: i = 0 is on the screen's left, 1 on the right.
    const standKnee = this.squat ? 0.55 : 0.9;
    for (let i = 0; i < 2; i++) {
      const out = i ? 1 : -1;
      const H = P[23 + i];
      const lifted = this.knee[i] > 0;
      let kx = H.x + out * s * (this.wide ? 0.25 : 0.05);
      let ky = H.y + s * [standKnee, 0.5, 0.15][this.knee[i]]; // a lifted knee comes up toward hip height
      let ax = kx + out * s * (this.wide ? 0.25 : 0), ay = ky + s * (lifted ? 0.6 : 0.9);
      if (this.kickSide === out && this.kickE > 0.01) {
        // Kick: the leg swings out straight to the side, the foot up near hip height.
        const e = this.kickE, mix = (a, b) => a + (b - a) * e;
        kx = mix(kx, H.x + out * s * 0.72); ky = mix(ky, H.y + s * 0.12);
        ax = mix(ax, H.x + out * s * 1.45); ay = mix(ay, H.y + s * 0.08);
      }
      put(25 + i, kx, ky);
      put(27 + i, ax, ay);
      put(29 + i, ax + out * s * 0.05, ay + s * 0.1);
      put(31 + i, ax - out * s * 0.12, ay + s * 0.12);
    }

    // Arms: elbow E and wrist W, with the hand points carried on past the wrist.
    const place = (el, wr, pk, ix, th, E, W) => {
      const dx = W.x - E.x, dy = W.y - E.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      put(el, E.x, E.y);
      put(wr, W.x, W.y);
      put(pk, W.x + ux * s * 0.15 - s * 0.05, W.y + uy * s * 0.15);
      put(ix, W.x + ux * s * 0.18 + s * 0.05, W.y + uy * s * 0.18);
      put(th, W.x + s * 0.08, W.y);
    };
    const arm = (sh, el, wr, pk, ix, th, hand) => {
      const S = P[sh];
      const dx = hand.x - S.x, dy = hand.y - S.y;
      const len = Math.hypot(dx, dy) || 1;
      const reach = Math.min(len, s * 1.5);
      const hx = S.x + (dx / len) * reach, hy = S.y + (dy / len) * reach;
      const E = { x: (S.x + hx) / 2 + (dy / len) * s * 0.05, y: (S.y + hy) / 2 - (dx / len) * s * 0.05 };
      place(el, wr, pk, ix, th, E, { x: hx, y: hy });
    };
    const up = (S) => ({ x: S.x, y: S.y - s * 2 });
    const down = (S, side) => ({ x: S.x + side * s * 0.15, y: S.y + s * 2 });
    const mouse = this._mouseFrame();
    let rightHand;
    if (this.rightUp) rightHand = up(P[12]);
    else if (this.otherHand) rightHand = this.rightHold || down(P[12], 1);
    else rightHand = mouse || down(P[12], 1);
    if (!this.otherHand) this.lastRight = rightHand;
    let leftHand;
    if (this.leftUp) leftHand = up(P[11]);
    else if (this.otherHand) leftHand = mouse || down(P[11], -1);
    else if (this.bothArms) leftHand = { x: P[11].x + P[12].x - rightHand.x, y: rightHand.y }; // mirror image
    else leftHand = down(P[11], -1);
    arm(11, 13, 15, 17, 19, 21, leftHand);
    arm(12, 14, 16, 18, 20, 22, rightHand);
    if (this.strong) {
      // Strong arms: upper arms straight out to the sides, forearms straight up.
      for (const [sh, el, wr, pk, ix, th, out] of [[11, 13, 15, 17, 19, 21, -1], [12, 14, 16, 18, 20, 22, 1]]) {
        const E = { x: P[sh].x + out * s * 0.8, y: P[sh].y };
        place(el, wr, pk, ix, th, E, { x: E.x, y: E.y - s * 0.75 });
      }
    }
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
