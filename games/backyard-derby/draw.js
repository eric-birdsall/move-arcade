// Backyard Derby drawing: the backyard ballpark, Bear the pitcher, the ring and ball, home run
// landing spots, fireworks and the scoreboard of ten balls. Everything is drawn in code on the
// game's 1000 × 650 playfield (the context is already scaled to it).

import { clamp } from './sense.js';

// The infield sits right of centre, as if you stand in the batter's box beside home plate: you
// stand in the middle of the camera picture, and Bear and the pitch stay in view beside you.
const DX = 150;
export const MOUND = { x: 500 + DX, y: 428 }; // Bear's feet
export const BEAR_S = 0.95;
// Where home runs land, by field: screen-left swings go left, screen-right go right.
export const SPOTS = {
  pool: { x: 175, y: 252, side: -1 },
  balloon: { x: 318, y: 120, side: -1 },
  scoreboard: { x: 830, y: 158, side: 1 },
  fan: { x: 676, y: 150, side: 1 },
};
const BALLOON = { x: 300, y: 92 };
const FENCE = 262, FENCE_LOW = 284, LOW_END = 330; // the left-field fence dips so the pool shows

const oval = (c, x, y, rx, ry, color) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2); c.fill(); };
export function text(c, s, x, y, size, color = '#fffbe8', { align = 'center', stroke = true } = {}) {
  c.font = `800 ${size}px ui-rounded, system-ui, sans-serif`;
  c.textAlign = align; c.textBaseline = 'middle';
  if (stroke) { c.lineWidth = size * 0.18; c.strokeStyle = 'rgba(20,40,30,0.7)'; c.lineJoin = 'round'; c.strokeText(s, x, y); }
  c.fillStyle = color; c.fillText(s, x, y);
}
const ease = (u) => u * u * (3 - 2 * u);

// ---------- the ballpark: everything that never moves, drawn once per screen size ----------
export function drawPark(c) {
  const sky = c.createLinearGradient(0, 0, 0, 300);
  sky.addColorStop(0, '#7cc8f0'); sky.addColorStop(1, '#d8f0f6');
  c.fillStyle = sky; c.fillRect(0, 0, 1000, 320);
  oval(c, 900, 70, 46, 46, '#fff3b0'); oval(c, 900, 70, 62, 62, 'rgba(255,243,176,0.25)');
  for (const [x, y, s] of [[120, 60, 1], [560, 48, 0.8], [720, 96, 0.6]]) {
    oval(c, x, y, 52 * s, 18 * s, '#ffffffd8'); oval(c, x - 28 * s, y + 4 * s, 30 * s, 14 * s, '#ffffffd8'); oval(c, x + 30 * s, y + 3 * s, 34 * s, 15 * s, '#ffffffd8');
  }
  // Trees beyond the fence.
  for (const [x, r, col] of [[40, 70, '#4f8f45'], [110, 52, '#5c9c4c'], [430, 58, '#4f8f45'], [520, 46, '#6aa953'], [960, 74, '#4f8f45'], [905, 50, '#5c9c4c']]) {
    c.fillStyle = '#7a5434'; c.fillRect(x - 7, FENCE - r * 0.9, 14, r);
    oval(c, x, FENCE - r * 1.1, r * 0.8, r * 0.75, col); oval(c, x - r * 0.35, FENCE - r * 0.85, r * 0.5, r * 0.45, col);
  }
  // A house in center-right field (the fan sits on its roof).
  c.fillStyle = '#f4d7a8'; c.fillRect(598, 196, 140, 70);
  c.fillStyle = '#c4584a'; c.beginPath(); c.moveTo(586, 200); c.lineTo(668, 150); c.lineTo(750, 200); c.closePath(); c.fill();
  c.fillStyle = '#8fd0ef'; c.fillRect(618, 214, 30, 24); c.fillRect(690, 214, 30, 24);
  c.fillStyle = '#7a4c30'; c.fillRect(657, 226, 22, 40);
  // The neighbour's pool, seen over the low part of the fence.
  const px = SPOTS.pool.x, py = 256;
  c.fillStyle = '#e9e3cf'; c.fillRect(px - 112, py, 224, FENCE_LOW - py); // the deck
  oval(c, px, py, 112, 22, '#f4f1e4');
  oval(c, px, py, 100, 17, '#3fb6e8');
  oval(c, px - 34, py - 4, 40, 5, '#a9e6fb'); oval(c, px + 40, py + 5, 26, 3, '#a9e6fb');
  // A float ring and the ladder.
  c.strokeStyle = '#ff6a5a'; c.lineWidth = 6; c.beginPath(); c.ellipse(px + 46, py - 2, 15, 6, 0, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = '#d0d4d8'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(px - 88, py - 26); c.lineTo(px - 88, py - 6); c.moveTo(px - 74, py - 26); c.lineTo(px - 74, py - 6);
  c.moveTo(px - 88, py - 26); c.quadraticCurveTo(px - 81, py - 34, px - 74, py - 26); c.stroke();
  // Scoreboard posts (the board itself is drawn live, it lights up).
  c.fillStyle = '#5c4632'; c.fillRect(790, 190, 10, FENCE - 190); c.fillRect(862, 190, 10, FENCE - 190);
  // Grass with mowed stripes fanning out from home plate.
  c.fillStyle = '#6fb552'; c.fillRect(0, FENCE, 1000, 650 - FENCE);
  for (let i = -10; i <= 8; i += 2) {
    c.fillStyle = 'rgba(255,255,255,0.07)';
    c.beginPath(); c.moveTo(500 + DX, 760); c.lineTo(500 + DX + i * 95, FENCE); c.lineTo(500 + DX + (i + 1) * 95, FENCE); c.closePath(); c.fill();
  }
  // Warning track along the fence.
  c.fillStyle = '#c99a62'; c.fillRect(0, FENCE + 32, 1000, 14);
  // Fence: wooden boards, lower in left field.
  for (let x = 0; x < 1000; x += 26) {
    const top = x < LOW_END ? FENCE_LOW : FENCE;
    c.fillStyle = (x / 26) % 2 ? '#d9a45f' : '#cf9853';
    c.beginPath(); c.moveTo(x, top + 4); c.lineTo(x + 12, top - 4); c.lineTo(x + 24, top + 4); c.lineTo(x + 24, FENCE + 34); c.lineTo(x, FENCE + 34); c.fill();
  }
  c.fillStyle = '#a87440'; c.fillRect(0, FENCE + 10, 1000, 6); c.fillRect(0, FENCE + 26, 1000, 5);
  // Infield: dirt diamond with grass inside, the mound and the bases.
  const H0 = { x: 500 + DX, y: 700 }, B1 = { x: 800 + DX, y: 478 }, B2 = { x: 500 + DX, y: 360 }, B3 = { x: 200 + DX, y: 478 };
  c.fillStyle = '#d6a66d';
  c.beginPath(); c.moveTo(H0.x, H0.y + 40); c.lineTo(B1.x + 60, B1.y); c.lineTo(B2.x, B2.y - 22); c.lineTo(B3.x - 60, B3.y); c.closePath(); c.fill();
  c.fillStyle = '#79bf5b';
  c.beginPath(); c.moveTo(H0.x, H0.y - 70); c.lineTo(B1.x - 70, B1.y + 4); c.lineTo(B2.x, B2.y + 26); c.lineTo(B3.x + 70, B3.y + 4); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(H0.x, H0.y); c.lineTo(-200, 430); c.moveTo(H0.x, H0.y); c.lineTo(1200, 430); c.stroke();
  oval(c, MOUND.x, MOUND.y - 2, 86, 18, '#c8915a'); oval(c, MOUND.x, MOUND.y - 4, 22, 4, '#fff');
  for (const b of [B1, B2, B3]) {
    c.save(); c.translate(b.x, b.y); c.scale(1, 0.4); c.rotate(Math.PI / 4);
    c.fillStyle = '#fff'; c.fillRect(-13, -13, 26, 26); c.restore();
  }
}

// ---------- live parts of the backdrop ----------
export function drawBalloon(c, t, wobble) {
  const x = BALLOON.x, y = BALLOON.y + Math.sin(t * 0.8) * 6;
  c.save(); c.translate(x, y); c.rotate(Math.sin(t * 9) * 0.25 * wobble);
  c.strokeStyle = '#6b4a2e'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(-22, 34); c.lineTo(-12, 62); c.moveTo(22, 34); c.lineTo(12, 62); c.stroke();
  c.fillStyle = '#9a6a3c'; c.fillRect(-14, 60, 28, 20);
  const cols = ['#ef5a4f', '#ffd24a', '#4aa7ef', '#ffd24a', '#ef5a4f'];
  for (let i = 0; i < 5; i++) {
    c.fillStyle = cols[i];
    c.beginPath(); c.ellipse(0, 0, 44 - i * 9.5, 48, 0, -Math.PI * 0.5, Math.PI * 0.5); c.ellipse(0, 0, 44 - i * 9.5, 48, 0, Math.PI * 0.5, Math.PI * 1.5); c.fill();
  }
  c.fillStyle = 'rgba(255,255,255,0.35)'; oval(c, -16, -18, 8, 14, 'rgba(255,255,255,0.35)');
  c.restore();
}

export function drawScoreboard(c, homers, flash, t) {
  c.save(); c.translate(760, 108);
  c.fillStyle = '#24563a'; c.beginPath(); c.roundRect(0, 0, 150, 86, 8); c.fill();
  c.strokeStyle = '#f2e7c4'; c.lineWidth = 4; c.stroke();
  if (flash > 0) {
    // Chasing lights round the edge, and HOME RUN!
    for (let i = 0; i < 18; i++) {
      const on = (Math.floor(t * 12) + i) % 3 === 0;
      const u = i / 18, px = u < 0.5 ? u * 2 * 150 : (1 - (u - 0.5) * 2) * 150, py = u < 0.5 ? 6 : 80;
      oval(c, px, py, 4, 4, on ? '#fff36b' : '#8a7c3a');
    }
    const col = Math.floor(t * 6) % 2 ? '#ffffff' : '#fff36b';
    text(c, 'HOME', 75, 32, 24, col, { stroke: false }); text(c, 'RUN!', 75, 58, 24, col, { stroke: false });
  } else {
    text(c, 'HOME RUNS', 75, 22, 15, '#f2e7c4', { stroke: false });
    c.fillStyle = '#123322'; c.beginPath(); c.roundRect(50, 34, 50, 42, 6); c.fill();
    text(c, String(homers), 75, 57, 32, '#ffcf4a', { stroke: false });
  }
  c.restore();
}

// The fan on the roof: a little raccoon in a cap who catches home run balls in a glove.
export function drawFan(c, t, cheer, holding) {
  const hop = cheer > 0 ? Math.abs(Math.sin(t * 10)) * 12 : 0;
  c.save(); c.translate(668, 160 - hop);
  oval(c, 0, 6, 14, 16, '#8c8f96');
  oval(c, 0, -14, 14, 12, '#9ea1a8');
  oval(c, -10, -24, 5, 6, '#6e7178'); oval(c, 10, -24, 5, 6, '#6e7178');
  c.fillStyle = '#2c2e33'; c.beginPath(); c.ellipse(0, -15, 12, 4.5, 0, 0, Math.PI * 2); c.fill();
  oval(c, -5, -15, 2.2, 2.2, '#fff'); oval(c, 5, -15, 2.2, 2.2, '#fff');
  oval(c, 0, -9, 3, 2, '#2c2e33');
  c.fillStyle = '#2f6fd6'; c.beginPath(); c.arc(0, -20, 12, Math.PI, 0); c.fill(); c.fillRect(0, -22, 16, 4);
  // Glove up high when the ball is coming or caught.
  const up = cheer > 0 || holding;
  c.strokeStyle = '#8c8f96'; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(10, 0); c.lineTo(up ? 14 : 18, up ? -24 : 10); c.stroke();
  oval(c, up ? 12 : 20, up ? -30 : 12, 9, 10, '#8b5a2b');
  if (holding) oval(c, 12, -33, 5, 5, '#fffdf3');
  c.restore();
}

// ---------- Bear the pitcher ----------
// pose: { windup (0…1 or -1), follow (0…1 after release, else 0), dance (s), wave (s), idle (s) }
// The throwing paw (screen left) at windup w, in Bear's own units (feet at 0,0; up is negative).
function throwPaw(w) {
  if (w < 0.35) return { x: -8, y: -88 };
  if (w < 0.75) { const u = ease((w - 0.35) / 0.4); return { x: -8 - 56 * u, y: -88 - 62 * u }; }
  const u = ease((w - 0.75) / 0.25);
  return { x: -64 + 40 * u, y: -150 + 28 * u };
}
// Where the ball leaves Bear's paw, on the playfield.
export function releasePoint() {
  const p = throwPaw(1);
  return { x: MOUND.x + p.x * BEAR_S, y: MOUND.y + p.y * BEAR_S };
}

export function drawBear(c, pose, t) {
  const { windup = -1, follow = 0, dance = 0, wave = 0 } = pose;
  const bounce = dance > 0 ? Math.abs(Math.sin(dance * 9)) * 16 : Math.sin(t * 2.2) * 1.5;
  const lift = windup > 0.35 && windup < 1 ? Math.sin(clamp((windup - 0.35) / 0.65, 0, 1) * Math.PI) : 0;
  c.save(); c.translate(MOUND.x, MOUND.y); c.scale(BEAR_S, BEAR_S);
  oval(c, 0, 0, 52, 9, 'rgba(40,60,30,0.35)');
  c.translate(0, -bounce);
  const fur = '#8a5a33', dark = '#6d4425', tan = '#e0bb85';
  // Legs (the right one on screen lifts in the windup).
  oval(c, -22, -18, 17, 22, dark);
  oval(c, 22 + lift * 6, -18 - lift * 34, 17, 22, dark);
  // Cap brim, peeking up behind the head (the cap is on backwards).
  c.fillStyle = '#b8322a'; c.beginPath(); c.ellipse(0, -170, 30, 9, 0, Math.PI, 0); c.fill();
  // Body and belly.
  oval(c, 0, -72, 44, 50, fur);
  oval(c, 0, -64, 28, 34, tan);
  c.fillStyle = '#fffaf0'; c.beginPath(); c.roundRect(-30, -102, 60, 20, 8); c.fill();
  text(c, 'BEAR', 0, -92, 15, '#b8322a', { stroke: false });
  // Glove arm (screen right): glove in front of the chest, or waving / dancing.
  let gx = 30, gy = -84;
  if (dance > 0) { gx = 52; gy = -150 + Math.sin(dance * 9) * 10; }
  else if (windup >= 0 && windup < 0.35) { gx = 10; gy = -86; }
  else if (windup >= 0.75) { gx = 48; gy = -96; }
  c.strokeStyle = fur; c.lineWidth = 20; c.lineCap = 'round';
  c.beginPath(); c.moveTo(32, -100); c.lineTo(gx, gy); c.stroke();
  oval(c, gx + 4, gy, 17, 19, '#7b4a20'); oval(c, gx + 4, gy - 4, 9, 9, '#9b6530');
  // Throwing arm (screen left).
  let p;
  if (windup >= 0) p = throwPaw(windup);
  else if (follow > 0) { const u = ease(follow); p = { x: -24 + 44 * u, y: -122 + 70 * u }; }
  else if (dance > 0) p = { x: -52, y: -150 - Math.sin(dance * 9 + 1) * 10 };
  else if (wave > 0) p = { x: -58 + Math.sin(wave * 12) * 10, y: -150 };
  else p = { x: -34, y: -56 };
  c.strokeStyle = fur;
  c.beginPath(); c.moveTo(-32, -100); c.lineTo(p.x, p.y); c.stroke();
  oval(c, p.x, p.y, 11, 11, dark);
  if (windup >= 0) oval(c, p.x, p.y - 4, 7, 7, '#fffdf3'); // the ball, until it's thrown
  // Head.
  oval(c, -25, -160, 12, 12, fur); oval(c, 25, -160, 12, 12, fur);
  oval(c, -25, -160, 6, 6, tan); oval(c, 25, -160, 6, 6, tan);
  oval(c, 0, -134, 35, 33, fur);
  oval(c, 0, -123, 16, 12, tan);
  oval(c, 0, -129, 6, 4.5, '#2a1a10');
  const blink = Math.sin(t * 1.3) > 0.985 ? 0.2 : 1;
  oval(c, -12, -142, 4, 4.5 * blink, '#2a1a10'); oval(c, 12, -142, 4, 4.5 * blink, '#2a1a10');
  c.strokeStyle = '#2a1a10'; c.lineWidth = 2.5; c.lineCap = 'round';
  c.beginPath(); c.arc(0, -122, 7, 0.25, Math.PI - 0.25); c.stroke();
  if (dance > 0) { c.fillStyle = '#e46a6a'; c.beginPath(); c.arc(0, -119, 5, 0, Math.PI); c.fill(); }
  // Cap crown, with the strap opening at the front (backwards cap).
  c.fillStyle = '#d63f35'; c.beginPath(); c.arc(0, -150, 31, Math.PI * 1.05, Math.PI * 1.95); c.fill();
  c.fillStyle = fur; c.beginPath(); c.arc(0, -150, 9, Math.PI, 0); c.fill();
  c.restore();
}

// ---------- the ring and the ball ----------
export function drawRing(c, ring, r, { p = -1, glow = 0, t = 0 } = {}) {
  c.save();
  c.lineWidth = 5;
  c.strokeStyle = glow > 0 ? '#fff36b' : 'rgba(255,255,255,0.85)';
  c.setLineDash([14, 10]); c.lineDashOffset = -t * 30;
  c.beginPath(); c.arc(ring.x, ring.y, r, 0, Math.PI * 2); c.stroke();
  c.setLineDash([]);
  c.globalAlpha = glow > 0 ? 0.35 + 0.25 * glow : 0.12 + 0.05 * Math.sin(t * 5);
  c.fillStyle = glow > 0 ? '#fff36b' : '#ffffff'; c.fill();
  c.globalAlpha = 1;
  // The closing circle: shrinks onto the ring as the ball comes in.
  if (p >= 0 && p < 1) {
    c.strokeStyle = `rgba(255,236,120,${0.35 + 0.6 * p})`; c.lineWidth = 4;
    c.beginPath(); c.arc(ring.x, ring.y, r * (1 + 2.2 * (1 - p)), 0, Math.PI * 2); c.stroke();
  }
  c.restore();
}

export function drawBall(c, x, y, r, spin = 0, alpha = 1) {
  c.save(); c.globalAlpha = alpha; c.translate(x, y); c.rotate(spin);
  const g = c.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#e6dfcf');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
  if (r > 5) {
    c.strokeStyle = '#d6453d'; c.lineWidth = Math.max(1, r * 0.09);
    c.beginPath(); c.arc(-r * 1.25, 0, r * 0.9, -0.75, 0.75); c.stroke();
    c.beginPath(); c.arc(r * 1.25, 0, r * 0.9, Math.PI - 0.75, Math.PI + 0.75); c.stroke();
  }
  c.restore();
}

// ---------- particles: fireworks, splashes, sparkles ----------
export function burst(list, x, y, { n = 30, speed = 220, colors = ['#fff36b'], life = 1.2, gravity = 160, size = 4 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.3, s = speed * (0.5 + Math.random() * 0.6);
    list.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, gravity, size, color: colors[i % colors.length] });
  }
}
export function stepParticles(list, dt) {
  for (const p of list) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.gravity * dt; p.vx *= Math.exp(-dt * 1.2); p.life -= dt; }
  return list.filter((p) => p.life > 0);
}
export function drawParticles(c, list) {
  for (const p of list) {
    c.globalAlpha = clamp(p.life / p.max, 0, 1);
    oval(c, p.x, p.y, p.size, p.size, p.color);
  }
  c.globalAlpha = 1;
}

// ---------- the player: a faint silhouette (or camera cut-out) standing at home plate ----------
const LIMBS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];
export function drawPoseSilhouette(c, pts, alpha) {
  const ok = (i) => pts[i] && pts[i].v >= 0.5;
  if (!ok(11) || !ok(12)) return;
  const width = clamp(Math.hypot(pts[11].x - pts[12].x, pts[11].y - pts[12].y) * 0.32, 12, 80);
  c.save(); c.globalAlpha = alpha; c.fillStyle = '#e8f4ff'; c.strokeStyle = '#e8f4ff';
  c.lineCap = 'round'; c.lineJoin = 'round';
  if ([11, 12, 24, 23].every(ok)) {
    c.beginPath(); [11, 12, 24, 23].forEach((i, n) => (n ? c.lineTo(pts[i].x, pts[i].y) : c.moveTo(pts[i].x, pts[i].y))); c.closePath(); c.fill();
  } else { // Close: no hips in view, so a torso dropping off the bottom
    const a = pts[11], b = pts[12];
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(b.x, 700); c.lineTo(a.x, 700); c.closePath(); c.fill();
  }
  for (const [a, b] of LIMBS) {
    if (!ok(a) || !ok(b)) continue;
    c.lineWidth = width; c.beginPath(); c.moveTo(pts[a].x, pts[a].y); c.lineTo(pts[b].x, pts[b].y); c.stroke();
  }
  if (ok(0)) oval(c, pts[0].x, pts[0].y, width * 0.8, width, '#e8f4ff');
  c.restore();
}

// ---------- the ten balls along the top: one per swing ----------
export function drawSwingRow(c, results, total, t) {
  const gap = 46, x0 = 500 - ((total - 1) * gap) / 2, y = 36;
  c.save();
  c.fillStyle = 'rgba(20,50,35,0.55)'; c.beginPath(); c.roundRect(x0 - 32, y - 26, (total - 1) * gap + 64, 52, 26); c.fill();
  for (let i = 0; i < total; i++) {
    const x = x0 + i * gap, r = results[i];
    if (r === 'hit') {
      oval(c, x, y, 21, 21, 'rgba(255,220,80,0.45)');
      drawBall(c, x, y, 16, 0.4);
      c.fillStyle = '#ffcf4a'; c.beginPath(); c.moveTo(x + 9, y - 22); c.lineTo(x + 9, y - 8); c.lineTo(x + 20, y - 18); c.fill();
    } else if (r === 'miss') drawBall(c, x, y, 13, 0.4, 0.35);
    else {
      const now = i === results.length;
      c.strokeStyle = now ? `rgba(255,243,107,${0.6 + 0.4 * Math.sin(t * 6)})` : 'rgba(255,255,255,0.45)';
      c.lineWidth = now ? 4 : 3; c.beginPath(); c.arc(x, y, 14, 0, Math.PI * 2); c.stroke();
    }
  }
  c.restore();
}

// The camera for a home run: zooms toward where the ball is going and back. Returns a transform
// to apply to the backdrop: { z, fx, fy } (zoom, and the playfield point at the screen centre).
export function followCam(stage, u, spot) {
  const k = stage === 'fly' ? ease(clamp(u, 0, 1)) : stage === 'land' ? 1 : stage === 'back' ? 1 - ease(clamp(u, 0, 1)) : 0;
  const z = 1 + 0.65 * k;
  // Keep the zoomed view inside the park: no black past its edges.
  const fx = clamp(500 + (spot.x - 500) * k, 500 / z, 1000 - 500 / z);
  const fy = clamp(325 + (spot.y - 325) * k, 325 / z, 650 - 325 / z);
  return { z, fx, fy };
}
export function applyCam(c, cam) {
  c.translate(500, 325); c.scale(cam.z, cam.z); c.translate(-cam.fx, -cam.fy);
}
