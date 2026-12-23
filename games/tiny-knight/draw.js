// Tiny Knight artwork, all drawn in code (original art): the knight, the dragon, the sun and its
// shield rings, the seven castle rooms, the rooftop and the daylight castle at the end.
//
// Each room in ROOMS knows its scenery and where the knight stands at every moment of its turn:
//   draw(ctx, v)   the room (v = view: W, H, gy, kh, t, turn, play {i, k})
//   knight(v)      { x, y, pose } for the intro, input, lock, watch and outro phases
//   end(v)         where the knight finishes; arch(v) the exit arch it walks into
// The shared arrive phase (plant a pennant, walk through the arch) is done in arriveKnight().

const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const ease = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
export const seg = (k, a, b) => clamp((k - a) / (b - a));
const bump = (k) => Math.sin(Math.PI * clamp(k));

// One colour per stop: pennants, map slots and the daylight castle use it.
export const COLOUR = {
  moat: '#38bdf8', gatehouse: '#fb923c', tunnel: '#4ade80', clock: '#c084fc',
  wall: '#f87171', wing: '#facc15', bridge: '#67e8f9', fireflies: '#a3e635', nursery: '#f9a8d4',
  drawbridge: '#d97706', well: '#2dd4bf', crank: '#a8a29e', cauldron: '#34d399',
  library: '#818cf8', drum: '#fb7185', armory: '#94a3b8', ice: '#7dd3fc', gong: '#fbbf24', stable: '#a16207', ledge: '#e879f9', net: '#f472b6', pebbles: '#86efac',
  crystal: '#a5f3fc', sparks: '#fb7185', stars: '#fde047', spool: '#c4b5fd', tug: '#fdba74', sunbeam: '#fde68a',
};

// ---------- small pieces ----------
export function star(ctx, x, y, r, fill, stroke, lw = 3) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke(); }
}

export function pennant(ctx, x, y, h, colour, wave = 0) {
  ctx.strokeStyle = '#78350f'; ctx.lineWidth = Math.max(2, h * 0.05); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - h); ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.beginPath(); ctx.arc(x, y - h, h * 0.06, 0, TAU); ctx.fill();
  const fw = h * 0.62, fh = h * 0.38, top = y - h * 0.95;
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.moveTo(x, top);
  ctx.quadraticCurveTo(x + fw * 0.5, top + Math.sin(wave) * fh * 0.25, x + fw, top + fh * 0.5 + Math.sin(wave + 1) * fh * 0.15);
  ctx.quadraticCurveTo(x + fw * 0.5, top + fh + Math.sin(wave + 2) * fh * 0.2, x, top + fh);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1.5; ctx.stroke();
}

// A stone arch with a swirling magic doorway (glow 0..1).
export function arch(ctx, x, y, w, h, t, glow = 1) {
  ctx.save();
  ctx.fillStyle = '#4b5563';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.62, y); ctx.lineTo(x - w * 0.62, y - h + w * 0.62);
  ctx.arc(x, y - h + w * 0.62, w * 0.62, Math.PI, 0); ctx.lineTo(x + w * 0.62, y); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y); ctx.lineTo(x - w / 2, y - h + w / 2);
  ctx.arc(x, y - h + w / 2, w / 2, Math.PI, 0); ctx.lineTo(x + w / 2, y); ctx.closePath();
  const g = ctx.createRadialGradient(x, y - h * 0.45, 2, x, y - h * 0.45, h * 0.7);
  g.addColorStop(0, `rgba(255,255,255,${0.9 * glow})`);
  g.addColorStop(0.35, `rgba(167,139,250,${0.85 * glow + 0.15})`);
  g.addColorStop(1, `rgba(30,27,75,1)`);
  ctx.fillStyle = g; ctx.fill();
  ctx.clip();
  ctx.strokeStyle = `rgba(255,255,255,${0.35 * glow})`; ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.arc(x, y - h * 0.45, h * (0.12 + i * 0.12), t * (1.5 + i * 0.4) + i, t * (1.5 + i * 0.4) + i + 2.2); ctx.stroke();
  }
  ctx.restore();
  // Keystones
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2;
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI + (i * Math.PI) / 6, cx = x, cy = y - h + w * 0.56;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * w * 0.5, cy + Math.sin(a) * w * 0.5); ctx.lineTo(cx + Math.cos(a) * w * 0.62, cy + Math.sin(a) * w * 0.62); ctx.stroke();
  }
}

function torch(ctx, x, y, s, lit, t) {
  ctx.fillStyle = '#57534e';
  ctx.beginPath(); ctx.moveTo(x - s * 0.18, y - s * 0.1); ctx.lineTo(x + s * 0.18, y - s * 0.1); ctx.lineTo(x + s * 0.08, y + s * 0.35); ctx.lineTo(x - s * 0.08, y + s * 0.35); ctx.fill();
  ctx.fillStyle = '#292524'; ctx.fillRect(x - s * 0.04, y + s * 0.3, s * 0.08, s * 0.35);
  if (!lit) return;
  const f = 1 + Math.sin(t * 13 + x) * 0.08 + Math.sin(t * 7.3) * 0.05;
  const g = ctx.createRadialGradient(x, y - s * 0.3, 1, x, y - s * 0.3, s * 1.6);
  g.addColorStop(0, 'rgba(253,186,116,0.55)'); g.addColorStop(1, 'rgba(253,186,116,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y - s * 0.3, s * 1.6, 0, TAU); ctx.fill();
  ctx.fillStyle = '#f97316';
  ctx.beginPath(); ctx.ellipse(x, y - s * 0.3 * f, s * 0.17, s * 0.32 * f, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fde047';
  ctx.beginPath(); ctx.ellipse(x, y - s * 0.22 * f, s * 0.08, s * 0.17 * f, 0, 0, TAU); ctx.fill();
}

// Castle room: stone wall with bricks, a floor, floating magic motes. tint = room colour.
function room(ctx, v, tint, { floor = true } = {}) {
  const { W, H, gy, t } = v;
  const g = ctx.createLinearGradient(0, 0, 0, gy);
  g.addColorStop(0, '#1e1b4b'); g.addColorStop(1, '#3b3a6b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 2;
  const bh = H * 0.07, bw = H * 0.16;
  for (let r = 0, y = gy; y > 0; r++, y -= bh) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    for (let x = (r % 2) * bw * 0.5; x < W; x += bw) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - bh); ctx.stroke(); }
  }
  // Coloured glow of this room
  const rg = ctx.createRadialGradient(W * 0.5, gy * 0.6, 10, W * 0.5, gy * 0.6, W * 0.6);
  rg.addColorStop(0, tint + '33'); rg.addColorStop(1, tint + '00');
  ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 14; i++) {
    const x = ((i * 0.137 + t * 0.01 * (1 + (i % 3))) % 1) * W;
    const y = gy * (0.15 + ((i * 0.31) % 0.7)) + Math.sin(t + i) * 10;
    ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.25 * Math.sin(t * 2 + i)})`;
    ctx.beginPath(); ctx.arc(x, y, 2 + (i % 3), 0, TAU); ctx.fill();
  }
  if (floor) {
    ctx.fillStyle = '#44403c'; ctx.fillRect(0, gy, W, H - gy);
    ctx.fillStyle = '#57534e'; ctx.fillRect(0, gy, W, H * 0.015);
  }
}

function nightSky(ctx, v, { castle = true } = {}) {
  const { W, H, gy, t } = v;
  const g = ctx.createLinearGradient(0, 0, 0, gy);
  g.addColorStop(0, '#0b1033'); g.addColorStop(1, '#3b2f6b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 40; i++) {
    const x = ((i * 0.6180339) % 1) * W, y = ((i * 0.3819) % 0.6) * gy;
    ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.35 * Math.sin(t * 1.5 + i * 2.1)})`;
    ctx.fillRect(x, y, 2.5, 2.5);
  }
  if (castle) {
    ctx.fillStyle = '#2e2a55';
    for (const [cx, w, h] of [[0.08, 0.1, 0.42], [0.3, 0.07, 0.3], [0.62, 0.09, 0.48], [0.95, 0.08, 0.36]]) {
      const x = cx * W, ww = w * W, hh = h * H;
      ctx.fillRect(x - ww / 2, gy - hh, ww, hh);
      for (let k = 0; k < 4; k++) ctx.fillRect(x - ww / 2 + k * ww / 3.5, gy - hh - H * 0.03, ww / 7, H * 0.03);
      ctx.fillStyle = '#fde68a55'; ctx.fillRect(x - ww * 0.1, gy - hh * 0.7, ww * 0.2, hh * 0.12); ctx.fillStyle = '#2e2a55';
    }
  }
}

// ---------- the knight ----------
// (x, y) = feet, s = height. pose: { lean, crouch, arm, armK, walk, wings, flap, scale, alpha, face }
//   arm: 'rest' | 'punch' | 'reach' | 'plant' | 'wave' | 'cheer' | 'clap' | 'statue' | 'shield'
//        | 'pull' (armK 0 = hands up on the rope, 1 = pulled down) | 'crank' (armK = turns so far)
//        | 'star' (armK 0..1 = arms down to up and wide) | 'toes' (armK 0..1 = hands down to the toes)
//   spread: 0..1 feet apart (star jump); bend: 0..1 bent over at the hips (toe touch)
export function knight(ctx, x, y, s, pose = {}) {
  const p = { lean: 0, crouch: 0, arm: 'rest', armK: 0, walk: null, wings: 0, flap: 0, scale: 1, alpha: 1, step: 0, face: 1, ...pose };
  if (p.alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= p.alpha;
  ctx.translate(x, y);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath(); ctx.ellipse(0, 0, s * 0.22 * p.scale, s * 0.04 * p.scale, 0, 0, TAU); ctx.fill();
  if (p.lift) ctx.translate(0, -p.lift);
  ctx.scale(p.scale * p.face, p.scale);
  ctx.rotate(p.lean * 0.45);
  const c = p.crouch;
  const hipY = -s * (0.24 - c * 0.12), drop = c * s * 0.32;

  // wings on the back
  if (p.wings > 0) {
    ctx.save(); ctx.globalAlpha *= clamp(p.wings);
    for (const d of [0, 1]) {
      const a = -0.6 - Math.sin(p.flap + d * 0.4) * 0.6 - d * 0.25;
      ctx.save(); ctx.translate(-s * 0.08, -s * 0.48 + drop); ctx.rotate(a);
      const wg = ctx.createLinearGradient(0, 0, -s * 0.5, 0);
      wg.addColorStop(0, '#fffbeb'); wg.addColorStop(1, d ? '#fde68a' : '#fef3c7');
      ctx.fillStyle = wg;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-s * 0.25, -s * 0.22, -s * 0.55, -s * 0.12);
      ctx.quadraticCurveTo(-s * 0.42, -s * 0.02, -s * 0.5, s * 0.04);
      ctx.quadraticCurveTo(-s * 0.3, s * 0.04, -s * 0.36, s * 0.12);
      ctx.quadraticCurveTo(-s * 0.15, s * 0.1, 0, s * 0.06); ctx.fill();
      ctx.strokeStyle = 'rgba(180,140,40,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // legs
  ctx.strokeStyle = '#334155'; ctx.lineWidth = s * 0.075; ctx.lineCap = 'round';
  for (const d of [-1, 1]) {
    let fx = d * s * 0.06, fy = 0, kx = d * s * 0.05 + c * s * 0.08, ky = lerp(hipY, 0, 0.5);
    if (p.walk !== null) { const sw = Math.sin(p.walk + (d > 0 ? Math.PI : 0)); fx += sw * s * 0.08; fy = -Math.max(0, sw) * s * 0.04; kx += sw * s * 0.05; }
    if (p.step && d === (p.stepSide || 1)) { fy -= p.step * s * 0.12; ky -= p.step * s * 0.1; kx += p.step * s * 0.08; fx += p.step * s * 0.05; }
    if (p.air) { fy -= p.air * s * 0.05; fx -= d * p.air * s * 0.02; }
    if (p.spread) { fx += d * p.spread * s * 0.12; kx += d * p.spread * s * 0.07; }
    ctx.beginPath(); ctx.moveTo(d * s * 0.04, hipY); ctx.lineTo(kx, ky + drop * 0.3); ctx.lineTo(fx, fy); ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.ellipse(fx + s * 0.03, fy - s * 0.015, s * 0.06, s * 0.035, 0, 0, TAU); ctx.fill();
  }
  ctx.translate(0, drop);
  // bending over at the hips (a toe touch): the upper body turns forward about the hip
  const bend = (p.bend || 0) * 1.3;
  if (bend) { ctx.translate(0, hipY); ctx.rotate(bend); ctx.translate(0, -hipY); }

  // back arm
  const sh = { x: -s * 0.02, y: -s * 0.43 };
  const armTo = (side) => {
    const k = ease(p.armK);
    if (p.arm === 'star') return { x: sh.x + (side ? lerp(s * 0.07, s * 0.4, k) : lerp(-s * 0.04, -s * 0.36, k)), y: sh.y + lerp(s * 0.17, -s * 0.3, k) };
    if (p.arm === 'flap') { const a = lerp(-1.1, 1.1, p.armK), d = side ? 1 : -1; return { x: sh.x + d * Math.cos(a) * s * 0.38, y: sh.y - Math.sin(a) * s * 0.32 }; }
    if (p.arm === 'circle') { const a = p.armK * TAU + Math.PI / 2, d = side ? 1 : -1; return { x: sh.x + d * (s * 0.14 + Math.cos(a) * s * 0.26), y: sh.y + Math.sin(a) * s * 0.28 }; }
    if (p.arm === 'toes') {
      // hands hang straight down in the world, toward the toes: undo the bend
      const wx = side ? s * 0.12 : s * 0.06, wy = -s * 0.03 - drop, c = Math.cos(bend), sn = Math.sin(bend);
      const lx = wx * c + (wy - hipY) * sn, ly = -wx * sn + (wy - hipY) * c + hipY;
      const rest = { x: sh.x + (side ? s * 0.07 : -s * 0.04), y: sh.y + s * 0.17 };
      return { x: lerp(rest.x, lx, k), y: lerp(rest.y, ly, k) };
    }
    if (p.arm === 'punch' && side) return { x: sh.x + lerp(s * 0.12, s * 0.34, k), y: sh.y + lerp(s * 0.12, -s * 0.01, k) };
    if (p.arm === 'clap') return { x: sh.x + lerp(side ? s * 0.07 : -s * 0.04, s * 0.2, k), y: sh.y + lerp(s * 0.17, s * 0.04, k) };
    if (p.arm === 'pull') return { x: sh.x + s * (side ? 0.15 : 0.11) + ease(p.armK) * s * 0.03, y: sh.y + lerp(-s * 0.3, s * 0.1, p.armK) + (side ? 0 : s * 0.05) };
    if (p.arm === 'crank') { const a = p.armK * TAU + (side ? 0 : 0.5); return { x: sh.x + s * 0.17 + Math.cos(a) * s * 0.09, y: sh.y + s * 0.07 + Math.sin(a) * s * 0.09 }; }
    if (p.arm === 'balance') return side ? { x: sh.x + s * 0.24, y: sh.y - s * 0.02 + Math.sin(p.armK * 5) * s * 0.03 } : { x: sh.x - s * 0.22, y: sh.y - Math.sin(p.armK * 5) * s * 0.03 };
    if (p.arm === 'statue') return side ? { x: sh.x + s * 0.16, y: sh.y - s * 0.16 } : { x: sh.x - s * 0.17, y: sh.y + s * 0.02 };
    if (p.arm === 'reach' || p.arm === 'cheer') return { x: sh.x + (side ? s * 0.06 : -s * 0.04), y: sh.y + lerp(s * 0.12, -s * 0.33, k) };
    if (p.arm === 'plant' && side) return { x: sh.x + s * 0.22, y: sh.y + s * 0.08 };
    if (p.arm === 'wave' && side) return { x: sh.x + s * 0.14, y: sh.y - s * (0.18 + Math.sin(p.armK * 12) * 0.06) };
    if (p.arm === 'shield' && side) return { x: sh.x + s * 0.2, y: sh.y + s * 0.02 };
    const sw = p.walk !== null ? Math.sin(p.walk + (side ? 0 : Math.PI)) * s * 0.06 : 0;
    return { x: sh.x + (side ? s * 0.07 : -s * 0.04) + sw, y: sh.y + s * 0.17 };
  };
  const drawArm = (side) => {
    const h = armTo(side);
    ctx.strokeStyle = side ? '#94a3b8' : '#64748b'; ctx.lineWidth = s * 0.07;
    ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(h.x, h.y); ctx.stroke();
    ctx.fillStyle = side ? '#cbd5e1' : '#94a3b8';
    ctx.beginPath(); ctx.arc(h.x, h.y, s * (p.arm === 'punch' && side ? 0.055 : 0.042), 0, TAU); ctx.fill();
    return h;
  };
  drawArm(0);

  // body: tunic with a gold belt and a little crest
  ctx.fillStyle = '#2563eb';
  ctx.beginPath(); ctx.roundRect(-s * 0.13, -s * 0.5, s * 0.26, s * 0.3, s * 0.08); ctx.fill();
  ctx.fillStyle = '#facc15'; ctx.fillRect(-s * 0.13, -s * 0.3, s * 0.26, s * 0.04);
  ctx.fillStyle = '#fde047';
  ctx.beginPath(); ctx.moveTo(s * 0.02, -s * 0.46); ctx.lineTo(s * 0.09, -s * 0.46); ctx.lineTo(s * 0.09, -s * 0.38); ctx.lineTo(s * 0.055, -s * 0.34); ctx.lineTo(s * 0.02, -s * 0.38); ctx.fill();

  // the oversized helmet
  const hx = s * 0.01, hy = -s * 0.7, hr = s * 0.24;
  const hg = ctx.createRadialGradient(hx - hr * 0.35, hy - hr * 0.4, hr * 0.1, hx, hy, hr * 1.1);
  hg.addColorStop(0, '#f8fafc'); hg.addColorStop(0.6, '#cbd5e1'); hg.addColorStop(1, '#64748b');
  // plume
  ctx.fillStyle = '#ef4444';
  ctx.beginPath(); ctx.moveTo(hx - hr * 0.1, hy - hr * 0.9);
  const pw = Math.sin((p.walk ?? 0) * 0.5 + (p.flap || 0)) * hr * 0.1;
  ctx.quadraticCurveTo(hx - hr * 0.6, hy - hr * 1.7 + pw, hx - hr * 1.35, hy - hr * 0.9 + pw);
  ctx.quadraticCurveTo(hx - hr * 0.7, hy - hr * 1.05, hx + hr * 0.15, hy - hr * 0.85); ctx.fill();
  ctx.fillStyle = hg;
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#475569'; ctx.lineWidth = s * 0.012; ctx.stroke();
  // crest ridge and rim
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = s * 0.03;
  ctx.beginPath(); ctx.arc(hx, hy, hr * 0.97, -Math.PI * 0.9, -Math.PI * 0.35); ctx.stroke();
  ctx.fillStyle = '#94a3b8'; ctx.beginPath(); ctx.roundRect(hx - hr * 0.95, hy + hr * 0.62, hr * 1.9, hr * 0.22, hr * 0.1); ctx.fill();
  // visor with eyes peeking out
  ctx.fillStyle = '#1e293b';
  ctx.beginPath(); ctx.roundRect(hx + hr * 0.05, hy - hr * 0.12, hr * 0.85, hr * 0.32, hr * 0.14); ctx.fill();
  const blink = p.blink ? 0.15 : 1;
  ctx.fillStyle = '#fff';
  for (const ex of [0.38, 0.68]) { ctx.beginPath(); ctx.ellipse(hx + hr * ex, hy + hr * 0.04, hr * 0.09, hr * 0.09 * blink, 0, 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#0f172a';
  for (const ex of [0.42, 0.72]) { ctx.beginPath(); ctx.arc(hx + hr * ex, hy + hr * 0.05, hr * 0.045 * blink, 0, TAU); ctx.fill(); }
  // rivets
  ctx.fillStyle = '#e2e8f0';
  for (const a of [2.4, 2.9, 3.4]) { ctx.beginPath(); ctx.arc(hx + Math.cos(a) * hr * 0.75, hy + Math.sin(a) * hr * 0.75, s * 0.012, 0, TAU); ctx.fill(); }

  // front arm (+ a pennant to plant)
  const hand = drawArm(1);
  if (p.arm === 'plant' && p.holdPennant) {
    ctx.save(); ctx.translate(hand.x, hand.y + s * 0.25);
    pennant(ctx, 0, 0, s * 0.62, p.holdPennant, p.flap);
    ctx.restore();
  }
  if (p.arm === 'shield') {
    ctx.fillStyle = '#e2e8f0'; ctx.strokeStyle = '#facc15'; ctx.lineWidth = s * 0.02;
    ctx.beginPath(); ctx.moveTo(hand.x, hand.y - s * 0.14); ctx.lineTo(hand.x + s * 0.09, hand.y - s * 0.1);
    ctx.lineTo(hand.x + s * 0.08, hand.y + s * 0.04); ctx.lineTo(hand.x, hand.y + s * 0.13); ctx.lineTo(hand.x - s * 0.02, hand.y - s * 0.1); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

// ---------- the dragon ----------
// (x, y) = feet, s = height. o: { mouth 0..1, blink, spin, worried, tail }
export function dragon(ctx, x, y, s, o = {}) {
  ctx.save();
  ctx.translate(x, y);
  if (o.spin) { ctx.translate(0, -s * 0.45); ctx.rotate(o.spin); ctx.translate(0, s * 0.45); }
  if (o.flip) ctx.scale(-1, 1);
  const t = o.t || 0;
  // tail
  ctx.strokeStyle = '#7c3aed'; ctx.lineWidth = s * 0.1; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(s * 0.15, -s * 0.2);
  ctx.quadraticCurveTo(s * 0.5, -s * 0.05 + Math.sin(t * 1.3) * s * 0.05, s * 0.55, -s * 0.35 + Math.sin(t * 1.3) * s * 0.08); ctx.stroke();
  ctx.fillStyle = '#f472b6';
  ctx.beginPath(); ctx.moveTo(s * 0.55, -s * 0.48 + Math.sin(t * 1.3) * s * 0.08); ctx.lineTo(s * 0.65, -s * 0.33 + Math.sin(t * 1.3) * s * 0.08); ctx.lineTo(s * 0.48, -s * 0.3 + Math.sin(t * 1.3) * s * 0.08); ctx.fill();
  // wings
  const fl = o.flap !== undefined ? Math.sin(o.flap) * 0.5 : Math.sin(t * 0.8) * 0.08;
  ctx.fillStyle = '#a78bfa';
  ctx.save(); ctx.translate(s * 0.1, -s * 0.58); ctx.rotate(-0.4 - fl);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(s * 0.45, -s * 0.35); ctx.lineTo(s * 0.4, -s * 0.05); ctx.lineTo(s * 0.5, s * 0.02); ctx.lineTo(s * 0.25, s * 0.08); ctx.closePath(); ctx.fill();
  ctx.restore();
  // body
  ctx.fillStyle = '#8b5cf6';
  ctx.beginPath(); ctx.ellipse(0, -s * 0.32, s * 0.26, s * 0.3, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fde68a';
  ctx.beginPath(); ctx.ellipse(-s * 0.08, -s * 0.28, s * 0.14, s * 0.22, 0.15, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(180,120,40,0.35)'; ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-s * 0.2, -s * (0.14 + i * 0.09)); ctx.lineTo(s * 0.02, -s * (0.12 + i * 0.09)); ctx.stroke(); }
  // feet
  ctx.fillStyle = '#6d28d9';
  for (const d of [-0.12, 0.1]) { ctx.beginPath(); ctx.ellipse(s * d, -s * 0.03, s * 0.09, s * 0.05, 0, 0, TAU); ctx.fill(); }
  // head
  const hx = -s * 0.2, hy = -s * 0.7;
  ctx.fillStyle = '#8b5cf6';
  ctx.beginPath(); ctx.ellipse(hx, hy, s * 0.2, s * 0.17, -0.1, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(hx - s * 0.17, hy + s * 0.05, s * 0.13, s * 0.09, 0, 0, TAU); ctx.fill();
  // horns
  ctx.fillStyle = '#fde68a';
  for (const d of [0, 1]) { ctx.beginPath(); ctx.moveTo(hx + s * (0.02 + d * 0.1), hy - s * 0.13); ctx.lineTo(hx + s * (0.06 + d * 0.12), hy - s * 0.27); ctx.lineTo(hx + s * (0.1 + d * 0.1), hy - s * 0.12); ctx.fill(); }
  // spikes
  ctx.fillStyle = '#f472b6';
  for (let i = 0; i < 4; i++) { const a = -2.1 + i * 0.45; ctx.beginPath(); ctx.arc(Math.cos(a) * s * 0.26, -s * 0.32 + Math.sin(a) * s * 0.3, s * 0.035, 0, TAU); ctx.fill(); }
  // mouth
  const m = clamp(o.mouth || 0);
  ctx.fillStyle = '#4c1d95';
  ctx.beginPath(); ctx.ellipse(hx - s * 0.2, hy + s * 0.09, s * 0.07, s * (0.015 + m * 0.05), 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3b0764';
  for (const d of [0, 1]) { ctx.beginPath(); ctx.arc(hx - s * (0.25 + d * 0.04), hy + s * 0.01, s * 0.012, 0, TAU); ctx.fill(); }
  // eyes
  const bl = o.blink ? 0.12 : 1;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.ellipse(hx - s * 0.02, hy - s * 0.04, s * 0.065, s * 0.07 * bl, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#1e1b4b';
  const look = o.look ?? -1;
  ctx.beginPath(); ctx.arc(hx - s * 0.02 + look * s * 0.02, hy - s * 0.035, s * 0.035 * bl, 0, TAU); ctx.fill();
  if (o.worried) {
    ctx.strokeStyle = '#4c1d95'; ctx.lineWidth = s * 0.018;
    ctx.beginPath(); ctx.moveTo(hx - s * 0.09, hy - s * 0.15); ctx.lineTo(hx + s * 0.04, hy - s * 0.12); ctx.stroke();
  }
  ctx.restore();
}

// ---------- the sun and its shield rings ----------
// rings: 3 entries (0 = outermost) { gone, crack 0..1, shatter 0..1, unwind 0..1, tug 0..1, icon }
// unwind: that much of the ring has been wound off (spool); tug: pulled off-centre (tug-of-war).
export function sun(ctx, x, y, r, { t = 0, bright = 0.5, rings = [], drawIcon = null } = {}) {
  const glow = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * (2.2 + bright));
  glow.addColorStop(0, `rgba(253,224,71,${0.35 + bright * 0.4})`); glow.addColorStop(1, 'rgba(253,224,71,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * (2.2 + bright), 0, TAU); ctx.fill();
  ctx.strokeStyle = `rgba(253,186,116,${0.5 + bright * 0.5})`; ctx.lineWidth = r * 0.12; ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + t * 0.3, r1 = r * 1.15, r2 = r * (1.4 + 0.08 * Math.sin(t * 3 + i));
    ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); ctx.lineTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2); ctx.stroke();
  }
  const sg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  sg.addColorStop(0, '#fffbeb'); sg.addColorStop(0.5, '#fde047'); sg.addColorStop(1, '#f59e0b');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  // sleepy or happy face
  ctx.strokeStyle = '#b45309'; ctx.lineWidth = r * 0.07;
  const happy = bright > 0.8;
  for (const d of [-1, 1]) {
    ctx.beginPath();
    if (happy) ctx.arc(x + d * r * 0.32, y - r * 0.08, r * 0.1, Math.PI, 0);
    else { ctx.moveTo(x + d * r * 0.32 - r * 0.1, y - r * 0.12); ctx.lineTo(x + d * r * 0.32 + r * 0.1, y - r * 0.12); }
    ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(x, y + r * 0.15, r * (happy ? 0.3 : 0.15), 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  // rings, inner first so the outer ones sit on top
  for (let i = rings.length - 1; i >= 0; i--) {
    const ring = rings[i];
    if (!ring || ring.gone) continue;
    const radius = r * [2.55, 2.1, 1.65][i];
    const sh = ring.shatter || 0;
    if ((ring.unwind || 0) >= 1) continue;
    const ox = -(ring.tug || 0) * r * 1.1, oy = (ring.tug || 0) * r * 0.5;
    ctx.save(); ctx.translate(ox, oy);
    if (sh > 0) {
      // pieces fly out and fade
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * TAU + i, d = radius + sh * r * 2.2;
        ctx.save(); ctx.globalAlpha *= 1 - sh;
        ctx.translate(x + Math.cos(a) * d, y + Math.sin(a) * d); ctx.rotate(a + sh * 5);
        ctx.fillStyle = ['#67e8f9', '#a78bfa', '#f0abfc'][i];
        ctx.fillRect(-r * 0.2, -r * 0.06, r * 0.4, r * 0.12);
        ctx.restore();
      }
      ctx.restore();
      continue;
    }
    const col = ['#67e8f9', '#a78bfa', '#f0abfc'][i];
    ctx.save();
    ctx.shadowColor = col; ctx.shadowBlur = r * 0.4;
    ctx.strokeStyle = col; ctx.globalAlpha *= 0.85; ctx.lineWidth = r * 0.22;
    const a0 = Math.PI / 2 + (ring.unwind || 0) * TAU; // a spool winds it off from the bottom
    ctx.beginPath(); ctx.arc(x, y, radius, a0, Math.PI / 2 + TAU); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = r * 0.05;
    if (!ring.unwind) { ctx.beginPath(); ctx.arc(x, y, radius, t * 0.8 + i, t * 0.8 + i + 1.2); ctx.stroke(); }
    // cracks
    const cr = ring.crack || 0;
    if (cr > 0) {
      ctx.strokeStyle = '#1e1b4b'; ctx.lineWidth = r * 0.04;
      const n = Math.ceil(cr * 3);
      for (let k = 0; k < n; k++) {
        const a = -Math.PI / 2 + 0.9 + k * 2.1;
        const px = x + Math.cos(a) * radius, py = y + Math.sin(a) * radius;
        ctx.beginPath(); ctx.moveTo(px - r * 0.12, py - r * 0.1); ctx.lineTo(px + r * 0.02, py); ctx.lineTo(px - r * 0.06, py + r * 0.08); ctx.lineTo(px + r * 0.1, py + r * 0.14); ctx.stroke();
      }
    }
    if (ring.icon && drawIcon) {
      const bx = x, by = y - radius;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = col; ctx.lineWidth = r * 0.08;
      ctx.beginPath(); ctx.arc(bx, by, r * 0.42, 0, TAU); ctx.fill(); ctx.stroke();
      drawIcon(ctx, ring.icon, bx, by, r * 0.36);
    }
    ctx.restore();
  }
}

// Little picture of a stop, for the active ring and the daylight castle.
export function icon(ctx, id, x, y, r) {
  ctx.save(); ctx.translate(x, y);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  switch (id) {
    case 'crystal':
      for (const d of [-1, 1]) {
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath(); ctx.moveTo(d * r * 0.45, -r * 0.55); ctx.lineTo(d * r * 0.45 + r * 0.25, -r * 0.1); ctx.lineTo(d * r * 0.45, r * 0.55); ctx.lineTo(d * r * 0.45 - r * 0.25, -r * 0.1); ctx.closePath(); ctx.fill();
      }
      break;
    case 'sparks':
      for (const [dx, dy, s] of [[-0.35, 0.1, 0.4], [0.3, -0.2, 0.32], [0.2, 0.4, 0.22]]) star(ctx, dx * r, dy * r, s * r, '#fb7185');
      break;
    case 'stars':
      star(ctx, 0, 0, r * 0.75, '#fde047', '#ca8a04', 2);
      break;
    case 'moat':
      ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.ellipse(0, r * 0.3, r * 0.8, r * 0.3, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#a8a29e'; for (const d of [-0.35, 0.35]) { ctx.beginPath(); ctx.ellipse(d * r, r * 0.25, r * 0.2, r * 0.1, 0, 0, TAU); ctx.fill(); }
      break;
    case 'gatehouse':
      ctx.fillStyle = '#a8a29e'; for (let i = 0; i < 4; i++) ctx.fillRect(-r * 0.8 + i * r * 0.4, r * 0.6 - (i + 1) * r * 0.3, r * 0.42, (i + 1) * r * 0.3);
      ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.arc(r * 0.55, -r * 0.65, r * 0.15, 0, TAU); ctx.fill();
      break;
    case 'tunnel':
      ctx.fillStyle = '#57534e'; ctx.beginPath(); ctx.arc(0, r * 0.6, r * 0.8, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(0, r * 0.6, r * 0.55, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = '#a8a29e'; ctx.lineWidth = r * 0.12; ctx.beginPath(); ctx.moveTo(0, -r * 0.2); ctx.lineTo(r * 0.2, r * 0.25); ctx.stroke();
      break;
    case 'clock':
      ctx.fillStyle = '#f5f3ff'; ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#6d28d9'; ctx.lineWidth = r * 0.12; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r * 0.45); ctx.moveTo(0, 0); ctx.lineTo(r * 0.3, r * 0.1); ctx.stroke();
      break;
    case 'wall':
      ctx.fillStyle = '#b91c1c';
      for (let rr = 0; rr < 3; rr++) for (let c = 0; c < 2; c++) ctx.fillRect(-r * 0.75 + c * r * 0.75 + (rr % 2) * r * 0.2, -r * 0.6 + rr * r * 0.42, r * 0.68, r * 0.36);
      ctx.fillStyle = '#fde047'; ctx.fillRect(-r * 0.15, -r * 0.18, r * 0.5, r * 0.36);
      break;
    case 'wing':
      ctx.fillStyle = '#eab308';
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.ellipse(d * r * 0.45, -r * 0.1, r * 0.4, r * 0.18, d * -0.6, 0, TAU); ctx.fill(); }
      ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, TAU); ctx.fill();
      break;
    case 'bridge':
      ctx.strokeStyle = '#92400e'; ctx.lineWidth = r * 0.2;
      ctx.beginPath(); ctx.moveTo(-r * 0.9, r * 0.2); ctx.lineTo(-r * 0.3, r * 0.2); ctx.moveTo(r * 0.3, r * 0.2); ctx.lineTo(r * 0.9, r * 0.2); ctx.stroke();
      ctx.fillStyle = '#fef3c7'; ctx.beginPath(); ctx.ellipse(0, -r * 0.3, r * 0.4, r * 0.15, -0.3, 0, TAU); ctx.fill();
      break;
    case 'fireflies':
      for (const [dx, dy] of [[-0.4, 0.2], [0.1, -0.3], [0.45, 0.25], [-0.05, 0.45]]) {
        ctx.fillStyle = 'rgba(217,249,157,0.45)'; ctx.beginPath(); ctx.arc(dx * r, dy * r, r * 0.28, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ecfccb'; ctx.beginPath(); ctx.arc(dx * r, dy * r, r * 0.12, 0, TAU); ctx.fill();
      }
      break;
    case 'nursery':
      ctx.fillStyle = '#c084fc'; ctx.beginPath(); ctx.ellipse(0, r * 0.15, r * 0.55, r * 0.35, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#92400e'; ctx.lineWidth = r * 0.1;
      ctx.beginPath(); ctx.moveTo(-r * 0.8, r * 0.55); ctx.lineTo(r * 0.8, r * 0.55); ctx.stroke();
      for (let q = -3; q <= 3; q++) { ctx.beginPath(); ctx.moveTo(q * r * 0.25, r * 0.55); ctx.lineTo(q * r * 0.25, -r * 0.05); ctx.stroke(); }
      ctx.fillStyle = '#7c3aed'; ctx.font = `800 ${r * 0.5}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('z', r * 0.45, -r * 0.5);
      break;
    case 'sunbeam':
      ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(0, 0, r * 0.5, 0, TAU); ctx.fill();
      break;
    case 'drawbridge':
      ctx.fillStyle = '#57534e'; ctx.fillRect(r * 0.35, -r * 0.8, r * 0.5, r * 1.4);
      ctx.save(); ctx.translate(r * 0.35, r * 0.55); ctx.rotate(-0.5);
      ctx.fillStyle = '#b45309'; ctx.fillRect(-r * 1.1, -r * 0.12, r * 1.1, r * 0.24); ctx.restore();
      ctx.strokeStyle = '#e7e5e4'; ctx.lineWidth = r * 0.08; ctx.beginPath(); ctx.moveTo(-r * 0.6, -r * 0.05); ctx.lineTo(-r * 0.85, -r * 0.7); ctx.stroke();
      break;
    case 'well':
      ctx.strokeStyle = '#78350f'; ctx.lineWidth = r * 0.12;
      ctx.beginPath(); ctx.moveTo(-r * 0.55, r * 0.1); ctx.lineTo(-r * 0.55, -r * 0.7); ctx.lineTo(r * 0.55, -r * 0.7); ctx.lineTo(r * 0.55, r * 0.1); ctx.stroke();
      ctx.fillStyle = '#a8a29e'; ctx.fillRect(-r * 0.7, r * 0.05, r * 1.4, r * 0.6);
      ctx.fillStyle = '#facc15'; ctx.fillRect(-r * 0.12, -r * 0.45, r * 0.24, r * 0.3);
      break;
    case 'crank':
      ctx.strokeStyle = '#78716c'; ctx.lineWidth = r * 0.14; ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, TAU); ctx.stroke();
      ctx.lineWidth = r * 0.1; for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2 + 0.4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55); ctx.stroke(); }
      ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(Math.cos(0.4) * r * 0.55, Math.sin(0.4) * r * 0.55, r * 0.16, 0, TAU); ctx.fill();
      break;
    case 'cauldron':
      ctx.fillStyle = '#34d399'; ctx.beginPath(); ctx.ellipse(0, -r * 0.2, r * 0.6, r * 0.18, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.2); ctx.quadraticCurveTo(-r * 0.75, r * 0.7, 0, r * 0.7); ctx.quadraticCurveTo(r * 0.75, r * 0.7, r * 0.7, -r * 0.2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#a16207'; ctx.lineWidth = r * 0.1; ctx.beginPath(); ctx.moveTo(r * 0.1, -r * 0.1); ctx.lineTo(r * 0.5, -r * 0.85); ctx.stroke();
      break;
    case 'spool':
      ctx.fillStyle = '#7c3aed'; ctx.fillRect(-r * 0.6, -r * 0.6, r * 1.2, r * 0.2); ctx.fillRect(-r * 0.6, r * 0.4, r * 1.2, r * 0.2);
      ctx.fillStyle = '#c4b5fd'; ctx.fillRect(-r * 0.4, -r * 0.4, r * 0.8, r * 0.8);
      ctx.strokeStyle = '#7c3aed'; ctx.lineWidth = r * 0.06; for (let q = 0; q < 4; q++) { ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.3 + q * r * 0.2); ctx.lineTo(r * 0.4, -r * 0.2 + q * r * 0.2); ctx.stroke(); }
      break;
    case 'library':
      ['#ef4444', '#3b82f6', '#22c55e', '#facc15', '#a855f7'].forEach((c, q) => { ctx.fillStyle = c; ctx.fillRect(-r * 0.75 + q * r * 0.3, -r * 0.6 + (q % 2) * r * 0.1, r * 0.24, r * 1.1 - (q % 2) * r * 0.1); });
      ctx.fillStyle = '#78350f'; ctx.fillRect(-r * 0.85, r * 0.5, r * 1.7, r * 0.14);
      break;
    case 'drum':
      ctx.fillStyle = '#dc2626'; ctx.fillRect(-r * 0.7, -r * 0.2, r * 1.4, r * 0.8);
      ctx.fillStyle = '#fef3c7'; ctx.beginPath(); ctx.ellipse(0, -r * 0.2, r * 0.7, r * 0.25, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = r * 0.08; for (let q = 0; q < 4; q++) { ctx.beginPath(); ctx.moveTo(-r * 0.7 + q * r * 0.47, r * 0.05); ctx.lineTo(-r * 0.47 + q * r * 0.47, r * 0.55); ctx.stroke(); }
      break;
    case 'armory':
      ctx.fillStyle = '#cbd5e1'; ctx.strokeStyle = '#64748b'; ctx.lineWidth = r * 0.08;
      ctx.beginPath(); ctx.moveTo(0, -r * 0.7); ctx.lineTo(r * 0.6, -r * 0.45); ctx.lineTo(r * 0.5, r * 0.2); ctx.lineTo(0, r * 0.7); ctx.lineTo(-r * 0.5, r * 0.2); ctx.lineTo(-r * 0.6, -r * 0.45); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#facc15'; ctx.fillRect(-r * 0.08, -r * 0.5, r * 0.16, r * 0.9); ctx.fillRect(-r * 0.4, -r * 0.15, r * 0.8, r * 0.16);
      break;
    case 'ice':
      ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = r * 0.12;
      for (let q = 0; q < 3; q++) { const a = q * Math.PI / 3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7); ctx.lineTo(-Math.cos(a) * r * 0.7, -Math.sin(a) * r * 0.7); ctx.stroke(); }
      break;
    case 'gong':
      ctx.strokeStyle = '#78350f'; ctx.lineWidth = r * 0.12; ctx.beginPath(); ctx.moveTo(-r * 0.75, r * 0.8); ctx.lineTo(-r * 0.75, -r * 0.75); ctx.lineTo(r * 0.75, -r * 0.75); ctx.lineTo(r * 0.75, r * 0.8); ctx.stroke();
      ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(0, 0, r * 0.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(0, 0, r * 0.2, 0, TAU); ctx.fill();
      break;
    case 'stable':
      ctx.strokeStyle = '#a16207'; ctx.lineWidth = r * 0.12; ctx.beginPath(); ctx.moveTo(-r * 0.6, r * 0.8); ctx.lineTo(r * 0.1, -r * 0.2); ctx.stroke();
      ctx.fillStyle = '#d6d3d1'; ctx.beginPath(); ctx.ellipse(r * 0.25, -r * 0.35, r * 0.45, r * 0.25, -0.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7c2d12'; ctx.beginPath(); ctx.moveTo(0, -r * 0.45); ctx.lineTo(r * 0.05, -r * 0.85); ctx.lineTo(r * 0.2, -r * 0.5); ctx.fill();
      ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(r * 0.35, -r * 0.45, r * 0.06, 0, TAU); ctx.fill();
      break;
    case 'ledge':
      ctx.fillStyle = '#78716c'; ctx.fillRect(-r * 0.85, -r * 0.8, r * 1.7, r * 1.1);
      ctx.fillStyle = '#a8a29e'; ctx.fillRect(-r * 0.95, r * 0.3, r * 1.9, r * 0.2);
      ctx.fillStyle = '#c4b5fd'; ctx.beginPath(); ctx.arc(r * 0.45, -r * 0.25, r * 0.22, Math.PI, 0); ctx.lineTo(r * 0.67, r * 0.3); ctx.lineTo(r * 0.23, r * 0.3); ctx.closePath(); ctx.fill();
      break;
    case 'net':
      ctx.strokeStyle = '#f9a8d4'; ctx.lineWidth = r * 0.08;
      for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.moveTo(-r * 0.85, -r * 0.1 + q * r * 0.25); ctx.quadraticCurveTo(0, r * 0.15 + q * r * 0.25, r * 0.85, -r * 0.1 + q * r * 0.25); ctx.stroke(); }
      star(ctx, 0, -r * 0.35, r * 0.4, '#fde047', '#f59e0b', r * 0.06);
      break;
    case 'pebbles':
      ctx.fillStyle = '#44403c'; ctx.fillRect(-r * 0.9, r * 0.35, r * 1.8, r * 0.3);
      [[-0.5, 0.3, 0.2], [0.05, 0.22, 0.24], [0.55, 0.3, 0.2]].forEach(([px, py, pr]) => {
        ctx.fillStyle = '#bbf7d0'; ctx.beginPath(); ctx.ellipse(px * r, py * r, pr * r, pr * r * 0.75, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#4ade80'; ctx.beginPath(); ctx.ellipse(px * r, py * r + pr * r * 0.2, pr * r * 0.7, pr * r * 0.45, 0, 0, TAU); ctx.fill();
      });
      ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(-r * 0.1, -r * 0.4, r * 0.12, 0, TAU); ctx.fill();
      break;
    case 'tug':
      ctx.strokeStyle = '#d97706'; ctx.lineWidth = r * 0.12;
      ctx.beginPath(); ctx.ellipse(r * 0.25, -r * 0.2, r * 0.45, r * 0.35, 0, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-r * 0.2, -r * 0.1); ctx.quadraticCurveTo(-r * 0.5, r * 0.3, -r * 0.8, r * 0.6); ctx.stroke();
      break;
  }
  ctx.restore();
}

// ---------- turn badges and the move demonstration ----------
// A little child figure, for the "your turn" badge and the looping demonstration.
// m: move name; k: 0..1 loop; side: lean side to show (0 = both), hiLeft/hiRight highlight
// A toe touch, seen from the side (facing right): from the front the fold can't be read.
function childToes(ctx, x, y, s, k, colour) {
  const b = ease(clamp((1 - Math.cos(k * TAU)) * 0.65)); // a short hold at the bottom
  const a = b * 2.05, up = (d) => ({ x: Math.sin(a) * d, y: -Math.cos(a) * d }); // along the back
  ctx.save();
  ctx.translate(x - s * 0.13, y);
  ctx.strokeStyle = colour; ctx.fillStyle = colour; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = s * 0.075;
  const hip = { x: -b * s * 0.07, y: -s * 0.42 }, toe = { x: s * 0.12, y: 0 };
  const at = (d) => { const u = up(d); return { x: hip.x + u.x, y: hip.y + u.y }; };
  const neck = at(s * 0.36), sh = at(s * 0.3), head = at(s * 0.47);
  // leg and foot, back
  ctx.beginPath(); ctx.moveTo(toe.x, toe.y); ctx.lineTo(0, 0); ctx.lineTo(hip.x, hip.y); ctx.lineTo(neck.x, neck.y); ctx.stroke();
  ctx.beginPath(); ctx.arc(head.x, head.y, s * 0.1, 0, TAU); ctx.fill();
  // arm: hanging at the side, then down to the toes
  const hand = { x: lerp(sh.x + s * 0.07, toe.x + s * 0.02, b), y: lerp(sh.y + s * 0.26, toe.y - s * 0.06, b) };
  ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(hand.x, hand.y); ctx.stroke();
  ctx.beginPath(); ctx.arc(hand.x, hand.y, s * 0.05, 0, TAU); ctx.fill();
  ctx.restore();
}

export function child(ctx, x, y, s, m = 'stand', k = 0, { side = 0, colour = '#fef3c7' } = {}) {
  if (m === 'toes') { childToes(ctx, x, y, s, k, colour); return; }
  const e = Math.sin(k * TAU);
  let lift = 0, crouch = 0, lean = 0, arms = 'down', kneeL = 0, kneeR = 0, punchL = 0, punchR = 0;
  switch (m) {
    case 'jump': lift = Math.max(0, e) * 0.22; arms = 'half'; break;
    case 'march': kneeL = Math.max(0, e); kneeR = Math.max(0, -e); arms = 'swing'; break;
    case 'squat': crouch = (1 - Math.cos(k * TAU)) / 2; arms = 'front'; break;
    case 'lean': lean = side ? side * Math.max(0, Math.sin(k * Math.PI)) : e; arms = 'down'; break;
    case 'punch': punchL = Math.max(0, e); punchR = Math.max(0, -e); arms = 'punch'; break;
    case 'reach': arms = 'reach'; lift = 0; crouch = 0; break;
    case 'wings': arms = 'wings'; break;
    case 'flap': arms = 'flap'; break;
    case 'clap': arms = 'clap'; break;
    case 'freeze': arms = 'statue'; break;
    case 'pull': arms = 'pull'; break;
    case 'circle': arms = 'circle'; break;
    case 'step': arms = 'wings'; break;
    case 'star': lift = Math.max(0, e) * 0.12; arms = 'star'; break;
  }
  ctx.save();
  // a side step: out to one side and back, then the other
  const stepX = m === 'step' ? Math.sin(k * TAU) * s * 0.18 : 0;
  // a star jump opens arms and legs together
  const open = m === 'star' ? Math.max(0, e) : 0;
  ctx.translate(x + stepX, y - lift * s);
  ctx.strokeStyle = colour; ctx.fillStyle = colour; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = s * 0.075;
  const hipY = -s * (0.42 - crouch * 0.16);
  // legs
  for (const [d, kn] of [[-1, kneeL], [1, kneeR]]) {
    const kneeY = lerp(hipY, 0, 0.5) - kn * s * 0.14, kneeX = d * s * 0.07 + crouch * d * s * 0.1 + d * open * s * 0.07;
    ctx.beginPath(); ctx.moveTo(d * s * 0.05, hipY); ctx.lineTo(kneeX, kneeY); ctx.lineTo(d * s * (0.08 + open * 0.14), -kn * s * 0.08); ctx.stroke();
  }
  ctx.translate(0, hipY);
  ctx.rotate(lean * 0.4);
  const neck = -s * 0.36, sh = -s * 0.3;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, neck); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, neck - s * 0.1, s * 0.1, 0, TAU); ctx.fill();
  // arms
  const reachK = m === 'reach' ? (1 - Math.cos(k * TAU)) / 2 : 0;
  for (const d of [-1, 1]) {
    let hx, hy;
    if (arms === 'reach') { hx = d * s * lerp(0.2, 0.1, reachK); hy = sh + lerp(s * 0.25, -s * 0.32, reachK); }
    else if (arms === 'clap') { const open = Math.abs(Math.cos(k * TAU)); hx = d * s * lerp(0.035, 0.3, open); hy = sh + s * 0.06; }
    else if (arms === 'pull') {
      // hand over hand: one reaches up while the other pulls down
      const kk = (k + (d < 0 ? 0 : 0.5)) % 1, down = kk < 0.5 ? ease(kk * 2) : 1 - ease((kk - 0.5) * 2);
      hx = d * s * 0.08; hy = sh + lerp(-s * 0.36, s * 0.12, down);
    } else if (arms === 'circle') { const a = k * TAU - Math.PI / 2; hx = d * (s * 0.06 + Math.cos(a) * s * 0.28); hy = sh + Math.sin(a) * s * 0.28; }
    else if (arms === 'star') { hx = d * s * lerp(0.2, 0.34, open); hy = sh + lerp(s * 0.12, -s * 0.3, open); }
    else if (arms === 'statue') { hx = d * s * (d < 0 ? 0.3 : 0.2); hy = sh + (d < 0 ? s * 0.12 : -s * 0.22); }
    else if (arms === 'wings') { hx = d * s * 0.36; hy = sh + Math.sin(k * TAU) * s * 0.015; }
    else if (arms === 'flap') { const a = Math.sin(k * TAU * 2) * 0.75; hx = d * s * 0.34 * Math.cos(a); hy = sh - Math.sin(a) * s * 0.3; }
    else if (arms === 'half') { hx = d * s * 0.22; hy = sh - s * 0.12; }
    else if (arms === 'front') { hx = d * s * 0.2; hy = sh + s * 0.05; }
    else if (arms === 'swing') { const up = d < 0 ? kneeR : kneeL; hx = d * s * 0.15; hy = sh + s * 0.22 - up * s * 0.22; }
    else if (arms === 'punch') {
      const pk = d < 0 ? punchL : punchR;
      hx = d * s * lerp(0.1, 0.3, pk); hy = sh + s * 0.02;
      ctx.beginPath(); ctx.moveTo(d * s * 0.06, sh); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.beginPath(); ctx.arc(hx, hy, s * lerp(0.045, 0.075, pk), 0, TAU); ctx.fill();
      continue;
    } else { hx = d * s * 0.14; hy = sh + s * 0.25; }
    ctx.beginPath(); ctx.moveTo(d * s * 0.06, sh); ctx.lineTo(hx, hy); ctx.stroke();
  }
  ctx.restore();
}

// The turn badge: a child (your turn) or a helmet (the knight's turn).
export function badge(ctx, x, y, r, whose, t, pop = 0) {
  const kidTurn = whose === 'child';
  const s = 1 + pop * 0.25 + (kidTurn ? Math.sin(t * 4) * 0.03 : 0);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = kidTurn ? '#16a34a' : '#ca8a04';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = r * 0.12; ctx.stroke();
  if (kidTurn) child(ctx, 0, r * 0.62, r * 1.25, 'wings', 0.25, { colour: '#fff' });
  else knightHelmet(ctx, 0, r * 0.08, r * 0.62);
  ctx.restore();
}

export function knightHelmet(ctx, x, y, r) {
  ctx.fillStyle = '#ef4444';
  ctx.beginPath(); ctx.moveTo(x - r * 0.1, y - r * 0.9);
  ctx.quadraticCurveTo(x - r * 0.5, y - r * 1.6, x - r * 1.2, y - r * 0.9);
  ctx.quadraticCurveTo(x - r * 0.6, y - r * 1.05, x + r * 0.15, y - r * 0.85); ctx.fill();
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r * 1.1);
  g.addColorStop(0, '#f8fafc'); g.addColorStop(1, '#94a3b8');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#1e293b'; ctx.beginPath(); ctx.roundRect(x - r * 0.1, y - r * 0.12, r * 0.95, r * 0.32, r * 0.14); ctx.fill();
  ctx.fillStyle = '#fff'; for (const ex of [0.25, 0.6]) { ctx.beginPath(); ctx.arc(x + r * ex, y + r * 0.04, r * 0.08, 0, TAU); ctx.fill(); }
}

// ---------- the castle map (top strip) ----------
// slots: list of stop ids in route order (7), filled: how many have pennants, onRoof: door open.
export function castleMap(ctx, x0, x1, y, r, { castle, pennants, onRoof, t, hide = -1, current = -1 }) {
  const n = castle.length, door = x1 - r * 1.2;
  const gap = (door - r * 2.6 - x0) / (n - 1);
  ctx.save();
  ctx.fillStyle = 'rgba(15,23,42,0.55)';
  ctx.beginPath(); ctx.roundRect(x0 - r * 1.3, y - r * 1.45, x1 - x0 + r * 2.2, r * 2.9, r * 1.4); ctx.fill();
  ctx.strokeStyle = 'rgba(253,230,138,0.55)'; ctx.lineWidth = r * 0.12; ctx.setLineDash([r * 0.25, r * 0.3]);
  ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(door, y); ctx.stroke(); ctx.setLineDash([]);
  const pos = [];
  for (let i = 0; i < n; i++) {
    const x = x0 + i * gap;
    pos.push({ x, y });
    const filled = i < pennants && i !== hide;
    ctx.fillStyle = filled ? '#fef9c3' : 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.lineWidth = r * 0.12;
    ctx.strokeStyle = i === current ? `rgba(253,224,71,${0.6 + 0.4 * Math.sin(t * 5)})` : 'rgba(255,255,255,0.45)';
    ctx.stroke();
    if (filled) pennant(ctx, x - r * 0.2, y + r * 0.62, r * 1.3, COLOUR[castle[i]], t * 3 + i);
  }
  // rooftop door
  ctx.fillStyle = onRoof ? '#fde047' : '#78350f';
  ctx.beginPath(); ctx.moveTo(door - r * 0.8, y + r * 1.0); ctx.lineTo(door - r * 0.8, y - r * 0.4);
  ctx.arc(door, y - r * 0.4, r * 0.8, Math.PI, 0); ctx.lineTo(door + r * 0.8, y + r * 1.0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#451a03'; ctx.lineWidth = r * 0.1; ctx.stroke();
  if (!onRoof) { ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(door + r * 0.4, y + r * 0.2, r * 0.12, 0, TAU); ctx.fill(); }
  else { ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(door, y - r * 0.2, r * 0.35, 0, TAU); ctx.fill(); }
  // battlements on top of the door
  ctx.fillStyle = '#57534e';
  for (let k = -1; k <= 1; k++) ctx.fillRect(door + k * r * 0.55 - r * 0.2, y - r * 1.55, r * 0.4, r * 0.35);
  ctx.restore();
  return { slots: pos, door: { x: door, y } };
}

// ---------- the walk map between rooms ----------
// One winding path up the castle and no forks: the gate (point 0), this adventure's rooms in
// order (points 1..n), then the rooftop (n + 1). Rows of three run back and forth, one castle
// floor each, joined by stairs round the outside. Each room hangs on the wall above its point
// as a picture of the scene (thumbs/<id>.webp, made by tools/tiny-knight-thumbs.mjs).
export const THUMB = {};
export function loadThumbs(ids) {
  for (const id of ids) {
    if (THUMB[id]) continue;
    const img = new Image();
    img.src = new URL(`./thumbs/${id}.webp`, import.meta.url).href;
    THUMB[id] = img;
  }
}
const thumbReady = (id) => THUMB[id]?.complete && THUMB[id].naturalWidth > 0;

export function mapPoints(W, H, n) {
  const total = n + 2, per = 3, rows = Math.ceil(total / per);
  const top = rows > 2 ? 0.43 : 0.5, pts = [];
  for (let i = 0; i < total; i++) {
    const r = Math.floor(i / per), c = i % per, col = r % 2 ? per - 1 - c : c;
    pts.push({ x: lerp(0.22, 0.78, col / (per - 1)) * W, y: lerp(0.86, top, rows > 1 ? r / (rows - 1) : 0) * H, row: r });
  }
  return pts;
}

// The point k (0..1) of the way along the path from point i to point i + 1.
export function mapSeg(pts, i, k, W, H) {
  const a = pts[i], b = pts[i + 1];
  let cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  if (a.row !== b.row) cx = a.x + (a.x > W / 2 ? 1 : -1) * W * 0.14;
  const u = 1 - k;
  return { x: u * u * a.x + 2 * u * k * cx + k * k * b.x, y: u * u * a.y + 2 * u * k * cy + k * k * b.y };
}

// A scene's picture in a frame; bottom centre at (x, y).
function card(ctx, id, x, y, w, { frame = '#a16207', dim = 0, glow = 0, rot = 0 } = {}) {
  const h = w * 0.45;
  ctx.save(); ctx.translate(x, y - h / 2); ctx.rotate(rot);
  if (glow > 0) { ctx.shadowColor = `rgba(253,224,71,${glow})`; ctx.shadowBlur = w * 0.12; }
  ctx.fillStyle = frame; ctx.beginPath(); ctx.roundRect(-w / 2 - w * 0.035, -h / 2 - w * 0.035, w + w * 0.07, h + w * 0.07, w * 0.04); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.save(); ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, w * 0.02); ctx.clip();
  if (thumbReady(id)) ctx.drawImage(THUMB[id], -w / 2, -h / 2, w, h);
  else { ctx.fillStyle = '#1e1b4b'; ctx.fillRect(-w / 2, -h / 2, w, h); icon(ctx, id, 0, 0, h * 0.35); }
  if (dim > 0) { ctx.fillStyle = `rgba(15,12,40,${dim})`; ctx.fillRect(-w / 2, -h / 2, w, h); }
  ctx.restore();
  ctx.restore();
}

// o: { castle: room ids, shields: ring ids, final, at: the point the knight left, k: how far
//      along to at + 1 (0..1), done: rooms with a pennant, pop: 0..1 growth of the newest
//      pennant, t, hop: 0..1 }
export function walkMap(ctx, W, H, o) {
  const { castle, shields = [], final = 'sunbeam', at, k, done, pop = 1, t, hop = 0 } = o;
  const n = castle.length, pts = mapPoints(W, H, n);
  const cw = W * 0.19, ch = cw * 0.45, lift = H * 0.025; // picture size, gap above the floor
  nightSky(ctx, { W, H, gy: H, t }, { castle: false });
  // the castle keep, with a floor under each row
  const topY = pts[n + 1].y - lift - ch - H * 0.06;
  ctx.fillStyle = '#3f3b63'; ctx.fillRect(W * 0.05, topY, W * 0.9, H - topY);
  for (let x = W * 0.05; x < W * 0.95; x += H * 0.08) ctx.fillRect(x, topY - H * 0.035, H * 0.045, H * 0.035);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 2;
  for (let q = 0, y = H; y > topY; q++, y -= H * 0.06) {
    ctx.beginPath(); ctx.moveTo(W * 0.05, y); ctx.lineTo(W * 0.95, y); ctx.stroke();
    for (let x = W * 0.05 + (q % 2) * H * 0.07; x < W * 0.95; x += H * 0.14) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - H * 0.06); ctx.stroke(); }
  }
  const rows = pts.at(-1).row + 1;
  for (let q = 0; q < rows; q++) { ctx.fillStyle = '#57534e'; ctx.fillRect(W * 0.1, pts[q * 3].y, W * 0.8, H * 0.02); }
  // the moat along the bottom
  ctx.fillStyle = '#0c4a6e'; ctx.fillRect(0, H * 0.93, W, H * 0.07);
  ctx.fillStyle = 'rgba(125,211,252,0.35)';
  for (let x = 0; x < W; x += H * 0.08) ctx.fillRect(x + Math.sin(t * 2 + x) * 4, H * 0.95, H * 0.03, 3);
  // the path along the floors: gold where the knight has been, pale ahead
  for (let i = 0; i < n + 1; i++) {
    const walked = i < at || (i === at && k >= 1);
    for (let q = 1; q < 12; q++) {
      const p = mapSeg(pts, i, q / 12, W, H);
      const lit = walked || (i === at && q / 12 <= k);
      ctx.fillStyle = lit ? '#fde047' : 'rgba(255,255,255,0.3)';
      ctx.beginPath(); ctx.arc(p.x, p.y, H * (lit ? 0.008 : 0.006), 0, TAU); ctx.fill();
    }
  }
  const target = at + 1;
  // the gate
  const g = pts[0], gr = H * 0.06;
  ctx.fillStyle = '#78350f';
  ctx.beginPath(); ctx.moveTo(g.x - gr * 0.8, g.y); ctx.lineTo(g.x - gr * 0.8, g.y - gr * 1.2); ctx.arc(g.x, g.y - gr * 1.2, gr * 0.8, Math.PI, 0); ctx.lineTo(g.x + gr * 0.8, g.y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#451a03'; ctx.lineWidth = gr * 0.1; ctx.stroke();
  for (const d of [-0.35, 0, 0.35]) { ctx.beginPath(); ctx.moveTo(g.x + d * gr, g.y - gr * 1.8); ctx.lineTo(g.x + d * gr, g.y); ctx.stroke(); }
  // the rooms: done ones bright with their pennant, the next one glowing, the rest dim
  const glow = 0.6 + 0.4 * Math.sin(t * 6);
  for (let j = 0; j < n; j++) {
    const p = pts[j + 1], id = castle[j], isDone = j < done, next = j + 1 === target;
    card(ctx, id, p.x, p.y - lift, cw, { frame: isDone ? COLOUR[id] : next ? '#fde047' : '#57534e', dim: isDone || next ? 0 : 0.45, glow: next ? glow : 0 });
    if (isDone) {
      const grow = j === done - 1 ? ease(pop) : 1;
      if (grow > 0) pennant(ctx, p.x + cw * 0.44, p.y, H * 0.09 * grow, COLOUR[id], t * 3 + j);
    }
  }
  // the rooftop: this adventure's three rings and the sunbeam, fanned out under the sun
  const R = pts[n + 1], roofNext = target === n + 1;
  const stack = [...shields, final];
  stack.forEach((id, q) => {
    const f = q - (stack.length - 1) / 2;
    card(ctx, id, R.x + f * cw * 0.12, R.y - lift - Math.abs(f) * H * 0.006, cw * 0.92, {
      rot: f * 0.07, frame: roofNext ? '#fde047' : '#57534e', dim: roofNext ? 0 : 0.45, glow: roofNext && q === stack.length - 1 ? glow : 0,
    });
  });
  const sy = Math.max(H * 0.1, topY - H * 0.11);
  sun(ctx, W / 2, sy, H * 0.045, { t, bright: 0.35, rings: [0, 1, 2].map(() => ({})) });
  dragon(ctx, W / 2 - H * 0.16, sy + H * 0.06 + Math.sin(t * 2) * H * 0.008, H * 0.12, { t, flap: t * 6, look: 1 });
  // the knight walking along the floor
  const kp = k <= 0 ? pts[at] : k >= 1 ? pts[at + 1] : mapSeg(pts, at, k, W, H);
  const ahead = mapSeg(pts, Math.min(at, n), Math.min(1, k + 0.05), W, H);
  const face = ahead.x < kp.x - 0.5 ? -1 : 1;
  const walking = k > 0 && k < 1;
  knight(ctx, kp.x, kp.y, H * 0.12, {
    face, walk: walking ? t * 12 : null, lift: Math.sin(Math.PI * hop) * H * 0.05 + (walking ? Math.abs(Math.sin(t * 12)) * H * 0.008 : 0),
    arm: k <= 0 ? 'wave' : hop > 0 ? 'cheer' : 'rest', armK: k <= 0 ? t : 1,
  });
  return { pts, cardH: ch, lift };
}

// ---------- rooms ----------
const SHOW = (v) => v.turn.phase;

// Knight standing still for the child's turn, with an occasional blink.
const still = (v, extra = {}) => ({ blink: (v.t % 3.4) < 0.12, ...extra });

export const ROOMS = {
  moat: {
    P: [0.16, 0.4, 0.56, 0.78],
    draw(ctx, v) {
      const { W, H, gy, t, turn } = v;
      nightSky(ctx, v);
      const wx0 = 0.28 * W, wx1 = 0.68 * W;
      // banks
      ctx.fillStyle = '#166534'; ctx.fillRect(0, gy, wx0, H - gy); ctx.fillRect(wx1, gy, W - wx1, H - gy);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(0, gy, wx0, H * 0.02); ctx.fillRect(wx1, gy, W - wx1, H * 0.02);
      // castle wall on the far bank
      ctx.fillStyle = '#57534e'; ctx.fillRect(wx1 + W * 0.08, gy - H * 0.5, W, H * 0.5);
      for (let k = 0; k < 8; k++) ctx.fillRect(wx1 + W * 0.08 + k * H * 0.09, gy - H * 0.55, H * 0.05, H * 0.05);
      arch(ctx, 0.9 * W, gy, v.kh * 0.75, v.kh * 1.35, t);
      // water
      const wg = ctx.createLinearGradient(0, gy, 0, H);
      wg.addColorStop(0, '#0ea5e9'); wg.addColorStop(1, '#0c4a6e');
      ctx.fillStyle = wg;
      ctx.beginPath(); ctx.moveTo(wx0, H);
      for (let x = wx0; x <= wx1; x += 8) ctx.lineTo(x, gy + H * 0.035 + Math.sin(x * 0.03 + t * 2) * H * 0.006);
      ctx.lineTo(wx1, H); ctx.fill();
      // stepping stones and far bank glow in sequence
      const targets = [this.P[1], this.P[2], this.P[3]];
      const glowI = Math.floor(t * 1.6) % 3;
      targets.forEach((tx, j) => {
        const lit = SHOW(v) === 'input' ? (j === glowI ? 1 : 0.25) + (turn.stars > j ? 0.6 : 0) : turn.landed > j ? 0.7 : 0.2;
        const x = tx * W, y = gy + H * 0.01;
        const g = ctx.createRadialGradient(x, y, 2, x, y, H * 0.09);
        g.addColorStop(0, `rgba(253,224,71,${0.7 * clamp(lit)})`); g.addColorStop(1, 'rgba(253,224,71,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, H * 0.1, H * 0.05, 0, 0, TAU); ctx.fill();
        if (j < 2) {
          ctx.fillStyle = '#a8a29e'; ctx.beginPath(); ctx.ellipse(x, y + H * 0.02, H * 0.065, H * 0.03, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = '#d6d3d1'; ctx.beginPath(); ctx.ellipse(x, y + H * 0.01, H * 0.06, H * 0.022, 0, 0, TAU); ctx.fill();
        }
      });
      // splash rings after each landing
      for (let j = 0; j < turn.landed; j++) {
        const age = v.landAge(j);
        if (age > 1.2) continue;
        ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - age / 1.2)})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(targets[j] * W, gy + H * 0.03, H * (0.05 + age * 0.08), H * (0.015 + age * 0.02), 0, 0, TAU); ctx.stroke();
      }
    },
    knight(v) {
      const { W, H, gy } = v, { i, k } = v.turn.play, P = this.P;
      if (i < 0) {
        const pre = v.turn.phase === 'watch' ? seg(k, 0.7, 1) : 0;
        return { x: P[0] * W, y: gy, pose: still(v, { crouch: bump(pre) * 0.5 }) };
      }
      const a = seg(k, 0, 0.8);
      const x = lerp(P[Math.min(i, 3)], P[Math.min(i + 1, 3)], ease(a)) * W;
      const y = gy - bump(a) * H * 0.17;
      return { x, y, pose: { crouch: k > 0.8 ? bump(seg(k, 0.8, 1)) * 0.5 : 0, arm: 'cheer', armK: bump(a), air: bump(a) } };
    },
    end(v) { return { x: this.P[3] * v.W, y: v.gy }; },
    arch(v) { return { x: 0.9 * v.W, y: v.gy }; },
    starX: (v) => v.turn.phase === 'input' ? 0.16 : null,
  },

  gatehouse: {
    sx0: 0.3, sw: 0.1,
    stepH: (v) => v.H * 0.065,
    draw(ctx, v) {
      const { W, H, gy, t, turn } = v;
      room(ctx, v, '#fb923c');
      const sh = this.stepH(v);
      // stairs
      for (let i = 0; i < 4; i++) {
        const x = (this.sx0 + i * this.sw) * W, top = gy - (i + 1) * sh;
        ctx.fillStyle = i % 2 ? '#78716c' : '#8a837d';
        ctx.fillRect(x, top, i === 3 ? W - x : this.sw * W + 1, (i + 1) * sh);
        ctx.fillStyle = '#a8a29e'; ctx.fillRect(x, top, i === 3 ? W - x : this.sw * W + 1, H * 0.01);
      }
      arch(ctx, 0.86 * W, gy - 4 * sh, v.kh * 0.75, v.kh * 1.35, t);
      // a torch above each stair, lit one by one
      for (let i = 0; i < 4; i++) {
        const x = (this.sx0 + (i + 0.5) * this.sw) * W, y = gy - (i + 1) * sh - H * 0.33;
        const lit = turn.landed > i || SHOW(v) === 'arrive' || SHOW(v) === 'done';
        const hint = SHOW(v) === 'input' && turn.stars > i;
        if (hint && !lit) { ctx.fillStyle = 'rgba(253,224,71,0.25)'; ctx.beginPath(); ctx.arc(x, y - H * 0.02, H * 0.04, 0, TAU); ctx.fill(); }
        torch(ctx, x, y, H * 0.07, lit, t);
      }
    },
    knight(v) {
      const { W, H, gy } = v, { i, k } = v.turn.play, sh = this.stepH(v);
      const X = [0.2, ...[0, 1, 2, 3].map((j) => this.sx0 + (j + 0.5) * this.sw)];
      const Y = [0, 1, 2, 3, 4].map((j) => gy - j * sh);
      if (i < 0) return { x: X[0] * W, y: Y[0], pose: still(v) };
      const a = seg(k, 0, 0.75), j = Math.min(i, 3);
      return {
        x: lerp(X[j], X[j + 1], ease(a)) * W,
        y: lerp(Y[j], Y[j + 1], ease(seg(a, 0.2, 1))) - bump(a) * H * 0.03,
        pose: { step: bump(a), stepSide: i % 2 ? -1 : 1, walk: null },
      };
    },
    end(v) { return { x: (this.sx0 + 3.5 * this.sw) * v.W, y: v.gy - 4 * this.stepH(v) }; },
    arch(v) { return { x: 0.86 * v.W, y: v.gy - 4 * this.stepH(v) }; },
  },

  tunnel: {
    X: [0.2, 0.53, 0.8], G: [0.4, 0.66],
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#4ade80');
      const ceil = gy - kh * 1.25;
      // low tunnel: thick ceiling with moss
      ctx.fillStyle = '#292524'; ctx.fillRect(0, 0, W, ceil);
      ctx.fillStyle = '#3f3a36';
      for (let x = 0; x < W; x += H * 0.12) { ctx.beginPath(); ctx.arc(x, ceil, H * 0.05, 0, Math.PI); ctx.fill(); }
      ctx.fillStyle = '#15803d';
      for (let x = H * 0.03; x < W; x += H * 0.17) { ctx.beginPath(); ctx.ellipse(x, ceil + H * 0.01, H * 0.03, H * 0.012, 0, 0, TAU); ctx.fill(); }
      arch(ctx, 0.9 * W, gy, kh * 0.75, kh * 1.2, t);
      // swinging gates on chains
      const len = kh * 0.25; // chain; the plank below it reaches down to just above a crouching knight
      this.G.forEach((gx, j) => {
        const passed = turn.landed > j || SHOW(v) === 'arrive';
        const ang = Math.sin(t * 2.2 + j * 1.7) * (passed ? 0.15 : 0.32);
        const px = gx * W, py = ceil;
        const bx = px + Math.sin(ang) * len, by = py + Math.cos(ang) * len;
        ctx.strokeStyle = '#a8a29e'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(bx, by - kh * 0.02); ctx.stroke();
        ctx.save(); ctx.translate(bx, by); ctx.rotate(-ang);
        const gw = kh * 0.4, gh = kh * 0.34;
        ctx.fillStyle = '#78350f'; ctx.beginPath(); ctx.roundRect(-gw / 2, -kh * 0.02, gw, gh, kh * 0.03); ctx.fill();
        ctx.fillStyle = '#a16207'; for (const d of [-0.12, 0, 0.12]) ctx.fillRect(kh * d - kh * 0.015, -kh * 0.02, kh * 0.03, gh);
        ctx.fillStyle = '#57534e'; for (const yy of [0.06, 0.22]) ctx.fillRect(-gw / 2, kh * yy, gw, kh * 0.035);
        if (SHOW(v) === 'input' && turn.stars > j) { ctx.strokeStyle = '#fde047'; ctx.lineWidth = 3; ctx.strokeRect(-gw / 2, -kh * 0.02, gw, gh); }
        ctx.restore();
      });
    },
    knight(v) {
      const { W, gy } = v, { i, k } = v.turn.play;
      if (i < 0) return { x: this.X[0] * W, y: gy, pose: still(v) };
      const j = Math.min(i, 1);
      const crouch = ease(seg(k, 0.12, 0.32)) - ease(seg(k, 0.8, 0.96));
      return { x: lerp(this.X[j], this.X[j + 1], ease(k)) * W, y: gy, pose: { crouch, walk: k < 0.97 ? v.t * 11 : null } };
    },
    end(v) { return { x: this.X[2] * v.W, y: v.gy }; },
    arch(v) { return { x: 0.9 * v.W, y: v.gy }; },
  },

  clock: {
    cx: 0.4,
    L: (v) => [v.gy, v.gy - v.H * 0.2, v.gy - v.H * 0.4],
    lift(v) {
      const { i, k } = v.turn.play, L = this.L(v);
      if (i < 0) return L[0];
      const j = Math.min(i, 1);
      return lerp(L[j], L[j + 1], ease(k));
    },
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#c084fc');
      // big clock face and gears
      const fx = 0.72 * W, fy = H * 0.63, fr = H * 0.13;
      for (const [gx, gyy, gr, sp] of [[fx - fr * 1.1, fy + fr * 0.9, fr * 0.45, 1], [fx + fr * 1.15, fy - fr * 0.6, fr * 0.35, -1.3]]) {
        ctx.save(); ctx.translate(gx, gyy); ctx.rotate(t * 0.4 * sp);
        ctx.fillStyle = '#7c3aed55';
        for (let q = 0; q < 10; q++) { ctx.rotate(TAU / 10); ctx.fillRect(-gr * 0.12, -gr * 1.15, gr * 0.24, gr * 0.3); }
        ctx.beginPath(); ctx.arc(0, 0, gr, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#ede9fe'; ctx.beginPath(); ctx.arc(fx, fy, fr, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#6d28d9'; ctx.lineWidth = H * 0.012; ctx.stroke();
      for (let q = 0; q < 12; q++) { const a = (q / 12) * TAU; ctx.beginPath(); ctx.moveTo(fx + Math.cos(a) * fr * 0.8, fy + Math.sin(a) * fr * 0.8); ctx.lineTo(fx + Math.cos(a) * fr * 0.92, fy + Math.sin(a) * fr * 0.92); ctx.stroke(); }
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + Math.cos(t * 0.1 - 1.5) * fr * 0.5, fy + Math.sin(t * 0.1 - 1.5) * fr * 0.5); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + Math.cos(t * 1.2) * fr * 0.75, fy + Math.sin(t * 1.2) * fr * 0.75); ctx.stroke();
      // exit platform at the top
      const L = this.L(v), cx = this.cx * W;
      ctx.fillStyle = '#57534e'; ctx.fillRect(cx + H * 0.12, L[2], W, H * 0.04);
      arch(ctx, 0.86 * W, L[2], kh * 0.75, kh * 1.3, t);
      // lift shaft rails and the lift
      ctx.strokeStyle = '#a8a29e'; ctx.lineWidth = 4;
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + d * H * 0.11, gy); ctx.lineTo(cx + d * H * 0.11, L[2] - kh * 1.6); ctx.stroke(); }
      const ly = this.lift(v);
      ctx.fillStyle = '#a16207'; ctx.fillRect(cx - H * 0.11, ly, H * 0.22, H * 0.03);
      ctx.strokeStyle = '#78716c'; ctx.lineWidth = 2;
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + d * H * 0.1, ly); ctx.lineTo(cx, ly - kh * 1.5); ctx.stroke(); }
      // swinging bells, one between each pair of levels
      for (let j = 0; j < 2; j++) {
        const by = (L[j] + L[j + 1]) / 2 - kh * 0.55;
        const act = turn.actions[j];
        const { i, k } = turn.play;
        let off = Math.sin(t * 1.8 + j * 2) * kh * 0.42; // swaying across the shaft
        if (act && (i > j || (i === j && k > 0.15) || SHOW(v) === 'outro' || SHOW(v) === 'arrive')) {
          // During its step the bell swings past on the side away from the lean.
          const side = -act.dir || 1;
          off = side * kh * (0.36 + 0.08 * Math.sin(t * 7));
        }
        const px = cx + off * 0.4, py = by - kh * 0.55;
        const bx = cx + off, byy = by;
        ctx.strokeStyle = '#d6d3d1'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(bx, byy - kh * 0.1); ctx.stroke();
        const glow = SHOW(v) === 'input' && turn.stars > j;
        ctx.fillStyle = glow ? '#fde047' : '#eab308';
        ctx.beginPath(); ctx.moveTo(bx - kh * 0.07, byy - kh * 0.12);
        ctx.quadraticCurveTo(bx - kh * 0.09, byy + kh * 0.06, bx - kh * 0.15, byy + kh * 0.09);
        ctx.lineTo(bx + kh * 0.15, byy + kh * 0.09);
        ctx.quadraticCurveTo(bx + kh * 0.09, byy + kh * 0.06, bx + kh * 0.07, byy - kh * 0.12); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#92400e'; ctx.beginPath(); ctx.arc(bx, byy + kh * 0.11, kh * 0.03, 0, TAU); ctx.fill();
      }
      // side arrows: during the child's second lean, light the other side
      const need = turn.nextSide;
      if (need) {
        const ax = cx + need * kh * 0.75, ay = ly - kh * 0.6;
        ctx.fillStyle = `rgba(253,224,71,${0.6 + 0.4 * Math.sin(t * 6)})`;
        ctx.beginPath(); ctx.moveTo(ax + need * kh * 0.18, ay); ctx.lineTo(ax, ay - kh * 0.14); ctx.lineTo(ax, ay + kh * 0.14); ctx.fill();
      }
    },
    knight(v) {
      const { i, k } = v.turn.play, W = v.W;
      const y = this.lift(v);
      if (i < 0) return { x: this.cx * W, y, pose: still(v) };
      const dir = v.turn.actions[Math.min(i, 1)]?.dir || 1;
      return { x: this.cx * W, y, pose: { lean: dir * ease(seg(k, 0.15, 0.4)) * (1 - ease(seg(k, 0.8, 1))) } };
    },
    end(v) { return { x: this.cx * v.W, y: this.L(v)[2] }; },
    arch(v) { return { x: 0.86 * v.W, y: this.L(v)[2] }; },
  },

  wall: {
    kx: 0.47, wx: 0.58, order: [1, 0, 2],
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#f87171');
      arch(ctx, 0.86 * W, gy, kh * 0.75, kh * 1.35, t);
      // the brick wall, with three glowing bricks making a doorway
      const x0 = this.wx * W, ww = H * 0.12, bh = kh * 0.36;
      ctx.fillStyle = '#7f1d1d'; ctx.fillRect(x0, 0, ww, gy);
      ctx.strokeStyle = '#450a0a'; ctx.lineWidth = 2;
      for (let y = gy, r = 0; y > 0; y -= bh * 0.6, r++) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + ww, y); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x0 + ww * (r % 2 ? 0.3 : 0.7), y); ctx.lineTo(x0 + ww * (r % 2 ? 0.3 : 0.7), y - bh * 0.6); ctx.stroke(); }
      ctx.fillStyle = '#1c1917'; ctx.fillRect(x0, gy - bh * 3, ww, bh * 3);
      for (let b = 0; b < 3; b++) {
        const n = this.order.indexOf(b); // which punch knocks this brick
        const y = gy - bh * (b + 1);
        let dx = 0, dy = 0, rot = 0, alpha = 1;
        if (turn.landed > n) {
          const age = v.landAge(n);
          dx = age * H * 0.9; dy = -age * H * 0.3 + age * age * H * 1.2; rot = age * 6; alpha = clamp(1 - age / 0.9);
        }
        if (alpha <= 0) continue;
        ctx.save(); ctx.globalAlpha *= alpha;
        ctx.translate(x0 + ww / 2 + dx, y + bh / 2 + dy); ctx.rotate(rot);
        const glow = 0.6 + 0.4 * Math.sin(t * 4 + b) + (SHOW(v) === 'input' && turn.stars > n ? 0.4 : 0);
        ctx.shadowColor = '#fde047'; ctx.shadowBlur = 18 * glow;
        ctx.fillStyle = '#fbbf24'; ctx.fillRect(-ww / 2 + 2, -bh / 2 + 2, ww - 4, bh - 4);
        ctx.shadowBlur = 0; ctx.strokeStyle = '#b45309'; ctx.lineWidth = 3; ctx.strokeRect(-ww / 2 + 2, -bh / 2 + 2, ww - 4, bh - 4);
        ctx.restore();
      }
      // bonk stars
      for (let j = 0; j < turn.landed; j++) {
        const age = v.landAge(j);
        if (age < 0.5) star(ctx, x0 - H * 0.01, gy - bh * (this.order[j] + 0.5), H * 0.03 * (1 + age * 2), `rgba(253,224,71,${1 - age * 2})`);
      }
    },
    knight(v) {
      const { i, k } = v.turn.play, W = v.W, gy = v.gy;
      if (i < 0) return { x: this.kx * W, y: gy, pose: still(v) };
      if (v.turn.phase !== 'watch') return { x: this.kx * W, y: gy, pose: {} };
      return { x: this.kx * W, y: gy, pose: { arm: 'punch', armK: bump(seg(k, 0.15, 0.75)), lean: bump(seg(k, 0.15, 0.75)) * 0.15 } };
    },
    end(v) { return { x: this.kx * v.W, y: v.gy }; },
    arch(v) { return { x: 0.86 * v.W, y: v.gy }; },
  },

  wing: {
    X: [0.38, 0.48], sx: 0.7,
    open(v, j) {
      const { turn } = v, { i, k } = turn.play;
      if (turn.phase === 'arrive' || turn.phase === 'outro' || turn.phase === 'done' || i > j) return 1;
      if (turn.phase === 'watch' && i === j) return ease(seg(k, 0.5, 0.8));
      return 0;
    },
    pull(v, j) {
      const { i, k } = v.turn.play;
      return v.turn.phase === 'watch' && i === j ? bump(seg(k, 0.45, 0.9)) : 0;
    },
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#facc15');
      const sx = this.sx * W;
      arch(ctx, sx, gy, kh * 0.8, kh * 1.4, t, Math.max(this.open(v, 0), this.open(v, 1)));
      // the golden bird perched on the arch
      const top = gy - kh * 1.55;
      ctx.fillStyle = '#ca8a04';
      ctx.fillRect(sx - kh * 0.6, top - kh * 0.05, kh * 1.2, kh * 0.12);
      const gold = ctx.createLinearGradient(sx - kh, 0, sx + kh, 0);
      gold.addColorStop(0, '#fde047'); gold.addColorStop(0.5, '#facc15'); gold.addColorStop(1, '#ca8a04');
      ctx.fillStyle = gold;
      ctx.beginPath(); ctx.ellipse(sx, top - kh * 0.32, kh * 0.32, kh * 0.36, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(sx, top - kh * 0.78, kh * 0.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.moveTo(sx - kh * 0.2, top - kh * 0.8); ctx.lineTo(sx - kh * 0.34, top - kh * 0.74); ctx.lineTo(sx - kh * 0.19, top - kh * 0.7); ctx.fill();
      ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(sx - kh * 0.08, top - kh * 0.82, kh * 0.03, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fde68a';
      for (let q = 0; q < 3; q++) { ctx.beginPath(); ctx.ellipse(sx + (q - 1) * kh * 0.07, top - kh * 1.0, kh * 0.03, kh * 0.08, (q - 1) * 0.4, 0, TAU); ctx.fill(); }
      // two giant wings hinged at the shoulders, folded down over the doorway
      for (let j = 0; j < 2; j++) {
        const d = j ? 1 : -1, o = this.open(v, j);
        ctx.save(); ctx.translate(sx + d * kh * 0.22, top - kh * 0.45);
        ctx.rotate(-d * lerp(0.08, 2.1, o));
        ctx.fillStyle = gold;
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(d * kh * 0.45, kh * 0.4, d * kh * 0.12, kh * 1.55);
        ctx.lineTo(-d * kh * 0.18, kh * 1.45);
        ctx.quadraticCurveTo(-d * kh * 0.02, kh * 0.6, 0, 0); ctx.fill();
        ctx.strokeStyle = '#a16207'; ctx.lineWidth = 2;
        for (let f = 1; f < 5; f++) { ctx.beginPath(); ctx.moveTo(0, kh * 0.25 * f); ctx.lineTo(d * kh * 0.14, kh * 0.25 * f + kh * 0.1); ctx.stroke(); }
        ctx.restore();
      }
      // star cords
      this.X.forEach((cx, j) => {
        const x = cx * W, pull = this.pull(v, j), done = this.open(v, j) >= 1;
        const hy = gy - kh * 1.32 + pull * kh * 0.25 - (done && !pull ? 0 : 0);
        ctx.strokeStyle = '#fef3c7'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, hy); ctx.stroke();
        const lit = SHOW(v) === 'input' ? (turn.stars > j ? 1 : 0.5 + 0.5 * Math.sin(t * 4 + j)) : done ? 0.4 : 0.8;
        star(ctx, x, hy + kh * 0.08, kh * 0.09, `rgba(253,224,71,${0.5 + 0.5 * lit})`, '#a16207', 2);
      });
    },
    knight(v) {
      const { i, k } = v.turn.play, W = v.W, gy = v.gy;
      const start = 0.3;
      if (i < 0) return { x: start * W, y: gy, pose: still(v) };
      const j = Math.min(i, 1), from = j ? this.X[0] : start;
      const a = seg(k, 0, 0.3);
      const reach = ease(seg(k, 0.25, 0.45)) * (1 - ease(seg(k, 0.85, 1)));
      return { x: (lerp(from, this.X[j], ease(a)) - 0.012) * W, y: gy, pose: { walk: a < 1 ? v.t * 11 : null, arm: 'reach', armK: reach, crouch: this.pull(v, j) * 0.25 } };
    },
    end(v) { return { x: (this.X[1] - 0.012) * v.W, y: v.gy }; },
    arch(v) { return { x: this.sx * v.W, y: v.gy }; },
  },

  bridge: {
    x0: 0.3, x1: 0.79,
    wingsOn(v) {
      const ph = v.turn.phase;
      if (ph === 'watch') return v.turn.play.i <= 0 ? seg(v.turn.play.k, 0.15, 0.5) : 1;
      if (ph === 'outro') return 1 - seg(v.turn.t / 0.8, 0.3, 1);
      return 0;
    },
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      nightSky(ctx, v, { castle: false });
      // clouds far below
      ctx.fillStyle = 'rgba(203,213,225,0.35)';
      for (let q = 0; q < 6; q++) { const x = ((q * 0.21 + t * 0.01) % 1.2 - 0.1) * W, y = gy + H * (0.08 + (q % 2) * 0.06); ctx.beginPath(); ctx.ellipse(x, y, H * 0.12, H * 0.035, 0, 0, TAU); ctx.fill(); }
      // bridge decks, broken in the middle
      const deck = (a, b, broken) => {
        ctx.fillStyle = '#92400e'; ctx.fillRect(a, gy, b - a, H * 0.035);
        ctx.strokeStyle = '#78350f'; ctx.lineWidth = 2;
        for (let x = a; x < b; x += H * 0.04) { ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x, gy + H * 0.035); ctx.stroke(); }
        ctx.strokeStyle = '#a16207'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(a, gy - kh * 0.45); ctx.lineTo(b, gy - kh * 0.45); ctx.stroke();
        for (let x = a + H * 0.02; x < b; x += H * 0.12) { ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x, gy - kh * 0.45); ctx.stroke(); }
        ctx.fillStyle = '#92400e';
        if (broken < 0) { ctx.beginPath(); ctx.moveTo(b, gy); ctx.lineTo(b + H * 0.03, gy + H * 0.01); ctx.lineTo(b, gy + H * 0.035); ctx.fill(); }
      };
      deck(0, 0.37 * W, -1);
      deck(0.67 * W, W, 1);
      for (const [x, a] of [[0.4, 0.4], [0.63, -0.5]]) { ctx.save(); ctx.translate(x * W, gy + H * 0.1 + Math.sin(t + x * 9) * H * 0.01); ctx.rotate(a); ctx.fillStyle = '#78350f'; ctx.fillRect(-H * 0.03, -H * 0.008, H * 0.06, H * 0.016); ctx.restore(); }
      arch(ctx, 0.9 * W, gy, kh * 0.75, kh * 1.3, t);
      // the bridge arch, holding a pair of wings
      const ax = 0.16 * W;
      ctx.strokeStyle = '#78716c'; ctx.lineWidth = H * 0.03;
      ctx.beginPath(); ctx.moveTo(ax - kh * 0.6, gy); ctx.lineTo(ax - kh * 0.6, gy - kh * 1.2); ctx.arc(ax, gy - kh * 1.2, kh * 0.6, Math.PI, 0); ctx.lineTo(ax + kh * 0.6, gy); ctx.stroke();
      const on = this.wingsOn(v);
      if (turn.phase === 'intro' || turn.phase === 'input' || turn.phase === 'lock' || (turn.phase === 'watch' && on < 1)) {
        // wings wait on the arch, then fly down to the knight
        const k = turn.phase === 'watch' ? seg(turn.play.k, 0, 0.45) : 0;
        const tx = lerp(ax, this.x0 * W, ease(k)), ty = lerp(gy - kh * 1.55, gy - kh * 0.55, ease(k));
        ctx.save(); ctx.globalAlpha *= 1 - on;
        const glow = SHOW(v) === 'input' ? 0.5 + 0.5 * Math.sin(t * 3) : 1;
        ctx.shadowColor = '#fde68a'; ctx.shadowBlur = 25 * glow;
        for (const d of [-1, 1]) {
          ctx.fillStyle = '#fffbeb';
          ctx.beginPath(); ctx.ellipse(tx + d * kh * 0.2, ty, kh * 0.22, kh * 0.09, d * -0.5 + Math.sin(t * 6) * 0.1 * d, 0, TAU); ctx.fill();
        }
        ctx.restore();
      }
    },
    knight(v) {
      const { W, H, gy } = v, { i, k } = v.turn.play;
      const wings = this.wingsOn(v), flap = v.t * 9;
      if (i < 0) return { x: this.x0 * W, y: gy, pose: still(v, { wings, flap }) };
      if (v.turn.phase !== 'watch') return { x: this.x1 * W, y: gy, pose: { wings, flap: v.turn.phase === 'outro' ? 0 : flap } };
      const g = clamp((i + k) / 3);
      return { x: lerp(this.x0, this.x1, ease(g)) * W, y: gy - bump(g) * H * 0.2 - Math.sin(g * TAU * 3) * H * 0.015, pose: { wings, flap, lean: 0.12, air: 1 } };
    },
    end(v) { return { x: this.x1 * v.W, y: v.gy }; },
    arch(v) { return { x: 0.9 * v.W, y: v.gy }; },
  },

  fireflies: {
    X: [0.15, 0.36, 0.57, 0.78], C: [0.26, 0.47, 0.68],
    woke(v, j) {
      const { turn } = v;
      if (turn.landed > j) return clamp(v.landAge(j) / 0.8);
      return ['outro', 'arrive', 'done'].includes(turn.phase) ? 1 : 0;
    },
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#a3e635');
      // the hall is dark until the fireflies wake; the way out shows faintly, then lights up
      ctx.fillStyle = 'rgba(3,6,20,0.82)'; ctx.fillRect(0, 0, W, H);
      const out = this.woke(v, 2);
      ctx.save(); ctx.globalAlpha = 0.3 + 0.7 * out;
      arch(ctx, 0.9 * W, gy, kh * 0.75, kh * 1.3, t, out);
      ctx.restore();
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      // a little light where the knight starts
      const g0 = ctx.createRadialGradient(this.X[0] * W, gy - kh * 0.4, 5, this.X[0] * W, gy - kh * 0.4, kh * 1.1);
      g0.addColorStop(0, 'rgba(120,110,160,0.35)'); g0.addColorStop(1, 'rgba(120,110,160,0)');
      ctx.fillStyle = g0; ctx.fillRect(0, 0, W, H);
      this.C.forEach((cx, j) => {
        const w = this.woke(v, j), x = cx * W;
        if (w <= 0) return;
        const g = ctx.createRadialGradient(x, gy - kh * 0.6, 5, x, gy - kh * 0.6, kh * 1.4);
        g.addColorStop(0, `rgba(190,242,100,${0.45 * w})`); g.addColorStop(1, 'rgba(190,242,100,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      });
      ctx.restore();
      // the floor of each lit stretch
      this.C.forEach((cx, j) => {
        const w = this.woke(v, j);
        ctx.fillStyle = `rgba(217,249,157,${0.12 + 0.5 * w})`;
        ctx.fillRect((cx - 0.105) * W, gy, 0.21 * W, H * 0.012);
      });
      // the fireflies: asleep in a heap on the floor, then up in a glowing swirl
      this.C.forEach((cx, j) => {
        const w = this.woke(v, j), hint = SHOW(v) === 'input' && turn.stars > j;
        for (let q = 0; q < 9; q++) {
          const sx = cx * W + (q - 4) * kh * 0.05, sy = gy - kh * 0.04 - (q % 3) * kh * 0.03;
          const a = t * (1.2 + q * 0.1) + q * 2.1;
          const fx = sx + Math.cos(a) * kh * (0.2 + 0.07 * (q % 4)) * w, fy = lerp(sy, gy - kh * (0.55 + 0.12 * ((q * 5) % 7) + 0.18 * Math.sin(a * 0.7 + q * 1.3)), ease(w));
          const glow = w > 0 ? 0.7 + 0.3 * Math.sin(t * 6 + q) : hint ? 0.6 : 0.18 + 0.12 * Math.sin(t * 1.5 + q);
          ctx.fillStyle = `rgba(217,249,157,${glow * 0.3})`; ctx.beginPath(); ctx.arc(fx, fy, kh * 0.065, 0, TAU); ctx.fill();
          ctx.fillStyle = `rgba(236,252,203,${glow})`; ctx.beginPath(); ctx.arc(fx, fy, kh * 0.022, 0, TAU); ctx.fill();
        }
      });
    },
    knight(v) {
      const { i, k } = v.turn.play, W = v.W, gy = v.gy;
      if (i < 0) return { x: this.X[0] * W, y: gy, pose: still(v) };
      if (v.turn.phase !== 'watch') return { x: this.X[3] * W, y: gy, pose: {} };
      const a = seg(k, 0.42, 1);
      return { x: lerp(this.X[i], this.X[i + 1], ease(a)) * W, y: gy, pose: { arm: k < 0.42 ? 'clap' : 'rest', armK: bump(seg(k, 0.05, 0.4)), walk: a > 0 && a < 1 ? v.t * 11 : null } };
    },
    end(v) { return { x: this.X[3] * v.W, y: v.gy }; },
    arch(v) { return { x: 0.9 * v.W, y: v.gy }; },
  },

  nursery: {
    x0: 0.16, x1: 0.8, crib: 0.5,
    // How far along the knight is (0..1): it tiptoes, freezes while the baby stirs, tiptoes on.
    along(v) {
      const { i, k } = v.turn.play;
      if (i < 0) return 0;
      if (v.turn.phase !== 'watch') return 1;
      return (i + ease(seg(k, 0, 0.45)) * 0.7 + ease(seg(k, 0.82, 1)) * 0.3) / 3;
    },
    stir(v) {
      const { i, k } = v.turn.play;
      return v.turn.phase === 'watch' && i >= 0 ? bump(seg(k, 0.45, 0.82)) : 0;
    },
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#f9a8d4');
      // night light and a soft rug
      ctx.fillStyle = 'rgba(253,230,138,0.12)'; ctx.beginPath(); ctx.arc(0.5 * W, gy - kh * 2.1, kh * 0.9, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fde68a'; ctx.beginPath(); ctx.arc(0.5 * W, gy - kh * 2.1, kh * 0.12, 0, TAU); ctx.fill();
      ctx.fillStyle = '#9d174d55'; ctx.beginPath(); ctx.ellipse(0.5 * W, gy + H * 0.04, W * 0.38, H * 0.03, 0, 0, TAU); ctx.fill();
      arch(ctx, 0.9 * W, gy, kh * 0.75, kh * 1.3, t);
      // the crib, behind the knight's path, with the baby dragon asleep in it
      const cx = this.crib * W, cy = gy - kh * 0.05, cw = kh * 1.2, ch = kh * 0.6;
      const stir = this.stir(v);
      ctx.fillStyle = '#fce7f3'; ctx.fillRect(cx - cw / 2, cy - ch * 0.45, cw, ch * 0.45);
      dragon(ctx, cx - kh * 0.05, cy - ch * 0.38 - stir * kh * 0.08, kh * 0.55, { t, blink: stir < 0.5, flip: true, look: 1 });
      ctx.fillStyle = '#f9a8d4'; ctx.fillRect(cx - cw / 2, cy - ch * 0.42, cw, ch * 0.2); // blanket
      ctx.strokeStyle = '#a16207'; ctx.lineWidth = kh * 0.03; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx - cw / 2, cy - ch); ctx.lineTo(cx + cw / 2, cy - ch); ctx.moveTo(cx - cw / 2, cy - ch * 0.2); ctx.lineTo(cx + cw / 2, cy - ch * 0.2); ctx.stroke();
      ctx.lineWidth = kh * 0.018;
      for (let q = 0; q <= 8; q++) { const x = cx - cw / 2 + (q * cw) / 8; ctx.beginPath(); ctx.moveTo(x, cy - ch); ctx.lineTo(x, cy - ch * 0.2); ctx.stroke(); }
      ctx.lineWidth = kh * 0.04;
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + d * cw / 2, cy - ch * 1.1); ctx.lineTo(cx + d * cw / 2, cy); ctx.stroke(); }
      // snores, or a little "?" when the baby stirs
      ctx.font = `800 ${kh * 0.16}px ui-rounded, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (stir > 0.3) { ctx.fillStyle = `rgba(253,224,71,${stir})`; ctx.fillText('?', cx + kh * 0.1, cy - ch * 1.35); }
      else for (let q = 0; q < 3; q++) {
        const a = (t * 0.5 + q / 3) % 1;
        ctx.fillStyle = `rgba(233,213,255,${bump(a)})`;
        ctx.fillText('z', cx + kh * (0.1 + a * 0.3), cy - ch * (1.05 + a * 0.8));
      }
      // stars on the rug where the knight will freeze, lit as the child earns them
      for (let j = 0; j < 3; j++) {
        const x = lerp(this.x0, this.x1, (j + 0.7) / 3) * W;
        const lit = SHOW(v) === 'input' ? turn.stars > j : turn.landed > j || ['outro', 'arrive', 'done'].includes(turn.phase);
        star(ctx, x, gy + H * 0.04, kh * 0.06, lit ? '#fde047' : 'rgba(255,255,255,0.18)');
      }
    },
    knight(v) {
      const { W, gy } = v, a = this.along(v), st = this.stir(v);
      if (v.turn.play.i < 0) return { x: this.x0 * W, y: gy, pose: still(v) };
      const moving = v.turn.phase === 'watch' && st < 0.05;
      return { x: lerp(this.x0, this.x1, a) * W, y: gy, pose: st > 0.05 ? { arm: 'statue', lift: v.kh * 0.02 } : { walk: moving ? v.t * 5 : null, lift: moving ? v.kh * 0.03 : 0 } };
    },
    end(v) { return { x: this.x1 * v.W, y: v.gy }; },
    arch(v) { return { x: 0.9 * v.W, y: v.gy }; },
  },

  drawbridge: {
    kx: 0.2, hinge: 0.66, len: 0.3,
    // How far down the bridge is, 0 (raised) .. 1 (down): one notch per pull, then the last thump.
    down(v) {
      const { turn } = v, { i, k } = turn.play;
      if (['outro', 'arrive', 'done'].includes(turn.phase)) return turn.phase === 'outro' ? lerp(0.8, 1, ease(seg(turn.t / turn.s.outro, 0, 0.35))) : 1;
      if (turn.phase !== 'watch' || i < 0) return 0;
      return ((i + ease(seg(k, 0.15, 0.6))) / turn.target) * 0.8;
    },
    pullK(v) {
      const { i, k } = v.turn.play;
      if (v.turn.phase !== 'watch' || i < 0) return 0;
      return ease(seg(k, 0.1, 0.6)) * (1 - ease(seg(k, 0.72, 1)));
    },
    tip(v) {
      const { W, gy } = v, a = lerp(1.35, 0, this.down(v)), L = this.len * W;
      return { x: this.hinge * W - Math.cos(a) * L, y: gy - Math.sin(a) * L };
    },
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      nightSky(ctx, v);
      const wx0 = (this.hinge - this.len) * W, wx1 = this.hinge * W;
      // banks
      ctx.fillStyle = '#166534'; ctx.fillRect(0, gy, wx0, H - gy); ctx.fillRect(wx1, gy, W - wx1, H - gy);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(0, gy, wx0, H * 0.02); ctx.fillRect(wx1, gy, W - wx1, H * 0.02);
      // the castle wall and gate on the far side
      ctx.fillStyle = '#57534e'; ctx.fillRect(wx1, gy - H * 0.52, W - wx1, H * 0.52);
      for (let q = 0; q < 8; q++) ctx.fillRect(wx1 + q * H * 0.09, gy - H * 0.57, H * 0.05, H * 0.05);
      arch(ctx, 0.86 * W, gy, kh * 0.75, kh * 1.35, t);
      // water
      const wg = ctx.createLinearGradient(0, gy, 0, H);
      wg.addColorStop(0, '#0ea5e9'); wg.addColorStop(1, '#0c4a6e');
      ctx.fillStyle = wg;
      ctx.beginPath(); ctx.moveTo(wx0, H);
      for (let x = wx0; x <= wx1; x += 8) ctx.lineTo(x, gy + H * 0.035 + Math.sin(x * 0.03 + t * 2) * H * 0.006);
      ctx.lineTo(wx1, H); ctx.fill();
      // the bridge, hinged at the castle, with a notched arc showing how far down it has come
      const tip = this.tip(v), hx = wx1;
      ctx.strokeStyle = 'rgba(253,224,71,0.25)'; ctx.lineWidth = 3; ctx.setLineDash([6, 8]);
      ctx.beginPath(); ctx.arc(hx, gy, this.len * W, Math.PI + 0.02, Math.PI + 1.35); ctx.stroke(); ctx.setLineDash([]);
      for (let n = 1; n <= turn.target; n++) {
        const a = lerp(1.35, 0, (n / turn.target) * 0.8), lit = SHOW(v) === 'input' ? turn.stars >= n : turn.landed >= n;
        const px = hx - Math.cos(a) * this.len * W * 1.04, py = gy - Math.sin(a) * this.len * W * 1.04;
        star(ctx, px, py, kh * 0.05, lit ? '#fde047' : 'rgba(255,255,255,0.2)');
      }
      ctx.save(); ctx.translate(hx, gy); ctx.rotate(Math.atan2(tip.y - gy, tip.x - hx));
      const L = this.len * W, th = H * 0.035;
      ctx.fillStyle = '#b45309'; ctx.fillRect(0, -th, L, th);
      ctx.strokeStyle = '#78350f'; ctx.lineWidth = 2;
      for (let x = 0; x < L; x += H * 0.04) { ctx.beginPath(); ctx.moveTo(x, -th); ctx.lineTo(x, 0); ctx.stroke(); }
      ctx.fillStyle = '#44403c'; ctx.fillRect(L - H * 0.02, -th * 1.2, H * 0.02, th * 1.4);
      ctx.restore();
      // the winch post on the near bank and the rope from the knight's hands to the bridge tip
      const px = this.kx * W + kh * 0.3;
      ctx.fillStyle = '#78350f'; ctx.fillRect(px - kh * 0.04, gy - kh * 0.75, kh * 0.08, kh * 0.75);
      ctx.fillStyle = '#a16207'; ctx.beginPath(); ctx.arc(px, gy - kh * 0.75, kh * 0.08, 0, TAU); ctx.fill();
      const pk = this.pullK(v), hand = { x: this.kx * W + kh * 0.14, y: gy - kh * 0.43 + lerp(-kh * 0.3, kh * 0.1, pk) };
      ctx.strokeStyle = '#e7e5e4'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.quadraticCurveTo((tip.x + px) / 2, Math.max(tip.y, gy - kh * 0.75) + kh * 0.1, px, gy - kh * 0.75);
      ctx.lineTo(hand.x, hand.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(hand.x, hand.y); ctx.quadraticCurveTo(hand.x - kh * 0.1, gy - kh * 0.1, hand.x - kh * 0.3, gy); ctx.stroke();
      // a splash when it thumps down
      if (turn.phase === 'outro') {
        const a = seg(turn.t / turn.s.outro, 0.3, 1);
        if (a > 0 && a < 1) { ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - a)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(wx0 + H * 0.03, gy + H * 0.03, H * (0.04 + a * 0.12), H * (0.01 + a * 0.03), 0, 0, TAU); ctx.stroke(); }
      }
    },
    knight(v) {
      const { W, gy } = v, pk = this.pullK(v);
      if (v.turn.play.i < 0 && v.turn.phase !== 'outro') return { x: this.kx * W, y: gy, pose: still(v, v.turn.phase === 'watch' ? { arm: 'pull', armK: 0 } : {}) };
      return { x: this.kx * W, y: gy, pose: { arm: 'pull', armK: pk, lean: -pk * 0.18, crouch: pk * 0.15 } };
    },
    end(v) { return { x: this.kx * v.W, y: v.gy }; },
    arch(v) { return { x: 0.86 * v.W, y: v.gy }; },
  },

  well: {
    kx: 0.24, wx: 0.47,
    // How far up the bucket is, 0 (at the bottom) .. 1 (up at the pulley with the key).
    up(v) {
      const { turn } = v, { i, k } = turn.play;
      if (['outro', 'arrive', 'done'].includes(turn.phase)) return 1;
      if (turn.phase !== 'watch' || i < 0) return 0;
      return (i + ease(seg(k, 0.15, 0.65))) / turn.target;
    },
    pullK(v) {
      const { i, k } = v.turn.play;
      if (v.turn.phase !== 'watch' || i < 0) return 0;
      return ease(seg(k, 0.1, 0.65)) * (1 - ease(seg(k, 0.75, 1)));
    },
    // The key: in the bucket, then flying to the door's lock in the outro. 0..1 = how far.
    keyFly(v) {
      const { turn } = v;
      if (turn.phase === 'outro') return ease(seg(turn.t / turn.s.outro, 0.1, 0.6));
      return turn.phase === 'arrive' || turn.phase === 'done' ? 1 : 0;
    },
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#2dd4bf');
      const open = turn.phase === 'outro' ? seg(turn.t / turn.s.outro, 0.6, 1) : turn.phase === 'arrive' || turn.phase === 'done' ? 1 : 0;
      arch(ctx, 0.86 * W, gy, kh * 0.75, kh * 1.35, t, open);
      if (open < 1) {
        // the lock on the door
        ctx.save(); ctx.globalAlpha *= 1 - open;
        ctx.fillStyle = '#a16207'; ctx.beginPath(); ctx.roundRect(0.86 * W - kh * 0.1, gy - kh * 0.75, kh * 0.2, kh * 0.18, kh * 0.03); ctx.fill();
        ctx.strokeStyle = '#a16207'; ctx.lineWidth = kh * 0.03; ctx.beginPath(); ctx.arc(0.86 * W, gy - kh * 0.75, kh * 0.06, Math.PI, 0); ctx.stroke();
        ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(0.86 * W, gy - kh * 0.68, kh * 0.025, 0, TAU); ctx.fill();
        ctx.restore();
      }
      const cx = this.wx * W, rw = kh * 0.55, rim = gy - kh * 0.45, top = gy - kh * 1.45;
      // frame and pulley
      ctx.strokeStyle = '#78350f'; ctx.lineWidth = kh * 0.06;
      ctx.beginPath(); ctx.moveTo(cx - rw * 0.9, rim); ctx.lineTo(cx - rw * 0.9, top); ctx.lineTo(cx + rw * 0.9, top); ctx.lineTo(cx + rw * 0.9, rim); ctx.stroke();
      ctx.fillStyle = '#92400e'; ctx.beginPath(); ctx.moveTo(cx - rw * 1.2, top); ctx.lineTo(cx, top - kh * 0.3); ctx.lineTo(cx + rw * 1.2, top); ctx.closePath(); ctx.fill();
      const spin = this.up(v) * 9;
      ctx.save(); ctx.translate(cx, top + kh * 0.06); ctx.rotate(spin);
      ctx.fillStyle = '#a16207'; ctx.beginPath(); ctx.arc(0, 0, kh * 0.07, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#451a03'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-kh * 0.07, 0); ctx.lineTo(kh * 0.07, 0); ctx.stroke();
      ctx.restore();
      // the bucket on its rope (drawn before the well's front, so it hides inside until it rises)
      const up = this.up(v), by = lerp(rim + kh * 0.5, top + kh * 0.38, up);
      ctx.strokeStyle = '#e7e5e4'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx + kh * 0.07, top + kh * 0.06); ctx.lineTo(cx + kh * 0.07, by - kh * 0.12); ctx.stroke();
      ctx.fillStyle = '#78716c'; ctx.beginPath(); ctx.moveTo(cx - kh * 0.07, by - kh * 0.12); ctx.lineTo(cx + kh * 0.21, by - kh * 0.12); ctx.lineTo(cx + kh * 0.18, by + kh * 0.08); ctx.lineTo(cx - kh * 0.04, by + kh * 0.08); ctx.closePath(); ctx.fill();
      // the key: in the bucket, then off to the door
      const kf = this.keyFly(v);
      if (up > 0.6 && kf < 1) {
        const from = { x: cx + kh * 0.07, y: by - kh * 0.2 }, to = { x: 0.86 * W, y: gy - kh * 0.7 };
        const kx = lerp(from.x, to.x, kf), ky = lerp(from.y, to.y, kf) - bump(kf) * H * 0.12;
        ctx.save(); ctx.translate(kx, ky); ctx.rotate(kf * 6);
        ctx.shadowColor = '#fde047'; ctx.shadowBlur = 15;
        ctx.strokeStyle = '#facc15'; ctx.lineWidth = kh * 0.035;
        ctx.beginPath(); ctx.arc(-kh * 0.06, 0, kh * 0.045, 0, TAU); ctx.moveTo(-kh * 0.015, 0); ctx.lineTo(kh * 0.1, 0); ctx.moveTo(kh * 0.07, 0); ctx.lineTo(kh * 0.07, kh * 0.04); ctx.stroke();
        ctx.restore();
      }
      // the well's stone front
      ctx.fillStyle = '#78716c'; ctx.fillRect(cx - rw, rim, rw * 2, gy - rim);
      ctx.strokeStyle = '#57534e'; ctx.lineWidth = 2;
      for (let r = 0; r < 3; r++) { const y = rim + (r + 1) * (gy - rim) / 3; ctx.beginPath(); ctx.moveTo(cx - rw, y); ctx.lineTo(cx + rw, y); ctx.stroke(); }
      ctx.fillStyle = '#a8a29e'; ctx.fillRect(cx - rw * 1.08, rim - kh * 0.05, rw * 2.16, kh * 0.08);
      // the rope from the pulley down to the knight's hands
      const pk = this.pullK(v), hand = { x: this.kx * W + kh * 0.14, y: gy - kh * 0.43 + lerp(-kh * 0.3, kh * 0.1, pk) };
      ctx.strokeStyle = '#e7e5e4'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx - kh * 0.07, top + kh * 0.06); ctx.lineTo(hand.x, hand.y);
      ctx.quadraticCurveTo(hand.x - kh * 0.05, gy - kh * 0.1, hand.x - kh * 0.25, gy); ctx.stroke();
      // a star on the well for each pull earned
      for (let n = 0; n < turn.target; n++) {
        const lit = SHOW(v) === 'input' ? turn.stars > n : turn.landed > n || ['outro', 'arrive', 'done'].includes(turn.phase);
        star(ctx, cx + (n - (turn.target - 1) / 2) * kh * 0.22, rim + (gy - rim) * 0.5, kh * 0.06, lit ? '#fde047' : 'rgba(255,255,255,0.2)');
      }
    },
    knight(v) {
      const { W, gy } = v, pk = this.pullK(v);
      if (v.turn.play.i < 0) return { x: this.kx * W, y: gy, pose: still(v, v.turn.phase === 'watch' ? { arm: 'pull', armK: 0 } : {}) };
      if (v.turn.phase !== 'watch') return { x: this.kx * W, y: gy, pose: { arm: 'cheer', armK: v.turn.phase === 'outro' ? 1 : 0 } };
      return { x: this.kx * W, y: gy, pose: { arm: 'pull', armK: pk, lean: -pk * 0.15, crouch: pk * 0.12 } };
    },
    end(v) { return { x: this.kx * v.W, y: v.gy }; },
    arch(v) { return { x: 0.86 * v.W, y: v.gy }; },
  },

  crank: {
    cx: 0.4,
    L: (v) => [0, 1, 2, 3].map((j) => v.gy - j * v.H * 0.14),
    lift(v) {
      const { i, k } = v.turn.play, L = this.L(v);
      if (['outro', 'arrive', 'done'].includes(v.turn.phase)) return L[3];
      if (v.turn.phase !== 'watch' || i < 0) return L[0];
      return lerp(L[i], L[i + 1], ease(seg(k, 0.15, 0.85)));
    },
    turns(v) {
      const { i, k } = v.turn.play;
      if (v.turn.phase !== 'watch' || i < 0) return 0;
      return i + seg(k, 0.05, 0.9);
    },
    draw(ctx, v) {
      const { W, H, t, kh, turn } = v;
      room(ctx, v, '#a8a29e');
      const L = this.L(v), cx = this.cx * W;
      // floors along the shaft, lit as the lift passes them
      for (let j = 1; j <= 3; j++) {
        const lit = SHOW(v) === 'input' ? turn.stars >= j : turn.landed >= j || ['outro', 'arrive', 'done'].includes(turn.phase);
        ctx.fillStyle = '#57534e'; ctx.fillRect(cx - H * 0.2, L[j], H * 0.06, H * 0.02);
        torch(ctx, cx - H * 0.22, L[j] - H * 0.02, H * 0.05, lit, t);
      }
      // exit platform at the top
      ctx.fillStyle = '#57534e'; ctx.fillRect(cx + H * 0.12, L[3], W, H * 0.04);
      arch(ctx, 0.86 * W, L[3], kh * 0.75, kh * 1.3, t);
      // shaft rails, a big gear at the top, and the lift
      ctx.strokeStyle = '#a8a29e'; ctx.lineWidth = 4;
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + d * H * 0.12, L[0]); ctx.lineTo(cx + d * H * 0.12, L[3] - kh * 1.7); ctx.stroke(); }
      const ly = this.lift(v), turns = this.turns(v);
      const gx = cx, gyy = L[3] - kh * 1.75;
      ctx.save(); ctx.translate(gx, gyy); ctx.rotate(turns * TAU * 0.5);
      ctx.fillStyle = '#78716c';
      for (let q = 0; q < 10; q++) { ctx.rotate(TAU / 10); ctx.fillRect(-kh * 0.03, -kh * 0.2, kh * 0.06, kh * 0.06); }
      ctx.beginPath(); ctx.arc(0, 0, kh * 0.16, 0, TAU); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#78716c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(gx, gyy); ctx.lineTo(gx, ly - kh * 1.45); ctx.stroke();
      ctx.fillStyle = '#a16207'; ctx.fillRect(cx - H * 0.12, ly, H * 0.24, H * 0.03);
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + d * H * 0.11, ly); ctx.lineTo(cx, ly - kh * 1.45); ctx.stroke(); }
      // the crank wheel on the lift, in front of the knight
      const wx = cx + kh * 0.3, wy = ly - kh * 0.38, a = turns * TAU;
      ctx.fillStyle = '#57534e'; ctx.fillRect(wx - kh * 0.025, wy, kh * 0.05, ly - wy);
      ctx.strokeStyle = '#a8a29e'; ctx.lineWidth = kh * 0.03; ctx.beginPath(); ctx.arc(wx, wy, kh * 0.1, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + Math.cos(a) * kh * 0.1, wy + Math.sin(a) * kh * 0.1); ctx.stroke();
      ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(wx + Math.cos(a) * kh * 0.1, wy + Math.sin(a) * kh * 0.1, kh * 0.035, 0, TAU); ctx.fill();
    },
    knight(v) {
      const { W } = v, y = this.lift(v), turns = this.turns(v);
      if (v.turn.play.i < 0) return { x: this.cx * W, y, pose: still(v) };
      if (v.turn.phase !== 'watch') return { x: this.cx * W, y, pose: {} };
      return { x: this.cx * W, y, pose: { arm: 'crank', armK: turns } };
    },
    end(v) { return { x: this.cx * v.W, y: this.L(v)[3] }; },
    arch(v) { return { x: 0.86 * v.W, y: this.L(v)[3] }; },
  },

  cauldron: {
    kx: 0.33, px: 0.5,
    stirred(v) {
      const { turn } = v, { i, k } = turn.play;
      if (['outro', 'arrive', 'done'].includes(turn.phase)) return 1;
      if (turn.phase !== 'watch' || i < 0) return 0;
      return (i + seg(k, 0.05, 0.9)) / turn.target;
    },
    drop(v) {
      const { turn } = v;
      if (turn.phase === 'outro') return seg(turn.t / turn.s.outro, 0.05, 0.6);
      return turn.phase === 'arrive' || turn.phase === 'done' ? 1 : 0;
    },
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#34d399');
      const open = turn.phase === 'outro' ? seg(turn.t / turn.s.outro, 0.6, 1) : turn.phase === 'arrive' || turn.phase === 'done' ? 1 : 0;
      arch(ctx, 0.86 * W, gy, kh * 0.75, kh * 1.35, t, open);
      if (open < 1) {
        // a potion-bottle keyhole on the closed door
        ctx.save(); ctx.globalAlpha *= 1 - open;
        ctx.fillStyle = '#fde68a';
        ctx.beginPath(); ctx.arc(0.86 * W, gy - kh * 0.62, kh * 0.08, 0, TAU); ctx.fill();
        ctx.fillRect(0.86 * W - kh * 0.03, gy - kh * 0.78, kh * 0.06, kh * 0.1);
        ctx.restore();
      }
      const px = this.px * W, py = gy - kh * 0.12, pr = kh * 0.42;
      // fire under the pot
      for (let q = 0; q < 5; q++) {
        const fx = px + (q - 2) * pr * 0.3, fh = kh * (0.12 + 0.05 * Math.sin(t * 9 + q * 1.7));
        ctx.fillStyle = q % 2 ? '#f97316' : '#facc15';
        ctx.beginPath(); ctx.moveTo(fx - pr * 0.12, gy); ctx.quadraticCurveTo(fx, gy - fh * 2, fx + pr * 0.12, gy); ctx.fill();
      }
      // the pot
      const st = this.stirred(v), col = st >= 1 ? '#fde047' : `rgb(${lerp(52, 253, st) | 0},${lerp(211, 224, st) | 0},${lerp(153, 71, st) | 0})`;
      ctx.fillStyle = '#1c1917';
      ctx.beginPath(); ctx.moveTo(px - pr, py - pr * 0.75); ctx.quadraticCurveTo(px - pr * 1.1, py + pr * 0.3, px, py + pr * 0.3); ctx.quadraticCurveTo(px + pr * 1.1, py + pr * 0.3, px + pr, py - pr * 0.75); ctx.closePath(); ctx.fill();
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(px, py - pr * 0.75, pr * 0.95, pr * 0.22, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#44403c'; ctx.lineWidth = kh * 0.04; ctx.stroke();
      // the swirl the stirring makes
      if (st > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(px, py - pr * 0.75, pr * 0.55, pr * 0.12, 0, st * 20, st * 20 + 3.5); ctx.stroke();
      }
      // bubbles and sparkles
      for (let q = 0; q < 6; q++) {
        const a = (t * 0.6 + q / 6) % 1, bx = px + Math.sin(q * 2.3) * pr * 0.6, by = py - pr * 0.8 - a * kh * 0.6;
        ctx.fillStyle = st > 0.5 ? `rgba(253,224,71,${1 - a})` : `rgba(167,243,208,${0.8 * (1 - a)})`;
        ctx.beginPath(); ctx.arc(bx, by, kh * (0.02 + 0.015 * (q % 2)), 0, TAU); ctx.fill();
      }
      // the big spoon, held by the knight and stirring round the pot
      const turns = st * turn.target, a = turns * TAU;
      const tipX = px + Math.cos(a) * pr * 0.45, tipY = py - pr * 0.75 + Math.sin(a) * pr * 0.1;
      const hand = { x: this.kx * W + kh * 0.15 + Math.cos(a) * kh * 0.09, y: gy - kh * 0.36 + Math.sin(a) * kh * 0.09 };
      ctx.strokeStyle = '#a16207'; ctx.lineWidth = kh * 0.04; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(hand.x, hand.y); ctx.lineTo(tipX, tipY); ctx.stroke();
      // the golden drop flying to the keyhole
      const d = this.drop(v);
      if (d > 0 && d < 1) {
        const dx = lerp(px, 0.86 * W, ease(d)), dy = lerp(py - pr, gy - kh * 0.65, ease(d)) - bump(d) * H * 0.18;
        ctx.save(); ctx.shadowColor = '#fde047'; ctx.shadowBlur = 20; ctx.fillStyle = '#fde047';
        ctx.beginPath(); ctx.arc(dx, dy, kh * 0.05, 0, TAU); ctx.fill(); ctx.restore();
      }
      // a star on the pot for each stir earned
      for (let n = 0; n < turn.target; n++) {
        const lit = SHOW(v) === 'input' ? turn.stars > n : turn.landed > n || ['outro', 'arrive', 'done'].includes(turn.phase);
        star(ctx, px + (n - (turn.target - 1) / 2) * kh * 0.22, py - pr * 0.15, kh * 0.06, lit ? '#fde047' : 'rgba(255,255,255,0.2)');
      }
    },
    knight(v) {
      const { W, gy } = v, st = this.stirred(v);
      if (v.turn.play.i < 0 && v.turn.phase !== 'outro') return { x: this.kx * W, y: gy, pose: still(v, { arm: 'crank', armK: 0 }) };
      return { x: this.kx * W, y: gy, pose: { arm: 'crank', armK: st * v.turn.target } };
    },
    end(v) { return { x: this.kx * v.W, y: v.gy }; },
    arch(v) { return { x: 0.86 * v.W, y: v.gy }; },
  },

  library: {
    x0: 0.22, B: [0.36, 0.44, 0.52], door: 0.74,
    tipped(v, j) {
      const { turn } = v;
      if (turn.landed > j) return clamp(v.landAge(j) / 0.4);
      return ['outro', 'arrive', 'done'].includes(turn.phase) ? 1 : 0;
    },
    swing(v) {
      const { turn } = v;
      if (turn.phase === 'outro') return ease(seg(turn.t / turn.s.outro, 0.2, 0.9));
      return turn.phase === 'arrive' || turn.phase === 'done' ? 1 : 0;
    },
    shelfY: (v) => v.gy - v.kh * 1.62,
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#818cf8');
      const sy = this.shelfY(v), books = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#ec4899'];
      // the bookcase the knight climbs at: rows of books and the three glowing ones on top
      const bx0 = 0.3 * W, bx1 = 0.58 * W;
      ctx.fillStyle = '#78350f'; ctx.fillRect(bx0, sy - kh * 0.05, bx1 - bx0, gy - sy + kh * 0.05);
      ctx.fillStyle = '#451a03';
      for (let r = 0; r < 4; r++) ctx.fillRect(bx0 + kh * 0.04, sy + kh * 0.06 + r * kh * 0.4, bx1 - bx0 - kh * 0.08, kh * 0.34);
      for (let r = 1; r < 4; r++) for (let q = 0; q * kh * 0.09 < bx1 - bx0 - kh * 0.14; q++) {
        ctx.fillStyle = books[(q * 7 + r * 3) % books.length];
        const hh = kh * (0.24 + ((q * 13 + r) % 4) * 0.02);
        ctx.fillRect(bx0 + kh * 0.06 + q * kh * 0.09, sy + kh * 0.4 + r * kh * 0.4 - hh, kh * 0.075, hh);
      }
      this.B.forEach((bx, j) => {
        const tp = this.tipped(v, j), x = bx * W, y = sy + kh * 0.4 - kh * 0.02;
        const glow = SHOW(v) === 'input' ? (turn.stars > j ? 1 : 0.5 + 0.5 * Math.sin(t * 4 + j)) : 1 - tp * 0.6;
        ctx.save(); ctx.translate(x + kh * 0.05, y); ctx.rotate(tp * 0.6);
        ctx.shadowColor = '#fde047'; ctx.shadowBlur = 22 * glow;
        ctx.fillStyle = ['#f43f5e', '#6366f1', '#10b981'][j]; ctx.fillRect(-kh * 0.1, -kh * 0.32, kh * 0.1, kh * 0.32);
        ctx.shadowBlur = 0; ctx.fillStyle = '#fde047'; ctx.fillRect(-kh * 0.1, -kh * 0.22, kh * 0.1, kh * 0.03);
        ctx.restore();
      });
      // the secret door: an arch behind a second bookcase that swings open
      const dx = this.door * W, sw = this.swing(v);
      arch(ctx, dx, gy, kh * 0.75, kh * 1.35, t, sw);
      const cw = kh * 1.0, hinge = dx + cw / 2;
      ctx.save(); ctx.translate(hinge, 0); ctx.scale(1 - sw * 0.85, 1);
      ctx.fillStyle = sw > 0 ? '#5b2108' : '#78350f'; ctx.fillRect(-cw, gy - kh * 1.5, cw, kh * 1.5);
      ctx.fillStyle = '#451a03'; for (let r = 0; r < 3; r++) ctx.fillRect(-cw + kh * 0.05, gy - kh * 1.42 + r * kh * 0.48, cw - kh * 0.1, kh * 0.4);
      for (let r = 0; r < 3; r++) for (let q = 0; q < 9; q++) { ctx.fillStyle = books[(q * 5 + r) % books.length]; ctx.fillRect(-cw + kh * 0.07 + q * kh * 0.095, gy - kh * 1.42 + r * kh * 0.48 + kh * 0.1, kh * 0.08, kh * 0.3); }
      ctx.restore();
    },
    knight(v) {
      const { W, gy, kh } = v, { i, k } = v.turn.play;
      if (i < 0) return { x: this.x0 * W, y: gy, pose: still(v) };
      if (v.turn.phase !== 'watch') return { x: this.B[2] * W, y: gy, pose: { arm: 'cheer', armK: v.turn.phase === 'outro' ? 1 : 0 } };
      const from = i ? this.B[i - 1] : this.x0, a = seg(k, 0, 0.3), up = bump(seg(k, 0.3, 0.85));
      return { x: lerp(from, this.B[i], ease(a)) * W, y: gy - up * kh * 0.5, pose: { walk: a > 0 && a < 1 ? v.t * 11 : null, arm: 'reach', armK: up, air: up } };
    },
    end(v) { return { x: this.B[2] * v.W, y: v.gy }; },
    arch(v) { return { x: this.door * v.W, y: v.gy }; },
  },

  drum: {
    x0: 0.2, dx: 0.42, bx: 0.72,
    top: (v) => v.gy - v.kh * 0.55,
    bal: (v) => v.gy - v.H * 0.3,
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#fb7185');
      const by = this.bal(v), x = this.dx * W, top = this.top(v), dw = kh * 0.6;
      // the balcony with the way out
      ctx.fillStyle = '#57534e'; ctx.fillRect(0.6 * W, by, W, H * 0.04);
      ctx.strokeStyle = '#a8a29e'; ctx.lineWidth = 3;
      for (let q = 0; q < 6; q++) { ctx.beginPath(); ctx.moveTo(0.6 * W + q * kh * 0.18, by + H * 0.04); ctx.lineTo(0.6 * W + q * kh * 0.18, by + H * 0.12); ctx.stroke(); }
      arch(ctx, 0.86 * W, by, kh * 0.75, kh * 1.3, t);
      // the giant drum; its skin wobbles after each landing
      let wob = 0;
      for (let j = 0; j < turn.landed; j++) { const age = v.landAge(j); if (age < 1.2) wob += Math.exp(-age * 4) * Math.sin(age * 30); }
      const glow = SHOW(v) === 'input' ? 0.5 + 0.5 * Math.sin(t * 3) : 0;
      ctx.fillStyle = '#b91c1c'; ctx.fillRect(x - dw, top, dw * 2, gy - top);
      ctx.strokeStyle = '#facc15'; ctx.lineWidth = kh * 0.03;
      for (let q = 0; q < 6; q++) { ctx.beginPath(); ctx.moveTo(x - dw + q * dw * 0.4, top + kh * 0.05); ctx.lineTo(x - dw + (q + 1) * dw * 0.4, gy - kh * 0.05); ctx.stroke(); }
      ctx.fillStyle = '#7f1d1d'; ctx.fillRect(x - dw, gy - kh * 0.06, dw * 2, kh * 0.06);
      ctx.fillStyle = `rgb(254,${243 - glow * 30 | 0},${199 - glow * 80 | 0})`;
      ctx.beginPath(); ctx.ellipse(x, top, dw, kh * (0.12 + wob * 0.05), 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#7f1d1d'; ctx.lineWidth = kh * 0.03; ctx.stroke();
      // boom rings
      for (let j = 0; j < turn.landed; j++) {
        const age = v.landAge(j);
        if (age > 0.8) continue;
        ctx.strokeStyle = `rgba(254,205,211,${0.8 * (1 - age / 0.8)})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(x, top, dw * (1 + age * 1.5), kh * (0.12 + age * 0.4), 0, 0, TAU); ctx.stroke();
      }
    },
    path(v) { return [{ x: this.x0 * v.W, y: v.gy }, { x: this.dx * v.W, y: this.top(v) }, { x: this.bx * v.W, y: this.bal(v) }]; },
    knight(v) {
      const { H } = v, { i, k } = v.turn.play, P = this.path(v);
      if (i < 0) return { ...P[0], pose: still(v, { crouch: v.turn.phase === 'watch' ? bump(seg(k, 0.6, 1)) * 0.4 : 0 }) };
      if (v.turn.phase !== 'watch') return { ...P[2], pose: {} };
      const a = seg(k, 0, 0.85), j = Math.min(i, 1);
      return {
        x: lerp(P[j].x, P[j + 1].x, ease(a)), y: lerp(P[j].y, P[j + 1].y, a) - bump(a) * H * (j ? 0.22 : 0.14),
        pose: { arm: 'cheer', armK: bump(a), air: bump(a), crouch: k > 0.85 ? bump(seg(k, 0.85, 1)) * 0.5 : (i === 0 && k > 0.9 ? 0.3 : 0) },
      };
    },
    end(v) { return this.path(v)[2]; },
    arch(v) { return { x: 0.86 * v.W, y: this.bal(v) }; },
  },

  armory: {
    kx: 0.3, sx: 0.42, sw: 0.075, P: [0.12, 0.17, 0.22],
    bh: (v) => v.kh * 0.26,
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#94a3b8');
      const bh = this.bh(v), ly = gy - 3 * bh;
      // weapon racks on the wall
      ctx.strokeStyle = '#78716c'; ctx.lineWidth = kh * 0.025;
      for (let q = 0; q < 4; q++) { const x = 0.08 * W + q * kh * 0.25; ctx.beginPath(); ctx.moveTo(x, gy - kh * 1.6); ctx.lineTo(x, gy - kh * 0.8); ctx.stroke(); ctx.fillStyle = '#cbd5e1'; ctx.beginPath(); ctx.moveTo(x - kh * 0.05, gy - kh * 1.6); ctx.lineTo(x, gy - kh * 1.75); ctx.lineTo(x + kh * 0.05, gy - kh * 1.6); ctx.fill(); }
      // the high ledge and the way out
      ctx.fillStyle = '#57534e'; ctx.fillRect((this.sx + 3 * this.sw) * W, ly, W, gy - ly);
      ctx.fillStyle = '#78716c'; ctx.fillRect((this.sx + 3 * this.sw) * W, ly, W, H * 0.012);
      arch(ctx, 0.86 * W, ly, kh * 0.75, kh * 1.3, t);
      const shield = (x, y, sc, glow) => {
        ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
        ctx.shadowColor = '#fde047'; ctx.shadowBlur = 18 * glow;
        ctx.fillStyle = '#cbd5e1'; ctx.strokeStyle = '#64748b'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, -kh * 0.16); ctx.lineTo(kh * 0.14, -kh * 0.1); ctx.lineTo(kh * 0.11, kh * 0.05); ctx.lineTo(0, kh * 0.15); ctx.lineTo(-kh * 0.11, kh * 0.05); ctx.lineTo(-kh * 0.14, -kh * 0.1); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.shadowBlur = 0; ctx.fillStyle = '#facc15'; ctx.fillRect(-kh * 0.02, -kh * 0.12, kh * 0.04, kh * 0.22);
        ctx.restore();
      };
      // shield pieces: on the floor, then flying into place as steps
      for (let j = 0; j < 3; j++) {
        const placed = turn.landed > j || ['outro', 'arrive', 'done'].includes(turn.phase);
        const sx = (this.sx + j * this.sw) * W, top = gy - (j + 1) * bh;
        const fly = turn.landed > j ? clamp(v.landAge(j) / 0.45) : placed ? 1 : 0;
        if (fly >= 1) {
          ctx.fillStyle = j % 2 ? '#94a3b8' : '#a8b3c4'; ctx.fillRect(sx, top, this.sw * W + 1, (j + 1) * bh);
          for (let q = 0; q <= j; q++) shield(sx + this.sw * W / 2, top + bh * (q + 0.5), 0.75, 0);
        } else {
          const from = { x: this.P[j] * W, y: gy - kh * 0.12 }, to = { x: sx + this.sw * W / 2, y: top + bh * 0.5 };
          const glow = SHOW(v) === 'input' ? (turn.stars > j ? 1 : 0.3) : 0;
          shield(lerp(from.x, to.x, ease(fly)), lerp(from.y, to.y, ease(fly)) - bump(fly) * H * 0.12, 0.9, glow);
        }
      }
    },
    knight(v) {
      const { W, gy } = v, { i, k } = v.turn.play, bh = this.bh(v);
      if (i < 0) return { x: this.kx * W, y: gy, pose: still(v) };
      if (v.turn.phase === 'watch') return { x: this.kx * W, y: gy, pose: { crouch: bump(seg(k, 0.1, 0.7)) * 0.9, arm: 'plant', armK: 1 } };
      // up the steps, one hop each, to the ledge
      const X = [this.kx, ...[0, 1, 2].map((j) => this.sx + (j + 0.5) * this.sw), 0.7], Y = [0, 1, 2, 3, 3].map((j) => gy - j * bh);
      const g = v.turn.phase === 'outro' ? seg(v.turn.t / v.turn.s.outro, 0, 0.95) * 4 : 4;
      const j = Math.min(3, Math.floor(g)), a = g - j;
      return { x: lerp(X[j], X[j + 1], ease(a)) * W, y: lerp(Y[j], Y[j + 1], ease(a)) - bump(a) * bh * 0.8, pose: { air: bump(a), arm: 'cheer', armK: bump(a) } };
    },
    end(v) { return { x: 0.7 * v.W, y: v.gy - 3 * this.bh(v) }; },
    arch(v) { return { x: 0.86 * v.W, y: v.gy - 3 * this.bh(v) }; },
  },

  ice: {
    x0: 0.16, x1: 0.8, C: [0.36, 0.6],
    // Which way the knight passes pillar j: +1 in front of it, −1 behind it (from the leans).
    side(v, j) { return v.turn.actions[j]?.dir || 0; },
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#7dd3fc');
      // a polished ice floor with a shine
      const fg = ctx.createLinearGradient(0, gy, 0, H);
      fg.addColorStop(0, '#bae6fd'); fg.addColorStop(1, '#0c4a6e');
      ctx.fillStyle = fg; ctx.fillRect(0, gy, W, H - gy);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2;
      for (let q = 0; q < 6; q++) { const x = ((q * 0.19 + t * 0.02) % 1) * W; ctx.beginPath(); ctx.moveTo(x, gy + H * 0.03); ctx.lineTo(x + W * 0.06, gy + H * 0.03); ctx.stroke(); }
      arch(ctx, 0.9 * W, gy, kh * 0.75, kh * 1.3, t);
      // snowflakes
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      for (let q = 0; q < 18; q++) { const x = ((q * 0.137 + Math.sin(t * 0.3 + q) * 0.02) % 1) * W, y = ((t * 0.04 + q * 0.21) % 1) * gy; ctx.beginPath(); ctx.arc(x, y, 2 + (q % 2), 0, TAU); ctx.fill(); }
      this.C.forEach((cx, j) => { if (this.side(v, j) >= 0) this._pillar(ctx, v, j); });
      // arrows for the lean the knight still needs
      if (turn.nextSide) {
        const ax = this.x0 * W, ay = gy - kh * 1.25, d = turn.nextSide;
        ctx.fillStyle = `rgba(253,224,71,${0.6 + 0.4 * Math.sin(t * 6)})`;
        ctx.beginPath(); ctx.moveTo(ax + d * kh * 0.3, ay); ctx.lineTo(ax + d * kh * 0.12, ay - kh * 0.12); ctx.lineTo(ax + d * kh * 0.12, ay + kh * 0.12); ctx.fill();
      }
    },
    _pillar(ctx, v, j) {
      const { W, gy, kh, turn, t } = v, x = this.C[j] * W, w = kh * 0.28;
      const lit = SHOW(v) === 'input' && turn.stars > j;
      ctx.save();
      ctx.fillStyle = lit ? 'rgba(224,242,254,0.85)' : 'rgba(186,230,253,0.75)';
      ctx.shadowColor = '#e0f2fe'; ctx.shadowBlur = lit ? 20 : 8;
      ctx.beginPath(); ctx.moveTo(x - w / 2, gy); ctx.lineTo(x - w / 2, gy - kh * 1.5); ctx.lineTo(x, gy - kh * 1.65); ctx.lineTo(x + w / 2, gy - kh * 1.5); ctx.lineTo(x + w / 2, gy); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x - w * 0.2, gy - kh * 0.2); ctx.lineTo(x - w * 0.2, gy - kh * (1.2 + 0.1 * Math.sin(t + j))); ctx.stroke();
      ctx.restore();
    },
    // Pillars the knight slides behind are drawn over it.
    front(ctx, v) { this.C.forEach((cx, j) => { if (this.side(v, j) < 0) this._pillar(ctx, v, j); }); },
    knight(v) {
      const { W, gy, kh } = v, { i, k } = v.turn.play;
      if (i < 0) return { x: this.x0 * W, y: gy, pose: still(v, { lean: v.turn.phase === 'watch' ? -0.1 * seg(k, 0.5, 1) : 0 }) };
      if (v.turn.phase !== 'watch') return { x: this.x1 * W, y: gy, pose: { arm: 'cheer', armK: v.turn.phase === 'outro' ? 1 : 0 } };
      const g = (i + ease(k)) / 2, dir = this.side(v, i), sw = bump(seg(k, 0.2, 0.8));
      // sliding past pillar i: nearer the camera (in front) or further away (behind)
      return { x: lerp(this.x0, this.x1, g) * W, y: gy + dir * sw * kh * 0.07, pose: { lean: dir * sw * 0.45, scale: 1 + dir * sw * 0.08, arm: 'balance', armK: v.t } };
    },
    end(v) { return { x: this.x1 * v.W, y: v.gy }; },
    arch(v) { return { x: 0.9 * v.W, y: v.gy }; },
  },

  gong: {
    kx: 0.4, gx: 0.55,
    wobble(v) {
      let w = 0;
      for (let j = 0; j < v.turn.landed; j++) { const age = v.landAge(j); if (age < 3) w += Math.exp(-age * 1.6) * Math.sin(age * 9); }
      return w;
    },
    open(v) {
      const { turn } = v;
      if (turn.phase === 'outro') return seg(turn.t / turn.s.outro, 0.2, 0.8);
      return turn.phase === 'arrive' || turn.phase === 'done' ? 1 : 0;
    },
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      room(ctx, v, '#fbbf24');
      const open = this.open(v), wob = this.wobble(v);
      // the stuck door: boards fall off one per bong
      const dx = 0.86 * W + (turn.landed ? Math.sin(t * 40) * kh * 0.02 * clamp(1 - v.landAge(turn.landed - 1)) : 0);
      arch(ctx, dx, gy, kh * 0.75, kh * 1.35, t, open);
      for (let j = 0; j < 2; j++) {
        const age = turn.landed > j ? v.landAge(j) : -1, fall = age < 0 ? (open > 0 ? 1 : 0) : clamp(age / 0.6);
        if (fall >= 1) continue;
        ctx.save(); ctx.translate(dx, gy - kh * (0.45 + j * 0.45) + fall * fall * kh * (0.45 + j * 0.45)); ctx.rotate((j ? -0.25 : 0.2) + fall * 1.2);
        ctx.fillStyle = '#92400e'; ctx.fillRect(-kh * 0.45, -kh * 0.07, kh * 0.9, kh * 0.14);
        ctx.fillStyle = '#44403c'; for (const d of [-0.35, 0.35]) { ctx.beginPath(); ctx.arc(d * kh, 0, kh * 0.025, 0, TAU); ctx.fill(); }
        ctx.restore();
      }
      // the gong in its frame
      const gx = this.gx * W, gc = gy - kh * 0.95, gr = kh * 0.42;
      ctx.strokeStyle = '#78350f'; ctx.lineWidth = kh * 0.07;
      ctx.beginPath(); ctx.moveTo(gx - gr * 1.35, gy); ctx.lineTo(gx - gr * 1.35, gc - gr * 1.4); ctx.lineTo(gx + gr * 1.35, gc - gr * 1.4); ctx.lineTo(gx + gr * 1.35, gy); ctx.stroke();
      ctx.save(); ctx.translate(gx, gc - gr * 1.4); ctx.rotate(wob * 0.12);
      ctx.strokeStyle = '#a8a29e'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-gr * 0.5, 0); ctx.lineTo(-gr * 0.3, gr * 0.6); ctx.moveTo(gr * 0.5, 0); ctx.lineTo(gr * 0.3, gr * 0.6); ctx.stroke();
      const glow = SHOW(v) === 'input' ? 0.4 + 0.3 * Math.sin(t * 3) : Math.abs(wob);
      const gg = ctx.createRadialGradient(-gr * 0.3, gr * 1.1, gr * 0.1, 0, gr * 1.4, gr);
      gg.addColorStop(0, '#fef3c7'); gg.addColorStop(0.5, '#fbbf24'); gg.addColorStop(1, '#b45309');
      ctx.shadowColor = '#fde047'; ctx.shadowBlur = 25 * glow;
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(0, gr * 1.4, gr, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = '#92400e'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, gr * 1.4, gr * 0.55, 0, TAU); ctx.stroke();
      ctx.restore();
      // sound rings after each bong
      for (let j = 0; j < turn.landed; j++) {
        const age = v.landAge(j);
        if (age > 1.2) continue;
        for (let q = 0; q < 2; q++) {
          const a = age - q * 0.2;
          if (a < 0) continue;
          ctx.strokeStyle = `rgba(253,230,138,${0.7 * (1 - a / 1.2)})`; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(gx, gc, gr * (1.1 + a * 2.2), -1, 1); ctx.stroke();
        }
      }
    },
    knight(v) {
      const { W, gy } = v, { i, k } = v.turn.play;
      if (i < 0) return { x: this.kx * W, y: gy, pose: still(v) };
      if (v.turn.phase !== 'watch') return { x: this.kx * W, y: gy, pose: {} };
      const p = bump(seg(k, 0.1, 0.65));
      return { x: this.kx * W, y: gy, pose: { arm: 'punch', armK: p, lean: p * 0.15 } };
    },
    end(v) { return { x: this.kx * v.W, y: v.gy }; },
    arch(v) { return { x: 0.86 * v.W, y: v.gy }; },
  },

  stable: {
    x0: 0.16, x1: 0.78,
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      nightSky(ctx, v);
      // the courtyard: dirt, a fence, a hay bale, the gate out
      ctx.fillStyle = '#78350f'; ctx.fillRect(0, gy, W, H - gy);
      ctx.fillStyle = '#92400e'; ctx.fillRect(0, gy, W, H * 0.015);
      ctx.fillStyle = '#57534e'; ctx.fillRect(0.8 * W, gy - H * 0.45, W, H * 0.45);
      arch(ctx, 0.9 * W, gy, kh * 0.75, kh * 1.3, t);
      ctx.strokeStyle = '#a16207'; ctx.lineWidth = kh * 0.04;
      for (const y of [0.35, 0.65]) { ctx.beginPath(); ctx.moveTo(0, gy - kh * y); ctx.lineTo(0.8 * W, gy - kh * y); ctx.stroke(); }
      for (let x = 0.02; x < 0.8; x += 0.08) ctx.fillRect(x * W, gy - kh * 0.8, kh * 0.05, kh * 0.8);
      ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.roundRect(0.05 * W, gy - kh * 0.35, kh * 0.6, kh * 0.35, kh * 0.05); ctx.fill();
      ctx.strokeStyle = '#ca8a04'; ctx.lineWidth = kh * 0.02;
      for (const y of [0.12, 0.24]) { ctx.beginPath(); ctx.moveTo(0.05 * W + kh * 0.04, gy - kh * y); ctx.lineTo(0.05 * W + kh * 0.56, gy - kh * y); ctx.stroke(); }
      // a horseshoe print for each step, lit as they're earned and stamped as the knight rides
      for (let j = 0; j < 4; j++) {
        const x = lerp(this.x0, this.x1, (j + 1) / 4) * W, done = turn.landed > j || ['outro', 'arrive', 'done'].includes(turn.phase);
        const lit = SHOW(v) === 'input' ? turn.stars > j : done;
        ctx.strokeStyle = lit ? '#fde047' : 'rgba(255,255,255,0.2)'; ctx.lineWidth = kh * 0.025; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(x, gy + H * 0.035, kh * 0.055, Math.PI * 1.15, Math.PI * 1.85, true); ctx.stroke();
      }
    },
    // The hobby horse: a stick from behind the knight up to a horse's head in front.
    front(ctx, v, kpos) {
      if (!kpos || (kpos.pose?.alpha ?? 1) <= 0) return;
      const { kh } = v, sc = kpos.pose?.scale ?? 1, x = kpos.x, y = kpos.y - (kpos.pose?.lift || 0);
      const hx = x + kh * 0.3 * sc, hy = y - kh * 0.62 * sc;
      ctx.save(); ctx.globalAlpha *= kpos.pose?.alpha ?? 1;
      ctx.strokeStyle = '#a16207'; ctx.lineWidth = kh * 0.04; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - kh * 0.25 * sc, y); ctx.lineTo(hx - kh * 0.05, hy + kh * 0.08); ctx.stroke();
      ctx.fillStyle = '#e7e5e4'; ctx.beginPath(); ctx.ellipse(hx + kh * 0.06, hy, kh * 0.13 * sc, kh * 0.07 * sc, -0.4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7c2d12'; ctx.beginPath(); ctx.moveTo(hx - kh * 0.04, hy - kh * 0.05); ctx.lineTo(hx - kh * 0.02, hy - kh * 0.17); ctx.lineTo(hx + kh * 0.04, hy - kh * 0.06); ctx.fill();
      ctx.fillRect(hx - kh * 0.1, hy - kh * 0.04, kh * 0.06, kh * 0.14);
      ctx.fillStyle = '#1c1917'; ctx.beginPath(); ctx.arc(hx + kh * 0.08, hy - kh * 0.02, kh * 0.015, 0, TAU); ctx.fill();
      ctx.restore();
    },
    knight(v) {
      const { W, gy, kh } = v, { i, k } = v.turn.play;
      if (i < 0) return { x: this.x0 * W, y: gy, pose: still(v, { arm: 'pull', armK: 1 }) };
      if (v.turn.phase !== 'watch') return { x: this.x1 * W, y: gy, pose: { arm: 'pull', armK: 1 } };
      const g = (i + ease(seg(k, 0, 0.9))) / 4;
      return { x: lerp(this.x0, this.x1, g) * W, y: gy - bump(seg(k, 0, 0.9)) * kh * 0.1, pose: { arm: 'pull', armK: 1, walk: v.t * 14, air: bump(seg(k, 0, 0.9)) * 0.5 } };
    },
    end(v) { return { x: this.x1 * v.W, y: v.gy }; },
    arch(v) { return { x: 0.9 * v.W, y: v.gy }; },
  },

  ledge: {
    x0: 0.16, x1: 0.78,
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v;
      // far below: night fields and drifting clouds; up here: the castle's outer wall
      nightSky(ctx, v, { castle: false });
      ctx.fillStyle = '#1e1b4b'; ctx.fillRect(0, gy, W, H - gy);
      ctx.fillStyle = 'rgba(203,213,225,0.3)';
      for (let q = 0; q < 5; q++) { const x = ((q * 0.23 + t * 0.012) % 1.2 - 0.1) * W; ctx.beginPath(); ctx.ellipse(x, gy + H * (0.08 + (q % 2) * 0.06), H * 0.1, H * 0.025, 0, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#57534e'; ctx.fillRect(0, 0, W, gy - kh * 0.02);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2;
      for (let r = 0, y = gy; y > 0; r++, y -= H * 0.07) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); for (let x = (r % 2) * H * 0.08; x < W; x += H * 0.16) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - H * 0.07); ctx.stroke(); } }
      // little windows
      for (const wx of [0.3, 0.55]) { ctx.fillStyle = '#fde68a55'; ctx.beginPath(); ctx.arc(wx * W, gy - kh * 1.4, kh * 0.12, Math.PI, 0); ctx.fillRect(wx * W - kh * 0.12, gy - kh * 1.4, kh * 0.24, kh * 0.3); ctx.fill(); }
      arch(ctx, 0.9 * W, gy, kh * 0.75, kh * 1.3, t);
      // the narrow ledge: one stone per step lights up
      for (let j = 0; j < 5; j++) {
        const x0 = j * W * 0.18, x1 = x0 + W * 0.18;
        const n = j - 1, done = n >= 0 && (turn.landed > n || ['outro', 'arrive', 'done'].includes(turn.phase));
        const lit = n >= 0 && n < 4 && (SHOW(v) === 'input' ? turn.stars > n : done);
        ctx.fillStyle = lit ? '#fde68a' : '#a8a29e'; ctx.fillRect(x0, gy, x1 - x0 - 2, H * 0.03);
        ctx.fillStyle = '#78716c'; ctx.fillRect(x0, gy + H * 0.03, x1 - x0 - 2, H * 0.012);
      }
    },
    knight(v) {
      const { W, gy, kh } = v, { i, k } = v.turn.play;
      if (i < 0) return { x: this.x0 * W, y: gy, pose: still(v, { arm: v.turn.phase === 'watch' ? 'balance' : 'rest', armK: v.t }) };
      if (v.turn.phase !== 'watch') return { x: this.x1 * W, y: gy, pose: { arm: 'balance', armK: v.t } };
      const a = seg(k, 0, 0.8), g = (i + ease(a)) / 4;
      return { x: lerp(this.x0, this.x1, g) * W, y: gy - bump(a) * kh * 0.03, pose: { arm: 'balance', armK: v.t, step: bump(a), stepSide: i % 2 ? -1 : 1 } };
    },
    end(v) { return { x: this.x1 * v.W, y: v.gy }; },
    arch(v) { return { x: 0.9 * v.W, y: v.gy }; },
  },

  // The star net: a deep gap between two cliffs. Each star jump shoots a glowing strand across
  // with a star knot in the middle; three strands make a net the knight bounces over.
  net: {
    x0: 0.18, gap: [0.3, 0.68], x1: 0.8,
    // how far strand j has shot across, 0..1
    strand(v, j) {
      const { turn } = v, { i, k } = turn.play;
      if (turn.landed > j || ['outro', 'arrive', 'done'].includes(turn.phase)) return 1;
      return i === j ? ease(seg(k, 0.45, 0.8)) : 0;
    },
    // how far the net sags under the knight as he crosses (0..1 across, and the dip)
    cross(v) {
      const { turn } = v;
      if (turn.phase === 'outro') return seg(turn.t / turn.s.outro, 0.05, 0.95);
      return ['arrive', 'done'].includes(turn.phase) ? 1 : 0;
    },
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v, [g0, g1] = this.gap;
      nightSky(ctx, v);
      // the gap: misty, far down
      const mg = ctx.createLinearGradient(0, gy, 0, H);
      mg.addColorStop(0, '#312e81'); mg.addColorStop(1, '#0f0a2e');
      ctx.fillStyle = mg; ctx.fillRect(g0 * W, gy, (g1 - g0) * W, H - gy);
      ctx.fillStyle = 'rgba(196,181,253,0.18)';
      for (let q = 0; q < 4; q++) { const x = (g0 + ((q * 0.29 + t * 0.02) % 1) * (g1 - g0)) * W; ctx.beginPath(); ctx.ellipse(x, gy + H * (0.1 + (q % 2) * 0.05), H * 0.08, H * 0.02, 0, 0, TAU); ctx.fill(); }
      // the cliffs
      for (const [a, b] of [[0, g0], [g1, 1]]) {
        ctx.fillStyle = '#57534e'; ctx.fillRect(a * W, gy, (b - a) * W, H - gy);
        ctx.fillStyle = '#4d7c0f'; ctx.fillRect(a * W, gy, (b - a) * W, H * 0.02);
      }
      arch(ctx, 0.9 * W, gy, kh * 0.75, kh * 1.35, t);
      // the strands: pale hooks waiting while it's the child's turn, glowing once shot across
      const cross = this.cross(v), kx = lerp(this.x0, this.x1, ease(cross));
      for (let j = 0; j < 3; j++) {
        const f = this.strand(v, j), y0 = gy + H * (0.004 + j * 0.012);
        const hint = SHOW(v) === 'input' && turn.stars <= j ? 0.35 + 0.25 * Math.sin(t * 4 + j) : 0;
        ctx.fillStyle = '#a8a29e';
        for (const x of [g0, g1]) { ctx.beginPath(); ctx.arc(x * W, y0, H * 0.012, 0, TAU); ctx.fill(); }
        if (hint) { ctx.strokeStyle = `rgba(244,114,182,${hint})`; ctx.setLineDash([6, 8]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(g0 * W, y0); ctx.lineTo(g1 * W, y0); ctx.stroke(); ctx.setLineDash([]); }
        if (f <= 0) continue;
        const dip = cross > 0 && cross < 1 && kx > g0 && kx < g1 ? Math.sin(Math.PI * (kx - g0) / (g1 - g0)) * H * 0.04 : 0;
        const end = lerp(g0, g1, f) * W, mid = (g0 * W + end) / 2;
        ctx.strokeStyle = '#f9a8d4'; ctx.lineWidth = H * 0.008; ctx.shadowColor = '#f472b6'; ctx.shadowBlur = H * 0.02;
        ctx.beginPath(); ctx.moveTo(g0 * W, y0); ctx.quadraticCurveTo(mid, y0 + H * 0.025 * f + dip, end, y0); ctx.stroke();
        ctx.shadowBlur = 0;
        if (f >= 1) star(ctx, (g0 + g1) / 2 * W, y0 + H * 0.012 + dip / 2, H * 0.018, '#fde047', '#f59e0b', 2);
      }
    },
    knight(v) {
      const { W, gy, kh, turn } = v, { i, k } = turn.play;
      if (['outro', 'arrive', 'done'].includes(turn.phase)) {
        const c = this.cross(v), x = lerp(this.x0, this.x1, ease(c));
        const [g0, g1] = this.gap, dip = x > g0 && x < g1 ? Math.sin(Math.PI * (x - g0) / (g1 - g0)) * v.H * 0.04 : 0;
        return { x: x * W, y: gy + dip, pose: { walk: c > 0 && c < 1 ? v.t * 11 : null, arm: 'balance', armK: v.t } };
      }
      if (i < 0 || k >= 1) return { x: this.x0 * W, y: gy, pose: still(v) };
      const a = seg(k, 0.1, 0.85), open = bump(a);
      return { x: this.x0 * W, y: gy - open * kh * 0.22, pose: { arm: 'star', armK: open, spread: open, air: open * 0.4, front: bump(seg(k, 0, 0.95)) } };
    },
    end(v) { return { x: this.x1 * v.W, y: v.gy }; },
    arch(v) { return { x: 0.9 * v.W, y: v.gy }; },
  },

  // The glowing pebble cave: a dark path. Each toe touch scoops up a glowing pebble that lights
  // the next stretch of path, and the knight walks along it.
  pebbles: {
    P: [0.14, 0.34, 0.54, 0.74],
    // how bright pebble j glows, 0..1
    glow(v, j) {
      const { turn } = v;
      if (turn.landed > j) return clamp(v.landAge(j) / 0.4);
      return ['outro', 'arrive', 'done'].includes(turn.phase) ? 1 : 0;
    },
    draw(ctx, v) {
      const { W, H, gy, t, kh, turn } = v, P = this.P;
      // the cave: dark rock, stalactites, a few glowing mushrooms
      ctx.fillStyle = '#1c1917'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#292524';
      for (let q = 0; q < 14; q++) { const x = (q / 13) * W, w = H * (0.04 + (q % 3) * 0.015); ctx.beginPath(); ctx.moveTo(x - w, 0); ctx.lineTo(x, H * (0.12 + (q % 4) * 0.04)); ctx.lineTo(x + w, 0); ctx.fill(); }
      ctx.fillStyle = '#292524'; ctx.fillRect(0, gy - kh * 2.6, W, kh * 0.08);
      for (const [mx, c] of [[0.06, '#a78bfa'], [0.46, '#22d3ee'], [0.97, '#f472b6']]) {
        ctx.fillStyle = '#e7e5e4'; ctx.fillRect(mx * W - 2, gy - kh * 0.12, 4, kh * 0.12);
        ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(mx * W, gy - kh * 0.12, kh * 0.07, kh * 0.04, 0, Math.PI, 0); ctx.fill();
      }
      arch(ctx, 0.9 * W, gy, kh * 0.75, kh * 1.35, t);
      // the path: dark until a pebble lights the stretch ahead of it
      ctx.fillStyle = '#44403c'; ctx.fillRect(0, gy, W, H - gy);
      for (let j = 0; j < 3; j++) {
        const g = this.glow(v, j), x0 = P[j] * W, x1 = P[j + 1] * W;
        if (g > 0) {
          const lg = ctx.createRadialGradient(x1, gy, 2, x1, gy, (x1 - x0) * 1.1);
          lg.addColorStop(0, `rgba(134,239,172,${0.55 * g})`); lg.addColorStop(1, 'rgba(134,239,172,0)');
          const r = (x1 - x0) * 1.1;
          ctx.fillStyle = lg; ctx.fillRect(x1 - r, gy - r, r * 2, Math.min(r * 2, H - gy + r));
        }
        // the pebble, waiting in the dark (it twinkles while it's the child's turn)
        const hint = SHOW(v) === 'input' && turn.stars <= j ? 0.3 + 0.2 * Math.sin(t * 4 + j) : 0;
        ctx.fillStyle = g > 0 ? '#bbf7d0' : `rgba(187,247,208,${0.15 + hint})`;
        ctx.beginPath(); ctx.ellipse(x1, gy + H * 0.012, H * 0.022, H * 0.014, 0, 0, TAU); ctx.fill();
      }
    },
    knight(v) {
      const { W, gy, turn } = v, { i, k } = turn.play, P = this.P;
      if (i < 0) return { x: P[0] * W, y: gy, pose: still(v) };
      if (i >= 3) return { x: P[3] * W, y: gy, pose: {} };
      if (k < 0.5) {
        const b = bump(seg(k, 0, 0.5));
        return { x: P[i] * W, y: gy, pose: { arm: 'toes', armK: b, bend: b } };
      }
      const w = seg(k, 0.5, 1);
      return { x: lerp(P[i], P[i + 1], ease(w)) * W, y: gy, pose: { walk: w < 1 ? v.t * 11 : null } };
    },
    end(v) { return { x: this.P[3] * v.W, y: v.gy }; },
    arch(v) { return { x: 0.9 * v.W, y: v.gy }; },
  },
};

// The knight's one example of a harder move before the child's turn (k 0..1): his place and pose
// with the move added. He turns to face the child, does it once, and turns back.
export function showMove(kpos, move, k, v) {
  const { kh } = v, m = seg(k, 0.16, 0.86), front = ease(seg(k, 0, 0.14)) * (1 - ease(seg(k, 0.88, 1)));
  const pose = { ...kpos.pose };
  let { x, y } = kpos;
  if (move === 'star') {
    const open = bump(m); y -= open * kh * 0.22;
    Object.assign(pose, { arm: 'star', armK: open, spread: open, air: open * 0.4, front });
  } else if (move === 'toes') {
    const b = ease(clamp(bump(m) * 1.4)); // from the side, like the demo picture
    Object.assign(pose, { arm: 'toes', armK: b, bend: b });
  } else if (move === 'flap') {
    // up, down, up, down: two flaps
    Object.assign(pose, { arm: 'flap', armK: (1 - Math.cos(m * TAU * 2)) / 2, front });
  } else if (move === 'circle') {
    Object.assign(pose, m > 0 && m < 1 ? { arm: 'circle', armK: ease(m) } : {}, { front });
  } else if (move === 'step') {
    // out to the side and back
    const out = ease(seg(m, 0, 0.4)) * (1 - ease(seg(m, 0.6, 1))), stepping = m > 0 && m < 0.4 ? bump(m / 0.4) : m > 0.6 && m < 1 ? bump((m - 0.6) / 0.4) : 0;
    x += out * kh * 0.42;
    Object.assign(pose, { arm: 'rest', step: stepping, stepSide: m < 0.5 ? 1 : -1, front });
  }
  return { x, y, pose };
}

// The shared "arrive" phase in a castle room: plant a pennant, walk through the arch.
// k = 0..1 through the arrive phase.
export function arriveKnight(roomArt, v, k, colour) {
  const e = roomArt.end(v), a = roomArt.arch(v);
  if (k < 0.3) return { x: e.x, y: e.y, pose: { arm: 'plant', holdPennant: k < 0.22 ? colour : null, flap: v.t * 4, crouch: bump(seg(k, 0.05, 0.25)) * 0.3 } };
  if (k < 0.5) {
    // a happy hop with both arms up
    const h = seg(k, 0.3, 0.46);
    return { x: e.x, y: e.y - bump(h) * v.kh * 0.32, pose: { arm: 'cheer', armK: 1, air: bump(h), crouch: h >= 1 ? bump(seg(k, 0.46, 0.5)) * 0.25 : 0 } };
  }
  const w = seg(k, 0.5, 0.86);
  return {
    x: lerp(e.x, a.x, ease(w)), y: lerp(e.y, a.y, ease(w)),
    pose: { walk: w > 0 && w < 1 ? v.t * 11 : null, scale: 1 - seg(k, 0.78, 0.9) * 0.4, alpha: 1 - seg(k, 0.8, 0.9), arm: k < 0.56 ? 'wave' : 'rest', armK: v.t },
  };
}

// ---------- rooftop ----------
export const ROOF = {
  home: 0.24, sunX: 0.56, sunY: 0.4, dragonX: 0.86,
  switches: [0.35, 0.46],
  back(ctx, v, { day = 0 } = {}) {
    const { W, H, gy, t } = v;
    nightSky(ctx, v, { castle: false });
    if (day > 0) {
      ctx.save(); ctx.globalAlpha = day;
      const g = ctx.createLinearGradient(0, 0, 0, gy);
      g.addColorStop(0, '#7dd3fc'); g.addColorStop(1, '#fde68a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    // distant hills
    ctx.fillStyle = day > 0.5 ? '#4ade80' : '#312e81';
    ctx.beginPath(); ctx.moveTo(0, gy);
    for (let x = 0; x <= W; x += W / 10) ctx.quadraticCurveTo(x + W / 20, gy - H * 0.08, x + W / 10, gy);
    ctx.fill();
    // the roof with battlements
    ctx.fillStyle = '#57534e'; ctx.fillRect(0, gy, W, H - gy);
    ctx.fillStyle = '#78716c'; ctx.fillRect(0, gy, W, H * 0.02);
    ctx.fillStyle = '#44403c';
    for (let x = 0; x < W; x += H * 0.1) ctx.fillRect(x, gy + H * 0.05, H * 0.05, H * 0.04);
    // the dragon's perch
    const dx = this.dragonX * W;
    ctx.fillStyle = '#44403c'; ctx.fillRect(dx - H * 0.09, gy - H * 0.13, H * 0.18, H * 0.13);
    ctx.fillStyle = '#57534e'; for (let q = 0; q < 3; q++) ctx.fillRect(dx - H * 0.09 + q * H * 0.07, gy - H * 0.16, H * 0.04, H * 0.03);
    void t;
  },
  spoolX: 0.37,
  // How far the knight's playback has got, 0..1, easing each step over [a, b] of it.
  progress(turn, a, b) {
    if (['outro', 'arrive', 'done'].includes(turn.phase)) return 1;
    const { i, k } = turn.play;
    if (turn.phase !== 'watch' || i < 0) return 0;
    return (i + ease(seg(k, a, b))) / turn.target;
  },
  // The knight's pull on the rope in the current step, 0..1..0.
  pullK(turn) {
    const { i, k } = turn.play;
    if (turn.phase !== 'watch' || i < 0) return 0;
    return ease(seg(k, 0.1, 0.6)) * (1 - ease(seg(k, 0.72, 1)));
  },
  // Rings for sun(): ringsBroken already gone; the active one can crack or shatter.
  rings(route, turn, v) {
    const out = [];
    for (let r = 0; r < 3; r++) {
      if (r < route.ringsBroken) { out.push({ gone: true }); continue; }
      const active = turn && turn.s.kind === 'shield' && r === route.ringsBroken;
      const ring = { gone: false, crack: 0, shatter: 0, icon: active && (turn.phase !== 'arrive') ? turn.id : null };
      if (active) {
        const id = turn.id, ph = turn.phase;
        if (id === 'stars' || id === 'sparks') ring.crack = turn.landed / turn.target;
        if (id === 'spool') ring.unwind = this.progress(turn, 0.1, 0.9);
        if (id === 'tug') ring.tug = this.progress(turn, 0.1, 0.6) * (ph === 'watch' ? 0.75 : 1);
        if (ph === 'arrive' && id !== 'spool') ring.shatter = clamp(turn.t / 1.2);
        if (ph === 'done') ring.gone = true;
      }
      out.push(ring);
    }
    void v;
    return out;
  },
};

// ---------- the sticker book ----------
// An open book, flat over the scene: a place for every castle room, 11 to a page. Rooms not
// visited yet show a faint picture of what's there; a sticker is that picture in full colour, on
// the room's own colour.
// o: { ids: every room, have: rooms with a sticker (old ones), fresh: [{ id, k }] new ones and how
//      far each has popped in (0..1), full: 0..1 the gold cover, k: 0..1 the book opening }
// Returns the centre of each place, by room id.
export function stickerBook(ctx, W, H, o) {
  const { ids, have, fresh = [], full = 0, k = 1 } = o;
  const bw = Math.min(W * 0.86, H * 1.5), bh = Math.min(H * 0.8, bw * 0.56), cx = W / 2, cy = H * 0.53;
  const at = {}, newK = Object.fromEntries(fresh.map((f) => [f.id, f.k]));
  const half = Math.ceil(ids.length / 2), cols = 3, rows = Math.ceil(half / cols);
  ctx.save();
  ctx.translate(cx, cy); ctx.scale(lerp(0.6, 1, ease(k)), lerp(0.6, 1, ease(k))); ctx.globalAlpha = clamp(k * 2);
  // cover, pages, spine
  ctx.shadowColor = full ? `rgba(253,224,71,${full})` : 'rgba(0,0,0,0.5)'; ctx.shadowBlur = H * 0.05;
  ctx.fillStyle = full > 0.5 ? '#f59e0b' : '#6d28d9';
  ctx.beginPath(); ctx.roundRect(-bw / 2 - H * 0.02, -bh / 2 - H * 0.02, bw + H * 0.04, bh + H * 0.04, H * 0.035); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fef3c7';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.roundRect(s < 0 ? -bw / 2 : 0, -bh / 2, bw / 2, bh, H * 0.02); ctx.fill(); }
  const g = ctx.createLinearGradient(-bw * 0.05, 0, bw * 0.05, 0);
  g.addColorStop(0, 'rgba(120,80,20,0)'); g.addColorStop(0.5, 'rgba(120,80,20,0.35)'); g.addColorStop(1, 'rgba(120,80,20,0)');
  ctx.fillStyle = g; ctx.fillRect(-bw * 0.05, -bh / 2, bw * 0.1, bh);
  const pw = bw / 2 - H * 0.05, cw = pw / cols, ch = (bh - H * 0.03) / rows, rad = Math.min(cw * 0.42, ch * 0.43);
  const place = (i) => {
    const page = i < half ? 0 : 1, j = page ? i - half : i, n = page ? ids.length - half : half;
    const r = Math.floor(j / cols), inRow = Math.min(cols, n - r * cols), c = j % cols;
    return { x: (page ? 0.25 : -0.25) * bw + (c - (inRow - 1) / 2) * cw, y: -bh / 2 + H * 0.015 + (r + 0.5) * ch };
  };
  ids.forEach((id, i) => {
    const p = place(i);
    at[id] = { x: cx + p.x, y: cy + p.y };
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(146,107,45,0.14)'; ctx.strokeStyle = 'rgba(146,107,45,0.45)';
    ctx.lineWidth = Math.max(1.5, H * 0.003); ctx.setLineDash([H * 0.01, H * 0.008]);
    ctx.beginPath(); ctx.arc(0, 0, rad, 0, TAU); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha *= 0.25; icon(ctx, id, 0, 0, rad * 0.62);
    ctx.restore();
  });
  // stickers go on top of every place, the newest last
  const stuck = [...ids.filter((id) => have.includes(id) && newK[id] === undefined).map((id) => [id, 1, false]),
    ...fresh.filter((f) => f.k > 0).map((f) => [f.id, f.k, true])];
  for (const [id, sk, isNew] of stuck) {
    const i = ids.indexOf(id), p = place(i), s = lerp(2.2, 1, ease(sk));
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s); ctx.globalAlpha *= clamp(sk * 3);
    ctx.rotate(((i * 7) % 5 - 2) * 0.05);
    ctx.shadowColor = isNew ? '#facc15' : 'rgba(80,50,10,0.45)'; ctx.shadowBlur = isNew ? rad * 0.55 : rad * 0.12;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, rad * 1.02, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    ctx.fillStyle = COLOUR[id]; ctx.beginPath(); ctx.arc(0, 0, rad * 0.9, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(15,12,50,0.72)'; ctx.beginPath(); ctx.arc(0, 0, rad * 0.76, 0, TAU); ctx.fill();
    icon(ctx, id, 0, 0, rad * 0.62);
    // a shine, like a real sticker
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = rad * 0.07; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, rad * 0.83, -2.6, -1.9); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  return at;
}
