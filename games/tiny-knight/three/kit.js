// Tiny Knight in 3D: the shared kit. Soft-toy look (rounded shapes, smooth matte colours), cosy
// night lighting, side-on camera tilted about 15°, minimal effects. Everything is built in code.
//
// World units: 1 = the knight's height (the 2D game's `kh`). x = right on screen, y = up,
// z = toward the camera. The floor the knight stands on is y = 0, z = 0. The 2D game still works
// out where the knight is and what he's doing (scenes, turn timing); the stage maps those screen
// positions into the world, so the flat HUD (stars, badge, cue) lines up on top.

import * as THREE from '../../../vendor/three/three.module.min.js';
export { THREE };

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };

// ---------- materials and shapes ----------
const MATS = new Map();
// A soft vinyl-toy material. Shared by colour unless `own` (for things that fade or glow alone).
export function toy(color, { rough = 0.62, metal = 0, emissive = 0x000000, glow = 0, own = false, opacity = 1 } = {}) {
  const key = `${color}|${rough}|${metal}|${emissive}|${glow}|${opacity}`;
  if (!own && MATS.has(key)) return MATS.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity: glow });
  if (opacity < 1) { m.transparent = true; m.opacity = opacity; }
  if (!own) MATS.set(key, m);
  return m;
}

// A box with rounded edges and corners (radius r), the basic building block of the soft look.
export function roundedBox(w, h, d, r = 0.05, seg = 4) {
  r = Math.min(r, w / 2, h / 2, d / 2);
  const g = new THREE.BoxGeometry(w, h, d, seg * 2, seg * 2, seg * 2);
  const p = g.attributes.position, v = new THREE.Vector3(), inner = new THREE.Vector3();
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    inner.set(clamp(v.x, -hx, hx), clamp(v.y, -hy, hy), clamp(v.z, -hz, hz));
    v.sub(inner);
    if (v.lengthSq() > 1e-12) v.setLength(r);
    v.add(inner);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function mesh(geo, mat, { x = 0, y = 0, z = 0, shadow = true, receive = false } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = receive;
  return m;
}
export const box = (w, h, d, color, o = {}) => mesh(roundedBox(w, h, d, o.r ?? Math.min(w, h, d) * 0.22), toy(color, o), o);
export const ball = (r, color, o = {}) => mesh(new THREE.SphereGeometry(r, 24, 16), toy(color, o), o);
// a capsule from its middle, along y
export const pill = (r, len, color, o = {}) => mesh(new THREE.CapsuleGeometry(r, len, 6, 14), toy(color, o), o);
export const group = (...kids) => { const g = new THREE.Group(); for (const k of kids) g.add(k); return g; };

// A canvas texture drawn once by fn(ctx, w, h).
export function paint(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  fn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- the stage: renderer, camera, mapping between screen and world ----------
export class Stage {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 80);
    this.pitch = 15 * Math.PI / 180;
    this.size = { pw: 0, ph: 0, W: 0, H: 0 };
    this.v = new THREE.Vector3();
  }

  // Match the 2D canvas and the 2D layout: floor at `gy`, `kh` pixels per world unit.
  fit(pw, ph, W, H, gy, kh) {
    const s = this.size;
    if (s.pw !== pw || s.ph !== ph) { this.renderer.setSize(pw, ph, false); s.pw = pw; s.ph = ph; }
    if (s.W === W && s.H === H && s.gy === gy && s.kh === kh) return;
    Object.assign(s, { W, H, gy, kh });
    const cam = this.camera, half = (H / kh) / 2;
    cam.aspect = W / H;
    const d = half / Math.tan((cam.fov * Math.PI / 180) / 2);
    const ty = (gy - H / 2) / kh; // world y at the middle of the screen
    cam.position.set(0, ty + Math.sin(this.pitch) * d, Math.cos(this.pitch) * d);
    cam.lookAt(0, ty, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  // screen pixels (on the floor plane z = 0) → world
  wx(x) { return (x - this.size.W / 2) / this.size.kh; }
  wy(y) { return (this.size.gy - y) / this.size.kh; }
  // world → screen pixels
  project(x, y, z = 0) {
    const v = this.v.set(x, y, z).project(this.camera);
    return { x: (v.x + 1) / 2 * this.size.W, y: (1 - v.y) / 2 * this.size.H };
  }

  // Render a scene and copy it onto the game's 2D canvas, covering it.
  draw(ctx, scene) {
    this.renderer.render(scene, this.camera);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }
}

// ---------- cosy night: lights and backdrop ----------
// Lights for a room: purple sky fill, a cool moon that casts the soft shadows, a warm key.
export function nightLights(scene, { warm = 0xffb066, warmAt = [3, 2.2, 2.5] } = {}) {
  const hemi = new THREE.HemisphereLight(0x9f8fe0, 0x2a2140, 1.25);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xc7d2fe, 1.6);
  moon.position.set(-3, 6, 5);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -6, right: 6, top: 4, bottom: -2, near: 0.5, far: 20 });
  moon.shadow.radius = 4; moon.shadow.bias = -0.0015;
  scene.add(moon);
  const key = new THREE.PointLight(warm, 6, 9, 1.6);
  key.position.set(...warmAt);
  scene.add(key);
  return { hemi, moon, key };
}

// A far night sky with twinkle-free stars and a soft glow low down. Big plane far behind.
let SKY = null;
export function nightSky(scene, { land = true } = {}) {
  // The camera looks down 15°, so only a low band of the far sky shows: a wide strip, dark at the
  // top of the screen and warmer purple at the horizon.
  SKY ||= paint(2048, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0b1033'); g.addColorStop(0.6, '#2a2260'); g.addColorStop(1, '#55448a');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const x = ((i * 0.6180339) % 1) * w, y = ((i * 0.3819) % 0.8) * h;
      c.fillStyle = `rgba(255,255,255,${0.35 + 0.55 * ((i * 0.37) % 1)})`;
      c.beginPath(); c.arc(x, y, 1 + (i % 3) * 0.6, 0, TAU); c.fill();
    }
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(64, 8), new THREE.MeshBasicMaterial({ map: SKY, fog: false }));
  sky.position.set(0, 1.1, -20);
  sky.rotation.x = 0.26;
  scene.add(sky);
  // the land beyond the room, fading into the night
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, land ? 20 : 40), toy(0x2f2a5a, { rough: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, land ? -0.35 : -7, land ? -13 : -10);
  scene.add(ground);
  scene.background = new THREE.Color(0x0b1033);
  scene.fog = new THREE.Fog(0x2e2a55, 12, 30);
  return sky;
}

// Distant castle towers: dark soft blocks with warm windows.
export function farCastle(scene, towers = [[-6.5, 2.2], [-3.4, 1.6], [0.6, 2.6], [4.2, 1.9], [7.4, 2.4]], z = -10) {
  const dark = toy(0x2e2a55, { rough: 0.9 }), win = toy(0xfde68a, { emissive: 0xfbbf24, glow: 0.9 });
  for (const [x, h] of towers) {
    const t = box(1.3, h, 1.3, 0x2e2a55, { r: 0.12, shadow: false });
    t.material = dark; t.position.set(x, h / 2 - 0.35, z);
    scene.add(t);
    for (let k = 0; k < 3; k++) { const c = box(0.26, 0.26, 0.45, 0x2e2a55, { shadow: false }); c.material = dark; c.position.set(x - 0.45 + k * 0.45, h - 0.22, z); scene.add(c); }
    const w = box(0.2, 0.3, 0.05, 0xfde68a, { shadow: false }); w.material = win; w.position.set(x, h * 0.6 - 0.35, z + 0.66); scene.add(w);
  }
}

// ---------- props ----------
// The magic archway out of a room: stone frame and a swirling portal. Base centre at (x, 0, z).
export function magicArch(w = 0.75, h = 1.35) {
  const g = new THREE.Group(), stone = toy(0x78716c, { rough: 0.85 });
  const r = w / 2, legH = h - r, t = 0.16;
  for (const d of [-1, 1]) { const leg = mesh(roundedBox(t, legH, t * 1.2, 0.05), stone, { x: d * (r + t / 2 - 0.02), y: legH / 2 }); g.add(leg); }
  const top = mesh(new THREE.TorusGeometry(r + t / 2 - 0.02, t / 2, 12, 24, Math.PI), stone, { y: legH });
  g.add(top);
  // portal: a swirl texture spinning slowly, glowing purple
  const swirl = paint(256, 256, (c, W) => {
    const gr = c.createRadialGradient(W / 2, W / 2, 4, W / 2, W / 2, W / 2);
    gr.addColorStop(0, '#f5f3ff'); gr.addColorStop(0.35, '#c4b5fd'); gr.addColorStop(1, '#6d28d9');
    c.fillStyle = gr; c.fillRect(0, 0, W, W);
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 5;
    for (let a = 0; a < 3; a++) { c.beginPath(); for (let q = 0; q < 60; q++) { const ang = a * TAU / 3 + q * 0.12, rr = q * 2.1; c.lineTo(W / 2 + Math.cos(ang) * rr, W / 2 + Math.sin(ang) * rr); } c.stroke(); }
  });
  swirl.center.set(0.5, 0.5);
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0); shape.lineTo(-r, legH); shape.absarc(0, legH, r, Math.PI, 0, true); shape.lineTo(r, 0); shape.closePath();
  const pg = new THREE.ShapeGeometry(shape, 24);
  // map UVs to the bounding box so the swirl fills the doorway
  const uv = pg.attributes.uv, pp = pg.attributes.position;
  for (let i = 0; i < pp.count; i++) uv.setXY(i, (pp.getX(i) + r) / (2 * r), pp.getY(i) / h);
  const portalMat = new THREE.MeshStandardMaterial({ map: swirl, emissive: 0x8b5cf6, emissiveMap: swirl, emissiveIntensity: 1.1, roughness: 1 });
  const portal = new THREE.Mesh(pg, portalMat);
  portal.position.z = 0.01;
  g.add(portal);
  const light = new THREE.PointLight(0xa78bfa, 2.5, 3.5, 1.5);
  light.position.set(0, h * 0.5, 0.5);
  g.add(light);
  g.userData.update = (t, glow = 1) => {
    swirl.rotation = t * 0.8;
    portalMat.emissiveIntensity = 0.25 + 0.9 * glow;
    light.intensity = 2.5 * glow;
  };
  return g;
}

// A pennant on a pole; flag colour can change. Base of the pole at the group origin.
export function pennant(h = 0.62) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, h, 8), toy(0x8b5a2b), { y: h / 2 }));
  g.add(ball(0.035, 0xfacc15, { y: h + 0.02, metal: 0.3, rough: 0.4 }));
  // a flag made of a little grid so it can wave
  const fg = new THREE.PlaneGeometry(0.34, 0.2, 8, 2);
  const p = fg.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 0.17, y = p.getY(i); p.setXY(i, x, y * (1 - x / 0.4)); }
  fg.translate(0, h - 0.12, 0);
  const base = Float32Array.from(p.array);
  const mat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.7, side: THREE.DoubleSide });
  const flag = mesh(fg, mat);
  g.add(flag);
  g.userData.set = (color, wave = 0) => {
    mat.color.set(color);
    for (let i = 0; i < p.count; i++) { const x = base[i * 3]; p.setZ(i, Math.sin(wave + x * 12) * 0.025 * (x / 0.34)); }
    p.needsUpdate = true;
  };
  return g;
}

// A wall torch with a little flame and warm light.
export function torch({ light = true } = {}) {
  const g = new THREE.Group();
  g.add(box(0.08, 0.22, 0.08, 0x57534e, { y: 0 }));
  g.add(mesh(new THREE.CylinderGeometry(0.06, 0.035, 0.1, 10), toy(0x78350f), { y: 0.14 }));
  const flame = mesh(new THREE.SphereGeometry(0.07, 14, 10), toy(0xfde047, { emissive: 0xf59e0b, glow: 1.6, own: true }), { y: 0.23, shadow: false });
  flame.scale.set(1, 1.5, 1);
  g.add(flame);
  let pl = null;
  if (light) { pl = new THREE.PointLight(0xffa040, 2.2, 3.2, 1.8); pl.position.set(0, 0.3, 0.25); g.add(pl); }
  g.userData.update = (t, on = 1) => {
    const f = 1 + Math.sin(t * 13) * 0.06 + Math.sin(t * 7.3) * 0.05;
    flame.scale.set(f * on, 1.5 * f * on, f * on);
    flame.visible = on > 0.02;
    if (pl) pl.intensity = 2.2 * on * f;
  };
  return g;
}

// ---------- the knight ----------
// Taller proportions (about three heads), closed helmet with friendly eyes in the visor, red plume,
// blue tunic. Posed from the same pose object the 2D knight takes:
// { lean, crouch, arm, armK, walk, wings, flap, scale, alpha, face, lift, air, step, stepSide,
//   blink, holdPennant }
const L1 = 0.19, L2 = 0.19; // thigh, shin
const A1 = 0.22, A2 = 0.2; // upper arm, forearm

export function makeKnight() {
  const mats = {
    steel: toy(0xd7dee8, { rough: 0.38, metal: 0.35, own: true }),
    dark: toy(0x64748b, { rough: 0.5, metal: 0.3, own: true }),
    tunic: toy(0x2563eb, { rough: 0.7, own: true }),
    gold: toy(0xfacc15, { rough: 0.4, metal: 0.4, own: true }),
    plume: toy(0xef4444, { rough: 0.75, own: true }),
    visor: toy(0x1e293b, { rough: 0.5, own: true }),
    white: toy(0xffffff, { rough: 0.3, own: true }),
    pupil: toy(0x0f172a, { rough: 0.3, own: true }),
    boot: toy(0x334155, { rough: 0.6, own: true }),
    wing: toy(0xfff7d6, { rough: 0.8, own: true }),
  };
  const root = new THREE.Group();          // at the feet, screen position
  const leanG = new THREE.Group(); root.add(leanG);    // leans sideways in the screen plane
  const yawG = new THREE.Group(); leanG.add(yawG);     // turns to face left/right, 3/4 to camera
  const body = new THREE.Group(); yawG.add(body);      // drops when crouching
  const shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
  shadowDisc.rotation.x = -Math.PI / 2; shadowDisc.position.y = 0.005; shadowDisc.scale.set(1, 0.6, 1);
  root.add(shadowDisc);

  const HIP = L1 + L2 + 0.02;
  // legs: hip pivot → thigh → knee pivot → shin → boot. Built hanging down (-y).
  const legs = [-1, 1].map((d) => {
    const hip = new THREE.Group(); hip.position.set(0, HIP, d * 0.075); body.add(hip);
    hip.add(mesh(new THREE.CapsuleGeometry(0.055, L1 - 0.06, 6, 12), mats.dark, { y: -L1 / 2 }));
    const knee = new THREE.Group(); knee.position.y = -L1; hip.add(knee);
    knee.add(ball(0.05, 0, {})); knee.children[0].material = mats.steel;
    knee.add(mesh(new THREE.CapsuleGeometry(0.05, L2 - 0.07, 6, 12), mats.steel, { y: -L2 / 2 }));
    const foot = new THREE.Group(); foot.position.y = -L2; knee.add(foot);
    const boot = mesh(roundedBox(0.15, 0.07, 0.09, 0.03), mats.boot, { x: 0.03, y: -0.005 });
    foot.add(boot);
    return { hip, knee, foot, d };
  });

  // torso: tunic, belt, crest
  const torso = new THREE.Group(); torso.position.y = HIP; body.add(torso);
  const chest = mesh(roundedBox(0.2, 0.3, 0.26, 0.09), mats.tunic, { y: 0.15 });
  torso.add(chest);
  torso.add(mesh(roundedBox(0.215, 0.045, 0.275, 0.02), mats.gold, { y: 0.03 }));
  const crest = mesh(roundedBox(0.03, 0.09, 0.08, 0.012), mats.gold, { x: 0.1, y: 0.19 });
  torso.add(crest);
  torso.add(mesh(roundedBox(0.24, 0.07, 0.3, 0.035), mats.steel, { y: 0.29 })); // shoulder plate

  // head: big rounded helmet with a visor slit, eyes, rim, plume
  const head = new THREE.Group(); head.position.y = 0.36; torso.add(head);
  const helm = mesh(new THREE.SphereGeometry(0.15, 28, 20), mats.steel, { y: 0.13 });
  helm.scale.set(1.0, 1.08, 0.98);
  head.add(helm);
  const rim = mesh(new THREE.TorusGeometry(0.148, 0.022, 10, 28), mats.dark, { y: 0.04 });
  rim.rotation.x = Math.PI / 2; head.add(rim);
  const visor = mesh(roundedBox(0.06, 0.075, 0.2, 0.03), mats.visor, { x: 0.125, y: 0.14 });
  head.add(visor);
  const eyes = [];
  for (const ez of [-0.05, 0.05]) {
    const eye = new THREE.Group(); eye.position.set(0.155, 0.142, ez); head.add(eye);
    const white = mesh(new THREE.SphereGeometry(0.026, 14, 10), mats.white, { shadow: false }); white.scale.set(0.6, 1, 1); eye.add(white);
    const pupil = mesh(new THREE.SphereGeometry(0.014, 10, 8), mats.pupil, { x: 0.012, shadow: false }); eye.add(pupil);
    eyes.push(eye);
  }
  const plume = new THREE.Group(); plume.position.set(-0.02, 0.29, 0); head.add(plume);
  for (let q = 0; q < 4; q++) {
    const p = mesh(new THREE.SphereGeometry(0.05 - q * 0.007, 14, 10), mats.plume, { x: -q * 0.055, y: 0.02 - q * q * 0.012 });
    p.scale.set(1.4, 0.8, 0.7); plume.add(p);
  }

  // arms: shoulder → upper arm → elbow → forearm → gauntlet (+ things held)
  const arms = [-1, 1].map((d) => {
    const sh = new THREE.Group(); sh.position.set(0, 0.27, d * 0.16); torso.add(sh);
    sh.add(ball(0.06, 0, {})); sh.children[0].material = mats.steel;
    sh.add(mesh(new THREE.CapsuleGeometry(0.042, A1 - 0.05, 6, 12), mats.tunic, { y: -A1 / 2 }));
    const el = new THREE.Group(); el.position.y = -A1; sh.add(el);
    el.add(mesh(new THREE.CapsuleGeometry(0.04, A2 - 0.05, 6, 12), mats.steel, { y: -A2 / 2 }));
    const hand = new THREE.Group(); hand.position.y = -A2; el.add(hand);
    const fist = ball(0.045, 0, {}); fist.material = mats.dark; hand.add(fist);
    return { sh, el, hand, fist, d };
  });
  // things the right hand can hold
  const flag = pennant(0.62); flag.position.y = -0.25; flag.visible = false; arms[1].hand.add(flag);
  const shield = new THREE.Group();
  const sShape = new THREE.Shape();
  sShape.moveTo(0, 0.14); sShape.lineTo(0.1, 0.1); sShape.lineTo(0.09, -0.04); sShape.lineTo(0, -0.14); sShape.lineTo(-0.09, -0.04); sShape.lineTo(-0.1, 0.1); sShape.closePath();
  shield.add(mesh(new THREE.ExtrudeGeometry(sShape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.012, bevelSegments: 3 }), mats.steel));
  shield.rotation.y = Math.PI / 2; shield.position.set(0.05, 0, 0); shield.visible = false;
  arms[1].hand.add(shield);

  // wings for the broken bridge, on the back
  const wings = [-1, 1].map((d) => {
    const piv = new THREE.Group(); piv.position.set(-0.11, 0.22, d * 0.06); torso.add(piv);
    const ws = new THREE.Shape();
    ws.moveTo(0, 0); ws.quadraticCurveTo(-0.25, 0.22, -0.55, 0.12); ws.quadraticCurveTo(-0.42, 0.02, -0.5, -0.04);
    ws.quadraticCurveTo(-0.3, -0.04, -0.36, -0.12); ws.quadraticCurveTo(-0.15, -0.1, 0, -0.06);
    const w = mesh(new THREE.ExtrudeGeometry(ws, { depth: 0.015, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.008, bevelSegments: 2 }), mats.wing);
    piv.add(w);
    piv.visible = false;
    return { piv, d };
  });

  const allMats = Object.values(mats);
  const k = { root, mats, legs, arms, eyes, plume, head, torso, body, wings, flag, shield, shadowDisc };

  // ---- posing ----
  // two-bone IK in the side plane (x forward, y up). bend: +1 bends the joint forward (knees),
  // -1 back (elbows). Sets the pivots' z rotations; bones hang along -y.
  const ik = (upper, lower, la, lb, tx, ty, bend) => {
    let d = Math.hypot(tx, ty);
    d = clamp(d, 0.02, la + lb - 1e-4);
    const th = Math.atan2(ty, tx);
    const a = Math.acos(clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1));
    const up = th + bend * a;                     // direction of the upper bone
    const ex = Math.cos(up) * la, ey = Math.sin(up) * la;
    const lo = Math.atan2(ty - ey, tx - ex);      // direction of the lower bone
    upper.rotation.z = up + Math.PI / 2;
    lower.rotation.z = lo - up;
    return lo;
  };

  // hand targets, ported from the 2D knight (offsets from the shoulder in units of height,
  // x forward, y down there), scaled to the longer 3D arms
  const AS = 1.9;
  const armTo = (p, side) => {
    const kk = ease(p.armK);
    const s = 1;
    if (p.arm === 'punch' && side) return [lerp(0.12, 0.34, kk), lerp(0.12, -0.01, kk)];
    if (p.arm === 'clap') return [lerp(side ? 0.07 : -0.04, 0.2, kk), lerp(0.17, 0.04, kk)];
    if (p.arm === 'pull') return [s * (side ? 0.15 : 0.11) + ease(p.armK) * 0.03, lerp(-0.3, 0.1, p.armK) + (side ? 0 : 0.05)];
    if (p.arm === 'crank') { const a = p.armK * TAU + (side ? 0 : 0.5); return [0.17 + Math.cos(a) * 0.09, 0.07 + Math.sin(a) * 0.09]; }
    if (p.arm === 'balance') return side ? [0.24, -0.02 + Math.sin(p.armK * 5) * 0.03] : [-0.22, -Math.sin(p.armK * 5) * 0.03];
    if (p.arm === 'statue') return side ? [0.16, -0.16] : [-0.17, 0.02];
    if (p.arm === 'reach' || p.arm === 'cheer') return [side ? 0.06 : -0.04, lerp(0.12, -0.33, kk)];
    if (p.arm === 'star') return [side ? 0.02 : 0.02, lerp(0.17, -0.3, kk)];
    if (p.arm === 'plant' && side) return [0.22, 0.08];
    if (p.arm === 'wave' && side) return [0.14, -(0.18 + Math.sin(p.armK * 12) * 0.06)];
    if (p.arm === 'shield' && side) return [0.2, 0.02];
    const sw = p.walk != null ? Math.sin(p.walk + (side ? 0 : Math.PI)) * 0.06 : 0;
    return [(side ? 0.07 : -0.04) + sw, 0.17];
  };

  const yaw = 0.42; // turn toward the camera (a little past side-on)
  const ABDUCT = { reach: 0.3, cheer: 0.38, wave: 0.42, punch: 0.04, clap: 0, pull: 0.22, statue: 0.35, balance: 0.25, crank: 0.05, plant: 0.12, shield: 0.1, star: 0.95, toes: 0.08 };
  k.pose = (pose = {}, t = 0) => {
    const p = { lean: 0, crouch: 0, arm: 'rest', armK: 0, walk: null, wings: 0, flap: 0, scale: 1, alpha: 1, step: 0, face: 1, ...pose };
    root.scale.setScalar(p.scale);
    leanG.rotation.z = -p.lean * 0.45;
    // front: 0..1 turns him to face the camera (a star jump reads best face on)
    const yw = lerp(yaw, Math.PI / 2, clamp(p.front || 0));
    yawG.rotation.y = p.face >= 0 ? -yw : Math.PI + yw;
    // crouch: drop the body, feet stay on the floor
    const c = clamp(p.crouch, 0, 1.2);
    const still = p.walk == null && !p.air && !c;
    const breathe = still ? Math.sin(t * 2.2) * 0.008 : 0;
    body.position.y = -c * 0.17;
    const bend = clamp(p.bend || 0);
    torso.rotation.z = -c * 0.15 + (p.air ? 0.05 : 0) - bend * 1.25;
    torso.scale.set(1, 1 + breathe, 1);
    for (const L of legs) {
      // foot target relative to the hip, in the side plane
      let fx = 0.01 + c * 0.02, fy = -(HIP - c * 0.17) + 0.02;
      if (p.walk != null) { const sw = Math.sin(p.walk + (L.d > 0 ? Math.PI : 0)); fx += sw * 0.1; fy += Math.max(0, sw) * 0.05; }
      if (p.step && L.d === (p.stepSide || 1)) { fy += p.step * 0.14; fx += p.step * 0.08; }
      if (p.air) { fy += p.air * 0.08; fx -= L.d * p.air * 0.03; }
      ik(L.hip, L.knee, L1, L2, fx, fy, 1);
      L.hip.rotation.x = -L.d * (0.06 + c * 0.3 + (p.spread || 0) * 0.42); // knees apart, more when crouching or star jumping
      L.foot.rotation.z = -(L.hip.rotation.z + L.knee.rotation.z); // keep boots level
    }
    // arms (side 1 = right, the one nearer the camera)
    for (const A of arms) {
      const side = A.d > 0 ? 1 : 0;
      const [hx, hy] = armTo(p, side);
      let tx = hx * AS, ty = -hy * AS;
      if (p.arm === 'toes') {
        // hands down to the toes: a point by the feet, in the bent torso's frame
        const th = torso.rotation.z, bx = side ? 0.13 : 0.09, by = 0.07 - HIP + c * 0.17;
        const lx = bx * Math.cos(th) + by * Math.sin(th), ly = -bx * Math.sin(th) + by * Math.cos(th) - 0.27;
        const kk = ease(p.armK);
        tx = lerp(tx, lx, kk); ty = lerp(ty, ly, kk);
      }
      // facing the child: straight arms going up and down (flap), or hands circling in front
      const swing = p.arm === 'flap' ? lerp(0.35, 2.6, p.armK) : p.arm === 'circle' ? p.armK * TAU : null;
      if (swing !== null) { tx = p.arm === 'circle' ? (side ? 0.2 : 0.13) : 0.02; ty = p.arm === 'circle' ? -0.37 : -(A1 + A2) * 0.99; }
      ik(A.sh, A.el, A1, A2, tx, ty, -1);
      // swing the arm out to the side so raised hands don't cover the visor (rotating about the
      // forward axis: which way is "out" depends on whether the hand is up or down), and bring
      // clapping hands together in front
      const abd = ABDUCT[p.arm] ?? 0.12;
      A.sh.rotation.x = swing !== null ? -A.d * swing : A.d * abd * Math.sin(Math.atan2(-hy, hx));
      A.sh.rotation.y = p.arm === 'clap' ? A.d * 0.55 * ease(p.armK) : 0;
      A.hand.rotation.z = -(A.sh.rotation.z + A.el.rotation.z);
    }
    const punch = p.arm === 'punch' ? ease(p.armK) : 0;
    arms[1].fist.scale.setScalar(1 + punch * 0.3);
    flag.visible = p.arm === 'plant' && !!p.holdPennant;
    if (flag.visible) flag.userData.set(p.holdPennant, p.flap || t * 4);
    shield.visible = p.arm === 'shield';
    // wings
    for (const W of wings) {
      W.piv.visible = p.wings > 0.01;
      if (!W.piv.visible) continue;
      const a = -0.6 - Math.sin((p.flap || 0) + (W.d > 0 ? 0.4 : 0)) * 0.6;
      W.piv.rotation.set(W.d * 0.5, W.d * 0.35, a);
      W.piv.scale.setScalar(clamp(p.wings));
    }
    // head, eyes, plume
    const blink = p.blink ? 0.12 : 1;
    for (const e of eyes) e.scale.y = blink;
    plume.rotation.z = Math.sin(t * 1.7 + (p.walk ?? 0) * 0.5 + (p.flap || 0)) * 0.08 + (p.air ? 0.2 : 0);
    head.rotation.z = still ? Math.sin(t * 1.1) * 0.02 : 0;
    // fade
    const a = clamp(p.alpha);
    for (const m of allMats) { m.transparent = a < 1; m.opacity = a; }
    shadowDisc.material.opacity = 0.25 * a;
    root.visible = a > 0.01;
  };
  k.pose({});
  return k;
}

// ---------- the dragon: sleek and cheeky ----------
// Long neck and tail, pointy wings, mischievous grin. Purple soft-toy materials, never scary.
// Origin at the feet; faces +x by default. update(t, { flap, look, mouth, blink, spin, worried })
export function makeDragon() {
  const purple = toy(0x8b5cf6, { rough: 0.6, own: true }), belly = toy(0xfde68a, { rough: 0.7, own: true });
  const dark = toy(0x5b21b6, { rough: 0.6, own: true }), white = toy(0xffffff, { rough: 0.3 }), pupil = toy(0x111827, { rough: 0.3 });
  const root = new THREE.Group(), spin = new THREE.Group(); root.add(spin);
  const g = new THREE.Group(); spin.add(g);
  // body: a long rounded bean
  const bodyM = mesh(new THREE.CapsuleGeometry(0.22, 0.38, 8, 16), purple, { y: 0.42 });
  bodyM.rotation.z = Math.PI / 2 - 0.25; g.add(bodyM);
  bodyM.scale.set(1, 1, 0.85);
  const bellyM = mesh(new THREE.CapsuleGeometry(0.17, 0.32, 8, 14), belly, { x: 0.03, y: 0.37, z: 0 });
  bellyM.rotation.z = Math.PI / 2 - 0.25; bellyM.scale.set(0.9, 1, 0.8); g.add(bellyM);
  // legs
  for (const [x, z] of [[0.18, 0.13], [0.18, -0.13], [-0.2, 0.13], [-0.2, -0.13]]) {
    g.add(mesh(new THREE.CapsuleGeometry(0.06, 0.12, 6, 10), purple, { x, y: 0.12, z }));
    g.add(box(0.13, 0.05, 0.09, 0x5b21b6, { x: x + 0.03, y: 0.03, z }));
  }
  // neck: a curve of spheres up to the head
  const neck = new THREE.Group(); neck.position.set(0.28, 0.55, 0); g.add(neck);
  const neckCurve = new THREE.CatmullRomCurve3([V3(-0.04, -0.06, 0), V3(0.06, 0.16, 0), V3(0.12, 0.32, 0), V3(0.22, 0.42, 0)]);
  const neckM = mesh(new THREE.TubeGeometry(neckCurve, 20, 0.085, 12), purple);
  neck.add(neckM);
  const neckBelly = mesh(new THREE.TubeGeometry(neckCurve, 20, 0.06, 10), belly, { x: 0.025, z: 0.035 });
  neck.add(neckBelly);
  // spines down the neck and back
  for (let q = 0; q < 7; q++) {
    const c = mesh(new THREE.ConeGeometry(0.035, 0.09, 8), dark, { x: 0.32 - q * 0.1, y: 0.68 - Math.abs(q - 1.5) * 0.02 });
    c.rotation.z = 0.3; g.add(c);
  }
  // head: skull, long snout, grin, eyes, horns
  const head = new THREE.Group(); head.position.set(0.5, 0.97, 0); g.add(head);
  head.add(ball(0.13, 0, {})); head.children[0].material = purple; head.children[0].scale.set(1.1, 0.95, 0.95);
  const snout = mesh(new THREE.CapsuleGeometry(0.075, 0.16, 6, 12), purple, { x: 0.15, y: -0.03 });
  snout.rotation.z = Math.PI / 2 + 0.1; head.add(snout);
  const jaw = new THREE.Group(); jaw.position.set(0.04, -0.08, 0); head.add(jaw);
  const jawM = mesh(new THREE.CapsuleGeometry(0.05, 0.16, 6, 10), belly, { x: 0.12 });
  jawM.rotation.z = Math.PI / 2 + 0.1; jaw.add(jawM);
  // the cheeky grin: a row of little teeth
  for (const gz of [0.07, -0.07]) {
    const grin = mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 18, Math.PI * 0.75), dark, { x: 0.16, y: 0.01, z: gz, shadow: false });
    grin.rotation.z = Math.PI * 1.15; head.add(grin);
  }
  for (let q = 0; q < 3; q++) { const tooth = mesh(new THREE.ConeGeometry(0.02, 0.045, 6), white, { x: 0.12 + q * 0.05, y: -0.07, z: 0.065, shadow: false }); tooth.rotation.z = Math.PI; head.add(tooth); }
  for (const [nx, nz] of [[0.29, 0.03], [0.29, -0.03]]) head.add(ball(0.012, 0x3b0764, { x: nx, y: 0.02, z: nz, shadow: false }));
  const eyes = [];
  for (const ez of [0.075, -0.075]) {
    const e = new THREE.Group(); e.position.set(0.06, 0.06, ez); head.add(e);
    const w = mesh(new THREE.SphereGeometry(0.048, 16, 12), white, { shadow: false }); e.add(w);
    const pu = mesh(new THREE.SphereGeometry(0.024, 12, 8), pupil, { x: 0.03, z: Math.sign(ez) * 0.01, shadow: false }); e.add(pu);
    const lid = mesh(new THREE.SphereGeometry(0.05, 16, 12, 0, TAU, 0, Math.PI / 2), purple, { shadow: false });
    lid.rotation.z = -0.4; e.add(lid);
    eyes.push({ e, pu, lid });
  }
  for (const hz of [0.07, -0.07]) { const h = mesh(new THREE.ConeGeometry(0.03, 0.16, 8), belly, { x: -0.07, y: 0.13, z: hz }); h.rotation.z = 0.7; head.add(h); }
  // tail: a tube curving behind, with a spade tip
  const tailCurve = new THREE.CatmullRomCurve3([V3(-0.3, 0.4, 0), V3(-0.55, 0.3, 0), V3(-0.8, 0.38, 0), V3(-1.0, 0.6, 0)]);
  const tail = mesh(new THREE.TubeGeometry(tailCurve, 24, 0.07, 10), purple);
  const tailG = new THREE.Group(); tailG.add(tail); g.add(tailG);
  // taper the tail by scaling ring radii
  {
    const p = tail.geometry.attributes.position, n = 11; // radialSegments + 1
    const pts = tailCurve.getSpacedPoints(24);
    for (let i = 0; i < p.count; i++) {
      const ring = Math.floor(i / n), c = pts[Math.min(ring, 24)], s = 1 - ring / 24 * 0.65;
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * s, c.y + (p.getY(i) - c.y) * s, c.z + (p.getZ(i) - c.z) * s);
    }
    tail.geometry.computeVertexNormals();
  }
  const spade = mesh(new THREE.ConeGeometry(0.07, 0.14, 4), dark, { x: -1.03, y: 0.66 });
  spade.rotation.z = -0.5; tailG.add(spade);
  // pointy wings: a fan of membrane with bony edges
  const wings = [1, -1].map((d) => {
    const piv = new THREE.Group(); piv.position.set(0.05, 0.62, d * 0.12); g.add(piv);
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(-0.1, 0.55); s.lineTo(-0.22, 0.36); s.lineTo(-0.36, 0.42); s.lineTo(-0.42, 0.2); s.lineTo(-0.55, 0.18); s.lineTo(-0.35, 0.0); s.closePath();
    const w = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2 }), toy(0xa78bfa, { rough: 0.7 }));
    piv.add(w);
    return { piv, d };
  });
  const allMats = [purple, belly, dark];
  root.userData.update = (t, o = {}) => {
    const flap = o.flap ?? t * 5;
    for (const W of wings) { W.piv.rotation.x = W.d * (0.35 + Math.sin(flap) * 0.55); W.piv.rotation.y = W.d * 0.2; }
    head.rotation.z = Math.sin(t * 1.3) * 0.06 + (o.worried ? 0.15 : 0);
    jaw.rotation.z = -(o.mouth ?? 0.15 + Math.sin(t * 2) * 0.05) * 0.5;
    tailG.rotation.z = Math.sin(t * 1.6) * 0.08;
    tailG.rotation.y = Math.sin(t * 1.1) * 0.15;
    const blink = o.blink ?? (t % 3.1) < 0.12;
    for (const E of eyes) {
      E.lid.rotation.z = blink ? 1.3 : o.worried ? -0.1 : -0.55; // half-lidded cheeky look
      E.pu.position.x = 0.03 + (o.look ?? 0) * 0.008;
    }
    spin.rotation.z = o.spin || 0;
    root.scale.x = o.flip ? -Math.abs(root.scale.x) : Math.abs(root.scale.x);
    const a = o.alpha ?? 1;
    for (const m of allMats) { m.transparent = a < 1; m.opacity = a; }
  };
  root.userData.update(0);
  return root;
}
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- the sun and the shield rings ----------
// update(t, { bright, rings: [{ gone, crack, unwind, tug }] })
export function makeSun(r = 0.32) {
  const root = new THREE.Group();
  const coreMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xf59e0b, emissiveIntensity: 1, roughness: 0.6 });
  const core = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 24), coreMat);
  root.add(core);
  // a friendly sleepy face
  const face = new THREE.Group(); face.position.z = r * 0.92; root.add(face);
  const ink = toy(0x92400e, { rough: 0.5 });
  for (const ex of [-0.33, 0.33]) {
    const e = mesh(new THREE.TorusGeometry(r * 0.12, r * 0.03, 6, 12, Math.PI), ink, { x: ex * r, y: r * 0.12, shadow: false });
    e.rotation.z = Math.PI; face.add(e);
  }
  const smile = mesh(new THREE.TorusGeometry(r * 0.22, r * 0.035, 6, 16, Math.PI), ink, { y: -r * 0.12, shadow: false });
  smile.rotation.z = Math.PI; face.add(smile);
  for (const ex of [-0.55, 0.55]) face.add(mesh(new THREE.CircleGeometry(r * 0.1, 16), toy(0xfb923c, { opacity: 0.7 }), { x: ex * r, y: -r * 0.08, z: 0.01, shadow: false }));
  // rays
  const rays = new THREE.Group(); root.add(rays);
  for (let q = 0; q < 12; q++) {
    const a = q / 12 * TAU, c = mesh(new THREE.ConeGeometry(r * 0.12, r * 0.4, 8), coreMat, { x: Math.cos(a) * r * 1.25, y: Math.sin(a) * r * 1.25, shadow: false });
    c.rotation.z = a - Math.PI / 2; rays.add(c);
  }
  const light = new THREE.PointLight(0xfff1b8, 3, 6, 1.5); root.add(light);
  // three shield rings, outside in
  const cols = [0x67e8f9, 0xa78bfa, 0xf0abfc];
  const rings = cols.map((c, q) => {
    const m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.7, roughness: 0.3, transparent: true, opacity: 0.9 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * [2.55, 2.1, 1.65][q], r * 0.11, 12, 56), m);
    const piv = new THREE.Group(); piv.add(ring); root.add(piv);
    return { piv, ring, m };
  });
  root.userData.update = (t, o = {}) => {
    const b = o.bright ?? 0.5;
    coreMat.emissiveIntensity = 0.35 + b * 1.1;
    light.intensity = 0.5 + b * 4;
    rays.rotation.z = t * 0.2;
    rays.scale.setScalar(0.85 + b * 0.2);
    (o.rings || []).forEach((R, q) => {
      const ring = rings[q]; if (!ring) return;
      ring.piv.visible = !R.gone && !(R.shatter > 0) && (R.unwind || 0) < 1;
      // a gentle wobble: the rings stay facing the child so their pictures and cracks read
      ring.piv.rotation.set(Math.sin(t * 0.7 + q) * 0.25, Math.sin(t * 0.5 + q * 2) * 0.3, 0);
      const crack = R.crack || 0;
      ring.m.opacity = 0.9 - crack * 0.4;
      ring.piv.scale.setScalar(1 - (R.unwind || 0) * 0.35);
      ring.piv.position.set(-(R.tug || 0) * r * 1.1, -(R.tug || 0) * r * 0.5, 0);
    });
    for (let q = (o.rings || []).length; q < rings.length; q++) rings[q].piv.visible = false;
  };
  root.userData.update(0, { rings: [{}, {}, {}] });
  return root;
}

export { clamp, lerp, ease, TAU };
