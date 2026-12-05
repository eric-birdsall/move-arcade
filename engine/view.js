// The play space: a screen-shaped box in the camera frame that follows the player and is sized
// to their reach. The camera feed is drawn cropped to this box and hands are mapped through it,
// so your on-screen hand glow sits exactly on your real hand at any distance.

import { approach } from './filters.js';

// Box height in units of body scale (≈ shoulder width). Arms-out reaches the sides,
// hands straight up reach near the top, hands resting low drop below the bottom.
const BOX_HEIGHT = 2.4;
const BOX_RAISE = 0.2; // centre the box a little above the shoulders

export class PlaySpace {
  constructor() {
    this.box = null; // {x, y, w, h} in mirrored frame px
    this.scale = null; // smoothed body scale
    this.vw = 1280;
    this.vh = 720;
    this.W = 1;
    this.H = 1;
    this.full = true;
  }

  // Largest screen-shaped box that fits in the camera frame.
  fullBox() {
    const aspect = this.W / this.H;
    let w = this.vw, h = w / aspect;
    if (h > this.vh) { h = this.vh; w = h * aspect; }
    return { x: (this.vw - w) / 2, y: (this.vh - h) / 2, w, h };
  }

  setScale(scale) {
    this.scale = scale;
  }

  update({ player, vw, vh, W, H, dt, full, reach = 1, maxZoom = 3 }) {
    this.vw = vw; this.vh = vh; this.W = W; this.H = H; this.full = full;
    let target;
    const m = player?.present ? player.metrics : null;
    if (full || !this.scale) {
      target = this.fullBox();
    } else if (m) {
      // Body scale adapts slowly (e.g. the player steps closer or further back).
      this.scale = approach(this.scale, m.scale, dt, 1.5);
      const fb = this.fullBox();
      let h = BOX_HEIGHT * this.scale * reach;
      h = Math.min(Math.max(h, fb.h / maxZoom), fb.h);
      const w = h * (W / H);
      const cx = m.shoulderMid.x;
      const cy = m.shoulderMid.y - BOX_RAISE * this.scale;
      target = {
        x: Math.min(Math.max(cx - w / 2, 0), vw - w),
        y: Math.min(Math.max(cy - h / 2, 0), vh - h),
        w, h,
      };
    } else {
      target = this.box || this.fullBox();
    }

    if (!this.box) {
      this.box = { ...target };
    } else {
      // Size changes gently; position follows a bit faster.
      this.box.w = approach(this.box.w, target.w, dt, 0.8);
      this.box.h = approach(this.box.h, target.h, dt, 0.8);
      this.box.x = approach(this.box.x, target.x, dt, 0.35);
      this.box.y = approach(this.box.y, target.y, dt, 0.35);
    }
  }

  get zoom() {
    return this.box ? this.fullBox().h / this.box.h : 1;
  }

  toScreen(p) {
    const b = this.box;
    return { x: ((p.x - b.x) / b.w) * this.W, y: ((p.y - b.y) / b.h) * this.H };
  }

  toFrame(s) {
    const b = this.box;
    return { x: b.x + (s.x / this.W) * b.w, y: b.y + (s.y / this.H) * b.h };
  }

  // Draw the mirrored camera feed cropped to the play box.
  drawFeed(ctx, video) {
    const b = this.box;
    if (!b || video.readyState < 2) return;
    // Scale from frame px (our vw/vh) to the video's real pixels (they match for a real camera).
    const kx = (video.videoWidth || this.vw) / this.vw;
    const ky = (video.videoHeight || this.vh) / this.vh;
    const sx = (this.vw - b.x - b.w) * kx; // un-mirror
    ctx.save();
    ctx.translate(this.W, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, b.y * ky, b.w * kx, b.h * ky, 0, 0, this.W, this.H);
    ctx.restore();
  }
}
