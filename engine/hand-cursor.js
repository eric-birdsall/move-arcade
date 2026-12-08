// Hand cursors: an open hand, or a fist once the player closes their hand.
// Shapes are in units of hand height (about 1), centred on the palm, drawn as the player's
// left hand seen on screen (thumb toward the middle of the body); the right hand is mirrored.

const OUTLINE = 0.06; // white edge, in hand units

// Fingers: [base x, base y, tip x, tip y, width]
const OPEN_FINGERS = [
  [-0.23, 0.02, -0.31, -0.34, 0.15], // pinky
  [-0.08, 0.0, -0.11, -0.50, 0.16], // ring
  [0.07, 0.0, 0.07, -0.55, 0.17], // middle
  [0.21, 0.02, 0.27, -0.46, 0.16], // index
  [0.26, 0.26, 0.50, -0.02, 0.18], // thumb
];

function shapeOpen(ctx, grow) {
  ctx.beginPath();
  ctx.roundRect(-0.32 - grow, -0.10 - grow, 0.64 + grow * 2, 0.50 + grow * 2, 0.16 + grow);
  ctx.fill();
  for (const [x1, y1, x2, y2, w] of OPEN_FINGERS) {
    ctx.lineWidth = w + grow * 2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
}

function shapeFist(ctx, grow) {
  ctx.beginPath();
  ctx.roundRect(-0.34 - grow, -0.22 - grow, 0.68 + grow * 2, 0.52 + grow * 2, 0.17 + grow);
  ctx.fill();
  for (const x of [-0.24, -0.08, 0.08, 0.24]) { // knuckles
    ctx.beginPath(); ctx.arc(x, -0.21, 0.1 + grow, 0, Math.PI * 2); ctx.fill();
  }
}

// Fist details on top of the fill: finger creases and the thumb folded across.
function fistDetails(ctx, color) {
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.lineWidth = 0.035;
  for (const x of [-0.16, 0, 0.16]) {
    ctx.beginPath(); ctx.moveTo(x, -0.22); ctx.lineTo(x, 0.0); ctx.stroke();
  }
  // The thumb, folded across the fingers from the side nearest the middle of the body.
  ctx.lineWidth = 0.2;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.beginPath(); ctx.moveTo(0.22, 0.13); ctx.lineTo(-0.1, 0.06); ctx.stroke();
  ctx.lineWidth = 0.15;
  ctx.strokeStyle = color;
  ctx.beginPath(); ctx.moveTo(0.22, 0.13); ctx.lineTo(-0.1, 0.06); ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 0.05;
  ctx.beginPath(); ctx.moveTo(0.18, 0.1); ctx.lineTo(-0.08, 0.04); ctx.stroke();
}

// size: hand height in px. side: 'left' | 'right'.
export function drawHandCursor(ctx, x, y, { size, color, side, fist = false, glow = true }) {
  const s = fist ? size * 0.9 : size;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side === 'right' ? -s : s, s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const shape = fist ? shapeFist : shapeOpen;
  // White edge with a coloured glow, then the hand on top.
  ctx.fillStyle = ctx.strokeStyle = '#ffffff';
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = size * 0.45; }
  shape(ctx, OUTLINE);
  ctx.shadowBlur = 0;
  ctx.fillStyle = ctx.strokeStyle = color;
  shape(ctx, 0);
  if (fist) fistDetails(ctx, color);
  else { // a soft highlight in the palm
    const g = ctx.createRadialGradient(0, 0.12, 0, 0, 0.12, 0.3);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0.12, 0.3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
