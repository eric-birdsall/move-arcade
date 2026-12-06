// Mirror-frame landmarks; all thresholds scale with the player's body.
export function wingPose(input) {
  const p = input.player;
  const m = p?.metrics;
  if (!p?.present || !m?.shouldersOk || !(m.scale > 0)) return null;
  const lm = p.lm;
  const ids = [11, 12, 15, 16];
  if (!lm || !ids.every(i => lm[i]?.v >= 0.6)) return null;
  const offsets = [0, 1].map(s => (lm[11 + s].y - lm[15 + s].y) / m.scale);
  const spread = Math.abs(lm[15].x - lm[16].x) / m.scale;
  return {
    down: offsets.every(y => y < -0.45),
    up: offsets.every(y => y > 0.18),
    glide: offsets.every(y => Math.abs(y) < 0.38) && spread > 1.9,
    flex: Math.max(-1, Math.min(1, (offsets[0] + offsets[1]) / 2)),
  };
}

export class FlapTracker {
  constructor() { this.armed = false; this.cooldown = 0; }
  update(pose, dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!pose) { this.armed = false; return false; }
    if (pose.down) this.armed = true;
    if (pose.up && this.armed && this.cooldown === 0) {
      this.armed = false;
      this.cooldown = 0.35;
      return true;
    }
    return false;
  }
}
