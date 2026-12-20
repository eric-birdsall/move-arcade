// Tower Smash geometry, kept free of the DOM so tools/test-tower-smash.mjs can check it.
// Everything is in playfield px (1000 × 650). u = shoulder width in playfield px.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// The parts of the body that smash blocks. r = hit radius in shoulder widths.
// Close (laptop) plays with hands only: knees and feet aren't in view.
export const LIMBS = [
  { id: 'lh', kind: 'hand', end: 15, root: 13, r: 0.15 },
  { id: 'rh', kind: 'hand', end: 16, root: 14, r: 0.15 },
  { id: 'lk', kind: 'knee', end: 25, r: 0.17, legs: true },
  { id: 'rk', kind: 'knee', end: 26, r: 0.17, legs: true },
  { id: 'lf', kind: 'foot', end: 27, toe: 31, r: 0.17, legs: true },
  { id: 'rf', kind: 'foot', end: 28, toe: 32, r: 0.17, legs: true },
];

// Where each limb's striking point is this frame: the fist sits a little past the wrist along
// the forearm; the foot is between the ankle and the toes. Missing limbs are left out.
export function limbPoints(lm, seen, close) {
  const out = {};
  for (const limb of LIMBS) {
    if ((limb.legs && close) || !seen(limb.end)) continue;
    const e = lm[limb.end];
    let x = e.x, y = e.y;
    if (limb.root !== undefined && seen(limb.root)) { x += (e.x - lm[limb.root].x) * 0.25; y += (e.y - lm[limb.root].y) * 0.25; }
    if (limb.toe !== undefined && seen(limb.toe)) { x = (e.x + lm[limb.toe].x) / 2; y = (e.y + lm[limb.toe].y) / 2; }
    out[limb.id] = { x, y };
  }
  return out;
}

// Liang–Barsky: where (0–1) the segment a→b first enters the rectangle, or null if it misses.
// A segment starting inside the rectangle enters at 0.
export function segmentEnters(a, b, r) {
  const dx = b.x - a.x, dy = b.y - a.y;
  let low = 0, high = 1;
  for (const [p, q] of [[-dx, a.x - r.x], [dx, r.x + r.w - a.x], [-dy, a.y - r.y], [dy, r.y + r.h - a.y]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) low = Math.max(low, t); else high = Math.min(high, t);
    if (low > high) return null;
  }
  return low;
}

// The blocks a limb struck while moving from a to b over `seconds`. A hit needs a real swing:
// at least minSpeed shoulder widths per second. A jump of more than 3 shoulder widths between
// samples is a tracking glitch, not a strike. Returns [{index, x, y, vx, vy}], nearest first.
export function sweepHits(a, b, seconds, u, limb, minSpeed, blocks, size = 1) {
  if (!a || !b || !(seconds > 0) || !(u > 0)) return [];
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  if (dist > 3 * u || dist / seconds / u < minSpeed) return [];
  const pad = limb.r * u * size;
  const vx = (b.x - a.x) / seconds, vy = (b.y - a.y) / seconds;
  const hits = [];
  blocks.forEach((blk, index) => {
    const t = segmentEnters(a, b, { x: blk.x - blk.w / 2 - pad, y: blk.y - blk.h / 2 - pad, w: blk.w + pad * 2, h: blk.h + pad * 2 });
    if (t === null) return;
    hits.push({ index, t, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, vx, vy });
  });
  return hits.sort((p, q) => p.t - q.t);
}

// A new tower beside the player: on the floor, as tall as from there to above the head, with its
// inner edge just under a shoulder width out from the body's middle, so a punch or a kick out to
// that side reaches it.
//   x: body middle; u: shoulder width; floor: floor line; top: a bit above the head;
//   side: -1 screen left, +1 screen right; close: laptop view (towers rise from the bottom edge).
export function towerLayout({ x, u, floor, top, side, close, size = 1 }) {
  const h = clamp(0.42 * u * size, 26, close ? 82 : 70);
  const w = clamp(0.62 * u * size, 40, 130);
  const base = close ? 650 : floor;
  // Never taller than the screen: the top block stays below the score and clock.
  const count = clamp(Math.floor((base - Math.max(top, 95)) / h), 4, 13);
  const inner = (size > 1 ? 0.85 : 0.95) * u;
  const cx = clamp(x + side * (inner + w / 2), w / 2 + 8, 992 - w / 2);
  return { x: cx, base, w, h, count };
}
