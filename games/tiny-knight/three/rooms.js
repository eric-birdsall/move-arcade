// Tiny Knight's rooms in 3D. Each room is { build(stage) → { scene, update(v, extra) } }.
// Layout follows the 2D rooms: an x given as a fraction of the screen width in draw.js becomes
// X(f) here, so the knight's path, the stars and the HUD stay where the 2D game expects them.
// v is the 2D view: { W, H, gy, kh, t, turn, landAge(i) }.

import {
  THREE, toy, roundedBox, mesh, box, ball, group, nightLights, nightSky, farCastle, magicArch,
  pennant, torch, paint, makeDragon, makeSun as makeSunFn, clamp, lerp, ease, TAU,
} from './kit.js';
import { COLOUR, ROOMS as R2, ROOF, icon as drawIcon } from '../draw.js';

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

  // The firefly hall: dark until each clap wakes a cluster of fireflies that lights the way.
  fireflies: {
    build(st) {
      const R = R2.fireflies, b = hall(st, 0xa3e635, { archX: 0.9, archH: 1.3, dark: true }), { scene, X } = b;
      const start = new THREE.PointLight(0x9d8fd0, 2.5, 3.5, 1.6); start.position.set(X(R.X[0]), 0.7, 0.8); scene.add(start);
      const C = R.C.map((f) => {
        const x = X(f);
        const pl = new THREE.PointLight(0xbef264, 0, 4.5, 1.4); pl.position.set(x, 0.8, 0.6); scene.add(pl);
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.21 * (b.R - b.L - 6), 0.9), new THREE.MeshBasicMaterial({ color: 0xd9f99d, transparent: true, opacity: 0.1, depthWrite: false }));
        strip.rotation.x = -Math.PI / 2; strip.position.set(x, 0.006, 0); scene.add(strip);
        const flies = Array.from({ length: 9 }, () => {
          const core = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), new THREE.MeshBasicMaterial({ color: 0xecfccb, transparent: true }));
          const halo = glowBall(0.065, 0xd9f99d); core.add(halo); scene.add(core);
          return { core, halo };
        });
        return { x, pl, strip, flies };
      });
      return {
        scene,
        update(v) {
          const { t, turn } = v;
          C.forEach(({ x, pl, strip, flies }, j) => {
            const w = R.woke(v, j), hint = phaseOf(v) === 'input' && turn.stars > j;
            pl.intensity = 6 * w;
            strip.material.opacity = 0.08 + 0.4 * w;
            flies.forEach(({ core, halo }, q) => {
              const sx = x + (q - 4) * 0.05, sy = 0.04 + (q % 3) * 0.03, a = t * (1.2 + q * 0.1) + q * 2.1;
              const fy = lerp(sy, 0.55 + 0.12 * ((q * 5) % 7) + 0.18 * Math.sin(a * 0.7 + q * 1.3), ease(w));
              core.position.set(sx + Math.cos(a) * (0.2 + 0.07 * (q % 4)) * w, fy, Math.sin(a) * 0.3 * w);
              const glow = w > 0 ? 0.7 + 0.3 * Math.sin(t * 6 + q) : hint ? 0.6 : 0.18 + 0.12 * Math.sin(t * 1.5 + q);
              core.material.opacity = glow; halo.material.opacity = glow * 0.35;
            });
          });
          const out = R.woke(v, 2);
          b.arch.userData.update(t, 0.3 + 0.7 * out);
          plantedFlag(b, v, X(R.X[3]), COLOUR.fireflies);
        },
      };
    },
  },

  // The nursery: a baby dragon asleep in a crib; the knight tiptoes past and freezes when it stirs.
  nursery: {
    build(st) {
      const R = R2.nursery, b = hall(st, 0xf9a8d4, { archX: 0.9, archH: 1.3 }), { scene, X } = b;
      const cx = X(R.crib), cz = -0.75, wood = 0xa16207;
      const lamp = ball(0.12, 0xfde68a, { x: X(0.5), y: 2.1, z: b.wallZ + 0.15, emissive: 0xfde68a, glow: 1.2, shadow: false }); scene.add(lamp);
      const ll = new THREE.PointLight(0xfde68a, 2, 4, 1.6); ll.position.set(X(0.5), 2, b.wallZ + 0.6); scene.add(ll);
      const rug = mesh(new THREE.CylinderGeometry(1, 1, 0.02, 48), toy(0xbe185d, { rough: 1 }), { x: X(0.5), y: 0.01, z: 0.15, shadow: false, receive: true });
      rug.scale.set(0.38 * (b.R - b.L - 6), 1, 0.55); scene.add(rug);
      // crib: mattress, blanket, rails and bars
      scene.add(box(1.2, 0.27, 0.5, 0xfce7f3, { x: cx, y: 0.185, z: cz }));
      for (const [y, h] of [[0.65, 0.04], [0.17, 0.04]]) for (const dz of [-0.25, 0.25]) scene.add(box(1.24, h, 0.04, wood, { x: cx, y, z: cz + dz }));
      for (let q = 0; q <= 8; q++) for (const dz of [-0.25, 0.25]) scene.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.48, 6), toy(wood), { x: cx - 0.6 + q * 0.15, y: 0.41, z: cz + dz }));
      for (const dx of [-0.62, 0.62]) for (const dz of [-0.25, 0.25]) scene.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 8), toy(wood), { x: cx + dx, y: 0.36, z: cz + dz }));
      const baby = makeDragon(); baby.scale.setScalar(0.62); scene.add(baby);
      const blanket = box(1.16, 0.1, 0.46, 0xf9a8d4, { x: cx + 0.18, y: 0.36, z: cz, r: 0.04 }); blanket.scale.x = 0.6; scene.add(blanket);
      const zs = [0, 1, 2].map(() => { const s = letter('z', '#e9d5ff', 0.18); scene.add(s); return s; });
      const q = letter('?', '#fde047', 0.26); scene.add(q);
      const stars = [0, 1, 2].map((j) => { const s = starProp(0.07, { flat: true }); s.position.set(X(lerp(R.x0, R.x1, (j + 0.7) / 3)), 0.04, 0.4); scene.add(s); return s; });
      return {
        scene,
        update(v) {
          const { t, turn } = v, stir = R.stir(v);
          baby.position.set(cx - 0.05, 0.32 + stir * 0.08, cz);
          baby.userData.update(t, { blink: stir < 0.5, flip: true, look: 1, flap: -1.2, mouth: 0.05 });
          q.visible = stir > 0.3; q.position.set(cx + 0.1, 1.0, cz); q.material.opacity = stir;
          zs.forEach((s, i) => {
            const a = (t * 0.5 + i / 3) % 1;
            s.visible = stir <= 0.3; s.position.set(cx + 0.1 + a * 0.3, 0.68 + a * 0.5, cz); s.material.opacity = bump(a);
          });
          stars.forEach((s, j) => s.userData.set(phaseOf(v) === 'input' ? (turn.stars > j ? 1 : 0) : turn.landed > j || after(v) ? 1 : 0));
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(R.x1), COLOUR.nursery);
        },
      };
    },
  },

  // The drawbridge: each pull winches the bridge down a notch over the moat.
  drawbridge: {
    build(st) {
      const R = R2.drawbridge, b = roomBase(st, { archX: 0.86 }), { scene, X } = b, hk = b.hk;
      const hx = X(R.hinge), wx0 = X(R.hinge - R.len), L = R.len * st.size.W / st.size.kh, th = 0.035 * hk;
      ground(scene, b.L, wx0); ground(scene, hx, b.R);
      const wave = water(scene, wx0, hx);
      castleWall(scene, hx, b.R, 0.52 * hk);
      b.arch.position.z = -0.48;
      const torches = [X(0.86) - 0.6, X(0.86) + 0.6].map((x) => { const tc = torch(); tc.position.set(x, 1.15, -0.45); scene.add(tc); return tc; });
      // the bridge, hinged at the gate
      const br = new THREE.Group(); br.position.set(hx, 0.02, 0.05); scene.add(br);
      br.add(box(L, th, 0.8, 0xb45309, { x: -L / 2, y: th / 2, r: 0.02, receive: true }));
      for (let x = 0.17; x < L; x += 0.17) br.add(box(0.015, th + 0.004, 0.802, 0x78350f, { x: -x, y: th / 2, shadow: false, r: 0.004 }));
      br.add(box(0.08, th * 1.4, 0.82, 0x44403c, { x: -L + 0.04, y: th / 2 }));
      const notches = Array.from({ length: 3 }, () => { const s = starProp(0.05); scene.add(s); return s; });
      // winch post and rope
      const px = X(R.kx) + 0.3;
      scene.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.75, 10), toy(0x78350f), { x: px, y: 0.375, z: -0.15 }));
      scene.add(ball(0.08, 0xa16207, { x: px, y: 0.75, z: -0.15 }));
      const line = rope(scene, 30);
      const splash = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.015, 6, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
      splash.rotation.x = -Math.PI / 2; scene.add(splash);
      return {
        scene,
        update(v) {
          const { t, turn } = v, down = R.down(v), a = lerp(1.35, 0, down);
          wave(t);
          br.rotation.z = -a;
          const tip = { x: hx - Math.cos(a) * L, y: Math.sin(a) * L, z: 0.05 };
          notches.forEach((s, n) => {
            const na = lerp(1.35, 0, ((n + 1) / turn.target) * 0.8);
            s.visible = n < turn.target;
            s.position.set(hx - Math.cos(na) * L * 1.06, Math.sin(na) * L * 1.06, 0.1);
            s.userData.set(phaseOf(v) === 'input' ? (turn.stars > n ? 1 : 0) : turn.landed > n ? 1 : 0);
          });
          const pk = R.pullK(v), hand = { x: X(R.kx) + 0.14, y: 0.43 - lerp(-0.3, 0.1, pk), z: 0.12 };
          const post = { x: px, y: 0.78, z: -0.15 };
          line([...qcurve(tip, { x: (tip.x + px) / 2, y: Math.min(tip.y, 0.75) - 0.1, z: 0 }, post, 14), ...qcurve(post, { x: post.x, y: post.y, z: 0 }, hand, 3).slice(1), ...qcurve(hand, { x: hand.x - 0.1, y: 0.1, z: 0.1 }, { x: hand.x - 0.3, y: 0, z: 0.1 }, 6).slice(1)]);
          const sa = phaseOf(v) === 'outro' ? seg(turn.t / turn.s.outro, 0.3, 1) : 0;
          splash.visible = sa > 0 && sa < 1;
          if (splash.visible) { splash.position.set(wx0 + 0.15, -0.12, 0.05); splash.scale.set(1 + sa * 2.5, 1 + sa * 2.5, 1); splash.material.opacity = 0.8 * (1 - sa); }
          for (const tc of torches) tc.userData.update(t);
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(R.kx), COLOUR.drawbridge);
        },
      };
    },
  },

  // The well: pulls wind the bucket up; the key in it flies to the locked door.
  well: {
    build(st) {
      const R = R2.well, b = hall(st, 0x2dd4bf), { scene, X } = b;
      const door = archDoor(scene, X(0.86), 0);
      const lock = new THREE.Group(); lock.position.set(X(0.86), 0.66, -0.3); scene.add(lock);
      const lockMat = toy(0xa16207, { metal: 0.5, rough: 0.4, own: true });
      lock.add(mesh(roundedBox(0.2, 0.18, 0.06, 0.03), lockMat));
      const sh = mesh(new THREE.TorusGeometry(0.06, 0.015, 8, 20, Math.PI), lockMat, { y: 0.09 }); lock.add(sh);
      lock.add(ball(0.025, 0x1c1917, { y: -0.02, z: 0.03, shadow: false }));
      const cx = X(R.wx), cz = -0.4, rw = 0.55, rim = 0.45, top = 1.45;
      const wellMat = toy(0x78716c, { rough: 0.85, own: true }); wellMat.side = THREE.DoubleSide;
      scene.add(mesh(new THREE.CylinderGeometry(rw, rw, rim, 32, 1, true), wellMat, { x: cx, y: rim / 2, z: cz, receive: true }));
      const ring = (r, tube, y, color) => { const m = mesh(new THREE.TorusGeometry(r, tube, 8, 36), toy(color, { rough: 0.8 }), { x: cx, y, z: cz, shadow: false }); m.rotation.x = Math.PI / 2; scene.add(m); };
      ring(rw, 0.06, rim, 0xa8a29e);
      for (let r = 1; r < 3; r++) ring(rw + 0.005, 0.01, (rim * r) / 3, 0x57534e);
      const inner = mesh(new THREE.CircleGeometry(rw - 0.02, 32), toy(0x0f172a), { x: cx, y: 0.06, z: cz, shadow: false }); inner.rotation.x = -Math.PI / 2; scene.add(inner);
      for (const d of [-1, 1]) scene.add(box(0.07, top - rim + 0.05, 0.07, 0x78350f, { x: cx + d * rw * 0.9, y: (top + rim) / 2, z: cz }));
      scene.add(box(rw * 1.9, 0.07, 0.07, 0x78350f, { x: cx, y: top, z: cz }));
      const roof = mesh(new THREE.CylinderGeometry(0.01, rw * 1.25, 0.3, 4, 1), toy(0x92400e), { x: cx, y: top + 0.18, z: cz }); roof.rotation.y = Math.PI / 4; roof.scale.z = 0.6; scene.add(roof);
      const pulley = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 16), toy(0xa16207), { x: cx, y: top - 0.06, z: cz }); pulley.rotation.x = Math.PI / 2; scene.add(pulley);
      const bucket = mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.2, 16), toy(0x78716c, { metal: 0.3 }), { z: cz }); scene.add(bucket);
      const key = new THREE.Group(); scene.add(key);
      const km = gold({ emissive: 0xfde047, glow: 0.8 });
      key.add(mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 20), km, { x: -0.06 }));
      key.add(mesh(new THREE.BoxGeometry(0.13, 0.025, 0.025), km, { x: 0.04 }));
      key.add(mesh(new THREE.BoxGeometry(0.025, 0.05, 0.025), km, { x: 0.08, y: -0.03 }));
      const line = rope(scene, 12);
      const stars = [0, 1, 2].map(() => { const s = starProp(0.06); scene.add(s); return s; });
      return {
        scene,
        update(v) {
          const { t, turn } = v, up = R.up(v);
          const open = phaseOf(v) === 'outro' ? seg(turn.t / turn.s.outro, 0.6, 1) : ['arrive', 'done'].includes(phaseOf(v)) ? 1 : 0;
          door.userData.set(open); lock.visible = open < 1; lockMat.transparent = open > 0; lockMat.opacity = 1 - open;
          pulley.rotation.z = -up * 9;
          const by = lerp(rim - 0.5, top - 0.38, up);
          bucket.position.set(cx + 0.07, by, cz);
          const kf = R.keyFly(v);
          key.visible = up > 0.6 && kf < 1;
          if (key.visible) {
            const from = { x: cx + 0.07, y: by + 0.2, z: cz }, to = { x: X(0.86), y: 0.7, z: -0.25 };
            key.position.set(lerp(from.x, to.x, kf), lerp(from.y, to.y, kf) + bump(kf) * 0.5, lerp(from.z, to.z, kf)); key.rotation.z = -kf * 6;
          }
          const pk = R.pullK(v), hand = { x: X(R.kx) + 0.14, y: 0.43 - lerp(-0.3, 0.1, pk), z: 0.12 };
          const pulleyL = { x: cx - 0.07, y: top - 0.06, z: cz };
          line([pulleyL, hand, ...qcurve(hand, { x: hand.x - 0.05, y: 0.1, z: 0.1 }, { x: hand.x - 0.25, y: 0, z: 0.1 }, 6).slice(1)]);
          stars.forEach((s, n) => {
            s.visible = n < turn.target;
            s.position.set(cx + (n - (turn.target - 1) / 2) * 0.22, rim * 0.5, cz + rw + 0.02);
            s.userData.set(phaseOf(v) === 'input' ? (turn.stars > n ? 1 : 0) : turn.landed > n || after(v) ? 1 : 0);
          });
          b.arch.userData.update(t, open);
          plantedFlag(b, v, X(R.kx), COLOUR.well);
        },
      };
    },
  },

  // The crank lift: each arm circle winds the lift up one floor.
  crank: {
    build(st) {
      const R = R2.crank, hk = st.size.H / st.size.kh, L = [0, 1, 2, 3].map((j) => j * 0.14 * hk);
      const b = hall(st, 0xa8a29e, { archY: L[3], archH: 1.3 }), { scene, X } = b, cx = X(R.cx);
      const T = [1, 2, 3].map((j) => {
        scene.add(box(0.06 * hk, 0.08, 0.6, 0x57534e, { x: cx - 0.17 * hk, y: L[j] - 0.04, z: -0.6 }));
        const tc = torch(); tc.position.set(cx - 0.22 * hk, L[j] + 0.13, -0.6); scene.add(tc);
        return tc;
      });
      scene.add(box(b.R - (cx + 0.12 * hk), 0.16, 1.9, 0x57534e, { x: (b.R + cx + 0.12 * hk) / 2, y: L[3] - 0.08, z: -0.35, r: 0.03, receive: true }));
      for (const d of [-1, 1]) scene.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, L[3] + 1.8, 8), toy(0xa8a29e, { metal: 0.4 }), { x: cx + d * 0.12 * hk, y: (L[3] + 1.8) / 2, z: -0.35 }));
      const gy = L[3] + 1.75;
      const gear = new THREE.Group(); gear.position.set(cx, gy, -0.35); scene.add(gear);
      const gm = toy(0x78716c, { metal: 0.3 });
      const gd = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 24), gm); gd.rotation.x = Math.PI / 2; gear.add(gd);
      for (let q = 0; q < 10; q++) { const a = (q / 10) * TAU, tt = mesh(new THREE.BoxGeometry(0.06, 0.07, 0.08), gm, { x: Math.cos(a) * 0.18, y: Math.sin(a) * 0.18 }); tt.rotation.z = a; gear.add(tt); }
      const cable = rod(0.01, 0x78716c); scene.add(cable);
      const lift = new THREE.Group(); scene.add(lift);
      lift.add(box(0.24 * hk, 0.12, 0.7, 0xa16207, { y: -0.06, receive: true }));
      for (const d of [-1, 1]) { const r = rod(0.01, 0x78716c); lift.add(r); r.userData.set({ x: d * 0.11 * hk, y: 0, z: -0.3 }, { x: 0, y: 1.45, z: -0.3 }); }
      const wheel = new THREE.Group(); wheel.position.set(0.3, 0.38, 0.22); lift.add(wheel);
      lift.add(box(0.05, 0.38, 0.05, 0x57534e, { x: 0.3, y: 0.19, z: 0.22 }));
      wheel.add(mesh(new THREE.TorusGeometry(0.1, 0.018, 8, 24), toy(0xa8a29e, { metal: 0.4 })));
      const spoke = box(0.1, 0.02, 0.02, 0xa8a29e, { x: 0.05 }); wheel.add(spoke);
      wheel.add(ball(0.035, 0xfbbf24, { x: 0.1, z: 0.03 }));
      return {
        scene,
        update(v) {
          const { t, turn } = v, ly = st.wy(R.lift(v)), turns = R.turns(v);
          lift.position.set(cx, ly, 0);
          wheel.rotation.z = -turns * TAU;
          gear.rotation.z = -turns * Math.PI;
          cable.userData.set({ x: cx, y: gy, z: -0.3 }, { x: cx, y: ly + 1.45, z: -0.3 });
          T.forEach((tc, i) => tc.userData.update(t, (phaseOf(v) === 'input' ? turn.stars > i : turn.landed > i || after(v)) ? 1 : 0));
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, cx, COLOUR.crank, L[3]);
        },
      };
    },
  },

  // The cauldron: stir three circles until the potion turns gold; a golden drop opens the door.
  cauldron: {
    build(st) {
      const R = R2.cauldron, b = hall(st, 0x34d399), { scene, X } = b;
      const door = archDoor(scene, X(0.86), 0);
      const hole = new THREE.Group(); hole.position.set(X(0.86), 0.62, -0.32); scene.add(hole);
      const hm = toy(0xfde68a, { own: true });
      hole.add(mesh(new THREE.CircleGeometry(0.08, 20), hm), mesh(new THREE.PlaneGeometry(0.06, 0.1), hm, { y: 0.11 }));
      const px = X(R.px), pr = 0.42, rimY = 0.12 + pr * 0.75, pz = 0;
      const prof = [[0.001, 0.06], [0.25, 0.07], [0.42, 0.2], [0.46, 0.33], [0.42, 0.43], [0.4, rimY]].map(([x, y]) => new THREE.Vector2(x, y));
      scene.add(mesh(new THREE.LatheGeometry(prof, 32), toy(0x1c1917, { rough: 0.5 }), { x: px, z: pz }));
      const rimR = mesh(new THREE.TorusGeometry(0.4, 0.035, 10, 36), toy(0x44403c, { rough: 0.5 }), { x: px, y: rimY, z: pz }); rimR.rotation.x = Math.PI / 2; scene.add(rimR);
      const liquidMat = toy(0x34d399, { rough: 0.3, emissive: 0x34d399, glow: 0.35, own: true });
      const liquid = mesh(new THREE.CircleGeometry(0.39, 32), liquidMat, { x: px, y: rimY - 0.03, z: pz, shadow: false }); liquid.rotation.x = -Math.PI / 2; scene.add(liquid);
      const swirl = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.012, 6, 32, 3.5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
      swirl.rotation.x = -Math.PI / 2; swirl.position.set(px, rimY - 0.02, pz); scene.add(swirl);
      const flames = Array.from({ length: 5 }, (_, q) => { const f = mesh(new THREE.ConeGeometry(0.07, 0.25, 10), toy(q % 2 ? 0xf97316 : 0xfacc15, { emissive: q % 2 ? 0xf97316 : 0xfacc15, glow: 1.2 }), { x: px + (q - 2) * 0.13, y: 0.07, z: pz + 0.2, shadow: false }); f.scale.setScalar(0.7); scene.add(f); return f; });
      const fire = new THREE.PointLight(0xff9a3c, 3, 3, 1.6); fire.position.set(px, 0.3, 0.7); scene.add(fire);
      const bubbles = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xa7f3d0, transparent: true })); scene.add(m); return m; });
      const spoon = rod(0.02, 0xa16207); scene.add(spoon);
      const drop = ball(0.05, 0xfde047, { emissive: 0xfde047, glow: 1.5, shadow: false }); scene.add(drop);
      const stars = [0, 1, 2].map(() => { const s = starProp(0.06); scene.add(s); return s; });
      const c0 = new THREE.Color(0x34d399), c1 = new THREE.Color(0xfde047);
      return {
        scene,
        update(v) {
          const { t, turn } = v, st_ = R.stirred(v);
          const open = phaseOf(v) === 'outro' ? seg(turn.t / turn.s.outro, 0.6, 1) : ['arrive', 'done'].includes(phaseOf(v)) ? 1 : 0;
          door.userData.set(open); hole.visible = open < 1;
          liquidMat.color.copy(c0).lerp(c1, st_); liquidMat.emissive.copy(liquidMat.color);
          swirl.visible = st_ > 0; swirl.rotation.z = -st_ * 20;
          flames.forEach((f, q) => { f.scale.y = 0.55 + 0.25 * Math.sin(t * 9 + q * 1.7); });
          fire.intensity = 3 + Math.sin(t * 11) * 0.4;
          bubbles.forEach((m, q) => {
            const a = (t * 0.6 + q / 6) % 1;
            m.position.set(px + Math.sin(q * 2.3) * 0.25, rimY + a * 0.6, pz + Math.cos(q * 1.7) * 0.15);
            m.scale.setScalar(0.02 + 0.015 * (q % 2));
            m.material.color.setHex(st_ > 0.5 ? 0xfde047 : 0xa7f3d0); m.material.opacity = 0.9 * (1 - a);
          });
          const a = st_ * turn.target * TAU;
          const tip = { x: px + Math.cos(a) * 0.19, y: rimY - 0.05, z: pz + Math.sin(a) * 0.19 };
          const hand = { x: X(R.kx) + 0.15 + Math.cos(a) * 0.09, y: 0.36 + Math.sin(a) * 0.09, z: 0.12 };
          spoon.userData.set(hand, tip);
          const d = R.drop(v);
          drop.visible = d > 0 && d < 1;
          if (drop.visible) drop.position.set(lerp(px, X(0.86), ease(d)), lerp(rimY + 0.1, 0.65, ease(d)) + bump(d) * 0.7, lerp(pz, -0.3, d));
          stars.forEach((s, n) => {
            s.visible = n < turn.target;
            s.position.set(px + (n - (turn.target - 1) / 2) * 0.22, 0.34, pz + 0.47);
            s.userData.set(phaseOf(v) === 'input' ? (turn.stars > n ? 1 : 0) : turn.landed > n || after(v) ? 1 : 0);
          });
          b.arch.userData.update(t, open);
          plantedFlag(b, v, X(R.kx), COLOUR.cauldron);
        },
      };
    },
  },

  // The secret library: hop up to three glowing books; tipping all three swings the bookcase door open.
  library: {
    build(st) {
      const R = R2.library, b = hall(st, 0x818cf8, { archX: R.door }), { scene, X } = b;
      const books = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b, 0xa855f7, 0xec4899];
      const sy = 1.62, bz = -0.75, wood = 0x78350f, dark = 0x451a03;
      const shelfCase = (x0, x1, h, z, rows, g = scene) => {
        const w = x1 - x0, cx = (x0 + x1) / 2;
        g.add(box(w, h, 0.5, wood, { x: cx, y: h / 2, z, receive: true }));
        rows.forEach((y) => g.add(box(w - 0.08, 0.34, 0.1, dark, { x: cx, y: y + 0.17, z: z + 0.21, shadow: false, r: 0.01 })));
        rows.forEach((y, r) => { for (let q = 0; q * 0.09 < w - 0.14; q++) {
          const hh = 0.24 + ((q * 13 + r) % 4) * 0.02;
          g.add(box(0.075, hh, 0.22, books[(q * 7 + r * 3) % books.length], { x: x0 + 0.08 + q * 0.09, y: y + hh / 2, z: z + 0.16, r: 0.012 }));
        } });
      };
      shelfCase(X(0.3), X(0.58), sy + 0.05, bz, [0.42, 0.02]);
      scene.add(box(X(0.58) - X(0.3) - 0.08, 0.34, 0.1, dark, { x: (X(0.3) + X(0.58)) / 2, y: 1.39, z: bz + 0.21, shadow: false }));
      const magic = R.B.map((f, j) => {
        const piv = new THREE.Group(); piv.position.set(X(f) + 0.05, 1.24, bz + 0.12); scene.add(piv);
        const mat = toy([0xf43f5e, 0x6366f1, 0x10b981][j], { emissive: 0xfde047, own: true });
        piv.add(mesh(roundedBox(0.1, 0.32, 0.24, 0.015), mat, { x: -0.05, y: 0.16 }));
        piv.add(box(0.102, 0.03, 0.242, 0xfde047, { x: -0.05, y: 0.22, shadow: false }));
        return { piv, mat };
      });
      // the secret door: a bookcase hinged at its right edge
      const dx = X(R.door), hinge = new THREE.Group(); hinge.position.set(dx + 0.5, 0, -0.38); scene.add(hinge);
      const dc = new THREE.Group(); dc.position.set(-0.5, 0, 0); hinge.add(dc);
      shelfCase(-0.5, 0.5, 1.5, 0, [0.06, 0.54, 1.02], dc);
      return {
        scene,
        update(v) {
          const { t, turn } = v;
          magic.forEach(({ piv, mat }, j) => {
            const tp = R.tipped(v, j);
            piv.rotation.z = -tp * 0.6;
            mat.emissiveIntensity = 0.6 * (phaseOf(v) === 'input' ? (turn.stars > j ? 1 : 0.5 + 0.5 * Math.sin(t * 4 + j)) : 1 - tp * 0.6);
          });
          const sw = R.swing(v);
          hinge.rotation.y = sw * 1.75;
          b.arch.userData.update(t, sw);
          plantedFlag(b, v, X(R.B[2]), COLOUR.library);
        },
      };
    },
  },

  // The drum room: bounce on a giant drum up to the balcony.
  drum: {
    build(st) {
      const R = R2.drum, hk = st.size.H / st.size.kh, bal = 0.3 * hk;
      const b = hall(st, 0xfb7185, { archY: bal, archH: 1.3 }), { scene, X } = b;
      scene.add(box(b.R - X(0.6), 0.17, 1.9, 0x57534e, { x: (b.R + X(0.6)) / 2, y: bal - 0.085, z: -0.35, r: 0.03, receive: true }));
      for (let x = X(0.6) + 0.12; x < b.R; x += 0.18) scene.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.33, 8), toy(0xa8a29e), { x, y: bal - 0.17 - 0.16, z: 0.55 }));
      scene.add(box(b.R - X(0.6), 0.04, 0.06, 0xa8a29e, { x: (b.R + X(0.6)) / 2, y: bal - 0.5, z: 0.55 }));
      for (let x = X(0.6) + 0.25; x < b.R; x += 1.4) scene.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, bal, 12), toy(0x57534e), { x, y: bal / 2, z: -1.0 }));
      const x = X(R.dx), top = 0.55, dw = 0.6;
      scene.add(mesh(new THREE.CylinderGeometry(dw, dw, top - 0.06, 40), toy(0xb91c1c, { rough: 0.5 }), { x, y: (top - 0.06) / 2 + 0.06 }));
      scene.add(mesh(new THREE.CylinderGeometry(dw + 0.02, dw + 0.02, 0.06, 40), toy(0x7f1d1d), { x, y: 0.03 }));
      for (const y of [0.1, top - 0.02]) { const r = mesh(new THREE.TorusGeometry(dw + 0.01, 0.025, 8, 40), toy(0xfacc15, { metal: 0.5, rough: 0.4 }), { x, y }); r.rotation.x = Math.PI / 2; scene.add(r); }
      for (let q = 0; q < 12; q++) {
        const a0 = (q / 12) * TAU, a1 = a0 + TAU / 24, zig = rod(0.012, 0xfacc15, { metal: 0.4 }); scene.add(zig);
        zig.userData.set({ x: x + Math.cos(a0) * (dw + 0.01), y: 0.12, z: Math.sin(a0) * (dw + 0.01) }, { x: x + Math.cos(a1) * (dw + 0.01), y: top - 0.04, z: Math.sin(a1) * (dw + 0.01) });
      }
      const skinMat = toy(0xfef3c7, { rough: 0.7, emissive: 0xfde047, own: true });
      const skin = mesh(new THREE.CylinderGeometry(dw - 0.01, dw - 0.01, 0.03, 40), skinMat, { x, y: top, receive: true }); scene.add(skin);
      const booms = [0, 1].map(() => { const r = new THREE.Mesh(new THREE.TorusGeometry(dw, 0.015, 6, 48), new THREE.MeshBasicMaterial({ color: 0xfecdd3, transparent: true })); r.rotation.x = Math.PI / 2; r.position.set(x, top + 0.02, 0); scene.add(r); return r; });
      return {
        scene,
        update(v) {
          const { t, turn } = v;
          let wob = 0;
          for (let j = 0; j < turn.landed; j++) { const age = v.landAge(j); if (age < 1.2) wob += Math.exp(-age * 4) * Math.sin(age * 30); }
          skin.scale.y = 1 + wob * 3; skin.position.y = top - wob * 0.03;
          skinMat.emissiveIntensity = phaseOf(v) === 'input' ? 0.25 + 0.25 * Math.sin(t * 3) : 0;
          booms.forEach((r, j) => {
            const age = j < turn.landed ? v.landAge(j) : 99;
            r.visible = age < 0.8;
            if (r.visible) { r.scale.setScalar(1 + age * 1.5); r.position.y = top + 0.02 + age * 0.3; r.material.opacity = 0.8 * (1 - age / 0.8); }
          });
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(R.bx), COLOUR.drum, bal);
        },
      };
    },
  },

  // The armory: crouch to stack shield steps up to the high ledge.
  armory: {
    build(st) {
      const R = R2.armory, bh = 0.26, ly = 3 * bh;
      const b = hall(st, 0x94a3b8, { archY: ly, archH: 1.3 }), { scene, X } = b;
      for (let q = 0; q < 4; q++) {
        const x = X(0.08) + q * 0.25;
        scene.add(mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.8, 8), toy(0x78716c), { x, y: 1.2, z: b.wallZ + 0.12 }));
        scene.add(mesh(new THREE.ConeGeometry(0.05, 0.15, 10), toy(0xcbd5e1, { metal: 0.6, rough: 0.3 }), { x, y: 1.67, z: b.wallZ + 0.12 }));
      }
      scene.add(box(b.R - X(0.18), 0.06, 0.2, 0x78350f, { x: (b.R + X(0.18)) / 2 - 3, y: 0.85, z: b.wallZ + 0.1 }));
      const lx = X(R.sx + 3 * R.sw);
      scene.add(box(b.R - lx, ly, 1.9, 0x57534e, { x: (b.R + lx) / 2, y: ly / 2, z: -0.35, r: 0.03, receive: true }));
      scene.add(box(b.R - lx, 0.03, 1.9, 0x78716c, { x: (b.R + lx) / 2, y: ly, z: -0.35, r: 0.01, shadow: false }));
      const sShape = new THREE.Shape();
      sShape.moveTo(0, 0.16); sShape.lineTo(0.14, 0.1); sShape.lineTo(0.11, -0.05); sShape.lineTo(0, -0.15); sShape.lineTo(-0.11, -0.05); sShape.lineTo(-0.14, 0.1); sShape.closePath();
      const sGeo = new THREE.ExtrudeGeometry(sShape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
      const shieldM = () => {
        const g = new THREE.Group(), mat = toy(0xcbd5e1, { metal: 0.6, rough: 0.3, emissive: 0xfde047, own: true });
        g.add(mesh(sGeo, mat)); g.add(box(0.04, 0.22, 0.02, 0xfacc15, { y: 0.01, z: 0.05, shadow: false }));
        g.userData.mat = mat; return g;
      };
      const steps = [0, 1, 2].map((j) => {
        const x0 = X(R.sx + j * R.sw), w = X(R.sx + (j + 1) * R.sw) - x0, h = (j + 1) * bh;
        const g = new THREE.Group(); scene.add(g);
        g.add(box(w + 0.004, h, 1.9, j % 2 ? 0x94a3b8 : 0xa8b3c4, { x: x0 + w / 2, y: h / 2, z: -0.35, r: 0.02, receive: true }));
        for (let q = 0; q <= j; q++) { const s = shieldM(); s.position.set(x0 + w / 2, bh * (q + 0.5), 0.62); s.scale.setScalar(0.75); g.add(s); }
        const fly = shieldM(); scene.add(fly);
        return { g, fly, from: { x: X(R.P[j]), y: 0.12, z: 0.3 }, to: { x: x0 + w / 2, y: h - bh * 0.5, z: 0.62 } };
      });
      return {
        scene,
        update(v) {
          const { t, turn } = v;
          steps.forEach(({ g, fly, from, to }, j) => {
            const placed = turn.landed > j || after(v);
            const k = turn.landed > j ? clamp(v.landAge(j) / 0.45) : placed ? 1 : 0;
            g.visible = k >= 1; fly.visible = k < 1;
            if (fly.visible) {
              fly.position.set(lerp(from.x, to.x, ease(k)), lerp(from.y, to.y, ease(k)) + bump(k) * 0.5, lerp(from.z, to.z, k));
              fly.rotation.x = k < 0.01 ? -1.2 : 0; fly.scale.setScalar(0.9);
              fly.userData.mat.emissiveIntensity = phaseOf(v) === 'input' ? (turn.stars > j ? 0.7 : 0.15) : 0;
            }
          });
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(0.7), COLOUR.armory, ly);
        },
      };
    },
  },

  // The ice hall: lean to slide in front of or behind two ice pillars.
  ice: {
    place(v) {
      const { i, k } = v.turn.play;
      if (v.turn.phase !== 'watch' || i < 0) return {};
      const dir = R2.ice.side(v, i), sw = bump(seg(k, 0.2, 0.8));
      return { y: 0, z: dir * sw * 0.6 };
    },
    build(st) {
      const R = R2.ice, b = hall(st, 0x7dd3fc, { archX: 0.9, archH: 1.3, floor: 0xbae6fd }), { scene, X } = b;
      const flakes = Array.from({ length: 18 }, () => { const m = ball(0.025, 0xffffff, { shadow: false, emissive: 0xffffff, glow: 0.4 }); scene.add(m); return m; });
      const pillars = R.C.map((f) => {
        const mat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.78, emissive: 0xe0f2fe, emissiveIntensity: 0.1 });
        const g = new THREE.Group(); g.position.set(X(f), 0, 0); scene.add(g);
        g.add(mesh(new THREE.CylinderGeometry(0.15, 0.16, 1.5, 6), mat, { y: 0.75 }));
        g.add(mesh(new THREE.ConeGeometry(0.15, 0.18, 6), mat, { y: 1.59 }));
        g.add(box(0.03, 1.0, 0.02, 0xffffff, { x: -0.06, y: 0.75, z: 0.13, shadow: false, emissive: 0xffffff, glow: 0.5 }));
        return { g, mat };
      });
      const arrowMat = toy(0xfde047, { emissive: 0xfbbf24, glow: 1, own: true });
      const arrow = mesh(new THREE.ConeGeometry(0.12, 0.2, 16), arrowMat, { shadow: false }); scene.add(arrow);
      return {
        scene,
        update(v) {
          const { t, turn } = v;
          flakes.forEach((m, q) => {
            m.position.set(b.L + 3 + (((q * 0.137 + Math.sin(t * 0.3 + q) * 0.02) % 1) * (b.R - b.L - 6)), 3.4 - ((t * 0.04 + q * 0.21) % 1) * 3.4, -1 + (q % 4) * 0.5);
          });
          pillars.forEach(({ mat }, j) => { const lit = phaseOf(v) === 'input' && turn.stars > j; mat.emissiveIntensity = lit ? 0.6 : 0.1; });
          const d = turn.nextSide;
          arrow.visible = !!d;
          if (d) { arrow.position.set(X(R.x0), 1.25, d * 0.35); arrow.rotation.set(d * Math.PI / 2, 0, 0); arrowMat.emissiveIntensity = 0.6 + 0.4 * Math.sin(t * 6); }
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(R.x1), COLOUR.ice);
        },
      };
    },
  },

  // The gong room: two punches ring the gong and shake the boards off the stuck door.
  gong: {
    build(st) {
      const R = R2.gong, b = hall(st, 0xfbbf24), { scene, X } = b;
      const boards = [0, 1].map(() => {
        const g = new THREE.Group(); scene.add(g);
        g.add(box(0.9, 0.14, 0.06, 0x92400e));
        for (const d of [-0.35, 0.35]) g.add(ball(0.025, 0x44403c, { x: d, z: 0.035, shadow: false }));
        return g;
      });
      const gx = X(R.gx), gc = 0.95, gr = 0.42, gz = -0.2, beam = gc + gr * 1.4;
      for (const d of [-1, 1]) scene.add(box(0.08, beam + 0.05, 0.08, 0x78350f, { x: gx + d * gr * 1.35, y: (beam + 0.05) / 2, z: gz }));
      scene.add(box(gr * 2.8, 0.08, 0.08, 0x78350f, { x: gx, y: beam, z: gz }));
      const piv = new THREE.Group(); piv.position.set(gx, beam, gz); scene.add(piv);
      for (const d of [-1, 1]) { const r = rod(0.008, 0xa8a29e); piv.add(r); r.userData.set({ x: d * gr * 0.5, y: 0 }, { x: d * gr * 0.3, y: -gr * 0.6 }); }
      const gongMat = toy(0xfbbf24, { metal: 0.7, rough: 0.3, emissive: 0xfde047, own: true });
      const disc = mesh(new THREE.CylinderGeometry(gr, gr, 0.05, 40), gongMat, { y: -gr * 1.4 }); disc.rotation.x = Math.PI / 2; piv.add(disc);
      const ring = mesh(new THREE.TorusGeometry(gr * 0.55, 0.012, 6, 36), toy(0x92400e), { y: -gr * 1.4, z: 0.03, shadow: false }); piv.add(ring);
      const boss = ball(0.08, 0xf59e0b, { y: -gr * 1.4, z: 0.02, metal: 0.6 }); boss.scale.z = 0.4; piv.add(boss);
      const rings = Array.from({ length: 4 }, () => { const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 6, 48, 2), new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true })); r.position.set(gx, gc, gz); r.rotation.z = -1; scene.add(r); return r; });
      return {
        scene,
        update(v) {
          const { t, turn } = v, open = R.open(v), wob = R.wobble(v);
          const dx = X(0.86) + (turn.landed ? Math.sin(t * 40) * 0.02 * clamp(1 - v.landAge(turn.landed - 1)) : 0);
          boards.forEach((g, j) => {
            const age = turn.landed > j ? v.landAge(j) : -1, fall = age < 0 ? (open > 0 ? 1 : 0) : clamp(age / 0.6);
            g.visible = fall < 1;
            const y0 = 0.45 + j * 0.45;
            g.position.set(dx, y0 - fall * fall * y0, -0.3 + fall * 0.3); g.rotation.z = -((j ? -0.25 : 0.2) + fall * 1.2);
          });
          piv.rotation.z = -wob * 0.12;
          gongMat.emissiveIntensity = 0.5 * (phaseOf(v) === 'input' ? 0.4 + 0.3 * Math.sin(t * 3) : Math.min(1, Math.abs(wob)));
          rings.forEach((r, q) => {
            const j = q >> 1, a = (j < turn.landed ? v.landAge(j) : 99) - (q % 2) * 0.2;
            r.visible = a >= 0 && a < 1.2;
            if (r.visible) { r.scale.setScalar(gr * (1.1 + a * 2.2)); r.material.opacity = 0.7 * (1 - a / 1.2); }
          });
          b.arch.userData.update(t, open);
          plantedFlag(b, v, X(R.kx), COLOUR.gong);
        },
      };
    },
  },

  // The stable yard: ride the hobby horse past the fence to the gate.
  stable: {
    build(st) {
      const R = R2.stable, b = roomBase(st), { scene, X } = b, hk = b.hk;
      ground(scene, b.L, b.R, { top: 0x9a6b3f, earth: 0x6b4423 });
      castleWall(scene, X(0.8), b.R, 0.45 * hk, { color: 0x57534e });
      b.arch.position.z = -0.48;
      const fz = -0.9;
      for (const y of [0.35, 0.65]) scene.add(box(X(0.8) - b.L, 0.05, 0.05, 0xa16207, { x: (X(0.8) + b.L) / 2, y, z: fz }));
      for (let f = 0.02; f < 0.8; f += 0.08) scene.add(box(0.06, 0.8, 0.06, 0xa16207, { x: X(f), y: 0.4, z: fz }));
      const hay = box(0.6, 0.35, 0.45, 0xfacc15, { x: X(0.05) + 0.3, y: 0.175, z: -0.55, r: 0.06 }); scene.add(hay);
      for (const y of [0.12, 0.24]) scene.add(box(0.62, 0.02, 0.47, 0xca8a04, { x: X(0.05) + 0.3, y, z: -0.55, shadow: false }));
      const shoes = [0, 1, 2, 3].map((j) => {
        const m = mesh(new THREE.TorusGeometry(0.09, 0.022, 6, 20, Math.PI * 1.4), toy(0xffffff, { emissive: 0xfde047, own: true, opacity: 0.4 }), { x: X(lerp(R.x0, R.x1, (j + 1) / 4)), y: 0.02, z: 0.35, shadow: false });
        m.rotation.set(-Math.PI / 2, 0, -Math.PI * 0.2); scene.add(m); return m;
      });
      // the hobby horse that rides along with the knight
      const horse = new THREE.Group(); scene.add(horse);
      const stick = rod(0.02, 0xa16207); horse.add(stick);
      stick.userData.set({ x: -0.25, y: 0, z: 0.12 }, { x: 0.25, y: 0.62, z: 0.12 });
      const head = new THREE.Group(); head.position.set(0.32, 0.64, 0.12); horse.add(head);
      const hd = ball(1, 0xe7e5e4, { x: 0.04 }); hd.scale.set(0.13, 0.07, 0.07); hd.rotation.z = 0.4; head.add(hd);
      head.add(box(0.06, 0.15, 0.04, 0x7c2d12, { x: -0.06, y: 0.02 }));
      const ear = mesh(new THREE.ConeGeometry(0.025, 0.08, 8), toy(0x7c2d12), { x: -0.02, y: 0.1 }); head.add(ear);
      for (const dz of [-0.06, 0.06]) head.add(ball(0.014, 0x1c1917, { x: 0.06, y: 0.03, z: dz, shadow: false }));
      return {
        scene,
        update(v, ex) {
          const { t, turn } = v, p = ex.knight, pose = ex.pose, sc = pose.scale ?? 1;
          shoes.forEach((m, j) => {
            const done = turn.landed > j || after(v), lit = phaseOf(v) === 'input' ? turn.stars > j : done;
            m.material.color.setHex(lit ? 0xfde047 : 0xffffff); m.material.emissiveIntensity = lit ? 0.8 : 0; m.material.opacity = lit ? 1 : 0.3;
          });
          horse.visible = (pose.alpha ?? 1) > 0.05;
          horse.position.set(p.x, p.y, p.z); horse.scale.setScalar(sc);
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(R.x1), COLOUR.stable);
        },
      };
    },
  },

  // The narrow ledge on the castle's outer wall, high above the clouds.
  ledge: {
    build(st) {
      const R = R2.ledge, b = roomBase(st, { land: false, castle: false, archH: 1.3 }), { scene, X } = b;
      const front = -0.32;
      const wm = new THREE.MeshStandardMaterial({ map: brickTex(), color: 0xe4def0, roughness: 0.95 });
      const wl = new THREE.PointLight(0xffd08a, 4, 6, 1.5); wl.position.set(X(0.42), 1.6, 0.8); scene.add(wl);
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 12), wm); wall.position.set(0, 5.8, front); wall.receiveShadow = true; scene.add(wall);
      scene.add(box(40, 12, 1, 0x57534e, { y: 5.8, z: front - 0.51, shadow: false }));
      b.arch.position.z = front + 0.02;
      for (const f of [0.3, 0.55]) {
        const s = new THREE.Shape(); s.moveTo(-0.12, -0.3); s.lineTo(-0.12, 0); s.absarc(0, 0, 0.12, Math.PI, 0, true); s.lineTo(0.12, -0.3); s.closePath();
        scene.add(mesh(new THREE.ShapeGeometry(s, 12), toy(0xfde68a, { emissive: 0xfbbf24, glow: 0.8 }), { x: X(f), y: 1.4, z: front + 0.01, shadow: false }));
      }
      const stones = [0, 1, 2, 3, 4].map((j) => {
        const x0 = X(j * 0.18), x1 = j === 4 ? b.R : X(j * 0.18 + 0.18) - 0.02;
        const mat = toy(0xa8a29e, { rough: 0.8, emissive: 0xfde68a, own: true });
        const m = mesh(roundedBox(x1 - x0, 0.13, 0.55, 0.03), mat, { x: (x0 + x1) / 2, y: -0.065, z: front + 0.27, receive: true }); scene.add(m);
        if (j === 0) { const ex = box(3, 0.13, 0.55, 0xa8a29e, { x: x0 - 1.5, y: -0.065, z: front + 0.27 }); scene.add(ex); }
        return mat;
      });
      const clouds = Array.from({ length: 6 }, (_, q) => {
        const c = new THREE.Group();
        for (let p = 0; p < 3; p++) { const m = mesh(new THREE.SphereGeometry(0.35, 14, 10), toy(0xcbd5e1, { rough: 1, opacity: 0.75 }), { x: (p - 1) * 0.4, y: p === 1 ? 0.12 : 0, shadow: false }); m.scale.set(1.2, 0.5, 0.8); c.add(m); }
        c.position.set(0, -0.9 - (q % 2) * 0.5, 0.2 + (q % 3) * 0.4); scene.add(c); return c;
      });
      return {
        scene,
        update(v) {
          const { t, turn } = v;
          clouds.forEach((c, q) => { c.position.x = b.L + ((q * 0.23 + t * 0.012) % 1.2) * (b.R - b.L); });
          stones.forEach((mat, j) => {
            const n = j - 1, done = n >= 0 && (turn.landed > n || after(v));
            const lit = n >= 0 && n < 4 && (phaseOf(v) === 'input' ? turn.stars > n : done);
            mat.color.setHex(lit ? 0xfde68a : 0xa8a29e); mat.emissiveIntensity = lit ? 0.35 : 0;
          });
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(R.x1), COLOUR.ledge);
        },
      };
    },
  },

  // The star net: two grassy cliffs with a misty gap. Each star jump shoots a glowing strand
  // across (front, middle, back); three make a net the knight walks over, sagging under him.
  net: {
    build(st) {
      const R = R2.net, b = roomBase(st), { scene, X, hk } = b;
      const [g0, g1] = R.gap.map(X);
      ground(scene, b.L, g0, { top: 0x4d7c0f, earth: 0x57534e });
      ground(scene, g1, b.R, { top: 0x4d7c0f, earth: 0x57534e });
      // the gap: dark and misty far below
      scene.add(mesh(new THREE.PlaneGeometry(g1 - g0, 4.2), toy(0x0f0a2e, { rough: 1 }), { x: (g0 + g1) / 2, y: -2.2, z: -1.1, shadow: false }));
      const fog = Array.from({ length: 5 }, (_, q) => {
        const m = mesh(new THREE.SphereGeometry(0.3, 14, 10), toy(0xc4b5fd, { rough: 1, opacity: 0.25 }), { y: -0.7 - (q % 2) * 0.35, z: -0.6 + (q % 3) * 0.5, shadow: false });
        m.scale.set(1.6, 0.4, 1); scene.add(m); return m;
      });
      // three strands, each with hooks on both edges and a star knot in the middle
      const zs = [0.3, 0, -0.3], N = 12;
      const strands = zs.map((z) => {
        for (const x of [g0, g1]) scene.add(ball(0.05, 0xa8a29e, { x, y: -0.02, z }));
        const line = rope(scene, N, 0.02, 0xf9a8d4);
        const mat = toy(0xf9a8d4, { emissive: 0xf472b6, glow: 0.8, own: true });
        const knot = starProp(0.08); knot.rotation.x = -0.4; scene.add(knot);
        const ghost = rod(0.008, 0xf472b6, { own: true, opacity: 0.4, shadow: false }); ghost.userData.set({ x: g0, y: -0.02, z }, { x: g1, y: -0.02, z }); scene.add(ghost);
        return { z, line, mat, knot, ghost };
      });
      const sagAt = (x, kx, crossing) => (crossing && kx > g0 && kx < g1 ? Math.sin(Math.PI * (kx - g0) / (g1 - g0)) * 0.167 : 0) * Math.max(0, 1 - Math.abs(x - kx) / (g1 - g0));
      return {
        scene,
        update(v, { knight: kp }) {
          const { t, turn } = v, c = R.cross(v), crossing = c > 0 && c < 1;
          fog.forEach((m, q) => { m.position.x = g0 + ((q * 0.29 + t * 0.02) % 1) * (g1 - g0); });
          strands.forEach((S, j) => {
            const f = R.strand(v, j), end = lerp(g0, g1, f);
            const pts = Array.from({ length: N + 1 }, (_, q) => {
              const x = lerp(g0, end, q / N), u = (x - g0) / Math.max(1e-3, g1 - g0);
              const sag = Math.sin(Math.PI * clamp(u)) * 0.06 * f + sagAt(x, kp.x, crossing) * 1.6;
              return { x, y: -0.02 - sag, z: S.z };
            });
            S.line(f > 0.01 ? pts : []);
            S.knot.visible = f >= 1;
            if (S.knot.visible) { S.knot.position.set((g0 + g1) / 2, -0.02 - 0.06 - sagAt((g0 + g1) / 2, kp.x, crossing) * 1.6 + 0.05, S.z); S.knot.userData.set(1); }
            const hint = phaseOf(v) === 'input' && turn.stars <= j ? 0.25 + 0.2 * Math.sin(t * 4 + j) : 0;
            S.ghost.visible = hint > 0; S.ghost.material.opacity = hint;
          });
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(R.x1), COLOUR.net);
        },
      };
    },
  },

  // The glowing pebble cave: a dark rocky path. Each toe touch lights a pebble on the path ahead.
  pebbles: {
    build(st) {
      const R = R2.pebbles, b = hall(st, 0x86efac, { dark: true, archX: 0.9 }), { scene, X } = b;
      scene.background = new THREE.Color(0x0c0a09);
      // rough cave rock over the brick: lumpy boulders along the back and stalactites above
      const rock = toy(0x292524, { rough: 1 });
      for (let q = 0; q < 16; q++) { const m = mesh(new THREE.SphereGeometry(0.7 + (q % 3) * 0.25, 12, 9), rock, { x: -9 + q * 1.2, y: 0.4 + (q % 2) * 0.5, z: -1.25, shadow: false }); m.scale.set(1, 1.3, 0.5); scene.add(m); }
      for (let q = 0; q < 14; q++) { const c = mesh(new THREE.ConeGeometry(0.12 + (q % 3) * 0.05, 0.5 + (q % 4) * 0.25, 7), rock, { x: -7 + q * 1.05, y: 3.3, z: -0.6 + (q % 3) * 0.3, shadow: false }); c.rotation.x = Math.PI; scene.add(c); }
      scene.add(mesh(new THREE.BoxGeometry(40, 0.3, 3), rock, { y: 3.6, z: -0.3, shadow: false }));
      // glowing mushrooms
      for (const [f, col] of [[0.06, 0xa78bfa], [0.46, 0x22d3ee], [0.97, 0xf472b6]]) {
        scene.add(mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.2, 8), toy(0xe7e5e4), { x: X(f), y: 0.1, z: -0.5 }));
        const cap = mesh(new THREE.SphereGeometry(0.09, 14, 8, 0, TAU, 0, Math.PI / 2), toy(col, { emissive: col, glow: 0.9 }), { x: X(f), y: 0.19, z: -0.5, shadow: false }); scene.add(cap);
        const pl = new THREE.PointLight(col, 0.8, 1.6, 1.6); pl.position.set(X(f), 0.35, -0.3); scene.add(pl);
      }
      b.lights.hemi.intensity = 0.8; b.lights.moon.intensity = 0.5; b.lights.key.intensity = 2.5;
      // the path's pebbles, each with its own green light
      const pebbles = [1, 2, 3].map((n) => {
        const mat = toy(0x57534e, { rough: 0.5, emissive: 0x86efac, own: true });
        const m = mesh(new THREE.SphereGeometry(0.07, 14, 10), mat, { x: X(R.P[n]), y: 0.03, z: 0.15 }); m.scale.y = 0.6; scene.add(m);
        const pl = new THREE.PointLight(0x86efac, 0, 2.2, 1.4); pl.position.set(X(R.P[n]), 0.25, 0.3); scene.add(pl);
        return { mat, pl };
      });
      return {
        scene,
        update(v) {
          const { t, turn } = v;
          pebbles.forEach(({ mat, pl }, j) => {
            const g = R.glow(v, j), hint = phaseOf(v) === 'input' && turn.stars <= j ? 0.25 + 0.2 * Math.sin(t * 4 + j) : 0;
            mat.color.setHex(g > 0 ? 0xbbf7d0 : 0x57534e);
            mat.emissiveIntensity = Math.max(g * 1.2, hint);
            pl.intensity = g * 3.2;
          });
          b.arch.userData.update(t, 1);
          plantedFlag(b, v, X(R.P[3]), COLOUR.pebbles);
        },
      };
    },
  },
};

// ---------- the rooftop: the dragon, the shielded sun and the shield scenes ----------
const RING_COLS = [0x67e8f9, 0xa78bfa, 0xf0abfc];
const ICONS = {};
function iconTex(id, col) {
  const key = id + col;
  ICONS[key] ||= paint(128, 128, (c, w) => {
    c.fillStyle = '#fff'; c.strokeStyle = '#' + col.toString(16).padStart(6, '0'); c.lineWidth = 10;
    c.beginPath(); c.arc(w / 2, w / 2, w / 2 - 7, 0, TAU); c.fill(); c.stroke();
    drawIcon(c, id, w / 2, w / 2, w * 0.36);
  });
  return ICONS[key];
}
function buildRoof(st) {
  const S0 = st.size, hk = S0.H / S0.kh, X = (f) => st.wx(f * S0.W);
  const scene = new THREE.Scene();
  nightSky(scene);
  for (let q = 0; q < 9; q++) { const h = ball(2.4, 0x312e81, { x: -11 + q * 2.8, y: -1.4, z: -9.5, shadow: false, rough: 1 }); h.scale.set(1.3, 0.6, 1); scene.add(h); }
  nightLights(scene, { warmAt: [X(0.35), 2.4, 2.4] });
  scene.add(mesh(new THREE.BoxGeometry(40, 2, 4.5), new THREE.MeshStandardMaterial({ map: flagTex(), roughness: 0.9 }), { y: -1, z: -1.3, receive: true, shadow: false }));
  scene.add(box(40, 0.4, 0.3, 0x57534e, { y: 0.2, z: -3.4, shadow: false }));
  for (let x = -20; x < 20; x += 0.7) scene.add(box(0.35, 0.28, 0.3, 0x57534e, { x, y: 0.54, z: -3.4, shadow: false }));
  // the dragon's perch
  const DX = X(ROOF.dragonX), ph = 0.13 * hk, pw = 0.18 * hk;
  scene.add(box(pw, ph, 0.8, 0x44403c, { x: DX, y: ph / 2, z: -0.3, receive: true }));
  for (let q = 0; q < 3; q++) scene.add(box(0.04 * hk, 0.03 * hk, 0.8, 0x57534e, { x: DX - pw / 2 + q * 0.07 * hk + 0.02 * hk, y: ph + 0.015 * hk, z: -0.3 }));
  const dragon = makeDragon(); scene.add(dragon);
  const sunR = 0.075 * hk, sun = makeSunFn(sunR); scene.add(sun);
  const pieces = [0, 1, 2].map((q) => {
    const g = new THREE.Group(); scene.add(g);
    const mat = new THREE.MeshBasicMaterial({ color: RING_COLS[q], transparent: true });
    const bits = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(new THREE.BoxGeometry(sunR * 0.4, sunR * 0.12, sunR * 0.12), mat); g.add(m); return m; });
    return { g, mat, bits };
  });
  const badgeS = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false })); badgeS.scale.setScalar(sunR * 0.95); scene.add(badgeS);
  // crystal switches and their beams
  const switches = ROOF.switches.map((f) => {
    const mat = toy(0x155e75, { rough: 0.25, metal: 0.2, emissive: 0x67e8f9, own: true });
    const pad = mesh(new THREE.CylinderGeometry(0.14, 0.21, 0.1, 6), mat, { x: X(f), y: 0.05, receive: true }); scene.add(pad);
    const gem = mesh(new THREE.OctahedronGeometry(0.07), mat, { x: X(f), y: 0.16 }); gem.scale.y = 1.5; scene.add(gem);
    const beam = rod(0.03, 0xa5f3fc, { emissive: 0x67e8f9, glow: 1.5, own: true, opacity: 0.8 }); beam.castShadow = false; scene.add(beam);
    return { mat, gem, beam, x: X(f) };
  });
  const spark = starProp(0.09); spark.material.color.setHex(0xfb7185); scene.add(spark);
  const shot = starProp(0.1); scene.add(shot);
  // the spool for unwinding a ring
  const spool = new THREE.Group(); scene.add(spool);
  const sx = X(ROOF.spoolX), sy = 0.3;
  spool.add(box(0.06, sy, 0.06, 0x57534e, { x: sx, y: sy / 2 }));
  const wound = mesh(new THREE.CylinderGeometry(1, 1, 0.12, 24), toy(0x67e8f9, { own: true, emissive: 0x67e8f9, glow: 0.4 }), { x: sx, y: sy, z: 0.05 }); wound.rotation.x = Math.PI / 2; spool.add(wound);
  const wheel = new THREE.Group(); wheel.position.set(sx, sy, 0.13); spool.add(wheel);
  wheel.add(mesh(new THREE.TorusGeometry(0.17, 0.015, 8, 28), toy(0x7c3aed)));
  wheel.add(box(0.34, 0.03, 0.02, 0x7c3aed));
  const thread = rod(0.015, 0x67e8f9, { own: true, emissive: 0x67e8f9, glow: 0.5 }); scene.add(thread);
  const lasso = rope(scene, 14, 0.014, 0xfdba74);
  const loop = mesh(new THREE.TorusGeometry(0.1, 0.014, 6, 20), toy(0xfdba74)); loop.scale.set(0.6, 1, 1); scene.add(loop);
  const wave = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 64), new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  scene.add(wave);
  const W = (p) => ({ x: st.wx(p.x), y: st.wy(p.y), z: 0 });
  return {
    scene,
    update(v, S) {
      const { t } = v;
      // the sun and its rings
      const sp = W({ x: S.sunX, y: S.sy });
      sun.position.set(sp.x, sp.y, 0);
      sun.userData.update(t, { bright: S.bright, rings: S.rings });
      pieces.forEach(({ g, mat, bits }, q) => {
        const sh = S.rings[q]?.shatter || 0;
        g.visible = sh > 0 && !S.rings[q].gone;
        if (!g.visible) return;
        g.position.copy(sun.position); mat.opacity = 1 - sh;
        const rad = sunR * [2.55, 2.1, 1.65][q];
        bits.forEach((m, n) => { const a = (n / 14) * TAU + q, d = rad + sh * sunR * 2.2; m.position.set(Math.cos(a) * d, Math.sin(a) * d, 0); m.rotation.set(sh * 3, 0, a + sh * 5); });
      });
      const act = S.rings.findIndex((r) => r.icon);
      badgeS.visible = act >= 0;
      if (act >= 0) {
        badgeS.material.map = iconTex(S.rings[act].icon, RING_COLS[act]); badgeS.material.needsUpdate = true;
        const tug = S.rings[act].tug || 0;
        badgeS.position.set(sp.x - tug * sunR * 1.1, sp.y + sunR * [2.55, 2.1, 1.65][act] - tug * sunR * 0.5, 0.35);
      }
      // the dragon
      const D = S.dragon, dp = W(D);
      dragon.position.set(dp.x, dp.y, -0.3); dragon.scale.setScalar((D.size / v.kh) * 0.85);
      dragon.userData.update(t, { ...D.o, flip: true });
      // crystal switches
      switches.forEach((w, j) => {
        const sw = S.switches?.[j];
        w.mat.visible = !!sw; w.gem.visible = !!sw; w.beam.visible = !!sw && sw.beam > 0;
        if (!sw) return;
        w.mat.color.setHex(sw.lit ? 0x67e8f9 : sw.hint ? 0xa5f3fc : 0x2b8aa6);
        w.mat.emissiveIntensity = sw.lit ? 0.9 : sw.hint ? 0.4 : 0;
        w.gem.rotation.y = t * 1.5;
        if (sw.beam > 0) { w.beam.userData.set({ x: w.x, y: 0.2, z: 0 }, { x: sp.x, y: sp.y - sunR * 2.55, z: 0 }); w.beam.material.opacity = sw.beam; }
      });
      // sparks and star punches
      spark.visible = !!S.spark;
      if (S.spark) { const p = W(S.spark); spark.position.set(p.x, p.y, 0.3); spark.rotation.z = t * 8; spark.material.emissive.setHex(0xfb7185); spark.material.emissiveIntensity = 1; spark.material.opacity = 1; }
      shot.visible = !!S.shot;
      if (S.shot) { const p = W(S.shot); shot.position.set(p.x, p.y, 0.3); shot.scale.setScalar(S.shot.r / v.kh * 1.6); shot.rotation.z = t * 6; shot.userData.set(1); }
      // the spool
      spool.visible = !!S.spool; thread.visible = !!S.spool?.thread;
      if (S.spool) {
        const col = RING_COLS[S.ringsBroken] ?? 0x67e8f9;
        wound.material.color.setHex(col); wound.material.emissive.setHex(col);
        wound.scale.set(0.05 + 0.1 * S.spool.un, 1, 0.05 + 0.1 * S.spool.un);
        wheel.rotation.z = -S.spool.un * TAU * 4;
        if (S.spool.thread) {
          const a = -(Math.PI / 2 + S.spool.un * TAU), rad = sunR * [2.55, 2.1, 1.65][S.ringsBroken];
          thread.material.color.setHex(col);
          thread.userData.set({ x: sp.x + Math.cos(a) * rad, y: sp.y + Math.sin(a) * rad, z: 0 }, { x: sx, y: sy, z: 0.05 });
        }
      }
      // the lasso
      const L = S.lasso;
      loop.visible = !!L?.show;
      if (L?.show) {
        const h = { ...W(L.hand), z: 0.12 }, g = W(L.grab);
        lasso(qcurve(h, { x: (h.x + g.x) / 2, y: Math.min(h.y, g.y) - 0.2 * (1 - L.pk), z: 0.1 }, g, 12));
        loop.position.set(g.x, g.y, 0);
      } else lasso([]);
      // the golden wave
      wave.visible = S.wave > 0;
      if (wave.visible) { const r = (S.wave * v.W * 1.3) / v.kh; wave.position.set(sp.x, sp.y, 0.5); wave.scale.setScalar(Math.max(0.01, r)); wave.material.opacity = 0.55 * (1 - S.wave * 0.5); }
    },
  };
}

// ---------- the bridge between the 2D game and the 3D rooms ----------
import * as story from './story.js';

export class World {
  constructor(kit) {
    this.kit = kit;
    this.stage = new kit.Stage();
    this.knight = kit.makeKnight();
    this.peeker = kit.makeDragon();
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
    // the dragon peeking in from the left edge as the knight leaves
    const pk = extra.peek;
    this.peeker.visible = !!pk;
    if (pk) {
      r.scene.add(this.peeker);
      this.peeker.position.set(st.wx(pk.x), st.wy(pk.y), 0.4);
      this.peeker.scale.setScalar((pk.s / v.kh) * 0.85);
      this.peeker.userData.update(v.t, { flip: false, look: 1, worried: true, blink: false, mouth: pk.mouth });
    }
    this.knight.root.position.set(p.x, p.y, p.z);
    this.knight.pose(pose, v.t);
    st.draw(ctx, r.scene);
    const f = st.project(p.x, p.y, p.z);
    return { x: f.x, y: f.y, pose: { ...pose, lift: 0 } };
  }

  drawWalk(ctx, v, o) { return story.drawWalk(this, ctx, v, o); }
  drawOpening(ctx, v, o) { return story.drawOpening(this, ctx, v, o); }
  drawFinale(ctx, v, f, pan, o) { return story.drawFinale(this, ctx, v, f, pan, o); }

  // Draw the rooftop from the game's roof state (screen pixels). Returns the knight's feet.
  drawRoof(ctx, v, S) {
    const st = this.stage, c = ctx.canvas;
    const scale = Math.min(1.5, c.width / v.W);
    st.fit(Math.round(v.W * scale), Math.round(v.H * scale), v.W, v.H, v.gy, v.kh);
    const key = `${v.W}x${v.H}`;
    let r = this.roof;
    if (!r || r.key !== key) { r = this.roof = buildRoof(st); r.key = key; }
    r.scene.add(this.knight.root);
    const pose = { ...(S.knight.pose || {}) };
    const p = { x: st.wx(S.knight.x), y: st.wy(S.knight.y) + (pose.lift || 0) / v.kh, z: 0 };
    r.update(v, S);
    this.knight.root.position.set(p.x, p.y, p.z);
    this.knight.pose(pose, v.t);
    st.draw(ctx, r.scene);
    const f = st.project(p.x, p.y, p.z);
    return { x: f.x, y: f.y, pose: { ...pose, lift: 0 }, in3d: true };
  }
}

// Shared with story.js (walk map, opening, finale).
export { water, archDoor, brickTex, flagTex, ground };
