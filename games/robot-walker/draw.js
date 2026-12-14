// Robot Walker art, all drawn in code. Picture space is 650 px tall; width follows the screen.

export const ORANGE = '#ff8a1f', BLUE = '#2f8cff';
// Which colour each of the robot's (and player's) limbs wears. Index 0 = screen left.
export const ARM_COLOR = [BLUE, ORANGE];
export const KNEE_COLOR = [ORANGE, BLUE];

export const GROUND = 520; // feet line
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const oval = (c, x, y, rx, ry, color) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2); c.fill(); };
const box = (c, x, y, w, h, r, color) => { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
export function label(c, s, x, y, size, color = '#fff', align = 'center', stroke = 'rgba(20,40,70,.85)') {
  c.font = `900 ${size}px ui-rounded, system-ui, sans-serif`; c.textAlign = align; c.textBaseline = 'middle';
  c.lineJoin = 'round'; c.lineWidth = size * 0.22; c.strokeStyle = stroke; c.strokeText(s, x, y);
  c.fillStyle = color; c.fillText(s, x, y);
}
const hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

// ---------- scenery ----------
export function sky(c, VW, cam, now) {
  const g = c.createLinearGradient(0, 0, 0, GROUND);
  g.addColorStop(0, '#7fd0ff'); g.addColorStop(1, '#d9f3ff');
  c.fillStyle = g; c.fillRect(0, 0, VW, 650);
  oval(c, VW - 120, 90, 52, 52, '#ffe066'); oval(c, VW - 120, 90, 70, 70, 'rgba(255,224,102,.25)');
  // Clouds drift slowly and scroll a little.
  for (let i = 0; i < 6; i++) {
    const span = VW + 400;
    const x = ((i * 397 - cam * 0.12 - now * 8) % span + span) % span - 200, y = 60 + hash(i) * 120;
    c.fillStyle = 'rgba(255,255,255,.92)';
    for (const [dx, dy, r] of [[0, 0, 34], [36, -14, 30], [70, 0, 28], [34, 8, 34]]) { c.beginPath(); c.arc(x + dx, y + dy, r, 0, Math.PI * 2); c.fill(); }
  }
  // Rolling hills far away.
  for (const [par, y0, col, amp] of [[0.25, 360, '#9fdc8a', 40], [0.45, 395, '#7fcb6c', 30]]) {
    c.fillStyle = col; c.beginPath(); c.moveTo(0, GROUND);
    for (let x = 0; x <= VW + 20; x += 20) { const wx = x + cam * par; c.lineTo(x, y0 - Math.sin(wx * 0.006) * amp - Math.sin(wx * 0.017) * amp * 0.35); }
    c.lineTo(VW, GROUND); c.fill();
  }
}

export function sidewalk(c, VW, cam) {
  c.fillStyle = '#8fd17a'; c.fillRect(0, 430, VW, 50); // front lawns
  c.fillStyle = '#d9d2c4'; c.fillRect(0, 470, VW, 92);
  c.strokeStyle = '#c4bcac'; c.lineWidth = 3;
  const off = ((cam % 90) + 90) % 90;
  for (let x = -off; x < VW + 90; x += 90) { c.beginPath(); c.moveTo(x, 470); c.lineTo(x - 30, 562); c.stroke(); }
  c.fillStyle = '#b9b1a1'; c.fillRect(0, 556, VW, 12); // curb
  c.fillStyle = '#5b6170'; c.fillRect(0, 568, VW, 82); // road
  c.fillStyle = '#f5f0d8';
  const off2 = ((cam % 160) + 160) % 160;
  for (let x = -off2; x < VW + 160; x += 160) c.fillRect(x, 606, 80, 8);
}

const HOUSE_COLORS = [['#ff9aa2', '#c0505a'], ['#ffd36b', '#d08a2a'], ['#9ee6c8', '#3f9e7a'], ['#b9a6ff', '#6f5bc9'], ['#8fd3ff', '#3f87c4']];
export function house(c, x, i, h, now) {
  const [wall, roof] = HOUSE_COLORS[i % HOUSE_COLORS.length];
  const w = 230, top = 250, base = 452;
  oval(c, x, base + 4, w * 0.55, 10, 'rgba(0,0,0,.12)');
  box(c, x - w / 2, top, w, base - top, 10, wall);
  c.fillStyle = roof; c.beginPath(); c.moveTo(x - w / 2 - 22, top + 6); c.lineTo(x, top - 90); c.lineTo(x + w / 2 + 22, top + 6); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.moveTo(x - 40, top - 60); c.lineTo(x, top - 90); c.lineTo(x + 10, top - 80); c.lineTo(x - 30, top - 50); c.fill();
  // Windows.
  for (const wx of [-72, 72]) {
    box(c, x + wx - 28, top + 30, 56, 50, 6, '#fffbe6');
    box(c, x + wx - 24, top + 34, 48, 42, 4, h.done ? '#ffe9a8' : '#bfe6ff');
    c.fillStyle = roof; c.fillRect(x + wx - 2, top + 34, 4, 42); c.fillRect(x + wx - 24, top + 53, 48, 4);
  }
  // Door: swings open when the package arrives; a little friend waves from it.
  const dx = x - 32, dy = base - 112, open = clamp(h.open, 0, 1);
  box(c, dx - 6, dy - 6, 76, 118, 8, '#fffbe6');
  box(c, dx, dy, 64, 112, 6, '#3a2a40');
  if (open > 0.05) friend(c, x, dy + 70, i, open, now, h);
  c.save(); c.translate(dx, dy); c.scale(1 - open * 0.8, 1);
  box(c, 0, 0, 64, 112, 6, roof); oval(c, 50, 60, 5, 5, '#ffe066');
  c.restore();
  // Mailbox with a number of dots, and the porch step.
  box(c, x - 60, base - 6, 120, 12, 4, '#e7dfcf');
  if (h.done) { // the package, left on the step
    box(c, x + 40, base - 34, 36, 30, 4, '#c98b4f'); c.fillStyle = '#e8b878'; c.fillRect(x + 55, base - 34, 6, 30);
  }
}

const FRIEND_COLORS = ['#7ed957', '#ff7eb6', '#ffb347', '#5ec8ff', '#c38bff'];
function friend(c, x, y, i, open, now, h) {
  const col = FRIEND_COLORS[i % FRIEND_COLORS.length], hop = Math.abs(Math.sin(now * 6)) * 6 * open;
  c.save(); c.translate(x, y - hop);
  oval(c, 0, 0, 26, 28, col);
  oval(c, -9, -6, 7, 8, '#fff'); oval(c, 9, -6, 7, 8, '#fff');
  oval(c, -8, -5, 3.5, 4, '#222'); oval(c, 10, -5, 3.5, 4, '#222');
  c.strokeStyle = '#222'; c.lineWidth = 3; c.beginPath(); c.arc(0, 6, 9, 0.2, Math.PI - 0.2); c.stroke();
  // Waving arm.
  const wave = Math.sin(now * 10) * 0.5;
  c.save(); c.translate(22, -2); c.rotate(-1.2 + wave); box(c, -5, -26, 10, 26, 5, col); c.restore();
  c.restore();
}

export function tree(c, x, seed) {
  const s = 0.85 + hash(seed) * 0.3;
  box(c, x - 10 * s, 360, 20 * s, 95, 6, '#8a5a34');
  for (const [dx, dy, r, col] of [[0, -10, 62, '#4fae4a'], [-40, 20, 46, '#5cbf55'], [40, 18, 48, '#46a043'], [0, 30, 50, '#63c95b']])
    oval(c, x + dx * s, 330 + dy * s, r * s, r * s * 0.9, col);
}

export function station(c, x, now, lit) {
  const base = 452;
  oval(c, x, base + 4, 140, 12, 'rgba(0,0,0,.12)');
  box(c, x - 120, 250, 240, base - 250, 18, '#5b6b7d');
  box(c, x - 104, 266, 208, base - 282, 12, '#2a3442');
  // A big lightning bolt that fills with light as you arrive.
  c.save(); c.translate(x, 352);
  c.fillStyle = lit ? `hsl(${50 + Math.sin(now * 6) * 8} 100% 60%)` : '#4a5668';
  c.beginPath(); c.moveTo(14, -70); c.lineTo(-34, 8); c.lineTo(-4, 8); c.lineTo(-18, 72); c.lineTo(34, -12); c.lineTo(4, -12); c.closePath(); c.fill();
  c.restore();
  // Blinking lights on top.
  for (let i = 0; i < 5; i++) oval(c, x - 80 + i * 40, 240, 9, 9, (Math.floor(now * 3) + i) % 2 ? '#7dffb0' : '#ff7eb6');
}

// ---------- obstacles ----------
export function puddle(c, x, ob, now) {
  const fade = ob.done ? clamp(1 - ob.t * 0.3, 0.35, 1) : 1;
  c.save(); c.globalAlpha = fade;
  oval(c, x, 520, 70, 16, '#5aa9e6'); oval(c, x - 10, 517, 50, 10, '#7cc4f5');
  c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 2;
  const r = (now * 30) % 40;
  c.beginPath(); c.ellipse(x + 10, 520, 10 + r, 3 + r * 0.25, 0, 0, Math.PI * 2); c.stroke();
  c.restore();
}

export function crate(c, x, ob) {
  // Once cleared, the box is just behind the robot (it stepped over), so it stays put.
  box(c, x - 34, 452, 68, 68, 6, '#c98b4f');
  c.strokeStyle = '#8f5d2f'; c.lineWidth = 5; c.strokeRect(x - 30, 456, 60, 60);
  c.beginPath(); c.moveTo(x - 30, 456); c.lineTo(x + 30, 516); c.moveTo(x + 30, 456); c.lineTo(x - 30, 516); c.stroke();
}

export function branch(c, x, ob, now) {
  // A tall tree just ahead with a branch reaching across at head height; pushed up once cleared.
  const swing = ob.done ? clamp(ob.t * 2, 0, 1) : Math.sin(now * 2) * 0.03;
  const tx = x + 80;
  box(c, tx - 13, 160, 26, 295, 8, '#8a5a34');
  for (const [dx, dy, r, col] of [[0, -10, 70, '#4fae4a'], [-40, 30, 50, '#5cbf55'], [44, 24, 52, '#46a043']]) oval(c, tx + dx, 140 + dy, r, r * 0.85, col);
  c.save(); c.translate(tx, 205); c.rotate(-0.05 - swing * 0.9);
  c.strokeStyle = '#7a4a24'; c.lineWidth = 14; c.lineCap = 'round';
  c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-70, -6, -170, 14); c.stroke();
  c.lineWidth = 8; c.beginPath(); c.moveTo(-100, 2); c.lineTo(-122, -24); c.stroke();
  for (const [lx, ly] of [[-170, 14], [-140, 22], [-122, -24], [-70, 8]]) oval(c, lx, ly, 22, 14, '#4fae4a');
  c.restore();
}

// ---------- the robot ----------
// pose: {arm:[0..1,0..1], knee:[0..1,0..1], bob, tilt, mood, glowArm:[a,a], glowKnee:[a,a], carry, light, beat}
export function bolt(c, x, y, pose, now) {
  const P = pose;
  c.save(); c.translate(x, y);
  oval(c, 0, 0, 92, 14, 'rgba(0,0,0,.18)');
  c.translate(0, -P.bob); c.rotate(P.tilt || 0);
  const hipY = -112, legLen = 52;
  // Legs (screen left = index 0).
  for (const i of [0, 1]) {
    const side = i ? 1 : -1, k = clamp(P.knee[i], 0, 1);
    const hx = side * 30, kx = hx + side * 6, ky = hipY + legLen * (1 - 1.05 * k);
    const fy = ky + legLen * (1 - 0.35 * k);
    if (P.glowKnee[i] > 0) glowLine(c, [[hx, hipY], [kx, ky], [kx, fy]], KNEE_COLOR[i], P.glowKnee[i]);
    limb(c, hx, hipY, kx, ky, 22, '#7d93a8'); limb(c, kx, ky, kx, fy, 20, '#9fb8cc');
    oval(c, kx, ky, 15, 15, KNEE_COLOR[i]); oval(c, kx - 4, ky - 4, 5, 5, 'rgba(255,255,255,.5)');
    box(c, kx - 28 + side * 6, fy - 4, 56, 22, 10, '#5b6b7d');
    box(c, kx - 24 + side * 6, fy - 1, 48, 6, 3, KNEE_COLOR[i]);
  }
  // Body.
  box(c, -78, -236, 156, 132, 22, '#5b6b7d');
  box(c, -72, -230, 144, 120, 18, '#b9cfe0');
  c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.roundRect(-62, -222, 30, 100, 12); c.fill();
  // Chest hatch: a window with the package inside.
  box(c, -36, -206, 72, 62, 10, '#2a3442');
  if (P.carry) {
    box(c, -24, -192, 48, 40, 4, '#c98b4f'); c.fillStyle = '#e8b878'; c.fillRect(-4, -192, 8, 40); c.fillRect(-24, -176, 48, 7);
  }
  c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.moveTo(-30, -200); c.lineTo(-10, -200); c.lineTo(-30, -170); c.fill();
  // Belly lights flash with the beat.
  for (let j = 0; j < 4; j++) oval(c, -36 + j * 24, -124, 7, 7, (P.beat > 0 && j % 2 === Math.floor(now * 8) % 2) ? '#ffe066' : ['#7dffb0', '#ff7eb6', '#ffe066', '#5ec8ff'][j]);
  // Arms.
  for (const i of [0, 1]) {
    const side = i ? 1 : -1, th = clamp(P.arm[i], 0, 1) * Math.PI;
    const sx = side * 84, sy = -218;
    const ux = side * Math.sin(th), uy = Math.cos(th);
    const ex = sx + ux * 50, ey = sy + uy * 50;
    const t2 = Math.min(Math.PI, th + 0.45); // the forearm bends a little further up, like an elbow
    const fx = ex + side * Math.sin(t2) * 48, fy = ey + Math.cos(t2) * 48;
    if (P.glowArm[i] > 0) glowLine(c, [[sx, sy], [ex, ey], [fx, fy]], ARM_COLOR[i], P.glowArm[i]);
    limb(c, sx, sy, ex, ey, 20, '#7d93a8'); limb(c, ex, ey, fx, fy, 18, '#9fb8cc');
    oval(c, sx, sy, 17, 17, ARM_COLOR[i]); oval(c, sx - 5, sy - 5, 5, 5, 'rgba(255,255,255,.5)');
    oval(c, ex, ey, 10, 10, '#5b6b7d');
    // Claw hand.
    c.save(); c.translate(fx, fy); c.rotate(Math.atan2(fy - ey, fx - ex));
    c.strokeStyle = ARM_COLOR[i]; c.lineWidth = 9; c.lineCap = 'round';
    c.beginPath(); c.arc(10, 0, 13, 0.7, Math.PI * 2 - 0.7); c.stroke();
    c.restore();
  }
  // Neck and head.
  box(c, -16, -258, 32, 26, 6, '#7d93a8');
  box(c, -64, -336, 128, 86, 24, '#5b6b7d');
  box(c, -58, -330, 116, 74, 20, '#b9cfe0');
  box(c, -46, -322, 92, 58, 14, '#20313f');
  face(c, P.mood, now);
  // Ear bolts and antenna.
  oval(c, -66, -293, 9, 14, '#7d93a8'); oval(c, 66, -293, 9, 14, '#7d93a8');
  c.strokeStyle = '#5b6b7d'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, -336); c.lineTo(0, -366); c.stroke();
  oval(c, 0, -372, 11, 11, P.light || '#7dffb0');
  oval(c, 0, -372, 18, 18, (P.light || '#7dffb0') + '44');
  c.restore();
}

function limb(c, x1, y1, x2, y2, w, color) {
  c.strokeStyle = '#41505f'; c.lineCap = 'round'; c.lineWidth = w + 6;
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  c.strokeStyle = color; c.lineWidth = w;
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
}

function glowLine(c, pts, color, a) {
  c.save(); c.globalAlpha = clamp(a, 0, 1) * 0.55; c.strokeStyle = color; c.lineWidth = 46; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); pts.forEach(([x, y], j) => (j ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
  c.globalAlpha = clamp(a, 0, 1) * 0.35; c.lineWidth = 70; c.stroke();
  c.restore();
}

function face(c, mood, now) {
  const blink = (now % 3.4) < 0.12;
  c.strokeStyle = '#7dffb0'; c.fillStyle = '#7dffb0'; c.lineWidth = 6; c.lineCap = 'round';
  const eye = (x) => {
    if (mood === 'wobble') { c.beginPath(); for (let a = 0; a < 9; a += 0.3) c.lineTo(x + Math.cos(a + now * 12) * a * 1.4, -298 + Math.sin(a + now * 12) * a * 1.4); c.stroke(); }
    else if (mood === 'surprised') { c.beginPath(); c.arc(x, -298, 10, 0, Math.PI * 2); c.stroke(); }
    else if (mood === 'love') { heart(c, x, -300, 11, '#ff7eb6'); }
    else if (blink) { c.beginPath(); c.moveTo(x - 9, -298); c.lineTo(x + 9, -298); c.stroke(); }
    else if (mood === 'look') { oval(c, x + 6, -298, 8, 11, '#7dffb0'); }
    else { c.beginPath(); c.arc(x, -294, 10, Math.PI + 0.3, -0.3); c.stroke(); }
  };
  eye(-22); eye(22);
  c.strokeStyle = '#7dffb0'; c.beginPath();
  if (mood === 'wobble' || mood === 'surprised') c.arc(0, -276, 6, 0, Math.PI * 2);
  else c.arc(0, -284, 14, 0.35, Math.PI - 0.35);
  c.stroke();
}

function heart(c, x, y, r, color) {
  c.fillStyle = color; c.beginPath();
  c.moveTo(x, y + r); c.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.6, y - r * 1.4, x, y - r * 0.4);
  c.bezierCurveTo(x + r * 0.6, y - r * 1.4, x + r * 1.6, y - r * 0.2, x, y + r); c.fill();
}

export function drumBot(c, x, now, hit) {
  const y = GROUND, b = Math.abs(Math.sin(now * 7)) * 4;
  c.save(); c.translate(x, y - b);
  oval(c, 0, b, 34, 7, 'rgba(0,0,0,.15)');
  box(c, -8, -40, 6, 40, 3, '#5b6b7d'); box(c, 4, -40, 6, 40, 3, '#5b6b7d');
  box(c, -26, -96, 52, 60, 12, '#ffd36b');
  box(c, -20, -128, 40, 32, 10, '#ffb347'); oval(c, -7, -112, 4, 4, '#20313f'); oval(c, 7, -112, 4, 4, '#20313f');
  // Drum and sticks.
  oval(c, 0, -52, 30, 12 + hit * 3, '#ff5a5a'); box(c, -30, -52, 60, 24, 6, '#ff5a5a'); oval(c, 0, -54, 30, 10, '#fff4e0');
  c.strokeStyle = '#7a4a24'; c.lineWidth = 5; c.lineCap = 'round';
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 22, -84); c.lineTo(s * 8, -60 - (1 - hit) * 20); c.stroke(); }
  c.restore();
}

// The player as a coloured stick figure, so the colours on the robot match a real arm and knee.
// lm: mirrored frame px landmarks; want: which pair to pulse (0, 1 or -1).
export function mirrorFigure(c, x, y, w, h, lm, m, want, now, lifted) {
  box(c, x, y, w, h, 20, 'rgba(20,40,70,.45)');
  const cx = x + w / 2, cy = y + h * 0.3, U = h / 4.6;
  let pt;
  if (lm && m?.scale > 0) {
    const o = m.shoulderMid, s = m.scale;
    pt = (i) => [cx + ((lm[i].x - o.x) / s) * U, cy + ((lm[i].y - o.y) / s) * U];
  } else {
    // Nobody tracked: a dim standing figure.
    const R = { 0: [0, -0.55], 11: [-0.5, 0], 12: [0.5, 0], 13: [-0.65, 0.6], 14: [0.65, 0.6], 15: [-0.7, 1.2], 16: [0.7, 1.2], 23: [-0.35, 1.25], 24: [0.35, 1.25], 25: [-0.4, 2.1], 26: [0.4, 2.1], 27: [-0.4, 3], 28: [0.4, 3] };
    pt = (i) => [cx + R[i][0] * U, cy + R[i][1] * U];
    c.globalAlpha = 0.5;
  }
  const pulse = 0.5 + 0.5 * Math.sin(now * 7);
  const line = (ids, color, wide, glow) => {
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (glow) { c.strokeStyle = color; c.globalAlpha *= 0.3 + 0.3 * pulse; c.lineWidth = wide + 16; c.beginPath(); ids.forEach((i, j) => (j ? c.lineTo(...pt(i)) : c.moveTo(...pt(i)))); c.stroke(); c.globalAlpha /= 0.3 + 0.3 * pulse; }
    c.strokeStyle = color; c.lineWidth = wide;
    c.beginPath(); ids.forEach((i, j) => (j ? c.lineTo(...pt(i)) : c.moveTo(...pt(i)))); c.stroke();
    c.restore();
  };
  line([11, 12, 24, 23, 11], '#e8eef5', 7);
  // Pair 0 (orange) = right arm (12-14-16) + left leg (23-25-27); pair 1 (blue) = left arm + right leg.
  line([12, 14, 16], ORANGE, 10, want === 0 && !lifted?.arm[1]);
  line([23, 25, 27], ORANGE, 11, want === 0 && !lifted?.knee[0]);
  line([11, 13, 15], BLUE, 10, want === 1 && !lifted?.arm[0]);
  line([24, 26, 28], BLUE, 11, want === 1 && !lifted?.knee[1]);
  const [hx, hy] = pt(0);
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); oval(c, hx, hy, U * 0.32, U * 0.36, '#e8eef5'); c.restore();
  c.globalAlpha = 1;
}

// The real camera picture, mirrored and small, so the player can see whether they're in view.
// Arms and legs are traced on it in Bolt's colours. The border is green when the knees can be
// seen, amber when they can't (step back). lm are mirrored frame px; view.vw/vh is the frame size.
export function cameraPreview(c, x, y, w, video, view, lm, legs) {
  const h = (w * view.vh) / view.vw;
  c.save();
  c.beginPath(); c.roundRect(x, y, w, h, 14); c.clip();
  c.fillStyle = '#14283f'; c.fillRect(x, y, w, h);
  c.save(); c.translate(x + w, y); c.scale(-1, 1); c.drawImage(video, 0, 0, w, h); c.restore();
  if (lm) {
    const k = w / view.vw, ok = (i) => lm[i]?.v >= 0.5;
    c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 4;
    for (const [ids, color] of [[[12, 14, 16], ORANGE], [[23, 25, 27], ORANGE], [[11, 13, 15], BLUE], [[24, 26, 28], BLUE]]) {
      c.strokeStyle = color; c.beginPath();
      let on = false;
      for (const i of ids) { if (!ok(i)) { on = false; continue; } const px = x + lm[i].x * k, py = y + lm[i].y * k; on ? c.lineTo(px, py) : c.moveTo(px, py); on = true; }
      c.stroke();
    }
  }
  c.restore();
  c.strokeStyle = legs ? '#7ed957' : '#ffc23d'; c.lineWidth = 4;
  c.beginPath(); c.roundRect(x, y, w, h, 14); c.stroke();
  return h;
}
