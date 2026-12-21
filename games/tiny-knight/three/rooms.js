// Tiny Knight's rooms in 3D. Each room is { build(stage) → { scene, update(v, extra) } }.
// Layout follows the 2D rooms: an x given as a fraction of the screen width in draw.js becomes
// X(f) here, so the knight's path, the stars and the HUD stay where the 2D game expects them.
// v is the 2D view: { W, H, gy, kh, t, turn, landAge(i) }.

import {
  THREE, toy, roundedBox, mesh, box, ball, group, nightLights, nightSky, farCastle, magicArch,
  pennant, torch, clamp, lerp,
} from './kit.js';
import { COLOUR } from '../draw.js';

const phaseOf = (v) => v.turn.phase;

// the shared bits of every room: sky, far towers, lights, the exit arch, a planted pennant
function roomBase(st, { archX = 0.9, archZ = -0.45 } = {}) {
  const { W } = st.size;
  const X = (f) => st.wx(f * W);
  const scene = new THREE.Scene();
  nightSky(scene);
  farCastle(scene);
  const lights = nightLights(scene, { warmAt: [X(0.55), 2.4, 2.2] });
  const arch = magicArch(0.75, 1.35);
  arch.position.set(X(archX), 0, archZ);
  scene.add(arch);
  const flag = pennant(0.62); flag.visible = false; scene.add(flag);
  return { scene, X, lights, arch, flag };
}

// The pennant the knight plants on arriving (2D draws it at k 0.22–0.3 of the arrive phase).
function plantedFlag(base, v, endX, colour) {
  const t = v.turn, k = t.phase === 'arrive' ? t.t / 3.2 : 0;
  base.flag.visible = t.phase === 'arrive' && k >= 0.22 && k < 0.3;
  if (base.flag.visible) { base.flag.position.set(endX + 0.25, 0, 0); base.flag.userData.set(colour, v.t * 4); }
}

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
    const st = this.stage, c = ctx.canvas;
    const scale = Math.min(1.5, c.width / v.W);
    st.fit(Math.round(v.W * scale), Math.round(v.H * scale), v.W, v.H, v.gy, v.kh);
    const key = `${v.W}x${v.H}`;
    let r = this.rooms[id];
    if (!r || r.key !== key) { r = this.rooms[id] = ROOMS3D[id].build(st); r.key = key; }
    r.scene.add(this.knight.root);
    r.update(v, extra);
    const x = st.wx(kpos.x), y = st.wy(kpos.y) + (kpos.pose?.lift || 0) / v.kh;
    this.knight.root.position.set(x, y, 0);
    this.knight.pose(kpos.pose || {}, v.t);
    st.draw(ctx, r.scene);
    const f = st.project(x, y, 0);
    return { x: f.x, y: f.y, pose: { ...(kpos.pose || {}), lift: 0 } };
  }
}
