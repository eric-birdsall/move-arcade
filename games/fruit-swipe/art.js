// Fruit drawn in code: whole fruit, cut halves (with a visible inside), bomb and special fruit.
// Everything is drawn around (0,0) with radius r; callers translate/rotate first.

export const FRUITS = [
  { id: 'apple', name: 'apple', size: 1, skin: ['#ff7a7a', '#c81e3a'], flesh: '#fff3cf', rim: '#d32f45', juice: '#ffeaa6', seeds: '#5b3a1a', stem: true, leaf: true },
  { id: 'orange', name: 'orange', size: 1, skin: ['#ffc061', '#ef7a00'], flesh: '#ffa22b', rim: '#ef7a00', juice: '#ffb347', segments: 10, pores: true },
  { id: 'lemon', name: 'lemon', size: 0.9, sx: 1.25, sy: 0.92, skin: ['#fff48a', '#e2bd00'], flesh: '#fff59a', rim: '#e2bd00', juice: '#fff27a', segments: 8 },
  { id: 'melon', name: 'watermelon', size: 1.35, skin: ['#6fdc78', '#1f7a2e'], stripes: '#145a20', flesh: '#ff4d5e', rim: '#e9ffd9', rimOuter: '#1f7a2e', juice: '#ff4d5e', seeds: '#1b1b1b' },
  { id: 'kiwi', name: 'kiwi', size: 0.85, sx: 1.15, skin: ['#b08458', '#6b4a2b'], flesh: '#86cf45', rim: '#6b4a2b', core: '#f3ffd6', juice: '#b6e36b', seeds: '#1b1b1b', fuzzy: true },
  { id: 'plum', name: 'plum', size: 0.85, skin: ['#c08cff', '#5b2a9e'], flesh: '#ffd36b', rim: '#5b2a9e', juice: '#c58bff', stone: '#9a6232' },
  { id: 'peach', name: 'peach', size: 1, skin: ['#ffd0b0', '#ff7b5c'], flesh: '#ffcf7a', rim: '#ff8a65', juice: '#ffcf7a', stone: '#a0522d', crease: true },
];

export const SPECIALS = {
  frost: { id: 'frost', name: 'frost berry', size: 0.95, juice: '#bff3ff', flesh: '#e8fbff', rim: '#5fd3ff' },
  gold: { id: 'gold', name: 'gold star', size: 1, juice: '#ffe066', flesh: '#fff1a8', rim: '#f2b600' },
};

function ellipsePath(ctx, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
}

function starPath(ctx, r, points = 5, inner = 0.55) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const rr = i % 2 ? r * inner : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}

// ---------- whole fruit ----------
export function drawFruit(ctx, f, r, t = 0) {
  if (f.id === 'frost') return drawFrost(ctx, r, t);
  if (f.id === 'gold') return drawGold(ctx, r, t);
  const rx = r * (f.sx || 1), ry = r * (f.sy || 1);
  // soft shadow/outline for readability over the camera picture
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ellipsePath(ctx, rx + 3, ry + 3);
  ctx.fill();
  const g = ctx.createRadialGradient(-rx * 0.35, -ry * 0.4, r * 0.1, 0, 0, Math.max(rx, ry));
  g.addColorStop(0, f.skin[0]);
  g.addColorStop(1, f.skin[1]);
  ctx.fillStyle = g;
  ellipsePath(ctx, rx, ry);
  ctx.fill();

  if (f.stripes) {
    ctx.save();
    ellipsePath(ctx, rx, ry);
    ctx.clip();
    ctx.strokeStyle = f.stripes;
    ctx.lineWidth = r * 0.16;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * r * 0.42, -ry);
      ctx.bezierCurveTo(i * r * 0.55 + r * 0.12, -ry * 0.3, i * r * 0.55 - r * 0.12, ry * 0.3, i * r * 0.42, ry);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (f.pores) {
    ctx.fillStyle = 'rgba(160,70,0,0.25)';
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, d = r * (0.25 + ((i * 37) % 10) / 16);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d * 0.85, Math.sin(a) * d * 0.85, r * 0.035, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (f.fuzzy) {
    ctx.strokeStyle = 'rgba(60,35,15,0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * rx * 0.97, Math.sin(a) * ry * 0.97);
      ctx.lineTo(Math.cos(a) * rx * 1.05, Math.sin(a) * ry * 1.05);
      ctx.stroke();
    }
  }
  if (f.crease) {
    ctx.strokeStyle = 'rgba(200,70,50,0.45)';
    ctx.lineWidth = r * 0.06;
    ctx.beginPath();
    ctx.moveTo(-r * 0.1, -ry * 0.9);
    ctx.quadraticCurveTo(r * 0.25, 0, -r * 0.05, ry * 0.85);
    ctx.stroke();
  }
  // shine
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.ellipse(-rx * 0.38, -ry * 0.45, rx * 0.22, ry * 0.12, -0.6, 0, Math.PI * 2);
  ctx.fill();

  if (f.stem) {
    ctx.strokeStyle = '#6b3f1d';
    ctx.lineWidth = r * 0.09;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -ry * 0.85);
    ctx.quadraticCurveTo(r * 0.05, -ry * 1.15, r * 0.12, -ry * 1.25);
    ctx.stroke();
  }
  if (f.leaf) {
    ctx.fillStyle = '#4cc35a';
    ctx.beginPath();
    ctx.ellipse(r * 0.3, -ry * 1.12, r * 0.26, r * 0.11, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------- cut face (the inside), drawn flattened along the cut ----------
function drawFace(ctx, f, r) {
  const rx = r * (f.sx || 1);
  const ry = r * 0.3;
  ctx.save();
  ctx.fillStyle = f.rimOuter || f.rim;
  ellipsePath(ctx, rx, ry);
  ctx.fill();
  if (f.rimOuter) {
    ctx.fillStyle = f.rim;
    ellipsePath(ctx, rx * 0.93, ry * 0.86);
    ctx.fill();
  }
  ctx.fillStyle = f.flesh;
  ellipsePath(ctx, rx * (f.rimOuter ? 0.85 : 0.9), ry * (f.rimOuter ? 0.72 : 0.8));
  ctx.fill();
  ctx.scale(1, ry / rx); // draw details in a circle, squashed
  const fr = rx * 0.8;
  if (f.segments) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = r * 0.05;
    for (let i = 0; i < f.segments; i++) {
      const a = (i / f.segments) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * fr, Math.sin(a) * fr);
      ctx.stroke();
    }
  }
  if (f.core) {
    ctx.fillStyle = f.core;
    ctx.beginPath();
    ctx.arc(0, 0, fr * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }
  if (f.seeds) {
    ctx.fillStyle = f.seeds;
    const n = f.id === 'apple' ? 5 : 12;
    const d = f.id === 'apple' ? 0.25 : f.core ? 0.45 : 0.55;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * fr * d, Math.sin(a) * fr * d, r * 0.05, r * 0.09, a, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (f.stone) {
    ctx.fillStyle = f.stone;
    ctx.beginPath();
    ctx.ellipse(0, 0, fr * 0.35, fr * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// One half of a cut fruit. The cut runs along the local x-axis; side = -1 (top) or 1 (bottom).
export function drawHalf(ctx, f, r, side, t = 0) {
  const R = r * 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(-R, side < 0 ? -R : 0, R * 2, R);
  ctx.clip();
  drawFruit(ctx, f, r, t);
  ctx.restore();
  drawFace(ctx, f, r);
}

// ---------- bomb ----------
export function drawBomb(ctx, r, t) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 12);
  // Big pulsing red warning glow, so bombs stand out against a dimmed camera picture.
  const glow = ctx.createRadialGradient(0, 0, r * 0.7, 0, 0, r * 2.1);
  glow.addColorStop(0, `rgba(255,40,40,${0.55 + pulse * 0.35})`);
  glow.addColorStop(1, 'rgba(255,40,40,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2);
  ctx.fill();
  // Warning ring
  ctx.strokeStyle = `rgba(255,70,70,${0.5 + pulse * 0.5})`;
  ctx.lineWidth = r * 0.09;
  ctx.setLineDash([r * 0.28, r * 0.18]);
  ctx.beginPath();
  ctx.arc(0, 0, r * (1.42 + pulse * 0.08), t * 2, t * 2 + Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // Spikes
  ctx.fillStyle = '#3a4152';
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i / 8) * Math.PI * 2 + Math.PI / 8);
    ctx.beginPath();
    ctx.moveTo(r * 0.8, -r * 0.17);
    ctx.lineTo(r * 1.25, 0);
    ctx.lineTo(r * 0.8, r * 0.17);
    ctx.fill();
    ctx.restore();
  }
  // Body
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#6b7590');
  g.addColorStop(1, '#0d1018');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(255,90,90,${0.7 + pulse * 0.3})`;
  ctx.lineWidth = r * 0.12;
  ctx.stroke();
  // Fuse with a sparking tip
  ctx.strokeStyle = '#c9a36a';
  ctx.lineWidth = r * 0.12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.95);
  ctx.quadraticCurveTo(r * 0.15, -r * 1.35, r * 0.42, -r * 1.42);
  ctx.stroke();
  const sx = r * 0.42, sy = -r * 1.42;
  const spark = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * (0.45 + pulse * 0.2));
  spark.addColorStop(0, '#ffffff');
  spark.addColorStop(0.3, '#ffe066');
  spark.addColorStop(1, 'rgba(255,120,0,0)');
  ctx.fillStyle = spark;
  ctx.beginPath();
  ctx.arc(sx, sy, r * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffe066';
  ctx.lineWidth = r * 0.05;
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + t * 9, l = r * (0.25 + 0.2 * Math.abs(Math.sin(t * 17 + i * 2)));
    ctx.beginPath();
    ctx.moveTo(sx + Math.cos(a) * r * 0.12, sy + Math.sin(a) * r * 0.12);
    ctx.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l);
    ctx.stroke();
  }
  // X mark
  ctx.strokeStyle = '#ff4040';
  ctx.lineWidth = r * 0.18;
  ctx.beginPath();
  ctx.moveTo(-r * 0.34, -r * 0.3); ctx.lineTo(r * 0.34, r * 0.38);
  ctx.moveTo(r * 0.34, -r * 0.3); ctx.lineTo(-r * 0.34, r * 0.38);
  ctx.stroke();
}

// ---------- specials ----------
function drawFrost(ctx, r, t) {
  const glow = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.8);
  glow.addColorStop(0, 'rgba(120,220,255,0.55)');
  glow.addColorStop(1, 'rgba(120,220,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.8, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#f0fdff');
  g.addColorStop(1, '#3fb8f0');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = r * 0.08;
  ctx.lineCap = 'round';
  ctx.save();
  ctx.rotate(t * 0.8);
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(0, -r * 0.7);
    ctx.moveTo(0, -r * 0.45); ctx.lineTo(-r * 0.15, -r * 0.6);
    ctx.moveTo(0, -r * 0.45); ctx.lineTo(r * 0.15, -r * 0.6);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGold(ctx, r, t) {
  const glow = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 1.9);
  glow.addColorStop(0, `rgba(255,214,64,${0.55 + 0.2 * Math.sin(t * 6)})`);
  glow.addColorStop(1, 'rgba(255,214,64,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.1);
  g.addColorStop(0, '#fff7c2');
  g.addColorStop(1, '#f0a800');
  ctx.fillStyle = g;
  starPath(ctx, r * 1.15, 5, 0.6);
  ctx.fill();
  ctx.strokeStyle = '#fff3b0';
  ctx.lineWidth = r * 0.07;
  ctx.stroke();
}
