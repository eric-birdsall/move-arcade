// Jungle Run's dancing monkey on the results screen: a cartoon monkey that copies the player.
//
// It copies the direction of each body part (upper arms, forearms, thighs, shins, body, head) from
// the tracked points, not their positions, so it keeps a monkey's shape (long arms, short legs)
// whatever the player's size or distance. The points are already mirrored (engine/players.js), so
// it moves like a reflection: raise your left arm and the arm on the screen's left goes up.
// A part the camera can't see eases back to a resting pose. The lower foot stays on the ground,
// so lifting a knee doesn't float the monkey, and a real jump lifts it. No imports, so
// tools/test-jungle-run.mjs can run it in node.

const DOWN = Math.PI / 2, UP = -Math.PI / 2;
// Part lengths, in torso lengths.
const LEN = { upper: 0.62, fore: 0.58, thigh: 0.5, shin: 0.46, shoulder: 0.36, hip: 0.19, neck: 0.42 };
// Resting pose: arms hanging a little out from the sides, legs straight down. l = the screen's left.
export const REST = {
  torso: UP, head: UP,
  lUpper: DOWN + 0.35, lFore: DOWN + 0.15, rUpper: DOWN - 0.35, rFore: DOWN - 0.15,
  lThigh: DOWN + 0.08, lShin: DOWN, rThigh: DOWN - 0.08, rShin: DOWN,
};
// Which tracked points (engine/skeleton.js LM indices) give each part's direction: from → to.
const PARTS = {
  lUpper: [11, 13], lFore: [13, 15], rUpper: [12, 14], rFore: [14, 16],
  lThigh: [23, 25], lShin: [25, 27], rThigh: [24, 26], rShin: [26, 28],
};
const FOLLOW = 14; // per second: how fast the monkey catches up with you (smooths tracking jitter)
const RELAX = 3; // per second: how fast a part the camera lost eases back to resting

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Target directions from the tracked points (mirrored frame px), null for parts not in view.
// vh: the frame height (points below it are guesses off the bottom of the picture).
export function monkeyTargets(lm, vh = Infinity) {
  const out = {};
  for (const k of Object.keys(REST)) out[k] = null;
  if (!lm) return out;
  const seen = (i) => lm[i] && lm[i].v >= 0.5 && lm[i].y < vh;
  const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  const mid = (a, b) => ({ x: (lm[a].x + lm[b].x) / 2, y: (lm[a].y + lm[b].y) / 2 });
  for (const [k, [a, b]] of Object.entries(PARTS)) if (seen(a) && seen(b)) out[k] = ang(lm[a], lm[b]);
  // Seen from the front, a knee coming up mostly comes toward the camera: the thigh looks shorter
  // rather than pointing up. So a thigh shorter than the other one is turned up by that much
  // (out to its own side), and a marching knee lifts on the monkey too.
  if (out.lThigh !== null && out.rThigh !== null) {
    const len = (a, b) => Math.hypot(lm[b].x - lm[a].x, lm[b].y - lm[a].y);
    const lL = len(23, 25), lR = len(24, 26), ref = Math.max(lL, lR);
    // Less than about 15° (thighs a few percent apart: tracking jitter) is no lift.
    const lift = (l) => (ref > 0 ? Math.max(0, Math.acos(Math.min(1, l / ref)) - 0.25) : 0);
    out.lThigh += lift(lL); // the screen-left leg turns up to the left (angles grow past straight down)
    out.rThigh -= lift(lR);
  }
  if (seen(11) && seen(12)) {
    const sh = mid(11, 12);
    if (seen(23) && seen(24)) out.torso = ang(mid(23, 24), sh);
    // The nose sits just above the shoulders, so only a tilt from upright is taken from it.
    if (seen(0)) out.head = UP + Math.max(-0.6, Math.min(0.6, wrap(ang(sh, lm[0]) - UP)));
  }
  return out;
}

export class Monkey {
  constructor() { this.a = { ...REST }; }

  // Ease each part toward its target (or its resting direction when out of view).
  update(targets, dt) {
    for (const k of Object.keys(REST)) {
      const t = targets[k] ?? REST[k];
      const rate = targets[k] === null || targets[k] === undefined ? RELAX : FOLLOW;
      this.a[k] = wrap(this.a[k] + wrap(t - this.a[k]) * (1 - Math.exp(-rate * dt)));
    }
  }

  // Where every joint is, in px: x = the monkey's middle, ground = where its feet stand,
  // u = px per torso length, lift = torso lengths off the ground (a jump).
  joints(x, ground, u, lift = 0) {
    const a = this.a, at = (p, ang, len) => ({ x: p.x + Math.cos(ang) * len * u, y: p.y + Math.sin(ang) * len * u });
    // How far below the hips each foot hangs; the lower one stands on the ground.
    const drop = (th, sh) => Math.sin(th) * LEN.thigh + Math.sin(sh) * LEN.shin;
    const hang = Math.max(drop(a.lThigh, a.lShin), drop(a.rThigh, a.rShin), 0.2);
    const pelvis = { x, y: ground - (hang + Math.max(0, lift)) * u };
    // Across the body: with the torso upright this points to the screen's right.
    const side = a.torso + Math.PI / 2;
    const neck = at(pelvis, a.torso, 1);
    const lSh = at(neck, side, -LEN.shoulder), rSh = at(neck, side, LEN.shoulder);
    const lHip = at(pelvis, side, -LEN.hip), rHip = at(pelvis, side, LEN.hip);
    const lEl = at(lSh, a.lUpper, LEN.upper), rEl = at(rSh, a.rUpper, LEN.upper);
    const lKn = at(lHip, a.lThigh, LEN.thigh), rKn = at(rHip, a.rThigh, LEN.thigh);
    return {
      pelvis, neck, head: at(neck, a.head, LEN.neck),
      lSh, rSh, lEl, rEl, lHand: at(lEl, a.lFore, LEN.fore), rHand: at(rEl, a.rFore, LEN.fore),
      lHip, rHip, lKn, rKn, lFoot: at(lKn, a.lShin, LEN.shin), rFoot: at(rKn, a.rShin, LEN.shin),
    };
  }

  // Draw at x with its feet on ground, u px per torso length. t: seconds, for the tail's sway.
  draw(c, x, ground, u, { lift = 0, t = 0, alpha = 1 } = {}) {
    const j = this.joints(x, ground, u, lift);
    const fur = '#7a4a24', dark = '#5b3519', skin = '#f0c99a';
    c.save();
    c.globalAlpha = alpha;
    c.lineCap = 'round'; c.lineJoin = 'round';
    // Shadow on the ground, smaller when up in the air.
    c.fillStyle = 'rgba(0,0,0,0.22)';
    const sh = 1 / (1 + Math.max(0, lift));
    c.beginPath(); c.ellipse(x, ground + 0.04 * u, 0.75 * u * sh, 0.14 * u * sh, 0, 0, Math.PI * 2); c.fill();
    const limb = (pts, w) => {
      for (const [col, k] of [[dark, 1.25], [fur, 1]]) {
        c.strokeStyle = col; c.lineWidth = w * k * u;
        c.beginPath(); c.moveTo(pts[0].x, pts[0].y);
        for (const p of pts.slice(1)) c.lineTo(p.x, p.y);
        c.stroke();
      }
    };
    const blob = (p, rx, ry, col, rot = 0) => { c.fillStyle = col; c.beginPath(); c.ellipse(p.x, p.y, rx * u, ry * u, rot, 0, Math.PI * 2); c.fill(); };
    // Tail: a curl from the hips out to the side, swaying.
    const sway = Math.sin(t * 3) * 0.25;
    c.strokeStyle = dark; c.lineWidth = 0.13 * u;
    c.beginPath(); c.moveTo(j.pelvis.x, j.pelvis.y);
    c.bezierCurveTo(j.pelvis.x + 0.9 * u, j.pelvis.y + 0.1 * u, j.pelvis.x + (1.1 + sway) * u, j.pelvis.y - 0.9 * u,
      j.pelvis.x + (0.7 + sway) * u, j.pelvis.y - 1.0 * u);
    c.stroke();
    // Legs, then feet.
    limb([j.lHip, j.lKn, j.lFoot], 0.2);
    limb([j.rHip, j.rKn, j.rFoot], 0.2);
    blob(j.lFoot, 0.2, 0.11, skin);
    blob(j.rFoot, 0.2, 0.11, skin);
    // Body and belly.
    const mid = { x: (j.pelvis.x + j.neck.x) / 2, y: (j.pelvis.y + j.neck.y) / 2 };
    const rot = this.a.torso + Math.PI / 2;
    blob(mid, 0.46, 0.62, dark, rot);
    blob(mid, 0.41, 0.57, fur, rot);
    blob({ x: mid.x + (j.pelvis.x - mid.x) * 0.2, y: mid.y + (j.pelvis.y - mid.y) * 0.2 }, 0.27, 0.38, skin, rot);
    // Arms, then hands.
    limb([j.lSh, j.lEl, j.lHand], 0.17);
    limb([j.rSh, j.rEl, j.rHand], 0.17);
    blob(j.lHand, 0.13, 0.13, skin);
    blob(j.rHand, 0.13, 0.13, skin);
    // Head: ears, round head, face, eyes, smile.
    const h = j.head, hr = this.a.head + Math.PI / 2;
    const off = (dx, dy) => ({ x: h.x + (Math.cos(hr) * dx - Math.sin(hr) * dy) * u, y: h.y + (Math.sin(hr) * dx + Math.cos(hr) * dy) * u });
    for (const s of [-1, 1]) { blob(off(s * 0.44, -0.02), 0.17, 0.17, fur); blob(off(s * 0.44, -0.02), 0.1, 0.1, skin); }
    blob(h, 0.46, 0.44, dark);
    blob(h, 0.42, 0.4, fur);
    blob(off(-0.13, -0.06), 0.16, 0.19, skin, hr);
    blob(off(0.13, -0.06), 0.16, 0.19, skin, hr);
    blob(off(0, 0.16), 0.27, 0.17, skin, hr);
    blob(off(-0.13, -0.06), 0.055, 0.075, '#2a1608', hr);
    blob(off(0.13, -0.06), 0.055, 0.075, '#2a1608', hr);
    blob(off(-0.05, 0.1), 0.025, 0.02, '#2a1608', hr);
    blob(off(0.05, 0.1), 0.025, 0.02, '#2a1608', hr);
    const m = off(0, 0.15);
    c.strokeStyle = '#2a1608'; c.lineWidth = 0.035 * u;
    c.beginPath(); c.arc(m.x, m.y, 0.12 * u, hr + 0.35, hr + Math.PI - 0.35); c.stroke();
    c.restore();
  }
}
