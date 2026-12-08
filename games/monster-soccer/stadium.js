// Monster Soccer's shared drawing: words, ovals, the stands, and both views of the goal.
// Keeper: you stand in your goal, seen from just behind it, looking up the pitch (drawStadium, drawGoal).
// Striker: you stand on the penalty spot facing the other goal (drawFrontStadium, drawFrontGoal).
// Everything is in the game's 1000 x 650 units.

export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const LIMBS = [[11,12],[11,23],[12,24],[23,24],[11,13],[13,15],[12,14],[14,16],[23,25],[25,27],[24,26],[26,28],[27,31],[28,32]];
export function oval(c, x, y, rx, ry, color) {
  c.fillStyle = color; c.beginPath(); c.ellipse(x,y,rx,ry,0,0,Math.PI*2); c.fill();
}
export function text(c, label, x, y, size, color = '#fff7df') {
  c.font = `800 ${size}px ui-rounded, system-ui, sans-serif`; c.fillStyle = color;
  c.textAlign = 'center';
  // A soft dark outline keeps the words readable on the sky and the grass.
  c.save(); c.lineJoin = 'round'; c.lineWidth = Math.max(4, size * 0.22); c.strokeStyle = 'rgba(12,30,48,.65)';
  c.strokeText(label,x,y); c.restore();
  c.fillText(label,x,y);
}


// ---------- Keeper: the stadium (drawn once per screen size) ----------
// You're the keeper, seen from just behind your goal: the pitch runs away from you to the stands.
export const GOAL = { x0: 100, x1: 900, y0: 180, y1: 570 };
export const HORIZON = 300; // where the pitch meets the far stands
// The pitch in perspective: X in goal half-widths (a post is ±1), depth d from the goal line (in
// the same units), to screen. The goal line itself (d = 0) is the bottom of the goal.
function pitch(X, d) {
  const z = 1 + d * 0.8;
  return { x: 500 + X * 400 / z, y: HORIZON + (GOAL.y1 - HORIZON) / z };
}
// Sky, a roof, rows of fans in team colours and advertising boards, down to the horizon.
function drawStands(c, horizon) {
  const sky = c.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#5aa7e0'); sky.addColorStop(1, '#bfe2f6');
  c.fillStyle = sky; c.fillRect(0, 0, 1000, horizon);
  const top = horizon - 150;
  c.fillStyle = '#2d3a4a'; c.fillRect(0, top, 1000, 12);
  c.fillStyle = '#5b6878'; c.fillRect(0, top + 12, 1000, horizon - top - 12);
  const fans = ['#f4f1e8', '#e2534b', '#ffd35c', '#4f8fe0', '#f29bc0', '#7fd18a', '#30343b'];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 9; row++) {
    const y = top + 22 + row * 11.5, step = 9;
    c.fillStyle = row % 2 ? '#56626f' : '#4d5865'; c.fillRect(0, y - 6, 1000, 11.5);
    for (let x = (row % 2) * 4; x < 1000; x += step) {
      c.fillStyle = fans[Math.floor(rnd() * fans.length)];
      c.beginPath(); c.arc(x + rnd() * 2, y + rnd() * 2, 3.3, 0, Math.PI * 2); c.fill();
    }
  }
  const boards = ['#e2534b', '#2f6fd0', '#f2b632', '#24a866'];
  for (let i = 0; i < 10; i++) {
    c.fillStyle = boards[i % boards.length]; c.fillRect(i * 100, horizon - 14, 100, 14);
    c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(i * 100 + 22, horizon - 9, 56, 4);
  }
}
export function drawStadium(c) {
  drawStands(c, HORIZON);
  // Grass, mowed in stripes that get wider as they come toward you
  c.fillStyle = '#3f9a49'; c.fillRect(0, HORIZON, 1000, 650 - HORIZON);
  for (let k = 0; k < 40; k++) {
    const a = pitch(0, k * 0.4), b = pitch(0, (k + 1) * 0.4);
    if (b.y < HORIZON + 1) break;
    if (k % 2) continue;
    c.fillStyle = '#48a853'; c.fillRect(0, b.y, 1000, a.y - b.y);
  }
  // Below the goal line too (where you stand)
  c.fillStyle = '#48a853'; c.fillRect(0, GOAL.y1, 1000, 650 - GOAL.y1);
  // Pitch markings: goal line, six-yard box, penalty box, penalty spot and the arc
  c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineCap = 'round';
  const line = (pts, w) => {
    c.lineWidth = w; c.beginPath();
    pts.forEach(([X, d], i) => { const p = pitch(X, d); i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); });
    c.stroke();
  };
  line([[-12, 0], [12, 0]], 5);
  line([[-2.5, 0], [-2.5, 1.5], [2.5, 1.5], [2.5, 0]], 4);
  line([[-5.5, 0], [-5.5, 4.5], [5.5, 4.5], [5.5, 0]], 3);
  const spot = pitch(0, 3);
  c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.ellipse(spot.x, spot.y, 5, 2.2, 0, 0, Math.PI * 2); c.fill();
  const arc = [];
  for (let a = -0.93; a <= 0.93; a += 0.06) arc.push([Math.sin(a) * 2.5, 3 + Math.cos(a) * 2.5]);
  line(arc.filter(([, d]) => d >= 4.5), 3);
}

// The goal, from behind: round white posts and crossbar, the net's roof and sides running back
// toward you, and the back netting you look through, a fine diamond mesh.
export function drawGoal(c) {
  const { x0, x1, y0, y1 } = GOAL, P = 9; // post radius
  // Shadows of the frame on the grass
  c.fillStyle = 'rgba(10,40,20,.22)';
  c.beginPath(); c.ellipse(x0, y1 + 4, 26, 6, 0, 0, Math.PI * 2); c.ellipse(x1, y1 + 4, 26, 6, 0, 0, Math.PI * 2); c.fill();
  // Net roof and sides: panels from the frame out to the edges of the screen (the back of the net
  // is behind you, nearer than the posts)
  const back = { x0: -60, x1: 1060, y0: 95, y1: 700 };
  c.save();
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.2;
  const panel = (a, b, A, B, n, m) => {
    // a-b: the edge on the frame; A-B: the same edge at the back. n lines across, m lines along.
    const lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    c.fillStyle = 'rgba(255,255,255,.05)';
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(B.x, B.y); c.lineTo(A.x, A.y); c.closePath(); c.fill();
    for (let i = 0; i <= n; i++) {
      const p = lerp(a, b, i / n), q = lerp(A, B, i / n);
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke();
    }
    for (let j = 1; j <= m; j++) {
      const t = Math.pow(j / m, 1.6); // closer lines spread out, like the mesh coming toward you
      const p = lerp(a, A, t), q = lerp(b, B, t);
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke();
    }
  };
  panel({ x: x0, y: y0 }, { x: x1, y: y0 }, { x: back.x0, y: back.y0 }, { x: back.x1, y: back.y0 }, 32, 5); // roof
  panel({ x: x0, y: y0 }, { x: x0, y: y1 }, { x: back.x0, y: back.y0 }, { x: back.x0, y: back.y1 }, 14, 5); // left
  panel({ x: x1, y: y0 }, { x: x1, y: y1 }, { x: back.x1, y: back.y0 }, { x: back.x1, y: back.y1 }, 14, 5); // right
  c.restore();
  // Posts and crossbar: white tubes, lit from the left
  const post = (x) => {
    const g = c.createLinearGradient(x - P, 0, x + P, 0);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#eef2f4'); g.addColorStop(1, '#a9b4bc');
    c.fillStyle = g; c.fillRect(x - P, y0 - P, P * 2, y1 - y0 + P);
  };
  post(x0); post(x1);
  const bar = c.createLinearGradient(0, y0 - P, 0, y0 + P);
  bar.addColorStop(0, '#ffffff'); bar.addColorStop(0.55, '#eef2f4'); bar.addColorStop(1, '#a9b4bc');
  c.fillStyle = bar; c.fillRect(x0 - P, y0 - P, x1 - x0 + P * 2, P * 2);
  // The back netting, between you and the pitch: a faint diamond mesh over the whole view
  c.save();
  c.strokeStyle = 'rgba(255,255,255,.13)'; c.lineWidth = 1;
  for (let k = -700; k < 1700; k += 24) {
    c.beginPath(); c.moveTo(k, 0); c.lineTo(k + 650, 650); c.stroke();
    c.beginPath(); c.moveTo(k + 650, 0); c.lineTo(k, 650); c.stroke();
  }
  c.restore();
}

// ---------- Striker: facing the goal from the penalty spot ----------
export const FRONT = { x0: 150, x1: 850, y0: 150, y1: 440 }; // inside of the posts, crossbar to goal line
const FRONT_HORIZON = 330; // the stands behind the goal meet the grass here
const POST = 10;

export function drawFrontStadium(c) {
  drawStands(c, FRONT_HORIZON);
  // Grass, mowed in stripes that widen toward you
  c.fillStyle = '#3f9a49'; c.fillRect(0, FRONT_HORIZON, 1000, 650 - FRONT_HORIZON);
  let y = FRONT_HORIZON, h = 10;
  for (let k = 0; y < 650; k++) {
    if (k % 2) { c.fillStyle = '#48a853'; c.fillRect(0, y, 1000, h); }
    y += h; h *= 1.35;
  }
  // Goal line, six-yard box and the penalty spot you stand behind
  const { x0, x1, y1 } = FRONT;
  c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineCap = 'round'; c.lineJoin = 'round';
  c.lineWidth = 4; c.beginPath(); c.moveTo(-20, y1); c.lineTo(1020, y1); c.stroke();
  c.lineWidth = 5; c.beginPath(); c.moveTo(x0 - 80, y1); c.lineTo(x0 - 170, 520); c.lineTo(x1 + 170, 520); c.lineTo(x1 + 80, y1); c.stroke();
  c.lineWidth = 7; c.beginPath(); c.moveTo(-200, y1); c.lineTo(-420, 650); c.moveTo(1200, y1); c.lineTo(1420, 650); c.stroke();
}

// The net, seen from the front: the back netting (set a little in and up), the side nets, and a
// shadow on the grass. The posts and crossbar go on top of the targets (drawFrontPosts).
export function drawFrontGoal(c) {
  const { x0, x1, y0, y1 } = FRONT;
  const back = { x0: x0 + 40, x1: x1 - 40, y0: y0 + 34, y1: y1 - 6 };
  c.fillStyle = 'rgba(10,40,20,.22)'; c.fillRect(x0, y1 - 4, x1 - x0, 10);
  c.fillStyle = 'rgba(235,245,250,.14)';
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y0); c.lineTo(x1, y1); c.lineTo(x0, y1); c.closePath(); c.fill();
  c.save();
  c.strokeStyle = 'rgba(255,255,255,.42)'; c.lineWidth = 1.2;
  // Back netting: a square mesh
  for (let x = back.x0; x <= back.x1; x += 22) { c.beginPath(); c.moveTo(x, back.y0); c.lineTo(x, back.y1); c.stroke(); }
  for (let y = back.y0; y <= back.y1; y += 22) { c.beginPath(); c.moveTo(back.x0, y); c.lineTo(back.x1, y); c.stroke(); }
  // Roof and side nets, from the frame back to the back netting
  const fan = (a, b, A, B, n) => {
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      c.beginPath(); c.moveTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t); c.lineTo(A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t); c.stroke();
    }
  };
  fan({ x: x0, y: y0 }, { x: x1, y: y0 }, { x: back.x0, y: back.y0 }, { x: back.x1, y: back.y0 }, 30);
  fan({ x: x0, y: y0 }, { x: x0, y: y1 }, { x: back.x0, y: back.y0 }, { x: back.x0, y: back.y1 }, 13);
  fan({ x: x1, y: y0 }, { x: x1, y: y1 }, { x: back.x1, y: back.y0 }, { x: back.x1, y: back.y1 }, 13);
  c.restore();
}

export function drawFrontPosts(c) {
  const { x0, x1, y0, y1 } = FRONT, P = POST;
  const tube = (x, y, w, h, vertical) => {
    const g = vertical ? c.createLinearGradient(x, 0, x + w, 0) : c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#eef2f4'); g.addColorStop(1, '#a9b4bc');
    c.fillStyle = g; c.fillRect(x, y, w, h);
  };
  tube(x0 - P * 2, y0 - P, P * 2, y1 - y0 + P, true);
  tube(x1, y0 - P, P * 2, y1 - y0 + P, true);
  tube(x0 - P * 2, y0 - P * 2, x1 - x0 + P * 4, P * 2, false);
}
