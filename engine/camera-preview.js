// A small camera picture for a corner of the screen, so the player can see what the camera sees.
// Games that paint over the whole screen use it where stepping out of view breaks the game.
//
//   drawCameraPreview(ctx, engine, input, x, y, w, { ok, traces })  → the height drawn, or 0
//
// The picture is the whole camera frame, mirrored like the rest of the game. `traces` draws limbs on
// it: a list of [landmark ids, colour] (default: a white body). The border is green when `ok`, amber
// when not (e.g. the knees or the whole body are out of view). Nothing is drawn in the simulator
// (no camera) or when the Camera picture setting is Hidden.
import { settings } from './settings.js';

export const BODY_TRACES = [
  [[11, 12, 24, 23, 11], '#fff'],
  [[11, 13, 15], '#fff'], [[12, 14, 16], '#fff'],
  [[23, 25, 27], '#fff'], [[24, 26, 28], '#fff'],
];

// The preview's height for a given width, or 0 when it won't be drawn.
export function cameraPreviewHeight(engine, input, w) {
  const video = engine?.video, view = input.view;
  if (engine?.sim || settings.feed === 'off' || !(video?.readyState >= 2) || !(view?.vw > 0)) return 0;
  return (w * view.vh) / view.vw;
}

export function drawCameraPreview(c, engine, input, x, y, w, { ok = true, traces = BODY_TRACES } = {}) {
  const h = cameraPreviewHeight(engine, input, w);
  if (!h) return 0;
  const { video } = engine, view = input.view, r = Math.min(14, w * 0.08);
  const lm = input.player?.present ? input.player.lm : null;
  c.save();
  c.beginPath(); c.roundRect(x, y, w, h, r); c.clip();
  c.fillStyle = '#14283f'; c.fillRect(x, y, w, h);
  c.save(); c.translate(x + w, y); c.scale(-1, 1); c.drawImage(video, 0, 0, w, h); c.restore();
  if (lm) {
    const k = w / view.vw, seen = (i) => lm[i]?.v >= 0.5;
    c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = Math.max(3, w / 45);
    for (const [ids, color] of traces) {
      c.strokeStyle = color; c.beginPath();
      let on = false;
      for (const i of ids) {
        if (!seen(i)) { on = false; continue; }
        const px = x + lm[i].x * k, py = y + lm[i].y * k;
        if (on) c.lineTo(px, py); else c.moveTo(px, py);
        on = true;
      }
      c.stroke();
    }
  }
  c.restore();
  c.strokeStyle = ok ? '#7ed957' : '#ffc23d'; c.lineWidth = 4;
  c.beginPath(); c.roundRect(x, y, w, h, r); c.stroke();
  return h;
}
