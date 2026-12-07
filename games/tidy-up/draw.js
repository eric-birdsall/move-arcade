// Toy Tidy-Up: everything drawn on screen (the room, side zones, boxes, toys, puppy, HUD).

import { KID_TOYS, BOXES } from './world.js';

const STAR_PATH = Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.42 : 1;
  return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)}`;
}).join('') + 'Z';

// Drawing methods of the game object (mixed into it in tidy-up.js, so `this` is the game).
export const drawing = {
  render(ctx, input) {
    const { W, H } = input;
    if (!this.box) this._layout(W, H);
    const t = this.time;

    // Floor: a wooden strip under the camera picture, and a soft wall tint at the top.
    const fy = this.floorY;
    ctx.fillStyle = 'rgba(255, 214, 153, 0.10)';
    ctx.fillRect(0, 0, W, fy);
    const fg = ctx.createLinearGradient(0, fy, 0, H);
    fg.addColorStop(0, 'rgba(184, 120, 60, 0.92)');
    fg.addColorStop(1, 'rgba(120, 72, 32, 0.95)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, fy, W, H - fy);
    ctx.strokeStyle = 'rgba(80, 45, 15, 0.35)';
    ctx.lineWidth = 2;
    for (let x = (W / 9) * 0.5; x < W; x += W / 9) { ctx.beginPath(); ctx.moveTo(x, fy); ctx.lineTo(x - W * 0.02, H); ctx.stroke(); }

    // Side zones: where you have to stand for each box to open.
    const z = this.cfg.zone * W;
    const needSide = this._neededSide();
    for (const side of ['left', 'right']) {
      const x0 = side === 'left' ? 0 : W - z;
      const here = this.bodySide === side;
      const want = needSide === side && !here;
      const pulse = want ? 0.5 + 0.5 * Math.sin(t * 5) : 0;
      const col = BOXES[side].color;
      ctx.globalAlpha = here ? 0.22 : 0.08 + pulse * 0.14;
      ctx.fillStyle = col;
      ctx.fillRect(x0, fy, z, H - fy);
      ctx.globalAlpha = 1;
      if (want) this._drawFootprints(ctx, side, pulse);
    }

    // Where you are standing: a glow on the floor under you.
    if (this.bodyX !== null) {
      const col = this.bodySide ? BOXES[this.bodySide].light : 'rgba(255,255,255,0.8)';
      const g = ctx.createRadialGradient(this.bodyX, fy + (H - fy) * 0.5, 0, this.bodyX, fy + (H - fy) * 0.5, W * 0.08);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(this.bodyX, fy + (H - fy) * 0.5, W * 0.08, (H - fy) * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const side of ['left', 'right']) this._drawBox(ctx, side, needSide === side);

    // Guide arrow from each carried toy to its box.
    for (const toy of Object.values(this.held)) {
      if (!toy) continue;
      const b = this.box[toy.to];
      const tx = b.x + b.w / 2, ty = b.y - H * 0.04;
      if (Math.abs(tx - toy.x) < W * 0.12) continue;
      ctx.save();
      ctx.strokeStyle = BOXES[toy.to].light;
      ctx.lineWidth = Math.max(5, H * 0.012);
      ctx.setLineDash([H * 0.03, H * 0.025]);
      ctx.lineDashOffset = -t * H * 0.15;
      ctx.globalAlpha = 0.85;
      const mx = (toy.x + tx) / 2, my = Math.min(toy.y, ty) - H * 0.12;
      ctx.beginPath();
      ctx.moveTo(toy.x, toy.y);
      ctx.quadraticCurveTo(mx, my, tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);
      // Arrow head
      const a = Math.atan2(ty - my, tx - mx), s = H * 0.035;
      ctx.fillStyle = BOXES[toy.to].light;
      ctx.beginPath();
      ctx.moveTo(tx + Math.cos(a) * s, ty + Math.sin(a) * s);
      ctx.lineTo(tx + Math.cos(a + 2.4) * s, ty + Math.sin(a + 2.4) * s);
      ctx.lineTo(tx + Math.cos(a - 2.4) * s, ty + Math.sin(a - 2.4) * s);
      ctx.fill();
      ctx.restore();
    }

    // Toys: sinking into boxes, then loose / carried ones on top.
    for (const toy of this.toys) {
      if (!toy.sink) continue;
      const k = Math.min(1, toy.sink.t / 0.4);
      const x = toy.sink.sx + (toy.sink.x - toy.sink.sx) * k;
      const y = toy.sink.sy + (toy.sink.y - toy.sink.sy) * k - Math.sin(k * Math.PI) * H * 0.06;
      this._drawToy(ctx, toy, x, y, this.r * (1 - k * 0.5), 1 - k * 0.8);
    }
    this._drawDog(ctx);
    for (const toy of this.toys) {
      if (toy.sink || this.dog.carry === toy) continue;
      // Pick-up ring when a hand is resting on it.
      const hv = Object.values(this.hover).find((v) => v?.toy === toy);
      if (!toy.held) {
        const bob = toy.y >= this.floorY - this.r - 1 ? Math.sin(t * 3 + toy.born) * 2 : 0;
        ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * 4 + toy.born);
        ctx.strokeStyle = BOXES[toy.to].color;
        ctx.lineWidth = Math.max(4, this.r * 0.12);
        ctx.beginPath();
        ctx.arc(toy.x, toy.y + bob, this.r * 1.3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        if (hv) {
          const k = Math.min(1, hv.t / this.cfg.pickHold);
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = Math.max(6, this.r * 0.18);
          ctx.beginPath();
          ctx.arc(toy.x, toy.y, this.r * 1.3, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
          ctx.stroke();
        }
        this._drawToy(ctx, toy, toy.x, toy.y + bob, this.r, 1);
      } else {
        this._drawToy(ctx, toy, toy.x, toy.y, this.r * 1.08, 1, Math.sin(t * 8) * 0.08);
      }
    }

    for (const p of this.parts) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    this.engine.drawHands(ctx);
    this._drawHud(ctx, W, H);
  },

  _drawFootprints(ctx, side, pulse) {
    const { W, H } = this, fy = this.floorY, z = this.cfg.zone * W;
    const cx = side === 'left' ? z * 0.55 : W - z * 0.55;
    const s = (H - fy) * 0.22;
    ctx.fillStyle = `rgba(255,255,255,${0.55 + pulse * 0.4})`;
    for (const [dx, dy, rot] of [[-s * 1.1, s * 0.2, -0.15], [s * 1.1, -s * 0.2, 0.15]]) {
      ctx.save();
      ctx.translate(cx + dx, fy + (H - fy) * 0.5 + dy);
      ctx.rotate(rot);
      ctx.beginPath(); ctx.ellipse(0, s * 0.25, s * 0.45, s * 0.75, 0, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(-s * 0.36 + i * s * 0.24, -s * 0.72 - (i === 0 ? s * 0.08 : 0), s * 0.12, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    // Arrow on the floor pointing that way.
    const dir = side === 'left' ? -1 : 1;
    const ax = W / 2 + dir * W * 0.03 * (1 + pulse), ay = fy + (H - fy) * 0.5;
    ctx.fillStyle = BOXES[side].light;
    ctx.beginPath();
    ctx.moveTo(ax + dir * s * 2.2, ay);
    ctx.lineTo(ax, ay - s * 1.4);
    ctx.lineTo(ax, ay - s * 0.6);
    ctx.lineTo(ax - dir * s * 1.6, ay - s * 0.6);
    ctx.lineTo(ax - dir * s * 1.6, ay + s * 0.6);
    ctx.lineTo(ax, ay + s * 0.6);
    ctx.lineTo(ax, ay + s * 1.4);
    ctx.closePath();
    ctx.fill();
  },

  _drawBox(ctx, side, wanted) {
    const b = this.box[side], c = BOXES[side], open = this.lid[side], t = this.time;
    const { x, y, w, h } = b;
    const glow = wanted ? 0.5 + 0.5 * Math.sin(t * 5) : 0;
    ctx.save();
    if (wanted) { ctx.shadowColor = c.light; ctx.shadowBlur = 20 + glow * 30; }
    // Inside (dark) visible when open
    ctx.fillStyle = c.dark;
    ctx.fillRect(x + w * 0.05, y, w * 0.9, h * 0.25);
    // Body
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, c.light);
    g.addColorStop(0.35, c.color);
    g.addColorStop(1, c.dark);
    ctx.fillStyle = g;
    this._round(ctx, x, y + h * 0.12, w, h * 0.88, w * 0.08);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Planks + a big star or heart so colour isn't the only clue
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 3;
    for (let i = 1; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x + 6, y + h * 0.12 + (h * 0.88 * i) / 3); ctx.lineTo(x + w - 6, y + h * 0.12 + (h * 0.88 * i) / 3); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    const sx = x + w / 2, sy = y + h * 0.58, sr = Math.min(w, h) * 0.2;
    if (side === 'left') {
      ctx.save(); ctx.translate(sx, sy); ctx.scale(sr, sr); ctx.fill(new Path2D(STAR_PATH)); ctx.restore();
    } else {
      ctx.beginPath();
      ctx.moveTo(sx, sy + sr * 0.9);
      ctx.bezierCurveTo(sx - sr * 1.6, sy - sr * 0.1, sx - sr * 0.7, sy - sr * 1.2, sx, sy - sr * 0.4);
      ctx.bezierCurveTo(sx + sr * 0.7, sy - sr * 1.2, sx + sr * 1.6, sy - sr * 0.1, sx, sy + sr * 0.9);
      ctx.fill();
    }
    // Lid: hinged on the wall side, swings up when you stand on this side.
    const hx = side === 'left' ? x : x + w, dir = side === 'left' ? 1 : -1;
    ctx.translate(hx, y + h * 0.12);
    ctx.rotate(-dir * open * 1.9);
    ctx.fillStyle = c.color;
    ctx.strokeStyle = c.dark;
    ctx.lineWidth = 4;
    this._round(ctx, side === 'left' ? -w * 0.02 : -w * 1.02, -h * 0.12, w * 1.04, h * 0.12, 8);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  },

  _round(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },

  _drawToy(ctx, toy, x, y, r, alpha = 1, rot = 0) {
    const c = BOXES[toy.to];
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rot + (toy.held ? 0 : toy.spin * 0.3));
    ctx.lineWidth = Math.max(2, r * 0.07);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    switch (toy.kind) {
      case 'ball': {
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
        ctx.save(); ctx.clip();
        ctx.fillStyle = c.color;
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, i * 2.094, i * 2.094 + 1.047); ctx.fill(); }
        ctx.fillStyle = '#fde047';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, 1.047, 2.094); ctx.fill();
        ctx.restore();
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.4, r * 0.2, 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'block': {
        const s = r * 0.85;
        ctx.fillStyle = c.dark;
        ctx.beginPath(); ctx.moveTo(-s, -s * 0.6); ctx.lineTo(-s * 0.6, -s); ctx.lineTo(s, -s); ctx.lineTo(s, s * 0.6); ctx.lineTo(s * 0.6, s); ctx.lineTo(-s, s); ctx.closePath(); ctx.fill();
        ctx.fillStyle = c.color;
        ctx.fillRect(-s, -s * 0.6, s * 1.6, s * 1.6);
        ctx.strokeRect(-s, -s * 0.6, s * 1.6, s * 1.6);
        ctx.fillStyle = '#fff';
        ctx.save(); ctx.translate(-s * 0.2, s * 0.2); ctx.scale(s * 0.55, s * 0.55); ctx.fill(new Path2D(STAR_PATH)); ctx.restore();
        break;
      }
      case 'car': {
        ctx.fillStyle = c.color;
        this._round(ctx, -r, -r * 0.2, r * 2, r * 0.6, r * 0.2); ctx.fill(); ctx.stroke();
        this._round(ctx, -r * 0.55, -r * 0.7, r * 1.05, r * 0.6, r * 0.25); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#cfeaff';
        this._round(ctx, -r * 0.4, -r * 0.58, r * 0.35, r * 0.36, r * 0.08); ctx.fill();
        this._round(ctx, r * 0.05, -r * 0.58, r * 0.35, r * 0.36, r * 0.08); ctx.fill();
        ctx.fillStyle = '#222';
        for (const wx of [-r * 0.55, r * 0.55]) { ctx.beginPath(); ctx.arc(wx, r * 0.45, r * 0.3, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = '#bbb';
        for (const wx of [-r * 0.55, r * 0.55]) { ctx.beginPath(); ctx.arc(wx, r * 0.45, r * 0.12, 0, Math.PI * 2); ctx.fill(); }
        break;
      }
      case 'teddy': {
        ctx.fillStyle = '#b7793f';
        for (const ex of [-r * 0.5, r * 0.5]) { ctx.beginPath(); ctx.arc(ex, -r * 0.62, r * 0.25, 0, Math.PI * 2); ctx.fill(); }
        ctx.beginPath(); ctx.ellipse(0, r * 0.45, r * 0.62, r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0, -r * 0.25, r * 0.52, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#e8c49a';
        ctx.beginPath(); ctx.ellipse(0, -r * 0.1, r * 0.24, r * 0.18, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#2b1a0c';
        for (const ex of [-r * 0.2, r * 0.2]) { ctx.beginPath(); ctx.arc(ex, -r * 0.35, r * 0.07, 0, Math.PI * 2); ctx.fill(); }
        ctx.beginPath(); ctx.arc(0, -r * 0.15, r * 0.07, 0, Math.PI * 2); ctx.fill();
        // Bow in the box colour
        ctx.fillStyle = c.color;
        ctx.beginPath(); ctx.moveTo(0, r * 0.22); ctx.lineTo(-r * 0.35, r * 0.05); ctx.lineTo(-r * 0.35, r * 0.4); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(0, r * 0.22); ctx.lineTo(r * 0.35, r * 0.05); ctx.lineTo(r * 0.35, r * 0.4); ctx.closePath(); ctx.fill();
        break;
      }
      case 'duck': {
        ctx.fillStyle = c.color; // little boat it floats in
        ctx.beginPath(); ctx.moveTo(-r, r * 0.25); ctx.lineTo(r, r * 0.25); ctx.lineTo(r * 0.7, r * 0.8); ctx.lineTo(-r * 0.7, r * 0.8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#facc15';
        ctx.beginPath(); ctx.ellipse(-r * 0.05, r * 0.1, r * 0.7, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.35, -r * 0.4, r * 0.36, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f97316';
        ctx.beginPath(); ctx.moveTo(r * 0.65, -r * 0.42); ctx.lineTo(r * 1.0, -r * 0.32); ctx.lineTo(r * 0.65, -r * 0.24); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#222';
        ctx.beginPath(); ctx.arc(r * 0.45, -r * 0.5, r * 0.06, 0, Math.PI * 2); ctx.fill();
        break;
      }
      default: { // drum
        ctx.fillStyle = c.color;
        ctx.fillRect(-r * 0.8, -r * 0.45, r * 1.6, r * 1.0);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = Math.max(2, r * 0.08);
        ctx.beginPath();
        for (let i = 0; i <= 4; i++) { const xx = -r * 0.8 + i * r * 0.4; ctx.lineTo(xx, i % 2 ? r * 0.55 : -r * 0.45); }
        ctx.stroke();
        ctx.fillStyle = '#f5f0e6';
        ctx.strokeStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath(); ctx.ellipse(0, -r * 0.45, r * 0.8, r * 0.25, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.dark;
        ctx.beginPath(); ctx.ellipse(0, r * 0.55, r * 0.8, r * 0.22, 0, 0, Math.PI); ctx.fill();
      }
    }
    ctx.restore();
  },

  _drawDog(ctx) {
    const d = this.dog, s = this.H * 0.07, x = d.x * this.W, y = this.floorY;
    const step = Math.sin(d.phase), hop = Math.abs(step) * s * 0.12;
    ctx.save();
    ctx.translate(x, y - hop);
    ctx.scale(d.face, 1);
    // Tail
    const wag = Math.sin(this.time * (d.wag > 0 ? 24 : 6)) * (d.wag > 0 ? 0.6 : 0.25);
    ctx.strokeStyle = '#c98a4b';
    ctx.lineWidth = s * 0.2;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-s * 1.0, -s * 1.0); ctx.quadraticCurveTo(-s * 1.5, -s * (1.5 + wag * 0.4), -s * (1.3 - wag * 0.4), -s * 1.9); ctx.stroke();
    // Legs
    ctx.strokeStyle = '#b7793f';
    ctx.lineWidth = s * 0.26;
    for (const [lx, ph] of [[-0.7, 0], [-0.4, Math.PI], [0.5, Math.PI], [0.8, 0]]) {
      const sw = Math.sin(d.phase + ph) * s * 0.2;
      ctx.beginPath(); ctx.moveTo(lx * s, -s * 0.8); ctx.lineTo(lx * s + sw, -s * 0.1); ctx.stroke();
    }
    // Body
    ctx.fillStyle = '#d89b5b';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.95, s * 1.15, s * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f3d9b8';
    ctx.beginPath(); ctx.ellipse(s * 0.2, -s * 0.75, s * 0.55, s * 0.25, 0, 0, Math.PI * 2); ctx.fill();
    // Head
    ctx.fillStyle = '#d89b5b';
    ctx.beginPath(); ctx.arc(s * 1.05, -s * 1.55, s * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(s * 1.55, -s * 1.4, s * 0.35, s * 0.25, 0, 0, Math.PI * 2); ctx.fill();
    // Ear
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath(); ctx.ellipse(s * 0.8, -s * 1.5, s * 0.2, s * 0.42, 0.3 + step * 0.15, 0, Math.PI * 2); ctx.fill();
    // Eye, nose, collar
    ctx.fillStyle = '#1f130a';
    ctx.beginPath(); ctx.arc(s * 1.2, -s * 1.7, s * 0.08, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(s * 1.86, -s * 1.45, s * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = s * 0.14;
    ctx.beginPath(); ctx.arc(s * 1.0, -s * 1.5, s * 0.5, 1.6, 2.5); ctx.stroke();
    if (!d.carry && d.wag > 0) { // happy tongue
      ctx.fillStyle = '#f472b6';
      ctx.beginPath(); ctx.ellipse(s * 1.6, -s * 1.15, s * 0.1, s * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if (d.carry) this._drawToy(ctx, d.carry, d.carry.x, d.carry.y, this.r * 0.85, 1);
  },

  _drawHud(ctx, W, H) {
    ctx.save();
    ctx.textBaseline = 'top';
    ctx.font = `800 ${H / 13}px ui-rounded, system-ui, sans-serif`;
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 10;
    // Toys put away: a little drawn box + count, top left (the spoken prompt sits top centre).
    const label = this.kid ? `${this.done} / ${KID_TOYS}` : String(this.done);
    ctx.textAlign = 'left';
    const bs = H / 14, gx = 28;
    ctx.fillStyle = '#f59e0b';
    this._round(ctx, gx, 22 + bs * 0.25, bs, bs * 0.8, 6); ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(gx - 3, 22 + bs * 0.1, bs + 6, bs * 0.22);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, gx + bs * 1.3, 20);
    if (!this.kid && this.phase !== 'ready') {
      const s = Math.max(0, Math.ceil(this.timeLeft));
      ctx.textAlign = 'right';
      ctx.fillStyle = s <= 10 ? '#fbbf24' : '#fff';
      ctx.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, W - 90, 20);
    }
    if (this.bannerT > 0 && this.banner) {
      ctx.globalAlpha = Math.min(1, this.bannerT * 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${H / 7}px ui-rounded, system-ui, sans-serif`;
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 30;
      ctx.fillText(this.banner, W / 2, H * 0.3);
    }
    ctx.restore();
  },
};
