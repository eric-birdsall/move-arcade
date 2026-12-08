// Jungle Run running-in-place checks: node tools/test-jungle-run.mjs
// Feeds the simulator body (engine/sim.js) into games/jungle-run/sense.js.
globalThis.addEventListener = () => {};
const { SimBody } = await import('../engine/sim.js');
const { toFramePoints, bodyMetrics } = await import('../engine/players.js');
const { readRun, RunSense, MAX } = await import('../games/jungle-run/sense.js');

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const view = { box: {}, toFrame: (p) => p, vw: 1280, vh: 720 };
const DT = 1 / 30;

// Run for secs; knees(t) gives [left, right] knee state (0 down, 1 up). Returns the sense.
function run(secs, knees, { kid = false, sim = new SimBody({ view }), sense = new RunSense(), set = {}, clock = { t: 10 } } = {}) {
  Object.assign(sim, set);
  for (let f = 0; f < Math.round(secs * 30); f++) {
    clock.t += DT;
    sim.knee = knees(clock.t);
    const res = sim.detect(clock.t);
    const input = res.landmarks.length
      ? (() => { const lm = toFramePoints(res.landmarks[0], 1280, 720); return { player: { present: true, lm, metrics: bodyMetrics(lm) }, view }; })()
      : { player: null, view };
    sense.update(readRun(input), clock.t, DT, { kid });
  }
  return sense;
}
// Alternating knees at `rate` steps a second.
const jog = (rate) => (t) => (Math.floor(t * rate) % 2 ? [1, 0] : [0, 1]);
const still = () => [0, 0];

{
  const s = run(4, jog(2.4));
  ok(s.mode === 'legs', `legs in view: mode ${s.mode}`);
  ok(s.steps >= 8, `jogging 2.4 steps/s for 4 s counts steps (${s.steps})`);
  ok(s.drive > 0.7, `...and drives near full speed (${s.drive.toFixed(2)})`);
}
{
  const slow = run(4, jog(1.2)), fast = run(4, jog(3));
  ok(slow.drive < fast.drive, `faster steps drive faster (${slow.drive.toFixed(2)} < ${fast.drive.toFixed(2)})`);
}
{
  const s = run(4, still);
  ok(s.steps === 0 && s.drive === 0, `standing still never moves (${s.steps} steps)`);
}
{
  const s = run(4, () => [0, 1]);
  ok(s.steps <= 1, `holding one knee up is at most one step (${s.steps})`);
}
{
  const sense = run(3, jog(2.4));
  const before = sense.drive;
  run(2.5, still, { sense });
  ok(before > 0.6 && sense.drive < 0.1, `stopping coasts to a stop (${before.toFixed(2)} -> ${sense.drive.toFixed(3)})`);
}
{
  const sense = new RunSense();
  const clock = { t: 10 };
  run(1, jog(2.4), { sense, clock });
  let d0 = sense.drive;
  for (let i = 0; i < 25; i++) sense.update(null, (clock.t += DT), DT, { hold: true });
  ok(Math.abs(sense.drive - d0) < 1e-9, 'hold (in the air) keeps the speed');
}
{
  const sim = new SimBody({ view });
  sim.squat = true; // crouched sim body; sim jump makes both legs rise together
  const s = run(3, still, { sim });
  ok(s.steps === 0, `a squat is not a step (${s.steps})`);
}
{
  const kid = run(4, jog(1.6), { kid: true }), big = run(4, jog(1.6));
  ok(kid.drive > big.drive, `little kids reach speed with slower steps (${kid.drive.toFixed(2)} > ${big.drive.toFixed(2)})`);
}
// The easy-jog pace (FULL) really reaches full speed: the game's smoothed, capped speed, averaged.
for (const [kid, rate] of [[true, 1.4], [false, 2.0]]) {
  const sense = new RunSense(), clock = { t: 10 };
  let speed = 0, sum = 0, n = 0;
  const knees = jog(rate);
  for (let f = 0; f < 8 * 30; f++) {
    run(DT, knees, { kid, sense, clock });
    speed += (sense.drive - speed) * Math.min(1, DT * 3); // as jungle-run.js smooths it
    if (f >= 4 * 30) { sum += Math.min(MAX, speed); n++; }
  }
  ok(sum / n >= 0.97, `${kid ? 'little kids' : 'grown-ups'}: ${Math.round(rate * 60)} steps a minute is full speed (${Math.round((sum / n) * 100)}%)`);
}
// A small march, not high knees: each knee and foot only `lift` body units up in turn.
{
  const legsLm = (side, lift, jitter = 0) => {
    const lm = Array.from({ length: 33 }, () => ({ x: 640, y: 300, v: 0.1 }));
    const j = () => (Math.random() - 0.5) * 2 * jitter * 100;
    lm[11] = { x: 590, y: 300, v: 1 }; lm[12] = { x: 690, y: 300, v: 1 };
    lm[23] = { x: 610, y: 420, v: 1 }; lm[24] = { x: 670, y: 420, v: 1 };
    lm[25] = { x: 610, y: 520 - (side === 0 ? lift * 100 : 0) + j(), v: 1 }; lm[26] = { x: 670, y: 520 - (side === 1 ? lift * 100 : 0) + j(), v: 1 };
    lm[27] = { x: 610, y: 620 - (side === 0 ? lift * 100 : 0) + j(), v: 1 }; lm[28] = { x: 670, y: 620 - (side === 1 ? lift * 100 : 0) + j(), v: 1 };
    return { player: { present: true, lm, metrics: { shouldersOk: true, scale: 100 } }, view };
  };
  const march = (lift, kid, rate = 2, jitter = 0) => {
    const sense = new RunSense();
    let t = 0;
    for (let f = 0; f < 150; f++) { t += DT; sense.update(readRun(legsLm(lift ? Math.floor(t * rate) % 2 : -1, lift, jitter)), t, DT, { kid }); }
    return sense;
  };
  const big = march(0.09, false), kid = march(0.07, true);
  ok(big.steps >= 8 && big.drive > 0.6, `a small march (knee and foot 0.09 up) runs (${big.steps} steps, ${big.drive.toFixed(2)})`);
  ok(kid.steps >= 8 && kid.drive > 0.6, `little kids: an even smaller march (0.07) runs (${kid.steps} steps, ${kid.drive.toFixed(2)})`);
  const shuffle = march(0.04, false);
  ok(shuffle.steps === 0, `just shifting weight (0.04) isn't running (${shuffle.steps})`);
  const noisy = march(0, true, 2, 0.04);
  ok(noisy.steps <= 1, `standing still with tracking jitter doesn't run (${noisy.steps})`);
}
// Arms only: legs out of view → alternating wrists.
{
  const sense = new RunSense();
  const lmFor = (up) => {
    const lm = Array.from({ length: 33 }, () => ({ x: 640, y: 300, v: 0.1 }));
    lm[11] = { x: 590, y: 300, v: 1 }; lm[12] = { x: 690, y: 300, v: 1 };
    lm[15] = { x: 580, y: up ? 260 : 380, v: 1 }; lm[16] = { x: 700, y: up ? 380 : 260, v: 1 };
    return { player: { present: true, lm, metrics: { shouldersOk: true, scale: 100 } }, view };
  };
  let t = 0;
  for (let f = 0; f < 120; f++) { t += DT; sense.update(readRun(lmFor(Math.floor(t * 2.4) % 2)), t, DT); }
  ok(sense.mode === 'arms' && sense.steps >= 8 && sense.drive > 0.6, `pumping arms with legs hidden runs (${sense.mode}, ${sense.steps}, ${sense.drive.toFixed(2)})`);
}

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
