// Backyard Derby 3D: the flat drawing. The left panel's batter's box and the fence post are in screen
// px; the rest is on the game's 1000 × 650 playfield (the context is already scaled to it): the ring,
// the player's silhouette, the row of ten swings, sparkles and text.

import { clamp } from './sense.js';

const oval = (c, x, y, rx, ry, color) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2); c.fill(); };
export function text(c, s, x, y, size, color = '#fffbe8', { align = 'center', stroke = true, maxW = Infinity } = {}) {
  c.font = `800 ${size}px ui-rounded, system-ui, sans-serif`;
  const w = c.measureText(s).width;
  if (w > maxW) { size *= maxW / w; c.font = `800 ${size}px ui-rounded, system-ui, sans-serif`; }
  c.textAlign = align; c.textBaseline = 'middle';
  if (stroke) { c.lineWidth = size * 0.18; c.strokeStyle = 'rgba(20,40,30,0.7)'; c.lineJoin = 'round'; c.strokeText(s, x, y); }
  c.fillStyle = color; c.fillText(s, x, y);
}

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

// The player: a faint silhouette standing at home plate.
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

// The ten swings: a gold ball for a home run, a plain ball for a hit that was caught or fielded,
// a faint one for a miss.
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
    } else if (r === 'out') drawBall(c, x, y, 14, 0.4, 0.8);
    else if (r === 'miss') drawBall(c, x, y, 13, 0.4, 0.35);
    else {
      const now = i === results.length;
      c.strokeStyle = now ? `rgba(255,243,107,${0.6 + 0.4 * Math.sin(t * 6)})` : 'rgba(255,255,255,0.45)';
      c.lineWidth = now ? 4 : 3; c.beginPath(); c.arc(x, y, 14, 0, Math.PI * 2); c.stroke();
    }
  }
  c.restore();
}

// The left panel's backdrop: sky, a backstop fence, grass, and a dirt circle with home plate at the
// player's feet. L = the panel (screen px); feet = where the player's feet are; k = how big a
// playfield unit looks here compared with the old full-screen view (for sizing the plate).
export function drawBatterBox(c, L, feet, k) {
  const { x, y, w, h } = L, horizon = y + h * 0.5;
  c.save();
  let g = c.createLinearGradient(0, y, 0, horizon);
  g.addColorStop(0, '#56aee8'); g.addColorStop(1, '#d4eef8');
  c.fillStyle = g; c.fillRect(x, y, w, horizon - y);
  // The backstop: green posts and a chain-link fence.
  const top = y + h * 0.26;
  c.fillStyle = 'rgba(120,140,150,0.18)'; c.fillRect(x, top, w, horizon - top);
  c.strokeStyle = 'rgba(90,105,115,0.45)'; c.lineWidth = 1.5;
  const step = Math.max(10, h * 0.022);
  c.beginPath();
  for (let i = -h; i < w + h; i += step) {
    c.moveTo(x + i, top); c.lineTo(x + i + (horizon - top), horizon);
    c.moveTo(x + i, horizon); c.lineTo(x + i + (horizon - top), top);
  }
  c.save(); c.beginPath(); c.rect(x, top, w, horizon - top); c.clip();
  c.stroke(); c.restore();
  c.fillStyle = '#2f6b45';
  c.fillRect(x, top - h * 0.012, w, h * 0.016);
  for (const f of [0.08, 0.5, 0.92]) c.fillRect(x + w * f - h * 0.008, top - h * 0.012, h * 0.016, horizon - top + h * 0.012);
  // Grass, mown in stripes.
  g = c.createLinearGradient(0, horizon, 0, y + h);
  g.addColorStop(0, '#6fb24e'); g.addColorStop(1, '#4f9a3c');
  c.fillStyle = g; c.fillRect(x, horizon, w, y + h - horizon);
  c.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 6; i += 2) c.fillRect(x, horizon + ((y + h - horizon) * i) / 6, w, (y + h - horizon) / 6);
  // Dirt around the plate, then the plate.
  const fy = Math.max(horizon + h * 0.08, feet.y);
  oval(c, feet.x, fy, w * 0.55, h * 0.08, '#c99560');
  oval(c, feet.x, fy, w * 0.47, h * 0.062, '#d2a06a');
  const p = clamp(26 * k, 10, w * 0.1);
  c.fillStyle = '#ffffff';
  c.beginPath(); c.moveTo(feet.x - p, fy - p * 0.25); c.lineTo(feet.x + p, fy - p * 0.25);
  c.lineTo(feet.x + p, fy + p * 0.05); c.lineTo(feet.x, fy + p * 0.35); c.lineTo(feet.x - p, fy + p * 0.05);
  c.closePath(); c.fill();
  c.restore();
}

// The wooden fence post between the panels, centred on x, full height H.
export function drawPost(c, x, H) {
  const w = Math.max(8, H * 0.012);
  c.save();
  const g = c.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, '#7a4b25'); g.addColorStop(0.35, '#b8804a'); g.addColorStop(1, '#6a3f1e');
  c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x + w / 2, 0, w * 0.5, H);
  c.fillStyle = g; c.fillRect(x - w / 2, 0, w, H);
  c.strokeStyle = 'rgba(70,40,15,0.35)'; c.lineWidth = 1;
  for (let y = H * 0.13; y < H; y += H * 0.21) { c.beginPath(); c.moveTo(x - w / 2, y); c.lineTo(x + w / 2, y + w * 0.4); c.stroke(); }
  c.restore();
}
