// Jungle Run: the path's layout and shared math, used by the race logic and the drawing.

export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const hash = (i, s = 0) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };

// ---------- 3D world ----------
export const EYE = 110;      // eye height on the ground
export const BACK = 90;      // camera sits this far behind the runner's body, so obstacles stay in view up close
export const LANE = -30;     // runner's lane (sideways); the frog races in the lane to the right
export const FROG_X = 95;
export const PATH = 170;     // half width of the dirt path
export const WALL = 560;     // jungle walls either side
export const ROOF = 640;     // leafy canopy overhead
export const DRAW = 3000;    // draw distance; haze reaches full at the end
export const NEAR = 10;
export const HAZE = [205, 228, 178];
export const SLOT = 110;     // scenery spacing along the path

const rgbCache = new Map();
function rgbOf(hex) {
  let v = rgbCache.get(hex);
  if (!v) {
    const n = parseInt(hex.slice(1), 16);
    v = hex.length === 4
      ? [((n >> 8) & 15) * 17, ((n >> 4) & 15) * 17, (n & 15) * 17]
      : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, v);
  }
  return v;
}
const fogK = (d) => clamp((d - 250) / (DRAW - 250), 0, 1) ** 0.85;
export function fogged(hex, d) {
  if (hex[0] !== '#') return hex;
  const k = fogK(d);
  if (k < 0.01) return hex;
  const c = rgbOf(hex);
  return `rgb(${Math.round(c[0] + (HAZE[0] - c[0]) * k)},${Math.round(c[1] + (HAZE[1] - c[1]) * k)},${Math.round(c[2] + (HAZE[2] - c[2]) * k)})`;
}
