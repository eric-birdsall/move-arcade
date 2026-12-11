// Backyard Derby 3D: the three.js world. A backyard ballpark seen from home plate at the batter's
// eyes: Bear on the mound, a wooden fence, and beyond it the neighbour's pool, a hot-air balloon, a
// scoreboard and a house with a fan on the roof. Everything is built in code (no model files).
//
// World units are metres: x = right on screen, y = up, z = toward the camera (the mound is at -z).
// The game keeps judging swings on its flat 1000 × 650 playfield (sense.js); this
// module turns playfield points into 3D points a fixed distance in front of the camera, so the ball
// flies through the ring drawn on the player's body.
//
// The world is drawn into a WebGL canvas and copied onto the engine's 2D canvas. The pitched ball has
// its own pass (renderFront), drawn after the player's cut-out so it flies in front of them.

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = (u) => u * u * (3 - 2 * u);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// The camera at home plate, and the shift that puts the mound right of centre on screen (the player
// stands in the middle of the picture, so Bear and the pitch stay visible beside them).
const CAM_POS = V(0, 1.45, 2.8);
const CAM_LOOK = V(0, 1.25, -9);
const SHIFT_X = 0.3, SHIFT_Y = -0.08; // in normalised screen units (−1 … 1)
const FOV = 46;
const STRIKE_D = 2.3; // how far in front of the camera the ring sits, in metres

export const MOUND = V(0, 0, -8.5);
const FENCE_R = 32.5, FENCE_A = 58; // fence radius (m) and half-angle (degrees)
const BERM = 1.0; // the ground beyond the fence sits a little higher, so the pool and house show
const LOW_A = [-50, -24]; // the low stretch of fence in left field, in front of the pool
const polar = (deg, r, y = 0) => V(Math.sin((deg * Math.PI) / 180) * r, y, -Math.cos((deg * Math.PI) / 180) * r);

// Landmarks a home run can hit on its way out of the park.
const POOL = polar(-36, 40, BERM);
const BALLOON = polar(-14, 50, 15);
const HOUSE = polar(13, 45, BERM);
const BOARD = polar(36, 37, BERM);
const BALLOON_A = -14; // the balloon's direction from home plate, in degrees

// Bear's friends in the field: three in the infield, three in the outfield, each a bear-shaped animal
// in its own colours. They run to catch fly balls and field ground balls.
const FIELDERS = [
  { at: polar(-24, 14.5), fur: 0xd9772f, light: 0xf6e3c8, cap: 0x3b6fd6 }, // fox
  { at: polar(4, 16.5), fur: 0x8c8c8c, light: 0xdedede, cap: 0x2f9e5a }, // raccoon
  { at: polar(28, 14.5), fur: 0xe0a940, light: 0xfbe7b5, cap: 0x8a4fd6 }, // honey bear
  { at: polar(-28, 25.5), fur: 0xefeee6, light: 0xffffff, cap: 0xd9463a }, // polar bear
  { at: polar(0, 28), fur: 0x6b4226, light: 0xc9a27a, cap: 0xf08a24 }, // beaver
  { at: polar(28, 25.5), fur: 0x4a4a52, light: 0xbfc0c8, cap: 0x23a3c9 }, // badger
];
const faceDir = (obj, dx, dz) => { if (dx || dz) obj.rotation.y = Math.atan2(dx, dz); };

// ---------- small builders ----------
const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...opts }));
  return matCache.get(key);
}
function mesh(geo, material, { cast = false, receive = false } = {}) {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
}
const sphere = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
function canvasTex(w, h, draw, { repeat = null } = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 4;
  return t;
}
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646; }

// A baseball: white with red stitches.
function ballTexture() {
  return canvasTex(256, 128, (c, w, h) => {
    c.fillStyle = '#f7f3e8'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#d6453d'; c.lineWidth = 5; c.setLineDash([6, 6]);
    for (const off of [0, w / 2]) {
      c.beginPath();
      for (let x = 0; x <= w / 2; x += 2) { const y = h / 2 + Math.sin((x / (w / 2)) * Math.PI * 2) * h * 0.28; x ? c.lineTo(x + off, y) : c.moveTo(off, y); }
      c.stroke();
    }
  });
}

// ---------- Bear, the pitcher (and the fielders, in other colours) ----------
function makeBear({ furC = 0x9a6438, lightC = 0xe2bf93, capC = 0xd9463a, pitcher = true } = {}) {
  const fur = mat(furC), light = mat(lightC), dark = mat(0x24160f), cap = mat(capC), white = mat(0xffffff);
  const root = new THREE.Group();
  const torso = new THREE.Group(); root.add(torso);
  const part = (parent, geo, m, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const o = mesh(geo, m, { cast: true }); o.position.set(x, y, z); o.scale.set(sx, sy, sz); parent.add(o); return o;
  };
  part(torso, sphere(1, 24, 18), fur, 0, 1.08, 0, 0.62, 0.74, 0.56);
  part(torso, sphere(1, 20, 14), light, 0, 1.02, 0.33, 0.44, 0.52, 0.28);
  const head = new THREE.Group(); head.position.set(0, 1.95, 0.02); torso.add(head);
  part(head, sphere(0.43, 24, 18), fur, 0, 0, 0);
  part(head, sphere(0.2), light, 0, -0.08, 0.36, 1.1, 0.8, 0.9);
  part(head, sphere(0.075), dark, 0, -0.02, 0.54);
  for (const s of [-1, 1]) {
    part(head, sphere(0.055), dark, s * 0.15, 0.09, 0.37);
    part(head, sphere(0.02), white, s * 0.15 + 0.02, 0.11, 0.42);
    part(head, sphere(0.14), fur, s * 0.31, 0.32, -0.02, 1, 1, 0.6);
    part(head, sphere(0.08), light, s * 0.31, 0.32, 0.04, 1, 1, 0.4);
  }
  // A red baseball cap.
  part(head, new THREE.SphereGeometry(0.45, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.1), cap, 0, 0.08, 0);
  part(head, box(0.5, 0.04, 0.34), cap, 0, 0.12, 0.4).rotation.x = 0.15;
  // Arms on shoulder pivots; the right one throws, the left wears the glove. Bear faces +z, so its
  // right arm is on −x.
  const arm = (side) => {
    const pivot = new THREE.Group(); pivot.position.set(side * 0.58, 1.48, 0); torso.add(pivot);
    part(pivot, new THREE.CapsuleGeometry(0.15, 0.5, 6, 12), fur, 0, -0.38, 0);
    const paw = new THREE.Group(); paw.position.set(0, -0.78, 0); pivot.add(paw);
    if (side > 0) part(paw, sphere(0.24), mat(0x8a4b22), 0, 0, 0.05, 1, 1.1, 0.7); // glove
    else part(paw, sphere(0.16), fur, 0, 0, 0);
    return { pivot, paw };
  };
  const throwArm = arm(-1), gloveArm = arm(1);
  const leg = (side) => {
    const pivot = new THREE.Group(); pivot.position.set(side * 0.3, 0.62, 0); root.add(pivot);
    part(pivot, new THREE.CapsuleGeometry(0.19, 0.32, 6, 12), fur, 0, -0.28, 0);
    part(pivot, sphere(0.2), light, 0, -0.56, 0.12, 1, 0.6, 1.4);
    return pivot;
  };
  const legs = [leg(-1), leg(1)];
  if (!pitcher) return { root, torso, head, throwArm, gloveArm, legs };
  // The ball in Bear's paw during the windup.
  const held = mesh(sphere(0.085), new THREE.MeshLambertMaterial({ map: ballTexture() }), { cast: true });
  held.position.set(0, -0.12, 0.08); throwArm.paw.add(held);
  root.position.copy(MOUND).setY(0.28);
  root.scale.setScalar(1.12);
  return { root, torso, head, throwArm, gloveArm, legs, held };
}

function poseBear(b, { windup = -1, follow = 0, dance = 0, wave = 0 }, t) {
  const T = b.throwArm.pivot.rotation, G = b.gloveArm.pivot.rotation;
  T.set(0, 0, -0.12); G.set(0, 0, 0.12);
  b.torso.rotation.set(0, 0, 0); b.legs[0].rotation.set(0, 0, 0); b.legs[1].rotation.set(0, 0, 0);
  b.root.position.y = 0.28; b.head.rotation.set(0, 0, 0);
  b.held.visible = windup >= 0;
  if (windup >= 0) {
    const w = ease(clamp(windup, 0, 1));
    T.x = w * 2.6; T.z = -0.12 - w * 0.25; // arm back and up behind the head
    G.x = -w * 1.2; // glove arm points at you
    b.torso.rotation.x = -0.12 * w; b.torso.rotation.y = 0.35 * w;
    b.legs[1].rotation.x = -Math.sin(Math.PI * clamp(windup * 1.1, 0, 1)) * 1.2; // knee up
  } else if (follow > 0) {
    T.x = -1.5 * follow; G.x = 0.6 * follow;
    b.torso.rotation.x = 0.3 * follow; b.torso.rotation.y = -0.3 * follow;
  } else {
    b.torso.rotation.z = Math.sin(t * 1.6) * 0.03; // breathing sway
    b.head.rotation.y = Math.sin(t * 0.7) * 0.15;
  }
  if (dance > 0) { // a happy dance while the home run flies
    b.root.position.y = 0.28 + Math.abs(Math.sin(t * 7)) * 0.3;
    T.set(0, 0, -2.6 - Math.sin(t * 7) * 0.3); G.set(0, 0, 2.6 + Math.sin(t * 7) * 0.3);
    b.torso.rotation.z = Math.sin(t * 7) * 0.12;
  }
  if (wave > 0) { G.set(0, 0, 2.5 + Math.sin(t * 14) * 0.4); b.head.rotation.z = Math.sin(t * 5) * 0.1; }
}

// A fielder: ready stance, running, or the catch (glove up for a fly, down for a ground ball).
function poseFielder(f, { run = 0, catchUp = 0, scoop = 0, cheer = 0 }, t, phase) {
  const T = f.throwArm.pivot.rotation, G = f.gloveArm.pivot.rotation;
  f.torso.rotation.set(0.15, 0, 0); f.legs[0].rotation.set(0, 0, 0); f.legs[1].rotation.set(0, 0, 0);
  T.set(-0.5, 0, -0.2); G.set(-0.6, 0, 0.2); // hands ready
  f.root.position.y = 0;
  if (run > 0) {
    const s = Math.sin(t * 15 + phase);
    f.legs[0].rotation.x = s * 0.9; f.legs[1].rotation.x = -s * 0.9;
    T.x = -s * 0.9; G.x = s * 0.9; f.torso.rotation.x = 0.3;
    f.root.position.y = Math.abs(Math.cos(t * 15 + phase)) * 0.12;
  }
  if (catchUp > 0) { G.set(0, 0, 2.8); f.torso.rotation.x = -0.1; }
  if (scoop > 0) { G.set(-1.1, 0, 0.1); f.torso.rotation.x = 0.7; f.legs[0].rotation.x = -0.5; f.legs[1].rotation.x = -0.5; }
  if (cheer > 0) f.root.position.y = Math.abs(Math.sin(t * 8 + phase)) * 0.3;
}

// ---------- the fan on the roof ----------
function makeFan() {
  const root = new THREE.Group();
  const shirt = mat(0x3b82d6), skin = mat(0xf0c39a), capM = mat(0xffcf3a), pants = mat(0x2f3b52);
  const add = (geo, m, x, y, z, parent = root) => { const o = mesh(geo, m, { cast: true }); o.position.set(x, y, z); parent.add(o); return o; };
  add(new THREE.CapsuleGeometry(0.28, 0.45, 6, 12), shirt, 0, 0.75, 0);
  add(new THREE.CapsuleGeometry(0.13, 0.4, 6, 10), pants, -0.15, 0.25, 0.2).rotation.x = 1.3;
  add(new THREE.CapsuleGeometry(0.13, 0.4, 6, 10), pants, 0.15, 0.25, 0.2).rotation.x = 1.3;
  add(sphere(0.27), skin, 0, 1.42, 0);
  add(new THREE.SphereGeometry(0.28, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.1), capM, 0, 1.47, 0);
  add(box(0.3, 0.03, 0.24), capM, 0, 1.5, 0.27);
  for (const s of [-1, 1]) add(sphere(0.035), mat(0x222222), s * 0.09, 1.45, 0.24);
  const arm = (side, glove) => {
    const p = new THREE.Group(); p.position.set(side * 0.33, 1.05, 0); root.add(p);
    add(new THREE.CapsuleGeometry(0.09, 0.4, 6, 10), shirt, 0, -0.28, 0, p);
    const hand = new THREE.Group(); hand.position.set(0, -0.56, 0); p.add(hand);
    add(glove ? sphere(0.2) : sphere(0.1), glove ? mat(0x8a4b22) : skin, 0, 0, glove ? 0.06 : 0, hand);
    return { p, hand };
  };
  const gloveArm = arm(1, true), other = arm(-1, false);
  return { root, gloveArm, other };
}

function poseFan(f, cheer, holding, t, base) {
  f.root.position.y = base.y + (cheer > 0 ? Math.abs(Math.sin(t * 8)) * 0.35 : 0);
  // The glove goes up to catch, then stays up with the ball in it.
  const up = holding ? 2.7 : 0.4 + Math.sin(t * 2) * 0.1;
  f.gloveArm.p.rotation.set(-0.3, 0, up);
  f.other.p.rotation.set(0, 0, cheer > 0 ? -2.6 - Math.sin(t * 10) * 0.4 : -0.3);
}

// ---------- the world ----------
export class World {
  constructor() {
    const canvas = document.createElement('canvas');
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.05, 700);
    this.homeCam = this.camera.clone();
    this.camPos = CAM_POS.clone(); this.camLook = CAM_LOOK.clone(); this.shift = 1;
    this.scene = new THREE.Scene();
    this.front = new THREE.Scene(); // the pitched ball, drawn over the player
    this.scene.fog = new THREE.Fog(0xd6eef6, 70, 300);
    this._lights(this.scene, true);
    this._lights(this.front, false);
    this._sky(); this._field(); this._fence(); this._beyond();

    this.bear = makeBear(); this.scene.add(this.bear.root);
    this.fan = makeFan();
    this.fanBase = this.fanSeat.clone();
    this.fan.root.position.copy(this.fanBase);
    this.fan.root.rotation.y = Math.atan2(-this.fanBase.x, CAM_POS.z - this.fanBase.z);
    this.scene.add(this.fan.root);
    this.fielders = FIELDERS.map((d, i) => {
      const f = makeBear({ furC: d.fur, lightC: d.light, capC: d.cap, pitcher: false });
      f.home = d.at.clone(); f.phase = i * 1.7; f.state = {};
      f.root.scale.setScalar(0.8); f.root.position.copy(f.home);
      faceDir(f.root, -f.home.x, -f.home.z);
      this.scene.add(f.root);
      return f;
    });

    // Balls: the pitch (front pass) and the home run (world pass), each with a soft shadow.
    const ballMat = new THREE.MeshLambertMaterial({ map: ballTexture(), transparent: true });
    this.pitch = mesh(sphere(1, 24, 16), ballMat); this.pitch.visible = false; this.front.add(this.pitch);
    // The pitch shows against anything: a dark outline (a slightly bigger inside-out shell) and a
    // bright trail of fading balls behind it.
    this.pitchRim = mesh(sphere(1.16, 24, 16), new THREE.MeshBasicMaterial({ color: 0x14213a, side: THREE.BackSide, transparent: true }));
    this.pitch.add(this.pitchRim);
    this.trail = Array.from({ length: 6 }, () => {
      const t = mesh(sphere(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, depthWrite: false }));
      t.visible = false; this.front.add(t); return t;
    });
    this.hrBall = mesh(sphere(1, 24, 16), new THREE.MeshLambertMaterial({ map: ballTexture() }), { cast: true });
    this.hrBall.visible = false; this.scene.add(this.hrBall);
    const blob = canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
    this.shadow = mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.visible = false; this.scene.add(this.shadow);

    this._sparks();
    this.ripples = [];
    this.hr = null;
    this.board = { homers: -1, flash: -1 };
    this.setScore(0, 0);
  }

  _lights(scene, main) {
    scene.add(new THREE.HemisphereLight(0xcfeaff, 0x5e8f3e, main ? 1.25 : 1.6));
    const sun = new THREE.DirectionalLight(0xfff1d6, main ? 2.1 : 1.8);
    sun.position.set(-30, 50, 25);
    if (main) {
      sun.castShadow = true;
      const s = sun.shadow; s.mapSize.set(2048, 2048);
      Object.assign(s.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 160 });
      s.bias = -0.0005; s.normalBias = 0.03;
      sun.target.position.set(0, 0, -25); scene.add(sun.target);
    }
    scene.add(sun);
  }

  _sky() {
    const geo = new THREE.SphereGeometry(400, 32, 16);
    const col = [], top = new THREE.Color(0x56aee8), mid = new THREE.Color(0x9fd3f2), low = new THREE.Color(0xe2f3f8);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = clamp(p.getY(i) / 400, 0, 1);
      const c = k < 0.25 ? low.clone().lerp(mid, k / 0.25) : mid.clone().lerp(top, (k - 0.25) / 0.75);
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
    const sun = mesh(sphere(14), new THREE.MeshBasicMaterial({ color: 0xfff6c8, fog: false }));
    sun.position.set(150, 160, -300); this.scene.add(sun);
    const halo = mesh(sphere(24), new THREE.MeshBasicMaterial({ color: 0xfff6c8, fog: false, transparent: true, opacity: 0.25 }));
    halo.position.copy(sun.position); this.scene.add(halo);
    // Puffy clouds that drift.
    this.clouds = [];
    const R = rng(7), white = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x9aa7b4, fog: false });
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      for (let j = 0; j < 5; j++) {
        const m = mesh(new THREE.IcosahedronGeometry(1, 2), white);
        m.position.set((j - 2) * 4.5 + R() * 2, R() * 2.5, R() * 3);
        m.scale.setScalar(4 + R() * 3.5 - Math.abs(j - 2) * 0.9);
        g.add(m);
      }
      g.position.set(-260 + i * 65 + R() * 30, 55 + R() * 45, -170 - R() * 120);
      g.scale.set(1, 0.6, 1);
      this.scene.add(g); this.clouds.push(g);
    }
  }

  _field() {
    const S = this.scene;
    // Grass, mowed in stripes.
    const stripes = canvasTex(256, 256, (c, w, h) => {
      c.fillStyle = '#6cb850'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#79c45a'; c.fillRect(0, 0, w / 2, h);
      const R = rng(3);
      for (let i = 0; i < 900; i++) { c.fillStyle = R() < 0.5 ? 'rgba(40,90,30,0.12)' : 'rgba(255,255,220,0.08)'; c.fillRect(R() * w, R() * h, 2, 3); }
    }, { repeat: [24, 24] });
    const grass = mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshLambertMaterial({ map: stripes }), { receive: true });
    grass.rotation.x = -Math.PI / 2; grass.rotation.z = Math.PI / 4; S.add(grass);
    const flat = (geo, color, y, x = 0, z = 0, rz = 0) => {
      const m = mesh(geo, mat(color), { receive: true });
      m.rotation.set(-Math.PI / 2, 0, rz); m.position.set(x, y, z); S.add(m); return m;
    };
    // Infield: a dirt diamond with grass inside, the mound, home plate and bases.
    flat(new THREE.PlaneGeometry(15, 15), 0xd2a06a, 0.01, 0, MOUND.z, Math.PI / 4);
    flat(new THREE.PlaneGeometry(10.6, 10.6), 0x74bd55, 0.02, 0, MOUND.z, Math.PI / 4);
    flat(new THREE.CircleGeometry(2.6, 40), 0xd2a06a, 0.025, 0, 0);
    const mound = mesh(new THREE.CylinderGeometry(1.3, 2.1, 0.3, 40), mat(0xcf9a62), { receive: true });
    mound.position.copy(MOUND).setY(0.15); S.add(mound);
    const rubber = mesh(box(0.6, 0.04, 0.15), mat(0xffffff)); rubber.position.copy(MOUND).setY(0.31); S.add(rubber);
    const shape = new THREE.Shape([[-0.22, 0], [0.22, 0], [0.22, -0.22], [0, -0.44], [-0.22, -0.22]].map(([x, y]) => new THREE.Vector2(x, y)));
    flat(new THREE.ShapeGeometry(shape), 0xffffff, 0.035, 0, -0.1).rotation.z = Math.PI;
    for (const [x, z] of [[8.5, -8.5], [0, -17], [-8.5, -8.5]]) {
      const b = mesh(box(0.42, 0.09, 0.42), mat(0xffffff), { cast: true }); b.position.set(x, 0.045, z); b.rotation.y = Math.PI / 4; S.add(b);
    }
    // Foul lines out to the fence, with yellow foul poles.
    for (const s of [-1, 1]) {
      const line = flat(new THREE.PlaneGeometry(0.1, FENCE_R), 0xffffff, 0.03, s * (FENCE_R / 2) * Math.SQRT1_2, -(FENCE_R / 2) * Math.SQRT1_2, s * Math.PI / 4);
      line.renderOrder = 1;
      const pole = mesh(new THREE.CylinderGeometry(0.08, 0.08, 6, 8), mat(0xffd23a), { cast: true });
      pole.position.copy(polar(s * 45, FENCE_R + 0.3, 3)); S.add(pole);
    }
    // Warning track in front of the fence.
    const track = mesh(new THREE.RingGeometry(FENCE_R - 1.8, FENCE_R, 64, 1, Math.PI / 2 - (FENCE_A * Math.PI) / 180, (2 * FENCE_A * Math.PI) / 180), mat(0xc99a62), { receive: true });
    track.rotation.x = -Math.PI / 2; track.position.y = 0.02; S.add(track);
  }

  _fence() {
    // Wooden boards on an arc, lower in front of the pool; two rails, and straight side fences.
    const boards = [];
    const W = 0.3;
    for (let a = -FENCE_A; a <= FENCE_A; a += (W / FENCE_R) * (180 / Math.PI)) {
      const low = a > LOW_A[0] && a < LOW_A[1];
      boards.push({ p: polar(a, FENCE_R), rotY: (-a * Math.PI) / 180, h: low ? 1.35 : 2.1 });
    }
    for (const s of [-1, 1]) {
      const end = polar(s * FENCE_A, FENCE_R);
      for (let z = end.z + W; z < 8; z += W) boards.push({ p: V(end.x, 0, z), rotY: Math.PI / 2, h: 2.1 });
    }
    const geo = box(W - 0.02, 1, 0.08); geo.translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), boards.length);
    im.castShadow = true; im.receiveShadow = true;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    boards.forEach((b, i) => {
      q.setFromEuler(new THREE.Euler(0, b.rotY, 0));
      m4.compose(b.p, q, V(1, b.h, 1));
      im.setMatrixAt(i, m4);
      im.setColorAt(i, c.set(i % 2 ? 0xd9a45f : 0xcc9351));
    });
    this.scene.add(im);
    // Rails on the field side of the arc.
    for (const y of [0.5, 1.15]) {
      const rail = mesh(new THREE.TorusGeometry(FENCE_R - 0.08, 0.05, 6, 120, (2 * FENCE_A * Math.PI) / 180), mat(0xa8743f));
      rail.rotation.set(Math.PI / 2, 0, -Math.PI / 2 - (FENCE_A * Math.PI) / 180);
      rail.position.y = y; this.scene.add(rail);
    }
  }

  _beyond() {
    const S = this.scene;
    // Raised ground behind the fence.
    const berm = mesh(new THREE.RingGeometry(FENCE_R + 0.15, 260, 96), mat(0x67ab4b), { receive: true });
    berm.rotation.x = -Math.PI / 2; berm.position.y = BERM; S.add(berm);

    // The neighbour's above-ground pool.
    const pool = new THREE.Group(); pool.position.copy(POOL); S.add(pool);
    const wall = mesh(new THREE.CylinderGeometry(4, 4, 1.5, 40, 1, true), mat(0x4fa0d8, { side: THREE.DoubleSide }), { cast: true });
    wall.position.y = 0.75; pool.add(wall);
    const rim = mesh(new THREE.TorusGeometry(4, 0.13, 8, 48), mat(0xf2f2ec)); rim.rotation.x = Math.PI / 2; rim.position.y = 1.5; pool.add(rim);
    this.water = mesh(new THREE.CircleGeometry(3.95, 40), new THREE.MeshLambertMaterial({ color: 0x3fc1f0, emissive: 0x0f4f6a }));
    this.water.rotation.x = -Math.PI / 2; this.water.position.y = 1.38; pool.add(this.water);
    const floatie = mesh(new THREE.TorusGeometry(0.5, 0.18, 10, 24), mat(0xff6a5a)); floatie.rotation.x = Math.PI / 2; floatie.position.set(1.4, 1.45, -0.8); pool.add(floatie);
    this.floatie = floatie;
    const ladder = mat(0xd0d4d8);
    for (const x of [-0.3, 0.3]) { const l = mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8), ladder); l.position.set(x - 2.2, 1.1, 3.2); l.rotation.x = 0.15; pool.add(l); }

    // Hot-air balloon with stripes.
    const stripes = canvasTex(512, 64, (c, w, h) => {
      const cols = ['#ff5a6e', '#ffd24a', '#4aa7ef', '#ffffff'];
      for (let i = 0; i < 16; i++) { c.fillStyle = cols[i % 4]; c.fillRect((i * w) / 16, 0, w / 16 + 1, h); }
    });
    const balloon = this.balloon = new THREE.Group(); balloon.position.copy(BALLOON); S.add(balloon);
    const env = mesh(new THREE.SphereGeometry(3.2, 32, 20), new THREE.MeshLambertMaterial({ map: stripes }), { cast: true });
    env.scale.set(1, 1.18, 1); balloon.add(env);
    const neck = mesh(new THREE.CylinderGeometry(1.1, 0.5, 1.6, 24, 1, true), new THREE.MeshLambertMaterial({ map: stripes, side: THREE.DoubleSide }));
    neck.position.y = -3.9; balloon.add(neck);
    const basket = mesh(box(1.1, 0.8, 1.1), mat(0x9a6a3a), { cast: true }); basket.position.y = -6.2; balloon.add(basket);
    const ropeGeo = new THREE.BufferGeometry().setFromPoints([[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].flatMap(([x, z]) => [V(x * 1.9, -4.6, z * 1.9), V(x, -5.8, z)]));
    balloon.add(new THREE.LineSegments(ropeGeo, new THREE.LineBasicMaterial({ color: 0x5a4030 })));

    // The house the fan sits on.
    const house = new THREE.Group(); house.position.copy(HOUSE);
    house.rotation.y = Math.atan2(-HOUSE.x, CAM_POS.z - HOUSE.z); S.add(house);
    const walls = mesh(box(8, 3.6, 6), mat(0xf4d7a8), { cast: true, receive: true }); walls.position.y = 1.8; house.add(walls);
    // A triangular roof: ridge along the house, sloping toward you and away.
    const tri = new THREE.Shape([new THREE.Vector2(-3.5, 0), new THREE.Vector2(3.5, 0), new THREE.Vector2(0, 2.2)]);
    const roofGeo = new THREE.ExtrudeGeometry(tri, { depth: 8.6, bevelEnabled: false });
    roofGeo.translate(0, 0, -4.3); roofGeo.rotateY(Math.PI / 2);
    const roof = mesh(roofGeo, mat(0xc4584a), { cast: true }); roof.position.y = 3.6; house.add(roof);
    for (const x of [-2.4, 2.4]) { const w = mesh(box(1.4, 1.1, 0.06), mat(0x8fd0ef)); w.position.set(x, 2.2, 3.02); house.add(w); }
    const door = mesh(box(1.1, 2, 0.06), mat(0x7a4c30)); door.position.set(0, 1, 3.02); house.add(door);
    house.updateMatrixWorld(true);
    this.fanSeat = house.localToWorld(V(0, 3.6 + 2.2 * (1 - 1.3 / 3.5), 1.3)); // on the front slope

    // The scoreboard on posts.
    const board = this.boardGroup = new THREE.Group(); board.position.copy(BOARD);
    board.rotation.y = Math.atan2(-BOARD.x, CAM_POS.z - BOARD.z); S.add(board);
    for (const x of [-2.6, 2.6]) { const p = mesh(box(0.3, 4.4, 0.3), mat(0x5c4632), { cast: true }); p.position.set(x, 2.2, 0); board.add(p); }
    const frame = mesh(box(7.4, 3.8, 0.35), mat(0x1f4d33), { cast: true }); frame.position.y = 5.8; board.add(frame);
    this.boardCanvas = document.createElement('canvas'); this.boardCanvas.width = 512; this.boardCanvas.height = 256;
    this.boardTex = new THREE.CanvasTexture(this.boardCanvas); this.boardTex.colorSpace = THREE.SRGBColorSpace;
    const face = mesh(new THREE.PlaneGeometry(7, 3.4), new THREE.MeshBasicMaterial({ map: this.boardTex }));
    face.position.set(0, 5.8, 0.18); board.add(face);
    board.updateMatrixWorld(true);
    this.boardFace = board.localToWorld(V(0, 5.6, 0.25));

    // Trees and bushes all around, and neighbours' houses further back.
    const R = rng(11);
    const greens = [0x4f8f45, 0x5c9c4c, 0x6aa953, 0x3f7f3a];
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 1, 8);
    const busy = [POOL, HOUSE, BOARD, polar(-14, 50, 0)];
    for (let i = 0; i < 46; i++) {
      const a = -80 + R() * 160, r = 40 + R() * 45;
      const p = polar(a, r, BERM);
      if (busy.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 8)) continue;
      const h = 3 + R() * 4, size = 2.2 + R() * 2.2;
      const trunk = mesh(trunkGeo, mat(0x7a5434), { cast: true }); trunk.scale.set(1, h, 1); trunk.position.copy(p).setY(BERM + h / 2); S.add(trunk);
      const leaves = mesh(new THREE.IcosahedronGeometry(size, 1), mat(greens[i % 4], { flatShading: true }), { cast: true });
      leaves.position.copy(p).setY(BERM + h + size * 0.6); leaves.scale.set(1, 0.9 + R() * 0.3, 1); S.add(leaves);
    }
    for (let i = 0; i < 26; i++) {
      const a = -FENCE_A + (i + R() * 0.5) * ((2 * FENCE_A) / 26);
      if (a > LOW_A[0] - 2 && a < LOW_A[1] + 2) continue;
      const bush = mesh(new THREE.IcosahedronGeometry(1.1 + R() * 0.6, 1), mat(greens[(i + 1) % 4], { flatShading: true }));
      bush.position.copy(polar(a, FENCE_R + 1.8, BERM + 0.6)); S.add(bush);
    }
    for (const [a, r, col] of [[-30, 95, 0xe8c9a0], [4, 110, 0xcfe0f0], [30, 100, 0xf0d0d8], [55, 85, 0xe8e0b8]]) {
      const p = polar(a, r, BERM);
      const hb = mesh(box(10, 5, 8), mat(col)); hb.position.copy(p).setY(BERM + 2.5); hb.rotation.y = (-a * Math.PI) / 180; S.add(hb);
      const rf = mesh(new THREE.ConeGeometry(7.5, 3.5, 4), mat(0x9a4a3e)); rf.position.copy(p).setY(BERM + 6.75); rf.rotation.y = Math.PI / 4 - (a * Math.PI) / 180; S.add(rf);
    }
  }

  // ---------- particles: splashes, fireworks, the home-run trail ----------
  _sparks() {
    const MAX = this.MAX = 1400;
    const g = new THREE.BufferGeometry();
    this.sPos = new Float32Array(MAX * 3); this.sCol = new Float32Array(MAX * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.sPos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.sCol, 3));
    const dot = canvasTex(64, 64, (c) => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); });
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.55, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.sparks = []; this.rockets = [];
  }
  _spark(p, v, color, life, gravity = 9.8, drag = 0) {
    if (this.sparks.length >= this.MAX) this.sparks.shift();
    this.sparks.push({ p: p.clone(), v: v.clone(), c: new THREE.Color(color), life, max: life, gravity, drag });
  }
  burst(at, { n = 40, speed = 6, colors = ['#ffffff'], life = 1.2, gravity = 3, up = 0, drag = 1.2 } = {}) {
    for (let i = 0; i < n; i++) {
      const d = V(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(speed * (0.5 + Math.random() * 0.5));
      d.y += up;
      this._spark(at, d, colors[i % colors.length], life * (0.7 + Math.random() * 0.5), gravity, drag);
    }
  }
  fireworks() {
    const cols = ['#ff5a6e', '#ffd24a', '#4aa7ef', '#7ee07a'];
    for (let i = 0; i < 4; i++) {
      this.rockets.push({ p: polar(-36 + i * 24 + (Math.random() - 0.5) * 8, FENCE_R + 6, BERM + 1), vy: 15 + Math.random() * 3, delay: i * 0.3, color: cols[i] });
    }
  }
  _stepSparks(dt) {
    for (const r of this.rockets) {
      if ((r.delay -= dt) > 0) continue;
      r.p.y += r.vy * dt; r.vy -= 9.8 * dt;
      this._spark(r.p, V((Math.random() - 0.5) * 0.4, -1, (Math.random() - 0.5) * 0.4), '#ffe9a8', 0.35, 0);
      if (r.vy < 2 && !r.done) {
        r.done = true;
        this.burst(r.p, { n: 90, speed: 7, colors: [r.color, '#fff8d0'], life: 1.6, gravity: 2.2, drag: 1.4 });
        this.onPop?.();
      }
    }
    this.rockets = this.rockets.filter((r) => !r.done);
    let n = 0;
    for (const s of this.sparks) {
      s.life -= dt;
      if (s.life <= 0) continue;
      s.v.y -= s.gravity * dt; s.v.multiplyScalar(Math.exp(-s.drag * dt)); s.p.addScaledVector(s.v, dt);
      const k = Math.min(1, (s.life / s.max) * 1.6);
      this.sPos.set([s.p.x, s.p.y, s.p.z], n * 3);
      this.sCol.set([s.c.r * k, s.c.g * k, s.c.b * k], n * 3);
      n++;
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
  }

  // ---------- the scoreboard ----------
  setScore(homers, flash) {
    const lit = flash > 0 && Math.floor(flash * 6) % 2 === 0;
    const key = homers * 2 + (lit ? 1 : 0);
    if (this.board.key === key) return;
    this.board.key = key;
    const c = this.boardCanvas.getContext('2d'), w = 512, h = 256;
    c.fillStyle = lit ? '#ffd24a' : '#163a26'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#fff8d0'; c.lineWidth = 8; c.strokeRect(10, 10, w - 20, h - 20);
    c.fillStyle = lit ? '#163a26' : '#fff8d0'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '800 46px ui-rounded, system-ui, sans-serif';
    c.fillText('HOME RUNS', w / 2, 58);
    c.font = '900 130px ui-rounded, system-ui, sans-serif';
    c.fillStyle = lit ? '#c4302b' : '#ffd24a';
    c.fillText(String(homers), w / 2, 168);
    this.boardTex.needsUpdate = true;
  }

  // ---------- camera and screen points ----------
  resize(W, H) {
    const pr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(2, Math.round(W * pr)), h = Math.max(2, Math.round(H * pr));
    if (this.renderer.domElement.width !== w || this.renderer.domElement.height !== h) this.renderer.setSize(w, h, false);
    this.camera.aspect = W / H;
  }

  _applyCamera() {
    const cam = this.camera;
    cam.position.copy(this.camPos); cam.lookAt(this.camLook);
    cam.updateProjectionMatrix();
    // Shift the picture: the mound sits right of centre while you're at the plate.
    const e = cam.projectionMatrix.elements;
    e[8] = -SHIFT_X * this.shift; e[9] = -SHIFT_Y * this.shift;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld(true);
  }

  // A playfield point (1000 × 650) → the 3D point STRIKE_D metres in front of the home camera.
  strikePoint(px, py, d = STRIKE_D) {
    const cam = this.homeCam;
    cam.aspect = this.camera.aspect;
    cam.position.copy(CAM_POS); cam.lookAt(CAM_LOOK); cam.updateProjectionMatrix();
    const e = cam.projectionMatrix.elements; e[8] = -SHIFT_X; e[9] = -SHIFT_Y;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld(true);
    const dir = V(px / 500 - 1, 1 - py / 325, 0.5).unproject(cam).sub(CAM_POS).normalize();
    return CAM_POS.clone().addScaledVector(dir, d);
  }
  // A 3D point → the playfield, seen from home (the camera while a pitch is coming).
  toPlayfield(p) {
    this.strikePoint(500, 325); // sets up homeCam
    const v = p.clone().project(this.homeCam);
    return { x: (v.x + 1) * 500, y: (1 - v.y) * 325 };
  }
  // How far in front of the home camera a point is, in metres.
  depthOf(p) { return p.clone().sub(CAM_POS).dot(CAM_LOOK.clone().sub(CAM_POS).normalize()); }
  // World radius that looks `r` playfield units big at point p, seen from home.
  sizeAt(p, r) {
    const fwd = CAM_LOOK.clone().sub(CAM_POS).normalize();
    const depth = p.clone().sub(CAM_POS).dot(fwd);
    return (r / 650) * 2 * depth * Math.tan((FOV * Math.PI) / 360);
  }
  releasePoint() {
    this.bear.root.updateMatrixWorld(true);
    return this.bear.throwArm.pivot.localToWorld(V(0, 0.55, 0.45));
  }

  // ---------- the pitch ----------
  // p: 0 at release … 1 at the ring, past 1 dropping toward the catcher behind you.
  // side: which way a pitch you don't hit goes on past (−1 screen left, 0 straight down into the
  // catcher's mitt behind the plate, +1 right). The game draws the ball's shadow (on the ground in
  // front of you), so this one has none.
  setPitch(p, from, to, radius, loopy, side = 1) {
    const b = this.pitch;
    if (p == null || p < 0) { b.visible = false; this.shadow.visible = false; for (const t of this.trail) t.visible = false; return; }
    const at = (q, out) => {
      const arc = Math.sin(Math.PI * clamp(q, 0, 1)) * (loopy ? 2.4 : 0.3);
      if (q <= 1) out.lerpVectors(from, to, q);
      else {
        const k = q - 1;
        out.copy(to).addScaledVector(to.clone().sub(from), k * 0.12);
        out.x += side * k * 5.5;
        out.y -= k * 3 + k * k * 8;
      }
      out.y += arc;
      return out;
    };
    at(p, b.position);
    b.scale.setScalar(radius);
    b.rotation.x = p * 25;
    b.material.opacity = p > 1.12 ? clamp(1 - (p - 1.12) / 0.2, 0, 1) : 1;
    this.pitchRim.material.opacity = b.material.opacity * 0.85;
    b.visible = b.material.opacity > 0.01;
    this.trail.forEach((t, i) => {
      const q = p - (i + 1) * 0.035;
      t.visible = b.visible && q > 0.05;
      if (!t.visible) return;
      at(q, t.position);
      t.scale.setScalar(radius * (0.85 - i * 0.11));
      t.material.opacity = b.material.opacity * 0.4 * (1 - i / this.trail.length);
    });
    this.shadow.visible = false;
  }

  // ---------- hits ----------
  // o = outcome() from sense.js: { kind: 'homer' | 'fly' | 'ground', angle, dist }. Works out where the
  // ball goes: for a home run, maybe into a landmark on the way (the balloon, the pool, the house where
  // the fan catches it, the scoreboard), else the grass past the fence; for a fly ball, the glove of the
  // fielder who runs under it; for a ground ball, where it stops and a fielder scoops it up.
  startHit(fromPx, fromPy, o) {
    const from = this.strikePoint(fromPx, fromPy);
    const hr = this.hr = { kind: o.kind, from, v: V(), spot: 'grass', fielder: null };
    const ground = polar(o.angle, o.dist, 0);
    if (o.kind === 'homer') {
      const land = polar(o.angle, o.dist, BERM + 0.1);
      const near = (p, r) => Math.hypot(land.x - p.x, land.z - p.z) < r;
      if (Math.abs(o.angle - BALLOON_A) < 6) hr.spot = 'balloon';
      else if (near(POOL, 8)) hr.spot = 'pool';
      else if (near(HOUSE, 7)) hr.spot = 'fan';
      else if (near(BOARD, 6)) hr.spot = 'scoreboard';
      if (hr.spot === 'balloon') { const c = this.balloon.position; hr.to = c.clone().add(CAM_POS.clone().sub(c).normalize().multiplyScalar(3.3)); }
      else if (hr.spot === 'pool') {
        const off = V(land.x - POOL.x, 0, land.z - POOL.z); if (off.length() > 2.8) off.setLength(2.8);
        hr.to = POOL.clone().add(off).setY(POOL.y + 1.38);
      } else if (hr.spot === 'scoreboard') hr.to = this.boardFace.clone();
      else if (hr.spot === 'fan') hr.to = this._fanGlove();
      else hr.to = land;
      hr.apex = Math.max(hr.to.y, 6) + 12;
    } else {
      // A fly ball: the fielder nearest where it lands runs under it. A ground ball: the fielder
      // nearest its path cuts across to meet it, and it stops in their glove.
      const dirv = V(Math.sin((o.angle * Math.PI) / 180), 0, -Math.cos((o.angle * Math.PI) / 180));
      const meet = (f) => (o.kind === 'fly' ? ground : dirv.clone().multiplyScalar(clamp(f.home.dot(dirv), 5, o.dist)));
      const gap = (f) => { const p = meet(f); return Math.hypot(f.home.x - p.x, f.home.z - p.z); };
      const f = hr.fielder = this.fielders.reduce((a, b) => (gap(b) < gap(a) ? b : a));
      ground.copy(meet(f));
      f.state = { from: f.root.position.clone(), to: ground.clone() };
      hr.to = o.kind === 'fly' ? ground.clone().setY(1.7) : ground.clone().setY(0.1);
      hr.apex = 10 + o.dist * 0.3;
    }
    this.hrBall.visible = true; this.hrBall.position.copy(from); this.hrBall.scale.setScalar(0.09);
    this.burst(from, { n: 26, speed: 2.2, colors: ['#fff36b', '#ffffff'], life: 0.45, gravity: 0, drag: 3 });
    return hr.spot;
  }

  _fanGlove() { this.fan.root.updateMatrixWorld(true); return this.fan.gloveArm.hand.getWorldPosition(V()); }
  _glove(f) { f.root.updateMatrixWorld(true); return f.gloveArm.paw.getWorldPosition(V()); }

  // stage 'fly' | 'land' | 'back', u 0…1 through the stage.
  hitFrame(stage, u, dt, t) {
    const hr = this.hr; if (!hr) return;
    const b = this.hrBall, f = hr.fielder;
    if (stage === 'fly') {
      if (hr.spot === 'fan') hr.to.copy(this._fanGlove()); // the glove moves
      if (hr.kind === 'ground') {
        // Down onto the grass, then bouncing and rolling, slowing to a stop.
        const s = 1 - (1 - u) ** 2;
        b.position.lerpVectors(hr.from, hr.to, s);
        const bounce = 0.1 + Math.abs(Math.sin(Math.PI * 3.5 * s)) * 1.1 * (1 - s) ** 1.5;
        b.position.y = u < 0.12 ? hr.from.y + (bounce - hr.from.y) * (u / 0.12) : bounce;
        b.rotation.x += dt * 25 * (1 - s);
      } else {
        const e = hr.kind === 'homer' ? u * (2 - u) : u;
        b.position.lerpVectors(hr.from, hr.to, e);
        b.position.y += Math.sin(Math.PI * e) * (hr.apex - (hr.from.y + (hr.to.y - hr.from.y) * 0.5));
        b.rotation.x += dt * 20;
        if (Math.random() < 0.9) this._spark(b.position, V(0, 0, 0), '#fff6c8', 0.5, 0);
      }
      if (f) { // run under it, arriving a little early
        const k = clamp(u / 0.85, 0, 1);
        f.root.position.lerpVectors(f.state.from, f.state.to, k);
        if (k < 1) faceDir(f.root, f.state.to.x - f.state.from.x, f.state.to.z - f.state.from.z);
        else faceDir(f.root, -f.root.position.x, -f.root.position.z);
        f.state.pose = k < 1 ? { run: 1 } : hr.kind === 'fly' ? { catchUp: 1 } : { scoop: 1 };
      }
    } else if (stage === 'land') {
      if (f) {
        f.state.pose = hr.kind === 'fly' ? { catchUp: 1, cheer: 1 } : { scoop: u < 0.4 ? 1 : 0, catchUp: u >= 0.4 ? 1 : 0, cheer: u >= 0.4 ? 1 : 0 };
        poseFielder(f, f.state.pose, t, f.phase);
        b.position.copy(this._glove(f)).add(V(0, 0.05, 0.1));
      } else if (hr.spot === 'pool') {
        b.position.copy(hr.to).setY(POOL.y + 1.42 + Math.sin(t * 3) * 0.04);
      } else if (hr.spot === 'fan') {
        b.position.copy(this._fanGlove()).add(V(0, 0.08, 0.12));
      } else { // bounces off the balloon or the scoreboard, or on the grass, and rolls
        hr.v.y -= 9.8 * dt;
        b.position.addScaledVector(hr.v, dt);
        b.rotation.z += dt * 8;
        if (b.position.y < BERM + 0.1) { b.position.y = BERM + 0.1; hr.v.y = Math.abs(hr.v.y) * 0.4; hr.v.x *= 0.7; hr.v.z *= 0.7; }
      }
    } else if (f) { // back: the fielder trots home
      f.root.position.lerpVectors(f.state.to, f.home, ease(u));
      faceDir(f.root, -f.home.x, -f.home.z);
      f.state.pose = { run: u < 1 ? 1 : 0 };
      b.visible = u < 0.3;
      b.position.copy(this._glove(f));
    }
    const out = b.position.distanceTo(CAM_POS) > FENCE_R + 2;
    b.scale.setScalar(hr.kind !== 'homer' ? 0.11 : stage === 'fly' ? 0.09 + u * 0.05 : 0.14);
    this.shadow.visible = stage !== 'back' && b.visible;
    this.shadow.position.set(b.position.x, (out ? BERM : 0) + 0.04, b.position.z);
    this.shadow.scale.setScalar(0.5);
  }

  // The ball arrives: splash, bounce, ding, or the catch. Fireworks for home runs.
  land() {
    const hr = this.hr, to = hr.to;
    const away = to.clone().sub(CAM_POS).setY(0).normalize();
    if (hr.kind !== 'homer') {
      this.burst(this.hrBall.position, { n: 18, speed: 2, colors: ['#ffffff', '#fff36b'], life: 0.5, gravity: 1 });
      return;
    }
    if (hr.spot === 'pool') {
      this.burst(to, { n: 80, speed: 4.5, colors: ['#bfeeff', '#ffffff', '#6cc9f2'], life: 1.1, gravity: 9.8, up: 4, drag: 0.4 });
      for (let i = 0; i < 3; i++) this._ripple(to, i * 0.25);
    }
    if (hr.spot === 'balloon') { this.wobble = 1; hr.v.copy(away).multiplyScalar(-3).setY(3); }
    if (hr.spot === 'scoreboard') { hr.v.copy(away).multiplyScalar(-1.5); this.burst(to, { n: 40, speed: 3, colors: ['#ffd24a', '#ffffff'], life: 0.8, gravity: 2 }); }
    if (hr.spot === 'fan') this.burst(to, { n: 30, speed: 2.5, colors: ['#ffd24a', '#ff5a6e', '#4aa7ef'], life: 1, gravity: 2 });
    if (hr.spot === 'grass') { hr.v.copy(away).multiplyScalar(7).setY(4); this.burst(to, { n: 20, speed: 2, colors: ['#9be07a', '#ffffff'], life: 0.6, gravity: 4 }); }
    this.fireworks();
  }

  _ripple(at, delay) {
    const m = mesh(new THREE.RingGeometry(0.85, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.copy(at).setY(POOL.y + 1.4); m.scale.setScalar(0.01);
    this.scene.add(m); this.ripples.push({ m, t: -delay });
  }

  endHit() {
    if (this.hr?.fielder) { const f = this.hr.fielder; f.root.position.copy(f.home); faceDir(f.root, -f.home.x, -f.home.z); f.state = {}; }
    this.hr = null; this.hrBall.visible = false; this.shadow.visible = false;
  }

  // Where the camera wants to be: home, or chasing the home run.
  _camTarget(stage, u) {
    const hr = this.hr;
    if (!hr || stage === 'back') return null;
    const focus = this.hrBall.position;
    if (hr.kind !== 'homer') {
      // Outs: watch from behind the catch, so the ball drops in and the fielder runs under it.
      const spot = hr.to.clone().setY(0);
      const low = hr.kind === 'ground';
      return {
        pos: CAM_POS.clone().lerp(spot, low ? 0.5 : 0.42).setY(low ? 2.4 : 3.6),
        look: spot.clone().setY(low ? 0.6 : 1.4).lerp(focus, stage === 'fly' ? (low ? 0.35 : 0.2) : 0),
      };
    }
    const away = CAM_POS.clone().sub(focus).setY(0).normalize();
    const dist = stage === 'fly' ? 7 + 3 * u : 10;
    return { pos: focus.clone().addScaledVector(away, dist).add(V(0, stage === 'fly' ? 1.5 : 2.5, 0)), look: focus.clone() };
  }

  // ---------- every frame ----------
  // view: { stage, u } for a home run, or { intro: 0…1 } while the camera flies in, or null.
  update(dt, t, pose, view) {
    dt = Math.max(0, dt || 0);
    poseBear(this.bear, pose, t);
    poseFan(this.fan, pose.fanCheer || 0, !!pose.fanHolds, t, this.fanBase);
    for (const f of this.fielders) poseFielder(f, f.state.pose || {}, t, f.phase);
    this.wobble = Math.max(0, (this.wobble || 0) - dt * 0.6);
    this.balloon.position.y = BALLOON.y + Math.sin(t * 0.6) * 0.4;
    this.balloon.rotation.z = Math.sin(t * 9) * 0.25 * this.wobble;
    this.balloon.rotation.y += dt * 0.08;
    this.floatie.position.y = 1.45 + Math.sin(t * 2) * 0.03; this.floatie.rotation.z += dt * 0.2;
    for (const c of this.clouds) { c.position.x += dt * 1.2; if (c.position.x > 320) c.position.x = -320; }
    for (const r of this.ripples) {
      r.t += dt;
      if (r.t < 0) continue;
      r.m.scale.setScalar(0.3 + r.t * 2.2); r.m.material.opacity = Math.max(0, 0.8 - r.t * 0.6);
    }
    this.ripples = this.ripples.filter((r) => { if (r.t > 1.4) { this.scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); return false; } return true; });
    this._stepSparks(dt);

    // Camera.
    if (view?.intro != null) {
      // A swoop from high over center field down to home plate.
      const u = ease(clamp(view.intro, 0, 1));
      const startPos = V(-6, 16, -44), startLook = V(0, 0, -6);
      this.camPos.lerpVectors(startPos, CAM_POS, u);
      this.camLook.lerpVectors(startLook, CAM_LOOK, u);
      this.shift = u;
    } else if (view?.stage === 'back') {
      if (!this._backFrom) this._backFrom = { pos: this.camPos.clone(), look: this.camLook.clone(), shift: this.shift };
      const e = ease(clamp(view.u, 0, 1));
      this.camPos.lerpVectors(this._backFrom.pos, CAM_POS, e);
      this.camLook.lerpVectors(this._backFrom.look, CAM_LOOK, e);
      this.shift = this._backFrom.shift + (1 - this._backFrom.shift) * e;
    } else if (view?.stage) {
      this._backFrom = null;
      const tgt = this._camTarget(view.stage, view.u);
      const k = 1 - Math.exp(-dt * (view.stage === 'fly' ? 4 : 2.5));
      this.camPos.lerp(tgt.pos, k);
      this.camLook.lerp(tgt.look, 1 - Math.exp(-dt * 10));
      this.shift += (0 - this.shift) * k;
    } else {
      this._backFrom = null;
      this.camPos.copy(CAM_POS); this.camLook.copy(CAM_LOOK); this.shift = 1;
    }
    // A fielder the camera passes right by would fill the screen: hide them for now.
    for (const f of this.fielders) f.root.visible = f === this.hr?.fielder || Math.hypot(f.root.position.x - this.camPos.x, f.root.position.z - this.camPos.z) > 4.5;
    this._applyCamera();
  }

  // Draw the world into the engine's 2D context (W × H in its own units).
  render(c, W, H) {
    this.resize(W, H); this._applyCamera();
    const r = this.renderer;
    r.setClearColor(0x9fd3f2, 1);
    r.render(this.scene, this.camera);
    c.drawImage(r.domElement, 0, 0, W, H);
  }
  // The pitched ball alone, over the player.
  renderFront(c, W, H) {
    if (!this.pitch.visible) return;
    const r = this.renderer;
    r.setClearColor(0x000000, 0);
    r.render(this.front, this.camera);
    c.drawImage(r.domElement, 0, 0, W, H);
  }
}

let world = null;
// One world for the page: WebGL contexts are scarce, so it's kept between rounds.
export function getWorld() { return (world ||= new World()); }
