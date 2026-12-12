// One Euro filter: smooths jitter when still, stays responsive when moving fast.
// https://gery.casiez.net/1euro/

function alpha(cutoff, dt) {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

export class OneEuro {
  constructor(minCutoff = 1.5, beta = 0.01, dCutoff = 1) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.reset();
  }

  reset() {
    this.x = null;
    this.dx = 0;
    this.t = null;
  }

  filter(value, t) {
    if (this.x === null) {
      this.x = value;
      this.t = t;
      return value;
    }
    const dt = Math.max(1e-3, t - this.t);
    this.t = t;
    const d = (value - this.x) / dt;
    this.dx += alpha(this.dCutoff, dt) * (d - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += alpha(cutoff, dt) * (value - this.x);
    return this.x;
  }
}

// Smooths every landmark of one body. Units are frame pixels, so beta is per-pixel speed.
export class LandmarkFilter {
  constructor(count = 33, minCutoff = 1.5, beta = 0.01) {
    this.fx = Array.from({ length: count }, () => new OneEuro(minCutoff, beta));
    this.fy = Array.from({ length: count }, () => new OneEuro(minCutoff, beta));
  }

  reset() {
    this.fx.forEach((f) => f.reset());
    this.fy.forEach((f) => f.reset());
  }

  apply(points, t) {
    return points.map((p, i) => ({
      x: this.fx[i].filter(p.x, t),
      y: this.fy[i].filter(p.y, t),
      z: p.z, // Preserve pose depth for forward-reaching gestures.
      v: p.v,
    }));
  }
}

// Frame-rate independent exponential approach: move `current` toward `target` with time constant tau (s).
export function approach(current, target, dt, tau) {
  return current + (target - current) * (1 - Math.exp(-dt / tau));
}
