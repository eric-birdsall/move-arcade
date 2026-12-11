// Flashlight detector: finds a lit flashlight held in a hand, from camera pixels.
//
// A flashlight pointed roughly at the camera blows out the sensor: a small, round, white core of
// saturated pixels with darker surroundings. Each analysed frame:
//  1. Hot pixels: luma >= hot and every channel >= hot - tint (white, not a bright red shirt).
//  2. Blobs: 4-connected groups of hot pixels.
//  3. A blob is a lamp if it is big enough (minArea), not huge (maxFrac of the frame: a window or
//     a white wall is), fairly round and filled (fill = area / bbox area >= minFill, not long and thin), and brighter
//     than the ring around it by `contrast`.
//  4. Background lights: while a hand is tracked, a lamp far from every hand slowly marks its
//     pixels as static (about a second). A lamp whose
//     pixels are mostly static (a ceiling light, a window glint) is ignored even if a hand passes by.
//  5. A lamp within `reach` body units of a hand belongs to that hand. Each hand's on/off has
//     hysteresis: on after onFrames frames in a row with a lamp, off after offFrames without.
//     With no hand tracked, lights do not count: room lights must not trigger ON.
//
// Pure: works on an RGBA byte array, so tools/test-flashlight.mjs can feed it made-up frames.

export const DEFAULTS = {
  width: 320, // analysis width in px (height follows the screen's shape)
  hot: 235, // luma for a hot pixel
  tint: 40, // every channel at least hot - tint
  minArea: 6, // px at analysis size
  maxFrac: 0.04, // largest lamp, as a share of the frame
  minFill: 0.35,
  maxAspect: 4, // longest side / shortest side of the bounding box (a strip light is long and thin)
  contrast: 30, // core luma minus ring luma
  reach: 1.1, // body units (shoulder widths) from the hand point
  onFrames: 2,
  offFrames: 5,
};

export class FlashlightDetector {
  constructor(params = {}) {
    this.p = { ...DEFAULTS, ...params };
    this.w = 0;
    this.h = 0;
    this.hands = {
      left: { on: false, run: 0, miss: 0, lamp: null },
      right: { on: false, run: 0, miss: 0, lamp: null },
      loose: { on: false, run: 0, miss: 0, lamp: null },
    };
  }

  _size(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.mask = new Uint8Array(w * h);
    this.label = new Int32Array(w * h);
    this.stack = new Int32Array(w * h);
    this.static = new Float32Array(w * h);
  }

  // rgba: Uint8ClampedArray w*h*4. hands: [{side, x, y, visible}] in analysis px.
  // scale: one body unit (shoulder width) in analysis px.
  // Returns { blobs, lamps, hot, state: {left, right, loose}, on }.
  analyze(rgba, w, h, hands, scale) {
    const p = this.p;
    this._size(w, h);
    const { mask, label, stack } = this;
    const lumaMin = p.hot, chanMin = p.hot - p.tint;
    let hot = 0;
    for (let i = 0, j = 0; i < mask.length; i++, j += 4) {
      const r = rgba[j], g = rgba[j + 1], b = rgba[j + 2];
      const y = (r * 54 + g * 183 + b * 19) >> 8;
      const m = y >= lumaMin && r >= chanMin && g >= chanMin && b >= chanMin ? 1 : 0;
      mask[i] = m;
      hot += m;
    }

    // Connected blobs (4-neighbour flood fill).
    label.fill(0);
    const blobs = [];
    const maxArea = p.maxFrac * w * h;
    for (let start = 0; start < mask.length; start++) {
      if (!mask[start] || label[start]) continue;
      const id = blobs.length + 1;
      let sp = 0, area = 0, sx = 0, sy = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, lum = 0, stat = 0;
      stack[sp++] = start;
      label[start] = id;
      while (sp) {
        const i = stack[--sp];
        const x = i % w, y = (i / w) | 0;
        area++; sx += x; sy += y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        const j = i * 4;
        lum += (rgba[j] * 54 + rgba[j + 1] * 183 + rgba[j + 2] * 19) >> 8;
        stat += this.static[i];
        if (x > 0 && mask[i - 1] && !label[i - 1]) { label[i - 1] = id; stack[sp++] = i - 1; }
        if (x < w - 1 && mask[i + 1] && !label[i + 1]) { label[i + 1] = id; stack[sp++] = i + 1; }
        if (y > 0 && mask[i - w] && !label[i - w]) { label[i - w] = id; stack[sp++] = i - w; }
        if (y < h - 1 && mask[i + w] && !label[i + w]) { label[i + w] = id; stack[sp++] = i + w; }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      blobs.push({
        id, area, x: sx / area, y: sy / area, x0, y0, x1, y1,
        fill: area / (bw * bh), aspect: Math.max(bw, bh) / Math.min(bw, bh), luma: lum / area, staticness: stat / area,
        ring: 0, why: null, lamp: false, hand: null, dist: Infinity,
      });
    }

    // Score blobs. Ring = mean luma of non-hot pixels in a band around the bounding box.
    for (const b of blobs) {
      if (b.area < p.minArea) { b.why = 'small'; continue; }
      if (b.area > maxArea) { b.why = 'big'; continue; }
      if (b.fill < p.minFill || b.aspect > p.maxAspect) { b.why = 'shape'; continue; }
      const pad = Math.max(2, Math.round(Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.6));
      const rx0 = Math.max(0, b.x0 - pad), rx1 = Math.min(w - 1, b.x1 + pad);
      const ry0 = Math.max(0, b.y0 - pad), ry1 = Math.min(h - 1, b.y1 + pad);
      let sum = 0, n = 0;
      for (let y = ry0; y <= ry1; y++) {
        for (let x = rx0; x <= rx1; x++) {
          const inside = x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
          const i = y * w + x;
          if (inside || mask[i]) continue;
          const j = i * 4;
          sum += (rgba[j] * 54 + rgba[j + 1] * 183 + rgba[j + 2] * 19) >> 8;
          n++;
        }
      }
      b.ring = n ? sum / n : 0;
      if (b.luma - b.ring < p.contrast) { b.why = 'flat'; continue; }
      if (b.staticness > 0.5) { b.why = 'static'; continue; }
      b.lamp = true;
    }

    // Nearest hand within reach.
    // Close-up body scale can be enormous. Never let a hand claim lights across the room.
    const reachPx = this.reachPx = Math.min(p.reach * scale, Math.min(w, h) * 0.16);
    const seen = hands.filter((q) => q.visible);
    for (const b of blobs) {
      if (!b.lamp) continue;
      for (const q of seen) {
        const d = Math.hypot(b.x - q.x, b.y - q.y);
        if (d < b.dist) { b.dist = d; if (d <= reachPx) b.hand = q.side; }
      }
    }

    // Background learning: pixels of bright blobs far from every hand become static; everything
    // fades back (about 7 s at 30 fps), so a moved lamp is forgotten.
    const st = this.static;
    for (let i = 0; i < st.length; i++) st[i] *= 0.995;
    // Only while a hand is tracked: a flashlight in an untracked hand must not become background.
    for (const b of seen.length ? blobs : []) {
      if (b.area < p.minArea || b.hand || b.dist < reachPx * 1.5) continue;
      for (let y = b.y0; y <= b.y1; y++) {
        for (let x = b.x0; x <= b.x1; x++) {
          const i = y * w + x;
          if (label[i] === b.id) st[i] += (1 - st[i]) * 0.03;
        }
      }
    }

    const lamps = blobs.filter((b) => b.lamp);
    const best = (side) => lamps.filter((b) => b.hand === side).sort((a, c) => c.area - a.area)[0] || null;
    this._step('left', best('left'));
    this._step('right', best('right'));
    // Losing a hand must not promote a ceiling light or reflection to a flashlight.
    this._step('loose', null);

    const s = this.hands;
    return {
      blobs, lamps, hot,
      state: { left: s.left.on, right: s.right.on, loose: s.loose.on },
      on: s.left.on || s.right.on || s.loose.on,
    };
  }

  _step(side, lamp) {
    const s = this.hands[side];
    s.lamp = lamp;
    if (lamp) { s.run++; s.miss = 0; } else { s.miss++; s.run = 0; }
    if (!s.on && s.run >= this.p.onFrames) s.on = true;
    if (s.on && s.miss >= this.p.offFrames) s.on = false;
  }

  reset() {
    for (const s of Object.values(this.hands)) Object.assign(s, { on: false, run: 0, miss: 0, lamp: null });
    this.static?.fill(0);
  }
}
