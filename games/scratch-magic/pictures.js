import { drawReusedArt } from '../../engine/reused-art.js';

// Hidden pictures for Scratch Magic, drawn in code on a -50..50 square (y down).
// Each `draw(fo, ctx)` uses fo(fillColour, buildPath) to fill a shape and give it a thick dark outline.

const star = (c, x, y, r) => {
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r;
    c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  c.closePath();
};
const circle = (x, y, r) => (c) => c.arc(x, y, r, 0, Math.PI * 2);
const oval = (x, y, rx, ry, rot = 0) => (c) => c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);

export const PICTURES = [
  {
    id: 'rocket', a: 'a rocket',
    draw(fo) {
      fo('#ff8a1f', (c) => { c.moveTo(-11, 28); c.quadraticCurveTo(0, 62, 11, 28); c.closePath(); });
      fo('#ffd400', (c) => { c.moveTo(-6, 28); c.quadraticCurveTo(0, 48, 6, 28); c.closePath(); });
      fo('#ff3b3b', (c) => { c.moveTo(-13, 6); c.lineTo(-31, 32); c.lineTo(-13, 26); c.closePath(); });
      fo('#ff3b3b', (c) => { c.moveTo(13, 6); c.lineTo(31, 32); c.lineTo(13, 26); c.closePath(); });
      fo('#f4f4fa', (c) => {
        c.moveTo(0, -46); c.bezierCurveTo(22, -30, 19, 0, 14, 29); c.lineTo(-14, 29);
        c.bezierCurveTo(-19, 0, -22, -30, 0, -46); c.closePath();
      });
      fo('#ff3b3b', (c) => {
        c.moveTo(0, -46); c.bezierCurveTo(9, -40, 13, -33, 15, -27); c.lineTo(-15, -27);
        c.bezierCurveTo(-13, -33, -9, -40, 0, -46); c.closePath();
      });
      fo('#5bc8ff', circle(0, -6, 8.5));
      fo('#ffffff', circle(-3, -9, 2.5));
      fo('#ffd400', (c) => star(c, -36, -30, 7));
      fo('#ffd400', (c) => star(c, 37, -14, 6));
      fo('#ffd400', (c) => star(c, 33, 36, 5));
    },
  },
  {
    id: 'fish', a: 'a fish',
    draw(fo, ctx) {
      fo('#ff8a1f', (c) => { c.moveTo(22, 0); c.lineTo(46, -20); c.quadraticCurveTo(38, 0, 46, 20); c.closePath(); });
      fo('#ff8a1f', (c) => { c.moveTo(-14, -19); c.quadraticCurveTo(0, -38, 14, -19); c.closePath(); });
      fo('#ff8a1f', oval(-4, 0, 32, 22));
      ctx.save();
      ctx.beginPath();
      oval(-4, 0, 32, 22)(ctx);
      ctx.clip();
      for (const x of [-6, 8]) fo('#ffffff', (c) => c.rect(x, -24, 6, 48));
      ctx.restore();
      ctx.beginPath(); oval(-4, 0, 32, 22)(ctx); ctx.stroke();
      fo('#ffffff', circle(-22, -6, 5.5));
      fo('#1b1030', circle(-23, -6, 2.6));
      ctx.beginPath(); ctx.arc(-28, 5, 5, 0.2, 1.6); ctx.stroke();
      fo('#bdf0ff', circle(-42, -24, 4.5));
      fo('#bdf0ff', circle(-46, -36, 3.2));
      fo('#bdf0ff', circle(-41, -46, 2.2));
    },
  },
  {
    id: 'butterfly', a: 'a butterfly',
    draw(fo, ctx) {
      fo('#9b4dff', oval(-20, -14, 22, 17, -0.55));
      fo('#9b4dff', oval(20, -14, 22, 17, 0.55));
      fo('#ff5ac8', oval(-15, 17, 15, 12, 0.55));
      fo('#ff5ac8', oval(15, 17, 15, 12, -0.55));
      for (const s of [-1, 1]) {
        fo('#ffd400', circle(s * 24, -16, 6));
        fo('#ffffff', circle(s * 16, -4, 3));
        fo('#5bc8ff', circle(s * 17, 19, 4.5));
      }
      ctx.beginPath(); ctx.moveTo(-2, -30); ctx.quadraticCurveTo(-6, -42, -14, -44); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, -30); ctx.quadraticCurveTo(6, -42, 14, -44); ctx.stroke();
      fo('#1b1030', circle(-14, -44, 2.6));
      fo('#1b1030', circle(14, -44, 2.6));
      fo('#6b3d1f', oval(0, 3, 4.5, 27));
      fo('#6b3d1f', circle(0, -27, 6));
    },
  },
  {
    id: 'ice-cream', a: 'an ice cream',
    draw(fo, ctx) {
      const cone = (c) => { c.moveTo(-19, 4); c.lineTo(19, 4); c.lineTo(0, 48); c.closePath(); };
      fo('#e8b46a', cone);
      ctx.save();
      ctx.beginPath(); cone(ctx); ctx.clip();
      ctx.lineWidth *= 0.45;
      for (let k = -40; k <= 40; k += 9) {
        ctx.beginPath(); ctx.moveTo(k - 30, 0); ctx.lineTo(k + 30, 60); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(k + 30, 0); ctx.lineTo(k - 30, 60); ctx.stroke();
      }
      ctx.restore();
      fo('#7ee0b0', circle(-10, -3, 14));
      fo('#ff8ec7', circle(10, -3, 14));
      fo('#a0623a', circle(0, -22, 15));
      const sprinkles = [[-12, -6, '#ffd400'], [-5, 2, '#2f7bff'], [12, -8, '#ffffff'], [16, 3, '#ff3b3b'],
        [-6, -26, '#ff5ac8'], [6, -19, '#7ee0b0'], [-3, -15, '#ffd400'], [8, -30, '#ffffff']];
      ctx.save();
      ctx.lineCap = 'round';
      for (const [x, y, col] of sprinkles) {
        ctx.strokeStyle = col;
        ctx.beginPath(); ctx.moveTo(x - 1.5, y - 1.5); ctx.lineTo(x + 1.5, y + 1.5); ctx.stroke();
      }
      ctx.restore();
      ctx.beginPath(); ctx.moveTo(0, -40); ctx.quadraticCurveTo(3, -48, 9, -50); ctx.stroke();
      fo('#ff3b3b', circle(0, -38, 5.5));
    },
  },
  {
    id: 'flower', a: 'a flower',
    draw(fo, ctx) {
      fo('#ffd400', circle(36, -36, 9));
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(36 + Math.cos(a) * 13, -36 + Math.sin(a) * 13);
        ctx.lineTo(36 + Math.cos(a) * 18, -36 + Math.sin(a) * 18);
        ctx.stroke();
      }
      ctx.restore();
      fo('#2fd44a', (c) => c.rect(-3, 8, 6, 42));
      fo('#2fd44a', oval(-12, 32, 11, 5, -0.5));
      fo('#2fd44a', oval(12, 24, 11, 5, 0.5));
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        fo(i % 2 ? '#ff8ec7' : '#ff5ac8', oval(Math.cos(a) * 18, -10 + Math.sin(a) * 18, 12, 8, a));
      }
      fo('#ffd400', circle(0, -10, 11));
      for (const [x, y] of [[-4, -13], [4, -13], [0, -6]]) fo('#ff8a1f', circle(x, y, 1.8));
    },
  },
  {
    id: 'turtle', a: 'a turtle',
    draw(fo, ctx) {
      for (const x of [-24, -8, 10, 26]) fo('#7ed957', oval(x, 22, 6, 8));
      fo('#7ed957', (c) => { c.moveTo(-32, 14); c.lineTo(-44, 20); c.lineTo(-32, 20); c.closePath(); });
      fo('#7ed957', circle(38, 4, 10));
      fo('#ffffff', circle(41, 1, 3.5));
      fo('#1b1030', circle(42, 1, 1.8));
      const shell = (c) => { c.moveTo(-34, 16); c.bezierCurveTo(-34, -30, 34, -30, 34, 16); c.closePath(); };
      fo('#2fa84a', shell);
      ctx.save();
      ctx.beginPath(); shell(ctx); ctx.clip();
      for (const [x, y] of [[0, -6], [-17, 6], [17, 6], [-9, -15], [9, -15]]) {
        fo('#ffd400', (c) => {
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * 7, y + Math.sin(a) * 7);
          }
          c.closePath();
        });
      }
      ctx.restore();
      ctx.beginPath(); shell(ctx); ctx.stroke();
      fo('#8a5a2b', (c) => c.rect(-36, 14, 72, 6));
    },
  },
];

// The classic scratch-art rainbow underneath, a soft glow, then the picture on top.
export function drawUnder(ctx, W, H, pic, seed = 1) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  for (let i = 0; i <= 12; i++) g.addColorStop(i / 12, `hsl(${(i * 47 + seed * 31) % 360}, 90%, 62%)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Holographic sparkle dots, the same every time for one picture.
  let r = seed * 9301 + 49297;
  const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 140; i++) {
    ctx.beginPath();
    ctx.arc(rand() * W, rand() * H, 1 + rand() * H * 0.004, 0, Math.PI * 2);
    ctx.fill();
  }

  const s = Math.min(H * 0.78, W * 0.62);
  const cx = W / 2, cy = H * 0.56;
  const halo = ctx.createRadialGradient(cx, cy, s * 0.1, cx, cy, s * 0.62);
  halo.addColorStop(0, 'rgba(255,255,255,0.75)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s / 100, s / 100);
  ctx.lineWidth = 2.6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#1b1030';
  const fo = (fill, build) => {
    ctx.beginPath();
    build(ctx);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  };
  const shared = ['rocket', 'butterfly', 'flower', 'turtle'].includes(pic.id);
  if (!shared || !drawReusedArt(ctx, pic.id, -46, -46, 92)) pic.draw(fo, ctx);
  ctx.restore();
}
