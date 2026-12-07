// Mole Stomp jump checks: node tools/test-mole-stomp.mjs
// A stomp needs a real two-footed jump (games/mole-stomp/sense.js), not a step.
globalThis.addEventListener = () => {};
const { SimBody } = await import('../engine/sim.js');
const { toFramePoints, bodyMetrics } = await import('../engine/players.js');
const { readFeet, StompJump } = await import('../games/mole-stomp/sense.js');

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const view = { box: {}, toFrame: (p) => p, vw: 1280, vh: 720 };
const DT = 1 / 30;

// Runs frames; body(t, lm) may move landmarks. Hip height and jump/land events follow the
// engine's signals rule (up 0.3, down 0.12 body units). Returns the stomp sense's results.
function run(secs, { body = () => {}, set = {}, kid = false } = {}) {
  const sim = new SimBody({ view });
  Object.assign(sim, set);
  const sense = new StompJump();
  let base = null, jumping = false, t = 10;
  const out = [];
  for (let f = 0; f < Math.round(secs * 30); f++) {
    t += DT;
    const res = sim.detect(t);
    const lm = toFramePoints(res.landmarks[0], 1280, 720);
    body(t - 10, lm);
    const m = bodyMetrics(lm);
    const hipY = (lm[23].y + lm[24].y) / 2;
    base ??= hipY;
    const height = (base - hipY) / m.scale;
    const events = [];
    if (!jumping && height > 0.3) { jumping = true; events.push('jump'); }
    else if (jumping && height < 0.12) { jumping = false; events.push('land'); }
    const r = sense.update(readFeet({ player: { present: true, lm, metrics: m }, view }), height, events, t, DT, { kid });
    if (r) out.push(r.type === 'land' ? (r.real ? 'stomp' : 'nope') : 'up');
  }
  return out.join(',');
}

ok(run(2, { set: { jumpT: -1 }, body: () => {} }) === '', 'standing still does nothing');
{
  // Real jump: the sim lifts the whole body (feet too) for 0.5 s.
  const sim = { jumpT: 10.5 };
  ok(run(2, { set: sim }) === 'up,stomp', `a two-footed jump stomps (${run(2, { set: sim })})`);
}
{
  // A step that lifts the hips: one foot lifts high, the other stays on the floor.
  const body = (t, lm) => {
    const k = t > 0.5 && t < 1 ? Math.sin(((t - 0.5) / 0.5) * Math.PI) : 0;
    for (const i of [11, 12, 23, 24, 0]) lm[i].y -= k * 45; // hips up 0.4 body units
    for (const i of [25, 27, 29, 31]) lm[i].y -= k * 80; // left knee and foot up
  };
  const r = run(2, { body });
  ok(r === 'up,nope', `a step that raises the hips is not a stomp (${r})`);
}
{
  // Stepping toward the camera: the whole body (feet included) moves down the frame then settles.
  const body = (t, lm) => { const k = Math.min(1, Math.max(0, (t - 0.5) / 0.4)); for (const p of lm) p.y += k * 40; };
  const r = run(2, { body });
  ok(!r.includes('stomp'), `stepping closer is not a stomp (${r || 'nothing'})`);
}
{
  // Feet out of view: only a big hip rise counts.
  const hide = (t, lm) => { for (const i of [27, 28, 29, 30, 31, 32]) lm[i].v = 0.1; };
  const small = (t, lm) => { hide(t, lm); const k = t > 0.5 && t < 0.9 ? Math.sin(((t - 0.5) / 0.4) * Math.PI) : 0; for (const p of lm) p.y -= k * 40; };
  const big = (t, lm) => { hide(t, lm); const k = t > 0.5 && t < 0.9 ? Math.sin(((t - 0.5) / 0.4) * Math.PI) : 0; for (const p of lm) p.y -= k * 70; };
  ok(run(2, { body: small }) === 'up,nope', `feet hidden: a small hip rise is not a stomp (${run(2, { body: small })})`);
  ok(run(2, { body: big }) === 'up,stomp', `feet hidden: a big jump still stomps (${run(2, { body: big })})`);
}

{
  // A slow computer: only every 8th frame reaches the game (about 4 fps), so the takeoff frame may
  // already be the top of the jump.
  const sim = new SimBody({ view });
  sim.jumpT = 10.5;
  const sense = new StompJump();
  let base = null, jumping = false, t = 10;
  const out = [];
  for (let f = 0; f < 60; f++) {
    t += DT;
    if (f % 8) continue;
    const lm = toFramePoints(sim.detect(t).landmarks[0], 1280, 720);
    const m = bodyMetrics(lm);
    const hipY = (lm[23].y + lm[24].y) / 2;
    base ??= hipY;
    const height = (base - hipY) / m.scale;
    const events = [];
    if (!jumping && height > 0.3) { jumping = true; events.push('jump'); }
    else if (jumping && height < 0.12) { jumping = false; events.push('land'); }
    const r = sense.update(readFeet({ player: { present: true, lm, metrics: m }, view }), height, events, t, DT * 8);
    if (r) out.push(r.type === 'land' ? (r.real ? 'stomp' : 'nope') : 'up');
  }
  ok(out.join(',') === 'up,stomp', `a jump still stomps at a low frame rate (${out.join(',')})`);
}

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
