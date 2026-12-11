// The play space: a screen-shaped box in the camera frame, placed and sized once when the player
// checks their spot (calibration), then held still: it does not follow the player around, so the
// background never pans or zooms during play. The camera feed is drawn cropped to this box and
// hands are mapped through it, so your on-screen hand glow sits exactly on your real hand.

// Box height in units of body scale (≈ shoulder width). Arms-out reaches the sides,
// hands straight up reach near the top, hands resting low drop below the bottom.
const BOX_HEIGHT = 2.4;
const BOX_RAISE = 0.2; // centre the box a little above the shoulders
// Whole-body box (bodyBox), in body scale from the shoulders: head plus jump room above, feet plus a margin below.
const BODY_ABOVE = 1.5;
const BODY_BELOW = 3.9;

export class PlaySpace {
  constructor() {
    this.box = null; // {x, y, w, h} in mirrored frame px
    this.scale = null; // body scale at calibration
    this.anchor = null; // shoulder midpoint at calibration (frame px)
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

  // Before the spot check (setup and menu): the camera's full height, so a 4:3 camera's extra
  // picture at the top and bottom is kept. A frame narrower than the screen shows dark bars at
  // the sides.
  setupBox() {
    const h = this.vh, w = h * (this.W / this.H);
    return { x: (this.vw - w) / 2, y: 0, w, h };
  }

  // Fix the box around where the player stood when calibrated. Called once per spot check.
  lock(metrics) {
    this.scale = metrics.scale;
    this.anchor = { ...metrics.shoulderMid };
  }

  // No live tracking: the box depends only on the calibration lock and settings, never on where
  // the player is this frame. It snaps (no animated pan/zoom).
  update({ vw, vh, W, H, full, reach = 1, maxZoom = 3 }) {
    this.vw = vw; this.vh = vh; this.W = W; this.H = H; this.full = full;
    if (full || !this.scale || !this.anchor) {
      this.box = this.setupBox();
      return;
    }
    const fb = this.fullBox();
    let h = BOX_HEIGHT * this.scale * reach;
    h = Math.min(Math.max(h, fb.h / maxZoom), fb.h);
    const w = h * (W / H);
    const cx = this.anchor.x;
    const cy = this.anchor.y - BOX_RAISE * this.scale;
    this.box = {
      x: Math.min(Math.max(cx - w / 2, 0), vw - w),
      y: Math.min(Math.max(cy - h / 2, 0), vh - h),
      w, h,
    };
  }

  // A screen-shaped box framing the whole standing player, head (with jump room) to feet, around
  // where they calibrated. For self-view pictures in games played with the legs: the play box
  // above is waist-up so hands can reach the screen edges.
  bodyBox() {
    const fb = this.fullBox();
    if (this.full || !this.scale || !this.anchor) return fb;
    const top = this.anchor.y - BODY_ABOVE * this.scale;
    const bottom = this.anchor.y + BODY_BELOW * this.scale;
    const h = Math.min(bottom - top, fb.h);
    const w = h * (this.W / this.H);
    return {
      x: Math.min(Math.max(this.anchor.x - w / 2, 0), this.vw - w),
      y: Math.min(Math.max((top + bottom) / 2 - h / 2, 0), this.vh - h),
      w, h,
    };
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
  // box: another crop instead of the play box, e.g. bodyBox().
  drawFeed(ctx, video, box) {
    if (video.readyState < 2) return;
    this.drawCrop(ctx, video, video.videoWidth, video.videoHeight, box);
  }

  // Draw any picture in raw (unmirrored) camera-frame layout, e.g. the video or the person
  // mask, mirrored and cropped to the play box. srcW/srcH are the picture's own pixel size.
  drawCrop(ctx, src, srcW, srcH, box = this.box) {
    const b = box;
    if (!b) return;
    // Scale from frame px (our vw/vh) to the picture's real pixels.
    const kx = (srcW || this.vw) / this.vw;
    const ky = (srcH || this.vh) / this.vh;
    // The box can reach past the frame (setupBox): draw only the part that's in it.
    const x0 = Math.max(0, b.x), x1 = Math.min(this.vw, b.x + b.w);
    const y0 = Math.max(0, b.y), y1 = Math.min(this.vh, b.y + b.h);
    if (x1 <= x0 || y1 <= y0) return;
    const fx = this.W / b.w, fy = this.H / b.h; // frame px → screen px
    ctx.save();
    ctx.translate(this.W, 0);
    ctx.scale(-1, 1);
    // Mirrored: frame x runs right to left on screen, so the frame's right edge (vw - x1) is drawn first.
    ctx.drawImage(src, (this.vw - x1) * kx, y0 * ky, (x1 - x0) * kx, (y1 - y0) * ky,
      (b.x + b.w - x1) * fx, (y0 - b.y) * fy, (x1 - x0) * fx, (y1 - y0) * fy);
    ctx.restore();
  }
}
