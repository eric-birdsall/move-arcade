// Hose Heroes: the street's layout and shared math, used by the game logic and the drawing.

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const hash = (i, s = 0) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };

// ---------- world ----------
export const EYE = 165;        // camera height on the truck's back platform
export const CAM_X = -25;      // the cannon sits a little left of the truck's middle
export const ROAD = 200;       // half width of the road
export const WALK = 300;       // sidewalk outer edge
export const HOUSE_X = 360;    // house fronts face the street here
export const HOUSE_D = 240;    // house depth away from the street
export const SPACING = 300;    // houses are centred at z = 300 i + 100
export const HOUSE_L = 220;    // house length along the street
const STOP_GAP = 1200;  // distance between stops
export const DRAW = 3400;
export const NEAR = 12;
export const HAZE = [214, 232, 240];
export const HOUSE_COLORS = ['#f2c48d', '#9fd0e8', '#f5e3a1', '#e9a6a0', '#b9dcb0', '#d9c2ea', '#f7f1e3'];
export const ROOF_COLORS = ['#b64a3c', '#4a5f86', '#6f5a4a', '#3f7a5c'];
export const FRIEND_COLORS = ['#eda15e', '#d3dce5', '#f0c278', '#8b6a4f'];

export const houseH = (i, side) => 190 + hash(i, side > 0 ? 3 : 4) * 50;
export const stopZ = (k) => SPACING * (2 + 4 * k) - 60;

const rgbCache = new Map();
export function rgbOf(hex) {
  let v = rgbCache.get(hex);
  if (!v) {
    const n = parseInt(hex.slice(1), 16);
    v = hex.length === 4 ? [((n >> 8) & 15) * 17, ((n >> 4) & 15) * 17, (n & 15) * 17] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, v);
  }
  return v;
}
const fogK = (d) => clamp((d - 400) / (DRAW - 400), 0, 1) ** 0.9;
export function fogged(hex, d) {
  const k = fogK(d);
  if (k < 0.01) return hex;
  const c = rgbOf(hex);
  return `rgb(${Math.round(c[0] + (HAZE[0] - c[0]) * k)},${Math.round(c[1] + (HAZE[1] - c[1]) * k)},${Math.round(c[2] + (HAZE[2] - c[2]) * k)})`;
}
