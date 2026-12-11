// Backyard Derby 3D: the flat drawing on top of the 3D world, on the game's 1000 × 650 playfield
// (the context is already scaled to it): the ring, the player's silhouette, the row of ten swings,
// sparkles and text.

import { clamp } from './sense.js';

const oval = (c, x, y, rx, ry, color) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2); c.fill(); };
export function text(c, s, x, y, size, color = '#fffbe8', { align = 'center', stroke = true } = {}) {
  c.font = `800 ${size}px ui-rounded, system-ui, sans-serif`;
  c.textAlign = align; c.textBaseline = 'middle';
  if (stroke) { c.lineWidth = size * 0.18; c.strokeStyle = 'rgba(20,40,30,0.7)'; c.lineJoin = 'round'; c.strokeText(s, x, y); }
  c.fillStyle = color; c.fillText(s, x, y);
}

// The ring: a hoop floating in the air in front of you, over the plate. Drawn in two parts so the
// ball flies through it: 'back' (the glow, the far half of the hoop and the closing circle) before
// the ball, 'front' (the near half, thicker and brighter) after it.
const TILT = 0.86; // the hoop's height / width: tipped back a little, so it reads as a hoop
export function drawRing(c, ring, r, { p = -1, glow = 0, t = 0, part = 'back' } = {}) {
  c.save();
  const col = glow > 0 ? '#fff36b' : 'rgba(255,255,255,0.9)';
  c.setLineDash([14, 10]); c.lineDashOffset = -t * 30; c.lineCap = 'round';
  if (part === 'back') {
    c.globalAlpha = glow > 0 ? 0.35 + 0.25 * glow : 0.12 + 0.05 * Math.sin(t * 5);
    c.fillStyle = glow > 0 ? '#fff36b' : '#ffffff';
    c.beginPath(); c.ellipse(ring.x, ring.y, r, r * TILT, 0, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 0.75; c.lineWidth = 3.5; c.strokeStyle = col;
    c.beginPath(); c.ellipse(ring.x, ring.y, r, r * TILT, 0, Math.PI, Math.PI * 2); c.stroke();
    c.setLineDash([]); c.globalAlpha = 1;
    // The closing circle: shrinks onto the ring as the ball comes in.
    if (p >= 0 && p < 1) {
      c.strokeStyle = `rgba(255,236,120,${0.35 + 0.6 * p})`; c.lineWidth = 4;
      const k = 1 + 2.2 * (1 - p);
      c.beginPath(); c.ellipse(ring.x, ring.y, r * k, r * TILT * k, 0, 0, Math.PI * 2); c.stroke();
    }
  } else {
    c.lineWidth = 7; c.strokeStyle = 'rgba(20,40,30,0.35)';
    c.beginPath(); c.ellipse(ring.x, ring.y + 2, r, r * TILT, 0, 0, Math.PI); c.stroke();
    c.lineWidth = 5.5; c.strokeStyle = col;
    c.beginPath(); c.ellipse(ring.x, ring.y, r, r * TILT, 0, 0, Math.PI); c.stroke();
  }
  c.restore();
}

// Home plate on the ground in front of you, under the strike zone (centre x, half-width w), with
// the ring's shadow (at ringX, radius r) on the ground.
export function drawPlate(c, x, y, w, ringX, r) {
  c.save();
  const h = w * 0.27;
  oval(c, ringX, y + h * 0.15, r * 1.25, r * 0.3, 'rgba(20,40,20,0.22)'); // the ring's shadow
  c.fillStyle = 'rgba(120,110,95,0.6)';
  const plate = (dy) => {
    c.beginPath(); c.moveTo(x - w, y - h + dy); c.lineTo(x + w, y - h + dy); c.lineTo(x + w * 0.8, y + dy);
    c.lineTo(x, y + h * 0.9 + dy); c.lineTo(x - w * 0.8, y + dy); c.closePath();
  };
  plate(4); c.fill();
  c.fillStyle = '#fbfaf4'; plate(0); c.fill();
  c.restore();
}

// The strike zone: a see-through box in the air over the plate, with a faint 3 × 3 grid.
export function drawStrikeZone(c, z) {
  const w = z.x1 - z.x0, h = z.y1 - z.y0;
  c.save();
  c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(z.x0, z.y0, w, h);
  c.strokeStyle = 'rgba(255,255,255,0.2)'; c.lineWidth = 1.5;
  c.beginPath();
  for (const k of [1 / 3, 2 / 3]) {
    c.moveTo(z.x0 + w * k, z.y0); c.lineTo(z.x0 + w * k, z.y1);
    c.moveTo(z.x0, z.y0 + h * k); c.lineTo(z.x1, z.y0 + h * k);
  }
  c.stroke();
  c.strokeStyle = 'rgba(20,40,30,0.35)'; c.lineWidth = 5; c.strokeRect(z.x0, z.y0 + 1.5, w, h);
  c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 3; c.strokeRect(z.x0, z.y0, w, h);
  c.restore();
}

// The ball's shadow on the ground, getting darker and sharper as the ball gets near.
export function drawBallShadow(c, x, y, r, alpha) {
  if (alpha <= 0.01) return;
  oval(c, x, y, r, r * 0.32, `rgba(15,30,15,${0.45 * alpha})`);
}

// The catcher's mitt peeking up at the bottom of the screen, with the ball in it. u: 0…1 pops it up.
export function drawMitt(c, x, y, u) {
  const k = Math.min(1, u * 3), s = 1 - (1 - k) ** 3;
  c.save(); c.translate(x, y + (1 - s) * 120); c.rotate(x > 520 ? -0.35 : x < 480 ? 0.35 : 0);
  oval(c, 0, 8, 62, 56, '#7a3f1c');
  oval(c, 0, 0, 56, 50, '#a85a2a');
  oval(c, 0, 4, 34, 30, '#7a3f1c');
  c.fillStyle = '#a85a2a';
  for (let i = -2; i <= 1; i++) { c.beginPath(); c.roundRect(i * 24 + 2, -78, 20, 50, 10); c.fill(); }
  c.beginPath(); c.roundRect(x > 500 ? -76 : 52, -30, 24, 44, 12); c.fill(); // thumb
  drawBall(c, 0, 2, 24, 0.5);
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

// The player: a faint silhouette standing at home plate. ghost 0…1 turns it from pale to dark navy
// (while a pitch is coming, so the white ball shows against it).
const LIMBS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
export function drawPoseSilhouette(c, pts, alpha, ghost = 0) {
  const ok = (i) => pts[i] && pts[i].v >= 0.5;
  if (!ok(11) || !ok(12)) return;
  const width = clamp(Math.hypot(pts[11].x - pts[12].x, pts[11].y - pts[12].y) * 0.32, 12, 80);
  const col = `rgb(${mix([232, 244, 255], [18, 32, 70], ghost).join(',')})`;
  c.save(); c.globalAlpha = alpha; c.fillStyle = col; c.strokeStyle = col;
  if (ghost > 0.05) { c.shadowColor = `rgba(225,240,255,${0.7 * ghost})`; c.shadowBlur = 10; } // a soft light edge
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
  if (ok(0)) oval(c, pts[0].x, pts[0].y, width * 0.8, width, col);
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
