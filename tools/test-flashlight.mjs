// Flashlight detector checks (games/test-lab/flashlight.js) on made-up frames:
// node tools/test-flashlight.mjs
const { FlashlightDetector } = await import('../games/test-lab/flashlight.js');

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

const W = 320, H = 240, SCALE = 50; // one body unit = 50 px
const frame = (bg = 40) => {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < d.length; i += 4) { const n = bg + ((i * 7919) % 13); d[i] = d[i + 1] = d[i + 2] = n; d[i + 3] = 255; }
  return d;
};
const paint = (d, fn, [r, g, b]) => {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (fn(x, y)) { const j = (y * W + x) * 4; d[j] = r; d[j + 1] = g; d[j + 2] = b; }
  return d;
};
const disc = (d, cx, cy, rad, rgb = [255, 255, 255]) => paint(d, (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= rad * rad, rgb);
const rect = (d, x0, y0, w, h, rgb = [255, 255, 255]) => paint(d, (x, y) => x >= x0 && x < x0 + w && y >= y0 && y < y0 + h, rgb);
const RIGHT = { side: 'right', x: 200, y: 120, visible: true };
const LEFT = { side: 'left', x: 80, y: 130, visible: true };
const hands = [LEFT, RIGHT];
const lit = () => disc(frame(), RIGHT.x + 12, RIGHT.y - 15, 4);
const run = (det, make, n, hs = hands) => { let r; for (let i = 0; i < n; i++) r = det.analyze(make(), W, H, hs, SCALE); return r; };

{
  const det = new FlashlightDetector();
  const r = run(det, frame, 10);
  ok(!r.on && r.lamps.length === 0, 'dark room: off, no lamps');
}
{
  const det = new FlashlightDetector();
  let r = run(det, lit, 1);
  ok(!r.state.right && r.lamps.length === 1 && r.lamps[0].hand === 'right', 'one lit frame: a lamp at the right hand, not on yet');
  r = run(det, lit, 1);
  ok(r.state.right && !r.state.left && r.on, 'two lit frames: right hand ON');
  r = run(det, frame, 4);
  ok(r.state.right, 'four dark frames: still ON (hysteresis)');
  r = run(det, frame, 1);
  ok(!r.on, 'five dark frames: off');
}
{
  const det = new FlashlightDetector();
  const r = run(det, () => disc(frame(), LEFT.x - 10, LEFT.y - 20, 5), 3);
  ok(r.state.left && !r.state.right, 'lamp at the left hand: left ON');
}
{
  const det = new FlashlightDetector();
  const r = run(det, () => rect(lit(), 0, 0, 120, 90), 3);
  const win = r.blobs.find((b) => b.area > 5000);
  ok(win && win.why === 'big' && r.state.right, 'a big bright window is not a lamp, and the flashlight still is');
}
{
  const det = new FlashlightDetector();
  const r = run(det, () => disc(frame(), RIGHT.x + 12, RIGHT.y - 15, 5, [255, 120, 90]), 3);
  ok(!r.on && r.hot === 0, 'a bright red patch is not hot');
}
{
  const det = new FlashlightDetector();
  const r = run(det, () => rect(frame(), RIGHT.x - 30, RIGHT.y - 40, 60, 3), 3);
  ok(!r.on && r.blobs[0]?.why === 'shape', 'a thin strip light near the hand is not a lamp');
}
{
  const det = new FlashlightDetector();
  const r = run(det, () => disc(rect(frame(), RIGHT.x - 20, RIGHT.y - 45, 60, 60, [228, 228, 228]), RIGHT.x + 12, RIGHT.y - 15, 4), 3);
  ok(!r.on && r.blobs.some((b) => b.why === 'flat'), 'a hot spot inside a bright area (no contrast) is not a lamp');
}
{
  const det = new FlashlightDetector();
  const ceiling = () => disc(frame(), 20, 20, 5);
  let r = run(det, ceiling, 2);
  ok(r.lamps.length === 1 && !r.lamps[0].hand && !r.on, 'a ceiling light far from the hands is a lamp but no hand is ON');
  r = run(det, ceiling, 60);
  ok(r.lamps.length === 0 && r.blobs[0].why === 'static', 'after two seconds it is learned as background');
  r = run(det, ceiling, 5, [{ ...RIGHT, x: 30, y: 40 }, LEFT]);
  ok(!r.state.right, 'a hand passing the background light does not turn ON');
  r = run(det, () => disc(disc(frame(), 20, 20, 5), RIGHT.x + 12, RIGHT.y - 15, 4), 3);
  ok(r.state.right && r.lamps.length === 1, 'the real flashlight still turns ON beside it');
}
{
  const det = new FlashlightDetector();
  const nobody = [{ ...LEFT, visible: false }, { ...RIGHT, visible: false }];
  let r = run(det, lit, 3, nobody);
  ok(!r.state.loose && !r.on, 'no hands tracked: unrelated room light cannot trigger ON');
  r = run(det, lit, 90, nobody);
  ok(!r.on, 'untracked lights remain OFF after repeated frames');
}
{
  const det = new FlashlightDetector();
  const room = () => disc(frame(), 20, 20, 5);
  const nobody = hands.map((h) => ({ ...h, visible: false }));
  let r = run(det, lit, 3);
  ok(r.on, 'regression: flashlight initially ON');
  r = run(det, frame, 5);
  ok(!r.on, 'regression: flashlight switches OFF');
  r = run(det, room, 90, nobody);
  ok(!r.on, 'regression: room light cannot turn it back ON when hands leave view');
  r = run(det, lit, 3);
  ok(r.state.right, 'regression: flashlight works again when hand returns');
}
{
  const det = new FlashlightDetector({ reach: 3 }); // even old saved wide-reach settings
  const closeScale = 250;
  const ceiling = () => disc(frame(), RIGHT.x - 75, RIGHT.y - 30, 4);
  let r;
  for (let i = 0; i < 5; i++) r = det.analyze(ceiling(), W, H, hands, closeScale);
  ok(!r.on && r.lamps.every((b) => !b.hand), 'close-up: ceiling light outside local hand area cannot turn ON');
  for (let i = 0; i < 3; i++) r = det.analyze(lit(), W, H, hands, closeScale);
  ok(r.state.right, 'close-up: flashlight beside hand still turns ON');
  for (let i = 0; i < 10; i++) r = det.analyze(ceiling(), W, H, hands, closeScale);
  ok(!r.on, 'close-up: switching flashlight off stays OFF with ceiling light present');
}
{
  const det = new FlashlightDetector({ onFrames: 1, offFrames: 1 });
  let r = run(det, lit, 1);
  ok(r.on, 'onFrames 1: ON on the first lit frame');
  r = run(det, frame, 1);
  ok(!r.on, 'offFrames 1: off on the first dark frame');
}
{
  const det = new FlashlightDetector();
  const d = lit();
  const t0 = performance.now();
  for (let i = 0; i < 100; i++) det.analyze(d, W, H, hands, SCALE);
  const ms = (performance.now() - t0) / 100;
  ok(ms < 4, `fast enough: ${ms.toFixed(2)} ms per 320×240 frame`);
}

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
