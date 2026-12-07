// Simulator body checks: node tools/test-sim.mjs
// Feeds the pretend body (engine/sim.js) into the games' own detectors, so each sim key really
// makes the move a game looks for.
globalThis.addEventListener = () => {};
const { SimBody } = await import('../engine/sim.js');
const { toFramePoints, bodyMetrics } = await import('../engine/players.js');
const { POSES, matchPose, limbAngle, LIMBS } = await import('../engine/poses.js');
const { wingPose, FlapTracker } = await import('../games/valley-wings/movement.js');
const { boardBody, sideways, StrikeTracker } = await import('../games/karate-boards/movement.js');

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

const view = { box: {}, toFrame: (p) => p, vw: 1280, vh: 720 }; // mouse given straight in frame px
function body(set = {}) {
  const sim = new SimBody({ view });
  Object.assign(sim, set);
  return sim;
}
let clock = 10;
function frame(sim) {
  clock += 1 / 30;
  const res = sim.detect(clock);
  if (!res.landmarks.length) return null;
  const lm = toFramePoints(res.landmarks[0], 1280, 720);
  const m = bodyMetrics(lm);
  return { player: { present: true, lm, metrics: m }, view };
}
const settle = (sim, n = 10) => { let f; for (let i = 0; i < n; i++) f = frame(sim); return f; };
// The mouse at an angle (0° = screen right, 90° = up) from the right shoulder.
const SY = 720 * 0.42, CX = 640, S = 110;
const at = (deg, r = 300) => ({ x: CX + S / 2 + Math.cos((deg * Math.PI) / 180) * r, y: SY - Math.sin((deg * Math.PI) / 180) * r });
const pose = (f, name) => matchPose(f.player.lm, POSES[name], 32).matched;
const ang = (f, limb) => limbAngle(f.player.lm, LIMBS[limb]);
const near = (a, b, tol = 32) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d) <= tol; };

ok(pose(settle(body({ bothArms: true, mouse: at(0) })), 'tPose'), 'B + mouse out to the side makes a T');
ok(pose(settle(body({ bothArms: true, mouse: at(45) })), 'yPose'), 'B + mouse up and out makes a Y');
ok(pose(settle(body({ bothArms: true, mouse: at(90) })), 'handsUp'), 'B + mouse straight up is hands up');
ok(!pose(settle(body({ mouse: at(0) })), 'tPose'), 'without B the left arm stays down');
ok(pose(settle(body({ bothArms: true, wide: true, mouse: at(30) })), 'star'), 'B + V makes a star');
{
  const f = settle(body({ wide: true }));
  const lm = f.player.lm;
  ok(Math.abs(lm[27].x - lm[28].x) > f.player.metrics.shoulderWidth * 1.45, 'V puts the feet wide apart (Shape Gate)');
}
{
  const f = settle(body({ strong: true }));
  ok(near(ang(f, 'leftUpperArm'), 180) && near(ang(f, 'rightUpperArm'), 0) && near(ang(f, 'leftForearm'), 90) && near(ang(f, 'rightForearm'), 90),
    'N makes strong arms (upper arms out, forearms up)');
}
{
  const sim = body({ otherHand: false, mouse: at(0) });
  settle(sim);
  sim.otherHand = true; sim.rightHold = sim.lastRight; sim.mouse = { x: CX - S / 2, y: SY - 300 };
  const f = settle(sim);
  ok(near(ang(f, 'leftUpperArm'), 90) && near(ang(f, 'rightUpperArm'), 0), 'O moves the left hand up while the right stays out');
}
{
  // Shape Gate side lean: left arm up over the head toward the right, body leaning right.
  const f = settle(body({ otherHand: true, lean: 1, mouse: { x: CX - S / 2 + 200, y: SY - 260 } }));
  const m = f.player.metrics;
  const lean = Math.atan2(m.shoulderMid.x - m.hipMid.x, m.hipMid.y - m.shoulderMid.y) * 180 / Math.PI / 25;
  ok(near(ang(f, 'leftUpperArm'), 70) && lean > 0.35, `O + . makes the side lean (lean ${lean.toFixed(2)})`);
}
{
  const f = settle(body({ bothArms: true, mouse: at(0) }));
  ok(wingPose(f)?.glide, 'B + mouse level is a Valley Wings glide');
  const sim = body({ bothArms: true, mouse: at(-80) });
  const tr = new FlapTracker();
  let flaps = 0;
  for (let i = 0; i < 4; i++) {
    sim.mouse = at(-80); for (let j = 0; j < 8; j++) flaps += tr.update(wingPose(frame(sim)), 1 / 30) ? 1 : 0;
    sim.mouse = at(60); for (let j = 0; j < 8; j++) flaps += tr.update(wingPose(frame(sim)), 1 / 30) ? 1 : 0;
  }
  ok(flaps === 4, `B + mouse down / up flaps (${flaps} of 4)`);
}
{
  // Karate: face on to set the reference, then turn and kick toward the right.
  const sim = body({ mouse: { x: CX + 300, y: SY + 200 } });
  const f0 = settle(sim);
  const b0 = boardBody(f0);
  const ref = { x: b0.m.shoulderMid.x, y: b0.m.shoulderMid.y, scale: b0.m.scale, width: Math.abs(b0.lm[11].x - b0.lm[12].x), torso: b0.torso,
    footY: Math.max(b0.lm[27].y, b0.lm[28].y) };
  ok(!sideways(b0, ref, 1), 'facing the camera is not sideways');
  sim.turn = 1;
  const b1 = boardBody(settle(sim));
  ok(sideways(b1, ref, 1) && !sideways(b1, ref, -1), 'T turns to face the mouse side');
  ok(Math.abs(b1.m.scale - b0.m.scale) < 2, 'turning keeps the body scale');
  const tr = new StrikeTracker();
  const board = { kind: 'kick', side: 1, x: 500 + 1.4 * 220, y: 240 + ((b1.m.hipMid.y + 0.1 * S - ref.y) / ref.scale) * 90, w: 90, h: 70 };
  let hit = null;
  for (let i = 0; i < 10; i++) hit = tr.update(boardBody(frame(sim)), ref, board, 1 / 30) || hit;
  ok(!hit, 'standing still does not kick');
  sim.kicking = true; sim.kickSide = 1;
  for (let i = 0; i < 15; i++) hit = tr.update(boardBody(frame(sim)), ref, board, 1 / 30) || hit;
  ok(hit === 'kick', `K kicks the board (${hit})`);
}
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
