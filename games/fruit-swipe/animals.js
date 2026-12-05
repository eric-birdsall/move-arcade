// High-score pictures: six animal faces drawn in code (no emoji). Kids pick one instead of typing a name.
// drawAnimal(ctx, id) draws into a 2×2 box centred on 0,0 (scale the context to size it).
// animalImage(id) returns a cached PNG data URL for use in <img>.

export const ANIMALS = ['fox', 'panda', 'frog', 'lion', 'octopus', 'unicorn'];
export const ANIMAL_NAMES = { fox: 'Fox', panda: 'Panda', frog: 'Frog', lion: 'Lion', octopus: 'Octopus', unicorn: 'Unicorn' };

// Scores saved before the drawn pictures used emoji; map them over.
const OLD = { '🦊': 'fox', '🐼': 'panda', '🐸': 'frog', '🦁': 'lion', '🐙': 'octopus', '🦄': 'unicorn' };
export const animalId = (icon) => (ANIMALS.includes(icon) ? icon : OLD[icon] || 'star');

const TAU = Math.PI * 2;
function circle(ctx, x, y, r, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}
function ellipse(ctx, x, y, rx, ry, fill, rot = 0) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fill();
}
function eye(ctx, x, y, r = 0.1) {
  circle(ctx, x, y, r, '#1b1d26');
  circle(ctx, x + r * 0.35, y - r * 0.35, r * 0.38, '#ffffff');
}
function smile(ctx, x, y, w, color = '#1b1d26', lw = 0.05) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x, y - w * 0.6, w, Math.PI * 0.2, Math.PI * 0.8);
  ctx.stroke();
}
function lighten(hex, k) {
  const n = parseInt(hex.slice(1, 7), 16);
  const ch = (v) => Math.round(v + (255 - v) * k);
  return `rgb(${ch(n >> 16)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`;
}
function shade(ctx, x, y, r, base) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, lighten(base, 0.45)); // solid colour: a see-through highlight shows the background
  g.addColorStop(0.35, base);
  g.addColorStop(1, base);
  return g;
}

const DRAW = {
  fox(ctx) {
    ctx.fillStyle = '#f07a2a';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 0.25, -0.45); ctx.lineTo(s * 0.8, -0.95); ctx.lineTo(s * 0.72, -0.2); ctx.fill();
    }
    ctx.fillStyle = '#3a2216';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 0.45, -0.5); ctx.lineTo(s * 0.74, -0.78); ctx.lineTo(s * 0.68, -0.35); ctx.fill();
    }
    ctx.fillStyle = shade(ctx, 0, -0.05, 0.85, '#f07a2a');
    ctx.beginPath();
    ctx.moveTo(-0.85, -0.25);
    ctx.quadraticCurveTo(-0.8, 0.45, 0, 0.85);
    ctx.quadraticCurveTo(0.8, 0.45, 0.85, -0.25);
    ctx.quadraticCurveTo(0, -0.8, -0.85, -0.25);
    ctx.fill();
    ctx.fillStyle = '#fff6ea';
    ctx.beginPath();
    ctx.moveTo(-0.8, 0.0);
    ctx.quadraticCurveTo(-0.35, 0.05, 0, 0.85);
    ctx.quadraticCurveTo(0.35, 0.05, 0.8, 0.0);
    ctx.quadraticCurveTo(0.6, 0.55, 0, 0.85);
    ctx.quadraticCurveTo(-0.6, 0.55, -0.8, 0.0);
    ctx.fill();
    eye(ctx, -0.32, -0.12); eye(ctx, 0.32, -0.12);
    ellipse(ctx, 0, 0.55, 0.12, 0.09, '#1b1d26');
  },
  panda(ctx) {
    circle(ctx, -0.62, -0.62, 0.28, '#1f2129');
    circle(ctx, 0.62, -0.62, 0.28, '#1f2129');
    ctx.fillStyle = shade(ctx, 0, 0.05, 0.88, '#f7f7fa');
    ctx.beginPath(); ctx.arc(0, 0.05, 0.88, 0, TAU); ctx.fill();
    ellipse(ctx, -0.34, -0.02, 0.2, 0.26, '#1f2129', 0.5);
    ellipse(ctx, 0.34, -0.02, 0.2, 0.26, '#1f2129', -0.5);
    circle(ctx, -0.32, -0.04, 0.08, '#ffffff');
    circle(ctx, 0.32, -0.04, 0.08, '#ffffff');
    circle(ctx, -0.32, -0.04, 0.045, '#1b1d26');
    circle(ctx, 0.32, -0.04, 0.045, '#1b1d26');
    ellipse(ctx, 0, 0.3, 0.13, 0.09, '#1f2129');
    smile(ctx, 0, 0.5, 0.14);
  },
  frog(ctx) {
    circle(ctx, -0.45, -0.5, 0.3, '#4cc15a');
    circle(ctx, 0.45, -0.5, 0.3, '#4cc15a');
    ctx.fillStyle = shade(ctx, 0, 0.12, 0.9, '#4cc15a');
    ctx.beginPath(); ctx.ellipse(0, 0.12, 0.92, 0.72, 0, 0, TAU); ctx.fill();
    circle(ctx, -0.45, -0.5, 0.2, '#ffffff');
    circle(ctx, 0.45, -0.5, 0.2, '#ffffff');
    eye(ctx, -0.43, -0.5, 0.11); eye(ctx, 0.43, -0.5, 0.11);
    ellipse(ctx, -0.6, 0.2, 0.14, 0.09, '#ff8fa3aa');
    ellipse(ctx, 0.6, 0.2, 0.14, 0.09, '#ff8fa3aa');
    ctx.strokeStyle = '#1f5a27';
    ctx.lineWidth = 0.07;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, -0.15, 0.55, Math.PI * 0.25, Math.PI * 0.75);
    ctx.stroke();
  },
  lion(ctx) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      circle(ctx, Math.cos(a) * 0.68, Math.sin(a) * 0.68 + 0.05, 0.3, i % 2 ? '#b8621b' : '#d27a26');
    }
    circle(ctx, -0.45, -0.45, 0.16, '#f2b544');
    circle(ctx, 0.45, -0.45, 0.16, '#f2b544');
    ctx.fillStyle = shade(ctx, 0, 0.08, 0.62, '#f6c453');
    ctx.beginPath(); ctx.arc(0, 0.08, 0.62, 0, TAU); ctx.fill();
    eye(ctx, -0.24, -0.04, 0.085); eye(ctx, 0.24, -0.04, 0.085);
    ellipse(ctx, 0, 0.26, 0.2, 0.15, '#fff1cf');
    ctx.fillStyle = '#5a3318';
    ctx.beginPath(); ctx.moveTo(-0.1, 0.17); ctx.lineTo(0.1, 0.17); ctx.lineTo(0, 0.28); ctx.fill();
    smile(ctx, 0, 0.42, 0.1, '#5a3318', 0.045);
  },
  octopus(ctx) {
    ctx.strokeStyle = '#b05ad8';
    ctx.lineWidth = 0.17;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const x = -0.6 + i * 0.3;
      ctx.beginPath();
      ctx.moveTo(x, 0.2);
      ctx.quadraticCurveTo(x + (i % 2 ? 0.2 : -0.2), 0.6, x + (i - 2) * 0.12, 0.85);
      ctx.stroke();
    }
    ctx.fillStyle = shade(ctx, 0, -0.15, 0.78, '#c56de8');
    ctx.beginPath();
    ctx.ellipse(0, -0.12, 0.78, 0.7, 0, Math.PI, 0);
    ctx.quadraticCurveTo(0.78, 0.4, 0, 0.42);
    ctx.quadraticCurveTo(-0.78, 0.4, -0.78, -0.12);
    ctx.fill();
    eye(ctx, -0.28, -0.02, 0.11); eye(ctx, 0.28, -0.02, 0.11);
    ellipse(ctx, -0.5, 0.18, 0.11, 0.07, '#ff8fb8aa');
    ellipse(ctx, 0.5, 0.18, 0.11, 0.07, '#ff8fb8aa');
    smile(ctx, 0, 0.28, 0.1);
  },
  unicorn(ctx) {
    // mane
    for (const [x, y, r, c] of [[0.55, -0.35, 0.3, '#ff8fd0'], [0.68, 0.05, 0.27, '#a98bff'], [0.62, 0.42, 0.24, '#7fd3ff'], [-0.45, -0.55, 0.22, '#a98bff']]) circle(ctx, x, y, r, c);
    ctx.fillStyle = '#f5f0ff';
    ctx.beginPath(); ctx.moveTo(-0.55, -0.4); ctx.lineTo(-0.42, -0.9); ctx.lineTo(-0.22, -0.5); ctx.fill();
    ctx.fillStyle = shade(ctx, -0.05, 0.05, 0.75, '#f5f0ff');
    ctx.beginPath(); ctx.ellipse(-0.05, 0.05, 0.7, 0.78, 0, 0, TAU); ctx.fill();
    // horn
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath(); ctx.moveTo(-0.2, -0.62); ctx.lineTo(0.0, -1.0); ctx.lineTo(0.12, -0.6); ctx.fill();
    ctx.strokeStyle = '#e0a520';
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.moveTo(-0.13, -0.72); ctx.lineTo(0.08, -0.68);
    ctx.moveTo(-0.07, -0.84); ctx.lineTo(0.06, -0.82);
    ctx.stroke();
    eye(ctx, -0.3, -0.05, 0.09); eye(ctx, 0.2, -0.05, 0.09);
    ellipse(ctx, -0.05, 0.45, 0.32, 0.2, '#ffd9ec');
    circle(ctx, -0.15, 0.43, 0.04, '#c06090');
    circle(ctx, 0.05, 0.43, 0.04, '#c06090');
  },
  star(ctx) {
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.4 : 0.9;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.fill();
  },
};

export function drawAnimal(ctx, id) {
  (DRAW[id] || DRAW.star)(ctx);
}

const cache = {};
export function animalImage(id, px = 160) {
  const key = `${id}@${px}`;
  if (cache[key]) return cache[key];
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const ctx = c.getContext('2d');
  ctx.translate(px / 2, px / 2);
  ctx.scale(px * 0.47, px * 0.47);
  drawAnimal(ctx, id);
  return (cache[key] = c.toDataURL('image/png'));
}
