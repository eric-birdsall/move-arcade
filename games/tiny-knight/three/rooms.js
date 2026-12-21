// Tiny Knight's rooms in 3D. Each room is { build(stage) → { scene, update(v, extra) } }.
// Layout follows the 2D rooms: an x given as a fraction of the screen width in draw.js becomes
// X(f) here, so the knight's path, the stars and the HUD stay where the 2D game expects them.
// v is the 2D view: { W, H, gy, kh, t, turn, landAge(i) }.

import {
  THREE, toy, roundedBox, mesh, box, ball, group, nightLights, nightSky, farCastle, magicArch,
  pennant, torch, paint, makeDragon, clamp, lerp, ease, TAU,
} from './kit.js';
import { COLOUR, ROOMS as R2 } from '../draw.js';

const phaseOf = (v) => v.turn.phase;
const after = (v) => ['outro', 'arrive', 'done'].includes(v.turn.phase);
const seg = (k, a, b) => clamp((k - a) / (b - a));
const bump = (k) => Math.sin(clamp(k) * Math.PI);

// the shared bits of every outdoor room: sky, far towers, lights, the exit arch, a planted pennant
function roomBase(st, { archX = 0.9, archZ = -0.45, archH = 1.35, land = true, castle = true } = {}) {
  const S = st.size, hk = S.H / S.kh;
  const X = (f) => st.wx(f * S.W), Y = (py) => st.wy(py);
  const scene = new THREE.Scene();
  nightSky(scene, { land });
  if (castle) farCastle(scene);
  const lights = nightLights(scene, { warmAt: [X(0.55), 2.4, 2.2] });
  const arch = magicArch(0.75, archH);
  arch.position.set(X(archX), 0, archZ);
  scene.add(arch);
  const flag = pennant(0.62); flag.visible = false; scene.add(flag);
  return { scene, X, Y, hk, lights, arch, flag, L: X(0) - 3, R: X(1) + 3 };
}

// ---------- indoor rooms: a stone hall with a brick back wall, lit in the room's colour ----------
let BRICK = null, FLAG = null;
function brickTex() {
  BRICK ||= paint(512, 256, (c, w, h) => {
    c.fillStyle = '#252350'; c.fillRect(0, 0, w, h);
    const bh = h / 4, bw = w / 4, shades = ['#3b3a6b', '#36346a', '#403e73'];
    for (let r = 0; r < 4; r++) for (let q = 0; q < 6; q++) {
      const x = (q - (r % 2) * 0.5) * bw;
      c.fillStyle = shades[(r * 3 + q) % 3];
      c.beginPath(); c.roundRect(x + 4, r * bh + 4, bw - 8, bh - 8, 10); c.fill();
    }
  });
  BRICK.wrapS = BRICK.wrapT = THREE.RepeatWrapping; BRICK.repeat.set(15, 8);
  return BRICK;
}
function flagTex() {
  FLAG ||= paint(256, 256, (c, w) => {
    c.fillStyle = '#3f3a36'; c.fillRect(0, 0, w, w);
    const n = 2, s = w / n, shades = ['#57534e', '#4e4a45', '#5f5a55', '#524d48'];
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) { c.fillStyle = shades[(r * 2 + q) % 4]; c.beginPath(); c.roundRect(q * s + 4, r * s + 4, s - 8, s - 8, 14); c.fill(); }
  });
  FLAG.wrapS = FLAG.wrapT = THREE.RepeatWrapping; FLAG.repeat.set(20, 2.25);
  return FLAG;
}
function hall(st, tint, { archX = 0.86, archY = 0, archH = 1.35, archW = 0.75, wallZ = -1.3, floor = 0, dark = false } = {}) {
  const S = st.size, hk = S.H / S.kh;
  const X = (f) => st.wx(f * S.W), Y = (py) => st.wy(py);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x15133a);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 12), new THREE.MeshStandardMaterial({ map: brickTex(), roughness: 0.95 }));
  wall.position.set(0, 5, wallZ); wall.receiveShadow = true;
  scene.add(wall);
  const fm = floor ? toy(floor, { rough: 0.15, metal: 0.1 }) : new THREE.MeshStandardMaterial({ map: flagTex(), roughness: 0.9 });
  scene.add(mesh(new THREE.BoxGeometry(40, 2, 3.2 - wallZ), fm, { y: -1, z: (wallZ + 3.2) / 2, receive: true, shadow: false }));
  const lights = nightLights(scene, { warm: new THREE.Color(tint).lerp(new THREE.Color(0xffe0b0), 0.35), warmAt: [0, 2.6, 2.4] });
  lights.key.intensity = 9; lights.key.distance = 12;
  if (dark) { lights.hemi.intensity = 0.18; lights.moon.intensity = 0.15; lights.key.intensity = 0.4; }
  const arch = magicArch(archW, archH);
  arch.position.set(X(archX), archY, -0.45);
  scene.add(arch);
  const flag = pennant(0.62); flag.visible = false; scene.add(flag);
  return { scene, X, Y, hk, lights, arch, flag, L: X(0) - 3, R: X(1) + 3, wallZ };
}

// The pennant the knight plants on arriving (2D draws it at k 0.22–0.3 of the arrive phase).
function plantedFlag(base, v, endX, colour, y = 0) {
  const t = v.turn, k = t.phase === 'arrive' ? t.t / 3.2 : 0;
  base.flag.visible = t.phase === 'arrive' && k >= 0.22 && k < 0.3;
  if (base.flag.visible) { base.flag.position.set(endX + 0.25, y, 0); base.flag.userData.set(colour, v.t * 4); }
}

// ---------- little parts ----------
let STAR_GEO = null;
function starGeo() {
  if (STAR_GEO) return STAR_GEO;
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.45 : 1, a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  STAR_GEO = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 2 });
  STAR_GEO.center();
  return STAR_GEO;
}
// A chunky star that glows gold when lit and is a dim ghost when not.
function starProp(size, { flat = false } = {}) {
  const m = new THREE.Mesh(starGeo(), new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0, roughness: 0.45, transparent: true }));
  m.scale.setScalar(size);
  if (flat) m.rotation.x = -Math.PI / 2;
  m.userData.set = (lit) => {
    lit = clamp(lit);
    m.material.color.setHex(lit > 0.5 ? 0xfde047 : 0xe7e5e4);
    m.material.emissiveIntensity = 0.9 * lit;
    m.material.opacity = 0.35 + 0.65 * lit;
  };
  m.userData.set(0);
  return m;
}
// a soft additive glow ball
function glowBall(r, color = 0xfde047) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  return m;
}
// A rod between two points (rope, chain, spoon handle). set(a, b) with {x, y, z}.
const UP = new THREE.Vector3(0, 1, 0), TMP = new THREE.Vector3();
function rod(r, color, opts = {}) {
  const m = mesh(new THREE.CylinderGeometry(r, r, 1, 8), toy(color, opts), { shadow: opts.shadow ?? true });
  m.userData.set = (a, b) => {
    TMP.set(b.x - a.x, b.y - a.y, (b.z ?? 0) - (a.z ?? 0));
    const len = Math.max(1e-4, TMP.length());
    m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, ((a.z ?? 0) + (b.z ?? 0)) / 2);
    m.scale.set(1, len, 1);
    m.quaternion.setFromUnitVectors(UP, TMP.divideScalar(len));
  };
  return m;
}
// A rope through points: a chain of rods.
function rope(scene, n, r = 0.012, color = 0xe7e5e4) {
  const rods = Array.from({ length: n }, () => { const m = rod(r, color, { shadow: false }); scene.add(m); return m; });
  return (pts) => rods.forEach((m, i) => { m.visible = i < pts.length - 1; if (m.visible) m.userData.set(pts[i], pts[i + 1]); });
}
const qcurve = (a, c, b, n = 8) => Array.from({ length: n + 1 }, (_, i) => {
  const k = i / n, u = 1 - k;
  return { x: u * u * a.x + 2 * u * k * c.x + k * k * b.x, y: u * u * a.y + 2 * u * k * c.y + k * k * b.y, z: u * u * (a.z ?? 0) + 2 * u * k * (c.z ?? 0) + k * k * (b.z ?? 0) };
});
// A letter floating in the air (snores, a question mark).
function letter(ch, color = '#e9d5ff', size = 0.16) {
  const tex = paint(128, 128, (c, w) => { c.font = '800 100px ui-rounded, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(ch, w / 2, w / 2 + 6); });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.setScalar(size * 1.3);
  return s;
}
// Ground: earth with a grass (or dirt) cap, top at y = 0, from x0 to x1.
function ground(scene, x0, x1, { top = 0x22c55e, earth = 0x7c4a2d, zBack = -3.2, zFront = 0.9 } = {}) {
  const w = x1 - x0, cx = (x0 + x1) / 2, depth = zFront - zBack, zc = (zBack + zFront) / 2;
  scene.add(mesh(roundedBox(w, 1.4, depth, 0.12), toy(earth, { rough: 0.9 }), { x: cx, y: -0.78, z: zc, receive: true }));
  scene.add(mesh(roundedBox(w + 0.04, 0.16, depth + 0.04, 0.07), toy(top, { rough: 0.85 }), { x: cx, y: -0.08, z: zc, receive: true }));
}
// Water between two banks; returns update(t).
function water(scene, x0, x1, { zBack = -3.2, zFront = 0.9 } = {}) {
  const depth = zFront - zBack, zc = (zBack + zFront) / 2;
  scene.add(mesh(roundedBox(x1 - x0, 0.6, depth, 0.05), toy(0x0c4a6e, { rough: 0.9 }), { x: (x0 + x1) / 2, y: -0.62, z: zc, shadow: false, receive: true }));
  const wg = new THREE.PlaneGeometry(x1 - x0, depth, 40, 24);
  wg.rotateX(-Math.PI / 2);
  scene.add(mesh(wg, new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.88 }), { x: (x0 + x1) / 2, y: -0.16, z: zc, shadow: false, receive: true }));
  const base = Float32Array.from(wg.attributes.position.array);
  return (t) => {
    const p = wg.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = base[i * 3], z = base[i * 3 + 2]; p.setY(i, Math.sin(x * 4 + t * 2) * 0.02 + Math.sin(z * 3 + t * 1.3) * 0.015); }
    p.needsUpdate = true; wg.computeVertexNormals();
  };
}
// A castle wall with battlements, its front face at z = front.
function castleWall(scene, x0, x1, h, { front = -0.5, depth = 0.7, color = 0x78716c } = {}) {
  const z = front - depth / 2;
  scene.add(mesh(roundedBox(x1 - x0, h, depth, 0.08), toy(color, { rough: 0.85 }), { x: (x0 + x1) / 2, y: h / 2, z, receive: true }));
  for (let x = x0 + 0.15; x < x1; x += 0.42) scene.add(box(0.24, 0.24, depth, color, { x, y: h + 0.11, z, rough: 0.85 }));
  const lineMat = toy(0x6b645e, { rough: 0.9 });
  for (let y = 0.35; y < h; y += 0.35) scene.add(mesh(new THREE.BoxGeometry(x1 - x0, 0.015, 0.02), lineMat, { x: (x0 + x1) / 2, y, z: front + 0.01, shadow: false }));
}
// A closed wooden door filling an arch, fading away as it opens.
function archDoor(scene, x, y, { w = 0.75, h = 1.35, z = -0.4 } = {}) {
  const mat = toy(0x7c3a12, { rough: 0.8, own: true });
  const g = new THREE.Group();
  const r = w / 2, s = new THREE.Shape();
  s.moveTo(-r, 0); s.lineTo(-r, h - r); s.absarc(0, h - r, r, Math.PI, 0, true); s.lineTo(r, 0); s.closePath();
  g.add(mesh(new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }), mat));
  for (const yy of [0.3, 0.8]) g.add(mesh(new THREE.BoxGeometry(w, 0.06, 0.03), mat, { y: yy, z: 0.07 }));
  g.position.set(x, y, z);
  scene.add(g);
  g.userData.set = (open) => { g.visible = open < 1; mat.transparent = open > 0; mat.opacity = 1 - open; };
  return g;
}
// The golden shine on things the child is earning.
const hintGlow = (v, j) => (phaseOf(v) === 'input' ? (v.turn.stars > j ? 1 : 0.45 + 0.35 * Math.sin(v.t * 4 + j)) : 0);
const gold = (o = {}) => toy(0xfacc15, { metal: 0.55, rough: 0.35, emissive: 0xf59e0b, own: true, ...o });

export const ROOMS3D = {
  // The moat: the knight on the left bank, two stepping stones, the far bank with the castle wall.
  moat: {
    P: [0.16, 0.4, 0.56, 0.78],
    build(st) {
      const b = roomBase(st), { scene, X } = b;
      const wx0 = X(0.28), wx1 = X(0.68), L = X(0) - 3, R = X(1) + 3;
      const zBack = -3.2, zFront = 0.9, depth = zFront - zBack, zc = (zBack + zFront) / 2;
      // banks: earth with a grass cap
      for (const [x0, x1] of [[L, wx0], [wx1, R]]) {
        const w = x1 - x0, cx = (x0 + x1) / 2;
        scene.add(mesh(roundedBox(w, 1.4, depth, 0.12), toy(0x7c4a2d, { rough: 0.9 }), { x: cx, y: -0.78, z: zc, receive: true }));
        scene.add(mesh(roundedBox(w + 0.04, 0.16, depth + 0.04, 0.07), toy(0x22c55e, { rough: 0.85 }), { x: cx, y: -0.08, z: zc, receive: true }));
      }
      // a few grass tufts and a little reed clump for toy charm
      for (const [x, z] of [[X(0.06), -0.8], [X(0.22), -1.6], [X(0.74), -1.4], [X(0.05), 0.9]]) {
        for (let q = 0; q < 3; q++) { const p = mesh(new THREE.CapsuleGeometry(0.025, 0.12, 4, 8), toy(0x16a34a), { x: x + q * 0.05, y: 0.08, z }); p.rotation.z = (q - 1) * 0.3; scene.add(p); }
      }
      // water: a gently waving sheet over a deep blue bed
      scene.add(mesh(roundedBox(wx1 - wx0, 0.6, depth, 0.05), toy(0x0c4a6e, { rough: 0.9 }), { x: (wx0 + wx1) / 2, y: -0.62, z: zc, shadow: false, receive: true }));
      const wg = new THREE.PlaneGeometry(wx1 - wx0, depth, 40, 24);
      wg.rotateX(-Math.PI / 2);
      const water = mesh(wg, new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.88 }), { x: (wx0 + wx1) / 2, y: -0.16, z: zc, shadow: false, receive: true });
      scene.add(water);
      const wBase = Float32Array.from(wg.attributes.position.array);
      // stepping stones (tops at floor level) and a glow on each landing spot
      const P = this.P, targets = [P[1], P[2], P[3]];
      const stones = [P[1], P[2]].map((f) => {
        const s = mesh(new THREE.SphereGeometry(1, 28, 16), toy(0xb8b2ac, { rough: 0.8, emissive: 0xfde047, own: true }), { x: X(f), y: -0.1, z: 0, receive: true });
        s.scale.set(0.3, 0.1, 0.26);
        scene.add(s);
        return s;
      });
      const glows = targets.map((f) => {
        const g = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
        g.rotation.x = -Math.PI / 2; g.position.set(X(f), 0.012, 0);
        scene.add(g);
        return g;
      });
      // ripple rings after each landing (the only effect here)
      const ripples = targets.map((f) => {
        const r = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }));
        r.rotation.x = -Math.PI / 2; r.position.set(X(f), -0.12, 0); r.visible = false;
        scene.add(r);
        return r;
      });
      // the castle wall on the far bank, with battlements and two torches by the arch
      const cw0 = X(0.76), cw1 = R, wallH = 2.1;
      scene.add(mesh(roundedBox(cw1 - cw0, wallH, 0.7, 0.08), toy(0x78716c, { rough: 0.85 }), { x: (cw0 + cw1) / 2, y: wallH / 2, z: -0.85, receive: true }));
      for (let x = cw0 + 0.15; x < cw1; x += 0.42) scene.add(box(0.24, 0.24, 0.7, 0x78716c, { x, y: wallH + 0.11, z: -0.85, rough: 0.85 }));
      // stone lines on the wall
      const lineMat = toy(0x6b645e, { rough: 0.9 });
      for (let y = 0.35; y < wallH; y += 0.35) scene.add(mesh(new THREE.BoxGeometry(cw1 - cw0, 0.015, 0.02), lineMat, { x: (cw0 + cw1) / 2, y, z: -0.49, shadow: false }));
      const torches = [X(0.9) - 0.6, X(0.9) + 0.6].map((x) => { const t = torch(); t.position.set(x, 1.15, -0.45); scene.add(t); return t; });
      b.arch.position.z = -0.48;

      return {
        scene,
        update(v) {
          const { t, turn } = v;
          // water waves
          const p = wg.attributes.position;
          for (let i = 0; i < p.count; i++) { const x = wBase[i * 3], z = wBase[i * 3 + 2]; p.setY(i, Math.sin(x * 4 + t * 2) * 0.02 + Math.sin(z * 3 + t * 1.3) * 0.015); }
          p.needsUpdate = true; wg.computeVertexNormals();
          // landing spots glow in sequence while it's the child's turn, then light up as landed
          const glowI = Math.floor(t * 1.6) % 3;
          targets.forEach((f, j) => {
            const lit = phaseOf(v) === 'input' ? (j === glowI ? 1 : 0.25) + (turn.stars > j ? 0.6 : 0) : turn.landed > j ? 0.7 : 0.2;
            glows[j].material.opacity = 0.55 * clamp(lit);
            if (stones[j]) stones[j].material.emissiveIntensity = 0.45 * clamp(lit);
          });
          ripples.forEach((r, j) => {
            const age = j < turn.landed ? v.landAge(j) : 99;
            r.visible = age < 1.2;
            if (r.visible) { r.scale.setScalar(1 + age * 1.6); r.material.opacity = 0.7 * (1 - age / 1.2); }
          });
          for (const tc of torches) tc.userData.update(t);
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(P[3]), COLOUR.moat);
        },
      };
    },
  },

  // The gatehouse: four big stairs up to the arch, a torch above each that lights as he climbs.
  gatehouse: {
    build(st) {
      const R = R2.gatehouse, b0 = st.size, sh = 0.065 * (b0.H / b0.kh);
      const b = hall(st, 0xfb923c, { archY: 4 * sh }), { scene, X } = b;
      for (let i = 0; i < 4; i++) {
        const x0 = X(R.sx0 + i * R.sw), x1 = i === 3 ? b.R : X(R.sx0 + (i + 1) * R.sw), h = (i + 1) * sh;
        scene.add(box(x1 - x0 + 0.004, h, 1.9, i % 2 ? 0x78716c : 0x8a837d, { x: (x0 + x1) / 2, y: h / 2, z: -0.35, r: 0.03, receive: true }));
        scene.add(box(x1 - x0 + 0.004, 0.03, 1.9, 0xa8a29e, { x: (x0 + x1) / 2, y: h, z: -0.35, r: 0.01, shadow: false }));
      }
      const T = [0, 1, 2, 3].map((i) => {
        const x = X(R.sx0 + (i + 0.5) * R.sw), y = (i + 1) * sh + 0.33 * b.hk;
        const tc = torch(); tc.position.set(x, y, b.wallZ + 0.08); scene.add(tc);
        const g = glowBall(0.17); g.position.set(x, y + 0.24, b.wallZ + 0.15); scene.add(g);
        return { tc, g };
      });
      return {
        scene,
        update(v) {
          const { t, turn } = v;
          T.forEach(({ tc, g }, i) => {
            const lit = turn.landed > i || ['arrive', 'done'].includes(phaseOf(v));
            tc.userData.update(t, lit ? 1 : 0);
            g.material.opacity = !lit && phaseOf(v) === 'input' && turn.stars > i ? 0.35 : 0;
          });
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(R.sx0 + 3.5 * R.sw), COLOUR.gatehouse, 4 * sh);
        },
      };
    },
  },

  // The low tunnel: a thick mossy ceiling and two gates swinging on chains.
  tunnel: {
    build(st) {
      const R = R2.tunnel, b = hall(st, 0x4ade80, { archX: 0.9, archH: 1.2 }), { scene, X } = b;
      const ceil = 1.25, front = 0.35;
      const ct = brickTex().clone(); ct.repeat.set(15, 1.1); ct.needsUpdate = true;
      scene.add(mesh(roundedBox(40, 3, front - b.wallZ, 0.06), new THREE.MeshStandardMaterial({ map: ct, color: 0xb8aab0, roughness: 0.95 }), { y: ceil + 1.5, z: (front + b.wallZ) / 2, shadow: false }));
      b.lights.key.position.set(0, 1.0, 2.2); b.lights.moon.castShadow = false;
      const fill = new THREE.PointLight(0x86efac, 5, 9, 1.6); fill.position.set(0, 0.9, 2.5); scene.add(fill);
      const lump = toy(0x3f3a36, { rough: 0.9 }), moss = toy(0x15803d, { rough: 0.9 });
      for (let x = b.L; x < b.R; x += 0.5) {
        const m = mesh(new THREE.SphereGeometry(0.21, 16, 10, 0, TAU, Math.PI / 2, Math.PI / 2), lump, { x, y: ceil, z: front - 0.15, shadow: false });
        m.scale.set(1, 0.8, 0.7); scene.add(m);
      }
      for (let x = b.L + 0.12; x < b.R; x += 0.7) { const m = ball(0.13, 0x15803d, { x, y: ceil, z: front - 0.02, shadow: false }); m.material = moss; m.scale.set(1, 0.35, 0.8); scene.add(m); }
      const G = R.G.map((gx) => {
        const piv = new THREE.Group(); piv.position.set(X(gx), ceil, 0);
        const chain = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.27, 6), toy(0xa8a29e, { metal: 0.4 }), { y: -0.135 });
        const plankMat = toy(0x78350f, { rough: 0.8, emissive: 0xfde047, own: true });
        const plank = mesh(roundedBox(0.4, 0.34, 0.07, 0.03), plankMat, { y: -0.27 - 0.17 });
        piv.add(chain, plank);
        for (const d of [-0.12, 0, 0.12]) piv.add(box(0.03, 0.34, 0.08, 0xa16207, { x: d, y: -0.44, shadow: false }));
        for (const yy of [0.06, 0.22]) piv.add(box(0.42, 0.035, 0.09, 0x57534e, { y: -0.27 - yy - 0.02, shadow: false }));
        scene.add(piv);
        return { piv, plankMat };
      });
      return {
        scene,
        update(v) {
          const { t, turn } = v;
          G.forEach(({ piv, plankMat }, j) => {
            const passed = turn.landed > j || phaseOf(v) === 'arrive';
            piv.rotation.z = Math.sin(t * 2.2 + j * 1.7) * (passed ? 0.15 : 0.32);
            plankMat.emissiveIntensity = phaseOf(v) === 'input' && turn.stars > j ? 0.45 : 0;
          });
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(R.X[2]), COLOUR.tunnel);
        },
      };
    },
  },

  // The clock tower: a lift between two rails, bells swinging past, a big clock on the wall.
  clock: {
    build(st) {
      const R = R2.clock, hk = st.size.H / st.size.kh, L = [0, 0.2 * hk, 0.4 * hk];
      const b = hall(st, 0xc084fc, { archY: L[2], archH: 1.3 }), { scene, X } = b, cx = X(R.cx);
      // clock face and two gears on the back wall
      const fx = X(0.72), fy = st.wy(st.size.H * 0.63), fr = 0.13 * hk, wz = b.wallZ;
      const gears = [[fx - fr * 1.1, fy - fr * 0.9, fr * 0.45, 1], [fx + fr * 1.15, fy + fr * 0.6, fr * 0.35, -1.3]].map(([x, y, r, sp]) => {
        const g = new THREE.Group(); g.position.set(x, y, wz + 0.05);
        const m = toy(0x7c3aed, { rough: 0.6 });
        const disc = mesh(new THREE.CylinderGeometry(r, r, 0.06, 24), m); disc.rotation.x = Math.PI / 2; g.add(disc);
        for (let q = 0; q < 10; q++) { const a = (q / 10) * TAU, tth = mesh(new THREE.BoxGeometry(r * 0.24, r * 0.32, 0.06), m, { x: Math.cos(a) * r * 1.05, y: Math.sin(a) * r * 1.05 }); tth.rotation.z = a + Math.PI / 2; g.add(tth); }
        scene.add(g);
        return { g, sp };
      });
      const face = mesh(new THREE.CylinderGeometry(fr, fr, 0.08, 40), toy(0xede9fe), { x: fx, y: fy, z: wz + 0.12 }); face.rotation.x = Math.PI / 2; scene.add(face);
      const rim = mesh(new THREE.TorusGeometry(fr, 0.035, 10, 40), toy(0x6d28d9), { x: fx, y: fy, z: wz + 0.16 }); scene.add(rim);
      for (let q = 0; q < 12; q++) { const a = (q / 12) * TAU; scene.add(box(0.025, 0.07, 0.02, 0x6d28d9, { x: fx + Math.cos(a) * fr * 0.84, y: fy + Math.sin(a) * fr * 0.84, z: wz + 0.17, shadow: false })); }
      const hand = (len) => { const h = new THREE.Group(); h.position.set(fx, fy, wz + 0.18); h.add(box(0.035, len, 0.02, 0x6d28d9, { y: len / 2, shadow: false })); scene.add(h); return h; };
      const hourH = hand(fr * 0.5), minH = hand(fr * 0.75);
      // exit platform at the top, rails and the lift
      scene.add(box(b.R - (cx + 0.12 * hk), 0.16, 1.9, 0x57534e, { x: (b.R + cx + 0.12 * hk) / 2, y: L[2] - 0.08, z: -0.35, r: 0.03, receive: true }));
      for (const d of [-1, 1]) scene.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, L[2] + 1.6, 8), toy(0xa8a29e, { metal: 0.4 }), { x: cx + d * 0.11 * hk, y: (L[2] + 1.6) / 2, z: -0.35 }));
      const lift = new THREE.Group(); scene.add(lift);
      lift.add(box(0.22 * hk, 0.12, 0.7, 0xa16207, { x: 0, y: -0.06, receive: true }));
      const hangers = [-1, 1].map((d) => { const r = rod(0.012, 0x78716c); lift.add(r); r.userData.set({ x: d * 0.1 * hk, y: 0, z: -0.3 }, { x: 0, y: 1.5, z: -0.3 }); return r; });
      void hangers;
      // bells
      const bellGeo = new THREE.LatheGeometry([[0, 0.12], [0.06, 0.12], [0.08, 0.05], [0.1, -0.04], [0.15, -0.09], [0.15, -0.1], [0, -0.1]].map(([x, y]) => new THREE.Vector2(x, y)), 24);
      const bells = [0, 1].map(() => {
        const mat = toy(0xeab308, { metal: 0.6, rough: 0.35, emissive: 0xfde047, own: true });
        const g = mesh(bellGeo, mat); g.add(ball(0.03, 0x92400e, { y: -0.12, shadow: false }));
        const r = rod(0.008, 0xd6d3d1); scene.add(g, r);
        return { g, r, mat };
      });
      const arrowMat = toy(0xfde047, { emissive: 0xfbbf24, glow: 1, own: true });
      const arrow = mesh(new THREE.ConeGeometry(0.12, 0.2, 16), arrowMat, { shadow: false }); scene.add(arrow);
      return {
        scene,
        update(v) {
          const { t, turn } = v, kh = v.kh;
          gears.forEach(({ g, sp }) => { g.rotation.z = -t * 0.4 * sp; });
          hourH.rotation.z = -(t * 0.1 - 1.5) - Math.PI / 2; minH.rotation.z = -(t * 1.2) - Math.PI / 2;
          const ly = st.wy(R.lift(v)); lift.position.set(cx, ly, 0);
          const Lp = R.L(v), { i, k } = turn.play;
          bells.forEach(({ g, r, mat }, j) => {
            const by = st.wy((Lp[j] + Lp[j + 1]) / 2 - kh * 0.55);
            const act = turn.actions[j];
            let off = Math.sin(t * 1.8 + j * 2) * 0.42;
            if (act && (i > j || (i === j && k > 0.15) || after(v))) off = (-act.dir || 1) * (0.36 + 0.08 * Math.sin(t * 7));
            g.position.set(cx + off, by - 0.02, 0.05);
            r.userData.set({ x: cx + off * 0.4, y: by + 0.55, z: 0.05 }, { x: cx + off, y: by + 0.1, z: 0.05 });
            mat.emissiveIntensity = phaseOf(v) === 'input' && turn.stars > j ? 0.6 : 0;
          });
          const need = turn.nextSide;
          arrow.visible = !!need;
          if (need) { arrow.position.set(cx + need * 0.75, ly + 0.6, 0); arrow.rotation.z = -need * Math.PI / 2; arrowMat.emissiveIntensity = 0.6 + 0.4 * Math.sin(t * 6); }
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, cx, COLOUR.clock, L[2]);
        },
      };
    },
  },

  // The brick wall: three glowing bricks fill a doorway in a red wall; each punch knocks one out.
  wall: {
    build(st) {
      const R = R2.wall, b = hall(st, 0xf87171), { scene, X } = b, hk = b.hk;
      const x0 = X(R.wx), ww = 0.12 * hk, bh = 0.36, cx = x0 + ww / 2, hole = bh * 3, top = 5;
      scene.add(box(ww, top - hole, 1.9, 0x7f1d1d, { x: cx, y: (top + hole) / 2, z: -0.35, r: 0.03, receive: true }));
      for (let y = hole + bh * 0.6; y < top; y += bh * 0.6) scene.add(box(ww + 0.01, 0.02, 1.91, 0x450a0a, { x: cx, y, z: -0.35, shadow: false, r: 0.005 }));
      const bricks = [0, 1, 2].map((q) => {
        const mat = toy(0xfbbf24, { rough: 0.5, emissive: 0xfde047, own: true });
        const m = mesh(roundedBox(ww - 0.04, bh - 0.04, 1.8, 0.04), mat, { receive: true });
        scene.add(m);
        return { m, mat, y: bh * (q + 0.5) };
      });
      const bonks = [0, 1, 2].map(() => { const s = starProp(0.06); s.material.emissive.setHex(0xfde047); scene.add(s); return s; });
      return {
        scene,
        update(v) {
          const { t, turn } = v;
          bricks.forEach(({ m, mat, y }, q) => {
            const n = R.order.indexOf(q);
            let dx = 0, dy = 0, rot = 0, alpha = 1;
            if (turn.landed > n) { const age = v.landAge(n); dx = age * 0.9 * hk; dy = age * 0.3 * hk - age * age * 1.2 * hk; rot = age * 6; alpha = clamp(1 - age / 0.9); }
            m.visible = alpha > 0;
            m.position.set(cx + dx, y + dy, -0.35 + dx * 0.12); m.rotation.z = -rot;
            mat.transparent = alpha < 1; mat.opacity = alpha;
            mat.emissiveIntensity = 0.25 + 0.2 * Math.sin(t * 4 + q) + (phaseOf(v) === 'input' && turn.stars > n ? 0.4 : 0);
          });
          bonks.forEach((s, j) => {
            const age = j < turn.landed ? v.landAge(j) : 99;
            s.visible = age < 0.5;
            if (s.visible) { s.position.set(x0 - 0.05, bh * (R.order[j] + 0.5), 0.6); s.scale.setScalar(0.12 * (1 + age * 2)); s.material.opacity = 1 - age * 2; s.material.emissiveIntensity = 1; }
          });
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(R.kx), COLOUR.wall);
        },
      };
    },
  },

  // The wing room: a golden bird over the arch, its wings folded over the doorway; star cords lift them.
  wing: {
    build(st) {
      const R = R2.wing, b = hall(st, 0xfacc15, { archX: R.sx, archW: 0.8, archH: 1.4 }), { scene, X } = b;
      const sx = X(R.sx), top = 1.55, z = -0.45;
      const goldM = toy(0xfacc15, { metal: 0.55, rough: 0.35 });
      scene.add(box(1.2, 0.12, 0.3, 0xca8a04, { x: sx, y: top - 0.01, z, metal: 0.4 }));
      const body = mesh(new THREE.SphereGeometry(1, 24, 16), goldM, { x: sx, y: top + 0.32, z }); body.scale.set(0.32, 0.36, 0.28); scene.add(body);
      scene.add(mesh(new THREE.SphereGeometry(0.2, 20, 14), goldM, { x: sx, y: top + 0.78, z }));
      const beak = mesh(new THREE.ConeGeometry(0.06, 0.16, 12), toy(0xf97316), { x: sx - 0.25, y: top + 0.76, z }); beak.rotation.z = Math.PI / 2; scene.add(beak);
      for (const dz of [-0.12, 0.12]) scene.add(ball(0.03, 0x1c1917, { x: sx - 0.1, y: top + 0.82, z: z + dz, shadow: false }));
      for (let q = 0; q < 3; q++) { const c = ball(1, 0xfde68a, { x: sx + (q - 1) * 0.07, y: top + 1.0, z }); c.scale.set(0.03, 0.08, 0.03); c.rotation.z = -(q - 1) * 0.4; scene.add(c); }
      const wings = [-1, 1].map((d) => {
        const s = new THREE.Shape();
        s.moveTo(0, 0); s.quadraticCurveTo(d * 0.45, -0.4, d * 0.12, -1.55); s.lineTo(-d * 0.18, -1.45); s.quadraticCurveTo(-d * 0.02, -0.6, 0, 0);
        const piv = new THREE.Group(); piv.position.set(sx + d * 0.22, top + 0.45, -0.22);
        const w = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 }), goldM);
        piv.add(w);
        for (let f = 1; f < 5; f++) piv.add(box(0.14, 0.02, 0.02, 0xa16207, { x: d * 0.05, y: -0.25 * f - 0.05, z: 0.08, shadow: false }));
        scene.add(piv);
        return { piv, d };
      });
      const cords = R.X.map((f) => {
        const r = rod(0.012, 0xfef3c7); scene.add(r);
        const s = starProp(0.09); scene.add(s);
        return { x: X(f), r, s };
      });
      return {
        scene,
        update(v) {
          const { t, turn } = v;
          wings.forEach(({ piv, d }, j) => { piv.rotation.z = d * lerp(0.08, 2.1, R.open(v, j)); });
          cords.forEach(({ x, r, s }, j) => {
            const pull = R.pull(v, j), done = R.open(v, j) >= 1;
            const hy = 1.32 - pull * 0.25;
            r.userData.set({ x, y: 5, z: 0.05 }, { x, y: hy, z: 0.05 });
            s.position.set(x, hy - 0.08, 0.05);
            s.userData.set(phaseOf(v) === 'input' ? (turn.stars > j ? 1 : 0.55 + 0.4 * Math.sin(t * 4 + j)) : done ? 0.4 : 0.8);
          });
          b.arch.userData.update(t, Math.max(R.open(v, 0), R.open(v, 1)));
          plantedFlag(b, v, X(R.X[1] - 0.012), COLOUR.wing);
        },
      };
    },
  },

  // The broken bridge, high over the clouds; a pair of wings waits on the stone arch.
  bridge: {
    build(st) {
      const R = R2.bridge, b = roomBase(st, { archH: 1.3, land: false, castle: false }), { scene, X } = b;
      b.arch.position.z = -0.6;
      const wood = 0x92400e;
      const deck = (x0, x1, z0, z1) => {
        scene.add(box(x1 - x0, 0.15, z1 - z0, wood, { x: (x0 + x1) / 2, y: -0.075, z: (z0 + z1) / 2, r: 0.03, receive: true }));
        for (let x = x0 + 0.17; x < x1; x += 0.17) scene.add(box(0.015, 0.152, z1 - z0 + 0.002, 0x78350f, { x, y: -0.075, z: (z0 + z1) / 2, shadow: false, r: 0.004 }));
        const rail = mesh(new THREE.CylinderGeometry(0.025, 0.025, x1 - x0, 8), toy(0xa16207), { x: (x0 + x1) / 2, y: 0.45, z: z0 + 0.05 });
        rail.rotation.z = Math.PI / 2; scene.add(rail);
        for (let x = x0 + 0.08; x < x1; x += 0.5) scene.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.45, 8), toy(0xa16207), { x, y: 0.225, z: z0 + 0.05 }));
        for (let x = x0 + 0.3; x < x1; x += 1.2) scene.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 10), toy(0x78350f), { x, y: -1.3, z: (z0 + z1) / 2 }));
      };
      deck(b.L, X(0.37), -0.45, 0.45);
      deck(X(0.67), b.R, -1.1, 0.45);
      const bits = [[0.4, 0.4], [0.63, -0.5]].map(([f, a]) => { const m = box(0.25, 0.06, 0.3, 0x78350f, { x: X(f), y: -0.42, z: 0.1 }); m.rotation.z = -a; scene.add(m); return m; });
      // a tower behind the exit
      scene.add(box(2.2, 3.2, 1.2, 0x57534e, { x: X(0.9), y: 0.9, z: -1.75, rough: 0.9 }));
      for (let q = 0; q < 4; q++) scene.add(box(0.3, 0.3, 1.2, 0x57534e, { x: X(0.9) - 0.9 + q * 0.6, y: 2.65, z: -1.75 }));
      // clouds far below
      const clouds = Array.from({ length: 7 }, (_, q) => {
        const c = new THREE.Group();
        for (let p = 0; p < 3; p++) { const m = ball(0.35, 0xe2e8f0, { x: (p - 1) * 0.4, y: p === 1 ? 0.12 : 0, rough: 1, shadow: false }); m.material = toy(0xcbd5e1, { rough: 1, opacity: 0.8 }); m.scale.set(1.2, 0.5, 0.8); c.add(m); }
        c.position.set(0, -1.0 - (q % 2) * 0.5, -1.5 + (q % 3) * 0.9); scene.add(c);
        return c;
      });
      // the stone arch holding the wings
      const ax = X(0.16), stone = toy(0x78716c, { rough: 0.85 });
      for (const d of [-1, 1]) scene.add(mesh(roundedBox(0.14, 1.2, 0.18, 0.04), stone, { x: ax + d * 0.6, y: 0.6, z: -0.35 }));
      scene.add(mesh(new THREE.TorusGeometry(0.6, 0.08, 10, 24, Math.PI), stone, { x: ax, y: 1.2, z: -0.35 }));
      const wingMat = toy(0xfffbeb, { emissive: 0xfde68a, own: true, opacity: 1 });
      const ws = [-1, 1].map(() => { const m = mesh(new THREE.SphereGeometry(1, 18, 12), wingMat, { shadow: false }); m.scale.set(0.22, 0.09, 0.05); scene.add(m); return m; });
      return {
        scene,
        update(v) {
          const { t, turn } = v;
          clouds.forEach((c, q) => { c.position.x = b.L + ((q * 0.21 + t * 0.01) % 1.2) * (b.R - b.L); });
          bits.forEach((m, q) => { m.position.y = -0.42 + Math.sin(t + q * 4) * 0.04; });
          const on = R.wingsOn(v), show = ['intro', 'input'].includes(phaseOf(v)) || (phaseOf(v) === 'watch' && on < 1);
          const k = phaseOf(v) === 'watch' ? seg(turn.play.k, 0, 0.45) : 0;
          const tx = lerp(ax, X(R.x0), ease(k)), ty = lerp(1.55, 0.55, ease(k));
          ws.forEach((m, q) => {
            const d = q ? 1 : -1;
            m.visible = show;
            m.position.set(tx + d * 0.2, ty, -0.35 + ease(k) * 0.35);
            m.rotation.z = d * (0.5 + Math.sin(t * 6) * 0.1);
          });
          wingMat.transparent = on > 0; wingMat.opacity = 1 - on;
          wingMat.emissiveIntensity = phaseOf(v) === 'input' ? 0.3 + 0.3 * Math.sin(t * 3) : 0.5;
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(R.x1), COLOUR.bridge);
        },
      };
    },
  },
};

// ---------- the bridge between the 2D game and the 3D rooms ----------
export class World {
  constructor(kit) {
    this.kit = kit;
    this.stage = new kit.Stage();
    this.knight = kit.makeKnight();
    this.rooms = {};
  }
  has(id) { return !!ROOMS3D[id]; }

  // Draw room `id` onto ctx (covering it) with the knight where the 2D game put him.
  // Returns the knight's feet on screen, for the HUD.
  drawRoom(ctx, id, v, kpos, extra = {}) {
    const st = this.stage, c = ctx.canvas, def = ROOMS3D[id];
    const scale = Math.min(1.5, c.width / v.W);
    st.fit(Math.round(v.W * scale), Math.round(v.H * scale), v.W, v.H, v.gy, v.kh);
    const key = `${v.W}x${v.H}`;
    let r = this.rooms[id];
    if (!r || r.key !== key) { r = this.rooms[id] = def.build(st); r.key = key; }
    r.scene.add(this.knight.root);
    const pose = { ...(kpos.pose || {}) };
    let p = { x: st.wx(kpos.x), y: st.wy(kpos.y) + (pose.lift || 0) / v.kh, z: 0 };
    if (def.place) p = { ...p, ...def.place(v, p, pose, st) };
    r.update(v, { ...extra, knight: p, pose });
    this.knight.root.position.set(p.x, p.y, p.z);
    this.knight.pose(pose, v.t);
    st.draw(ctx, r.scene);
    const f = st.project(p.x, p.y, p.z);
    return { x: f.x, y: f.y, pose: { ...pose, lift: 0 } };
  }
}
