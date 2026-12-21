// Tiny Knight in 3D: the walk map between scenes, the opening and the finale.
// Same layout as the 2D versions in draw.js / tiny-knight.js: positions come in as screen
// pixels and are turned into world units on the knight's plane (z = 0) with st.wx / st.wy.
import {
  THREE, toy, roundedBox, mesh, box, ball, group, paint, nightLights, nightSky, makeDragon, makeSun,
  pennant, torch, clamp, lerp, ease, TAU,
} from './kit.js';
import { water, archDoor, brickTex, flagTex, ground } from './rooms.js';
import { COLOUR, ROOF, THUMB, mapPoints, mapSeg } from '../draw.js';

const seg = (x, a, b) => clamp((x - a) / (b - a));
const bump = (k) => Math.sin(Math.PI * clamp(k));

// ---------- shared bits ----------
// A scene's picture as a texture (the thumbnails are plain <img>s loaded by draw.js).
const TEX = {};
function thumbTex(id) {
  const img = THUMB[id];
  if (!img) return null;
  let t = TEX[id];
  if (!t) {
    t = TEX[id] = new THREE.Texture(img);
    t.colorSpace = THREE.SRGBColorSpace;
    if (img.complete && img.naturalWidth) t.needsUpdate = true;
    else img.addEventListener('load', () => { t.needsUpdate = true; }, { once: true });
  }
  return img.complete && img.naturalWidth ? t : null;
}

// A framed picture, centred on its group origin, facing the camera. set({ frame, dim, glow }).
function card(id, w) {
  const h = w * 0.45, pad = w * 0.035;
  const g = new THREE.Group();
  const frameMat = toy(0x57534e, { rough: 0.5, own: true });
  g.add(mesh(roundedBox(w + pad * 2, h + pad * 2, 0.06, 0.03), frameMat, { z: -0.03 }));
  const picMat = new THREE.MeshBasicMaterial({ color: 0x1e1b4b });
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), picMat);
  pic.position.z = 0.002;
  g.add(pic);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const halo = mesh(roundedBox(w + pad * 6, h + pad * 6, 0.01, 0.08), glowMat, { z: -0.07, shadow: false });
  g.add(halo);
  g.userData.set = ({ frame = 0x57534e, dim = 0, glow = 0 } = {}) => {
    frameMat.color.set(frame);
    frameMat.emissive.set(frame); frameMat.emissiveIntensity = glow * 0.6;
    const tex = thumbTex(id);
    if (tex && picMat.map !== tex) { picMat.map = tex; picMat.needsUpdate = true; }
    const c = tex ? 1 - dim : 0.5;
    picMat.color.setRGB(c, c, tex ? c : c * 0.9);
    glowMat.opacity = glow * 0.45;
  };
  g.userData.set();
  return g;
}

// Run fn with the camera moved down by dy world units (the finale's pan).
function shifted(st, dy, fn) {
  const c = st.camera;
  c.position.y -= dy; c.updateMatrixWorld();
  try { return fn(); } finally { c.position.y += dy; c.updateMatrixWorld(); }
}

// A daylight sky strip behind everything, faded in over the night one.
let DAY = null;
function daySky(scene) {
  DAY ||= paint(1024, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#38bdf8'); g.addColorStop(0.65, '#7dd3fc'); g.addColorStop(1, '#fde68a');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(64, 8), new THREE.MeshBasicMaterial({ map: DAY, fog: false, transparent: true, opacity: 0, depthWrite: false }));
  m.position.set(0, 1.1, -19.9); m.rotation.x = 0.26;
  scene.add(m);
  return m;
}

// Day and night lights in one scene; set(day) blends them.
function dayNight(scene, warmAt) {
  const night = nightLights(scene, { warmAt });
  const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x86efac, 0);
  scene.add(hemi);
  const sunL = new THREE.DirectionalLight(0xfff7d6, 0);
  sunL.position.set(3, 7, 6);
  scene.add(sunL);
  const nightBg = new THREE.Color(0x0b1033), dayBg = new THREE.Color(0x7dd3fc);
  const nightFog = new THREE.Color(0x2e2a55), dayFog = new THREE.Color(0xbae6fd);
  return (day) => {
    night.hemi.intensity = 1.25 * (1 - day);
    night.moon.intensity = 1.6 * (1 - day) + 0.1;
    night.key.intensity = 6 * (1 - day);
    hemi.intensity = 1.9 * day;
    sunL.intensity = 2.4 * day;
    scene.background.copy(nightBg).lerp(dayBg, day);
    scene.fog.color.copy(nightFog).lerp(dayFog, day);
  };
}

// Rolling hills far behind; returns a recolour function.
function hills(scene, { y = -1.4, z = -9.5 } = {}) {
  const mat = toy(0x312e81, { rough: 1, own: true });
  for (let q = 0; q < 9; q++) { const h = ball(2.4, 0x312e81, { x: -11 + q * 2.8, y, z, shadow: false }); h.material = mat; h.scale.set(1.3, 0.6, 1); scene.add(h); }
  const night = new THREE.Color(0x312e81), day = new THREE.Color(0x4ade80);
  return (d) => mat.color.copy(night).lerp(day, d);
}

// ---------- the walk map ----------
// One path, no choices: gate → each room's picture → the rooftop. Knight walks it; overlays
// (badge, sparkle, spyglass) stay in 2D and use the card centres this returns.
function buildWalk(st, castle, shields, final) {
  const { W, H, kh } = st.size, n = castle.length, pts = mapPoints(W, H, n);
  const P = (p) => ({ x: st.wx(p.x), y: st.wy(p.y) });
  const cwPx = W * (n > 4 ? 0.16 : 0.19), chPx = cwPx * 0.45, liftPx = H * (n > 4 ? 0.008 : 0.025);
  const cw = cwPx / kh, ch = chPx / kh, lift = liftPx / kh;
  const scene = new THREE.Scene();
  nightSky(scene, { land: false });
  const lights = nightLights(scene, { warmAt: [0, 2.6, 3.2] });
  lights.hemi.intensity = 1.6;
  Object.assign(lights.moon.shadow.camera, { left: -8, right: 8, top: 5, bottom: -2 });
  // the keep: a brick wall from the moat up past the top floor, with battlements
  const x0 = st.wx(W * 0.05), x1 = st.wx(W * 0.95), wallZ = -0.45;
  const topY = st.wy(pts[n + 1].y - liftPx - chPx - H * 0.06);
  const bottom = -1.6, wallH = topY - bottom;
  const tex = brickTex().clone(); tex.needsUpdate = true;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set((x1 - x0) / 1.4, wallH / 0.7);
  scene.add(mesh(new THREE.BoxGeometry(x1 - x0, wallH, 0.5), new THREE.MeshStandardMaterial({ map: tex, color: 0xc4b5fd, roughness: 0.95 }), { y: bottom + wallH / 2, z: wallZ - 0.25, receive: true }));
  for (let x = x0 + 0.12; x < x1; x += 0.42) scene.add(box(0.22, 0.22, 0.5, 0x4c4777, { x, y: topY + 0.11, z: wallZ - 0.25, rough: 0.9 }));
  // a stone floor under each row; stairs up the outside between rows
  const rows = pts.at(-1).row + 1;
  for (let q = 0; q < rows; q++) {
    const y = P(pts[q * 3]).y;
    scene.add(mesh(roundedBox(st.wx(W * 0.9) - st.wx(W * 0.1), 0.08, 0.55, 0.03), toy(0x57534e, { rough: 0.85 }), { y: y - 0.04, z: 0.12, receive: true }));
  }
  const stepMat = toy(0x6b645e, { rough: 0.85 });
  for (let i = 0; i < n + 1; i++) {
    if (pts[i].row === pts[i + 1].row) continue;
    for (let q = 0; q <= 9; q++) {
      const p = P(mapSeg(pts, i, q / 9, W, H));
      scene.add(mesh(roundedBox(0.32, 0.08, 0.5, 0.03), stepMat, { x: p.x, y: p.y - 0.04, z: 0, receive: true }));
    }
  }
  // the moat along the bottom
  const moat = new THREE.Group(); moat.position.y = st.wy(H * 0.93) + 0.05; scene.add(moat);
  const ripple = water(moat, -14, 14, { zBack: wallZ - 0.5, zFront: 3 });
  // the path: little stones, gold where the knight has walked
  const pale = new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.6, transparent: true, opacity: 0.55 });
  const goldM = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 0.8, roughness: 0.4 });
  const dotGeo = new THREE.SphereGeometry(0.035, 10, 8);
  const dots = [];
  for (let i = 0; i < n + 1; i++) for (let q = 1; q < 12; q++) {
    const p = P(mapSeg(pts, i, q / 12, W, H));
    const m = new THREE.Mesh(dotGeo, pale); m.position.set(p.x, p.y + 0.02, 0.28); m.scale.y = 0.5;
    scene.add(m); dots.push({ m, i, k: q / 12 });
  }
  // the gate at the start
  const g0 = P(pts[0]);
  archDoor(scene, g0.x, g0.y, { w: 0.42, h: 0.58, z: wallZ + 0.01 }).userData.set(0);
  // the rooms' pictures on the wall, each above its point, with a pennant once done
  const cardZ = wallZ + 0.06;
  const cards = castle.map((id, j) => {
    const c = card(id, cw), p = P(pts[j + 1]);
    c.position.set(p.x, p.y + lift + ch / 2, cardZ); scene.add(c);
    const f = pennant(0.42); f.position.set(p.x + cw * 0.44, p.y, 0.1); f.visible = false; scene.add(f);
    return { c, f, id };
  });
  // the rooftop: this adventure's rings and the sunbeam, fanned out
  const R = P(pts[n + 1]), stack = [...shields, final];
  const roofCards = stack.map((id, q) => {
    const f = q - (stack.length - 1) / 2, c = card(id, cw * 0.92);
    c.position.set(R.x + f * cw * 0.12, R.y + lift + ch * 0.46 - Math.abs(f) * 0.025, cardZ + q * 0.04);
    c.rotation.z = -f * 0.07; scene.add(c);
    return c;
  });
  // the sun in its rings at the top, the dragon beside it
  const syPx = Math.max(H * 0.1, pts[n + 1].y - liftPx - chPx - H * 0.17);
  const sunR = (H * 0.045) / kh, sun = makeSun(sunR);
  sun.position.set(0, st.wy(syPx), -0.2); scene.add(sun);
  const dragon = makeDragon(); dragon.scale.setScalar((H * 0.12 / kh) * 0.85); scene.add(dragon);
  const dHome = { x: st.wx(W / 2 - H * 0.16), y: st.wy(syPx + H * 0.06) - 0.25 };
  // torches along the wall, between the pictures
  const torches = [];
  for (let q = 0; q < rows; q++) for (const fx of [0.36, 0.64]) {
    const tr = torch({ light: false }); const y = P(pts[q * 3]).y;
    tr.position.set(st.wx(W * fx), y + lift + ch * 0.55, wallZ + 0.04); scene.add(tr); torches.push(tr);
  }
  return {
    scene, pts,
    // screen centres of each stop's picture (index = point; 0 is the gate)
    centres: () => [{ x: pts[0].x, y: pts[0].y - H * 0.08 }, ...cards.map(({ c }) => st.project(c.position.x, c.position.y, c.position.z)), st.project(R.x, R.y + lift + ch * 0.46, cardZ)],
    update(v, o) {
      const { t } = v, { at, k, done, pop = 1, hop = 0 } = o, target = at + 1;
      ripple(t);
      for (const tr of torches) tr.userData.update(t + tr.position.x, 1);
      for (const d of dots) d.m.material = d.i < at || (d.i === at && k >= 1) || (d.i === at && d.k <= k) ? goldM : pale;
      const glow = 0.6 + 0.4 * Math.sin(t * 6);
      cards.forEach(({ c, f, id }, j) => {
        const isDone = j < done, next = j + 1 === target;
        c.userData.set({ frame: isDone ? COLOUR[id] : next ? 0xfde047 : 0x57534e, dim: isDone || next ? 0 : 0.5, glow: next ? glow : 0 });
        const grow = isDone ? (j === done - 1 ? ease(pop) : 1) : 0;
        f.visible = grow > 0.01;
        if (f.visible) { f.scale.setScalar(grow); f.userData.set(COLOUR[id], t * 3 + j); }
      });
      const roofNext = target === n + 1;
      roofCards.forEach((c, q) => c.userData.set({ frame: roofNext ? 0xfde047 : 0x57534e, dim: roofNext ? 0 : 0.5, glow: roofNext && q === roofCards.length - 1 ? glow : 0 }));
      sun.userData.update(t, { bright: 0.35, rings: [{}, {}, {}] });
      dragon.position.set(dHome.x, dHome.y + Math.sin(t * 2) * 0.035, -0.1);
      dragon.userData.update(t, { flap: t * 6, look: 1, flip: false });
      // the knight's spot, facing and pose (sizes as in the 2D map: half the room size)
      const kp = k <= 0 ? pts[at] : k >= 1 ? pts[at + 1] : mapSeg(pts, at, k, W, H);
      const ahead = mapSeg(pts, Math.min(at, n), Math.min(1, k + 0.05), W, H);
      const walking = k > 0 && k < 1;
      const liftK = Math.sin(Math.PI * hop) * H * 0.05 + (walking ? Math.abs(Math.sin(t * 12)) * H * 0.008 : 0);
      return {
        x: st.wx(kp.x), y: st.wy(kp.y) + liftK / kh,
        pose: { scale: 0.5, face: ahead.x < kp.x - 0.5 ? -1 : 1, walk: walking ? t * 12 : null, arm: k <= 0 ? 'wave' : hop > 0 ? 'cheer' : 'rest', armK: k <= 0 ? t : 1, air: hop > 0 ? bump(hop) : 0 },
      };
    },
  };
}

// ---------- the opening: the dragon steals the sun ----------
function buildOpening(st) {
  const { W, H, kh } = st.size;
  const scene = new THREE.Scene();
  const nightPlane = nightSky(scene);
  nightPlane.material.transparent = true;
  const land = scene.children.find((c) => c.isMesh && c.geometry.type === 'PlaneGeometry' && c.rotation.x < -1);
  land.material = toy(0x2f2a5a, { rough: 1, own: true });
  const landNight = new THREE.Color(0x2f2a5a), landDay = new THREE.Color(0x65c77f);
  const day = daySky(scene);
  const setLight = dayNight(scene, [st.wx(W * 0.62), 2.6, 1.5]);
  const hillCol = hills(scene);
  // a grassy hill in front, the castle on it
  const grass = new THREE.Group(); scene.add(grass);
  ground(grass, -14, 14, { top: 0x4ade80, earth: 0x7c4a2d, zBack: -4.5, zFront: 1.5 });
  const cx = st.wx(W * 0.62), cz = -2.4;
  const stone = toy(0xa8a29e, { rough: 0.85, own: true });
  const kw = (H * 0.36) / kh * 1.1, khh = (H * 0.42) / kh * 0.85;
  const parts = [];
  const add = (geo, o) => { const m = mesh(geo, stone, { receive: true, ...o }); scene.add(m); parts.push(m); return m; };
  add(roundedBox(kw, khh, 1.2, 0.08), { x: cx, y: khh / 2, z: cz });
  for (let q = 0; q < 6; q++) add(roundedBox(0.2, 0.2, 1.2, 0.04), { x: cx - kw / 2 + 0.12 + q * (kw - 0.24) / 5, y: khh + 0.1, z: cz });
  const tw = (H * 0.1) / kh * 1.2, th = (H * 0.2) / kh * 0.8;
  add(roundedBox(tw, th, tw, 0.06), { x: cx, y: khh + th / 2, z: cz });
  const roof = mesh(new THREE.ConeGeometry(tw * 0.8, 0.5, 8), toy(0x7c3aed, { rough: 0.6 }), { x: cx, y: khh + th + 0.25, z: cz }); scene.add(roof);
  const winMat = toy(0x44403c, { emissive: 0xfbbf24, own: true });
  for (const [dx, dy] of [[-0.45, 0.9], [0.45, 0.9], [0, khh + th * 0.55]]) scene.add(mesh(roundedBox(0.18, 0.28, 0.05, 0.04), winMat, { x: cx + dx, y: dy, z: cz + (dy > khh ? tw / 2 : 0.6) + 0.01, shadow: false }));
  const door = archDoor(scene, cx, 0, { w: 0.42, h: 0.6, z: cz + 0.61 }); door.userData.set(0);
  // the sun: home in the sky, carried to the tower top
  const sunR = (H * 0.06) / kh, sun = makeSun(sunR); scene.add(sun);
  const home = { x: st.wx(W * 0.28), y: st.wy(H * 0.26), z: -0.6 };
  const top = { x: cx, y: khh + th + 0.8, z: cz };
  const dragon = makeDragon(); dragon.scale.setScalar((H * 0.22 / kh) * 0.85); scene.add(dragon);
  return {
    scene,
    update(v, o) {
      const { t } = v, night = seg(o, 2.2, 4.0);
      setLight(1 - night);
      nightPlane.material.opacity = night; day.material.opacity = 1 - night;
      hillCol(1 - night * 0.85);
      land.material.color.copy(landNight).lerp(landDay, 1 - night);
      stone.color.setHex(0xa8a29e).lerp(new THREE.Color(0x4c4777), night);
      winMat.emissiveIntensity = night * 1.2;
      const carry = ease(seg(o, 2.4, 4.0));
      const sp = { x: lerp(home.x, top.x, carry), y: lerp(home.y, top.y, carry) + bump(carry) * 0.2, z: lerp(home.z, top.z, carry) };
      sun.position.set(sp.x, sp.y, sp.z);
      sun.scale.setScalar(1 - carry * 0.3);
      sun.userData.update(t, { bright: 1 - night * 0.7, rings: [0, 1, 2].map((r) => ({ gone: o < 1.6 + r * 0.25 })) });
      // the dragon swoops in from the right, grabs the sun, carries it, then flies off
      const inK = ease(seg(o, 0, 1.6));
      const hold = { x: sp.x + 0.45, y: sp.y - 0.55, z: sp.z + 0.3 };
      let d = { x: lerp(st.wx(W * 1.15), hold.x, inK), y: lerp(st.wy(H * 0.15), hold.y, inK), z: hold.z };
      let flip = true, tilt = (1 - inK) * 0.3;
      if (o > 2.4) { d = hold; tilt = 0; }
      if (o > 4.0) { const a = seg(o, 4.0, 5.0); d = { x: hold.x + a * 4.5, y: hold.y + a * 2, z: hold.z }; flip = false; tilt = 0.35 * a; }
      dragon.visible = o < 5.2;
      dragon.position.set(d.x, d.y, d.z);
      dragon.rotation.z = flip ? tilt : tilt;
      dragon.userData.update(t, { flap: t * 9, look: flip ? -1 : 1, flip });
    },
  };
}

// ---------- the finale: the dragon tumbles, morning returns, pan down the castle ----------
function buildFinale(st, castle) {
  const { W, H, kh } = st.size, floors = castle.length;
  const X = (f) => st.wx(f * W);
  const scene = new THREE.Scene();
  const nightPlane = nightSky(scene, { land: false }); nightPlane.material.transparent = true;
  // the night land plane would slice through the tall keep as the camera pans down
  for (const c of scene.children) if (c.isMesh && c.geometry.type === 'PlaneGeometry' && c.rotation.x < -1) c.visible = false;
  const day = daySky(scene);
  const setLight = dayNight(scene, [X(0.4), 2.6, 2.6]);
  const hillCol = hills(scene, { y: -4, z: -12 });
  // the light from the sun casts shadows the whole way down the castle
  const floorH = 0.42 * H / kh, top = st.wy(H), base = 0.3 * H / kh;
  const bottom = top - floors * floorH - base;
  const sunL = scene.children.find((c) => c.isDirectionalLight && c.color.getHex() === 0xfff7d6);
  sunL.castShadow = true; sunL.shadow.mapSize.set(2048, 2048);
  Object.assign(sunL.shadow.camera, { left: -7, right: 7, top: 4, bottom: bottom - 2, near: 0.5, far: 30 });
  sunL.shadow.bias = -0.0015;
  // the roof deck, which is the top of the keep
  const kx0 = X(0.1), kx1 = X(0.9), front = 0.9;
  scene.add(mesh(new THREE.BoxGeometry(kx1 - kx0 + 0.3, 0.4, 4.4), new THREE.MeshStandardMaterial({ map: flagTex(), roughness: 0.9 }), { y: -0.2, z: front - 2.2, receive: true, shadow: false }));
  scene.add(box(kx1 - kx0 + 0.3, 0.4, 0.3, 0xa8a29e, { y: 0.2, z: front - 4.3, shadow: false }));
  for (let x = kx0; x < kx1; x += 0.7) scene.add(box(0.35, 0.28, 0.3, 0xa8a29e, { x, y: 0.54, z: front - 4.3, shadow: false }));
  // the keep below, light stone in daylight
  const kw = X(0.8) - X(0.2), wallH = -0.2 - bottom + 0.4;
  const stoneTex = paint(512, 256, (c, w, h) => {
    c.fillStyle = '#b8b2ac'; c.fillRect(0, 0, w, h);
    const bh = h / 4, bw = w / 4, shades = ['#d6d3d1', '#cfcac6', '#ddd9d6'];
    for (let r = 0; r < 4; r++) for (let q = 0; q < 6; q++) { c.fillStyle = shades[(r * 3 + q) % 3]; c.beginPath(); c.roundRect((q - (r % 2) * 0.5) * bw + 4, r * bh + 4, bw - 8, bh - 8, 10); c.fill(); }
  });
  stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping; stoneTex.repeat.set(kw / 1.3, wallH / 0.65);
  scene.add(mesh(new THREE.BoxGeometry(kw, wallH, 1.6), new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.9 }), { y: bottom - 0.4 + wallH / 2, z: front - 0.6 - 0.8, receive: true }));
  const face = front - 0.6; // the keep's front face
  // one floor per room: a window with the room's picture, two torches, the room's pennant
  const order = castle.slice().reverse();
  const torches = [], flags = [];
  order.forEach((id, j) => {
    const mid = top - (j + 0.5) * floorH;
    const c = card(id, 1.25); c.position.set(0, mid + 0.05, face + 0.05); scene.add(c);
    c.userData.set({ frame: COLOUR[id], glow: 0.25 });
    scene.add(box(1.5, 0.1, 0.25, 0x78716c, { y: mid - 0.36, z: face + 0.1 }));
    for (const d of [-1, 1]) { const tr = torch({ light: false }); tr.position.set(d * 0.95, mid - 0.05, face + 0.06); scene.add(tr); torches.push(tr); }
    const side = j % 2 ? -1 : 1, f = pennant(0.66);
    f.position.set(side > 0 ? X(0.8) : X(0.2), mid - 0.2, face - 0.2); f.scale.x = side; scene.add(f);
    flags.push({ f, id, j });
    // a ledge between floors
    scene.add(box(kw + 0.1, 0.08, 0.2, 0x8a847e, { y: top - j * floorH - 0.04, z: face + 0.05, shadow: false }));
  });
  // the ground at the bottom: grass, the moat and the gate
  const land = new THREE.Group(); land.position.y = bottom; scene.add(land);
  ground(land, -14, X(0.2) - 0.5, { top: 0x4ade80, zBack: face - 2, zFront: face + 0.9 });
  ground(land, X(0.8) + 0.5, 14, { top: 0x4ade80, zBack: face - 2, zFront: face + 0.9 });
  ground(land, X(0.2) - 0.55, X(0.8) + 0.55, { top: 0x4ade80, zBack: face - 2, zFront: face + 0.9 });
  const moat = new THREE.Group(); moat.position.y = bottom - 0.1; scene.add(moat);
  const ripple = water(moat, -14, 14, { zBack: face + 0.95, zFront: face + 2.6 });
  const gate = archDoor(scene, 0, bottom, { w: 0.8, h: 1.1, z: face + 0.02 }); gate.userData.set(0);
  // the nest, the dragon and the sun up top
  const nx = X(0.8);
  const nest = new THREE.Group(); nest.position.set(nx, 0, -0.2); scene.add(nest);
  const twig = toy(0x92400e, { rough: 1 });
  const bowl = mesh(new THREE.TorusGeometry(0.62, 0.17, 10, 28), twig); bowl.rotation.x = Math.PI / 2; bowl.position.y = 0.14; bowl.scale.z = 1.3; nest.add(bowl);
  nest.add(mesh(new THREE.CylinderGeometry(0.62, 0.5, 0.12, 24), toy(0x78350f, { rough: 1 }), { y: 0.06 }));
  for (let q = 0; q < 16; q++) {
    const a = (q / 16) * TAU, s = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 5), toy(0xa16207, { rough: 1 }), { x: Math.cos(a) * 0.66, y: 0.2, z: Math.sin(a) * 0.66 * 0.6 });
    s.rotation.set(0.4 * Math.sin(a * 3), a, 1.1 + 0.2 * Math.cos(a * 2)); nest.add(s);
  }
  const dragon = makeDragon(); dragon.scale.setScalar((H * 0.26 / kh) * 0.85); scene.add(dragon);
  const sun = makeSun((H * 0.075) / kh); scene.add(sun);
  const rays = new THREE.Mesh(new THREE.CircleGeometry(0.75, 48), new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(rays);
  const from = { x: X(ROOF.dragonX), y: 0.13 * H / kh }, to = { x: nx, y: 0.18 };
  return {
    scene, panMax: floors * floorH + 0.42 * H / kh + 0.7,
    hicAt: { x: nx - 0.85, y: 1.4, z: 0 },
    update(v, f, knightX) {
      const { t } = v, d = ease(seg(f, 1.0, 3.4));
      setLight(d);
      nightPlane.material.opacity = 1 - d; day.material.opacity = d;
      hillCol(d);
      ripple(t);
      for (const tr of torches) tr.userData.update(t + tr.position.y, 1);
      for (const { f: fl, id, j } of flags) fl.userData.set(COLOUR[id], t * 3 + j);
      const sk = ease(seg(f, 0.8, 3.0));
      sun.position.set(lerp(X(ROOF.sunX), 0, sk), lerp(st.wy(H * 0.27), st.wy(H * 0.16), sk), -0.6);
      sun.userData.update(t, { bright: 1, rings: [{ gone: true }, { gone: true }, { gone: true }] });
      rays.position.copy(sun.position).add(new THREE.Vector3(0, 0, -0.05));
      rays.scale.setScalar(1 + Math.sin(t * 2) * 0.05 + d * 0.3);
      rays.material.opacity = 0.3 * d;
      // the dragon: blasted off its perch, tumbling, into the nest with a hiccup
      const g = ease(seg(f, 0, 1.4));
      const hic = f > 1.5 ? Math.max(0, Math.sin((f - 1.5) * 3)) * (f < 4 ? 1 : 0) : 0;
      dragon.position.set(lerp(from.x, to.x, g), lerp(from.y, to.y, g) + bump(g) * 1.25 + hic * 0.12, -0.2);
      dragon.userData.update(t, { spin: g < 1 ? g * TAU * 2 : 0, blink: f > 1.4 && f < 1.7, mouth: hic * 0.6, worried: f < 2, look: -1, flip: true, flap: g < 1 ? t * 12 : t * 2 });
      return { x: knightX, y: 0 };
    },
  };
}

// ---------- drawing, called from World ----------
function fit(st, ctx, v) {
  const c = ctx.canvas, scale = Math.min(1.5, c.width / v.W);
  st.fit(Math.round(v.W * scale), Math.round(v.H * scale), v.W, v.H, v.gy, v.kh);
}

// o: { castle, shields, final, at, k, done, pop, hop }. Returns { pts, centres }.
export function drawWalk(world, ctx, v, o) {
  const st = world.stage; fit(st, ctx, v);
  const key = `${v.W}x${v.H}:${o.castle.join()}:${o.shields.join()}:${o.final}`;
  let s = world.walk;
  if (!s || s.key !== key) { s = world.walk = buildWalk(st, o.castle, o.shields, o.final || 'sunbeam'); s.key = key; }
  const kp = s.update(v, o);
  const kn = world.knight;
  s.scene.add(kn.root);
  kn.root.position.set(kp.x, kp.y, 0);
  kn.pose(kp.pose, v.t);
  st.draw(ctx, s.scene);
  kn.root.scale.setScalar(1);
  return { pts: s.pts, centres: s.centres() };
}

export function drawOpening(world, ctx, v, o) {
  const st = world.stage; fit(st, ctx, v);
  const key = `${v.W}x${v.H}`;
  let s = world.opening;
  if (!s || s.key !== key) { s = world.opening = buildOpening(st); s.key = key; }
  s.update(v, o);
  st.draw(ctx, s.scene);
}

// f: seconds into the finale. pan: 0..1 of the way down. knightX: px. Returns the hiccup bubble
// spot on screen (or null) so the 2D overlay can draw it.
export function drawFinale(world, ctx, v, f, pan, { castle, knightX, pose }) {
  const st = world.stage; fit(st, ctx, v);
  const key = `${v.W}x${v.H}:${castle.join()}`;
  let s = world.finale;
  if (!s || s.key !== key) { s = world.finale = buildFinale(st, castle); s.key = key; }
  s.update(v, f, knightX);
  const kn = world.knight;
  s.scene.add(kn.root);
  kn.root.position.set(st.wx(knightX), (pose.lift || 0) / v.kh, 0);
  kn.pose({ ...pose, lift: 0 }, v.t);
  return shifted(st, pan * s.panMax, () => {
    st.draw(ctx, s.scene);
    return st.project(s.hicAt.x, s.hicAt.y, s.hicAt.z);
  });
}
