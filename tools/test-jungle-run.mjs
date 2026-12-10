// Jungle Run running-in-place checks: node tools/test-jungle-run.mjs
// Feeds the simulator body (engine/sim.js) into games/jungle-run/sense.js.
globalThis.addEventListener = () => {};
const { SimBody } = await import('../engine/sim.js');
const { toFramePoints, bodyMetrics } = await import('../engine/players.js');
const { readRun, RunSense, MAX, readJump, JumpSense } = await import('../games/jungle-run/sense.js');
const { Signals } = await import('../engine/signals.js');
const { Monkey, monkeyTargets, REST } = await import('../games/jungle-run/monkey.js');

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

// Legs and arms side by side: a front-on body (scale 100) stepping at 2 a second, arms pumping
// opposite to the legs. offset: the camera sees the left knee this much higher.
{
  const body = (t, { rate = 2, lift = 0, armAmp = 0, offset = 0, kneesSeen = true, armsSeen = true, jitter = 0 }) => {
    const side = rate ? Math.floor(t * rate) % 2 : -1;
    const j = () => (Math.random() - 0.5) * 2 * jitter * 100;
    const lm = Array.from({ length: 33 }, () => ({ x: 640, y: 300, v: 0.1 }));
    lm[11] = { x: 590, y: 300, v: 1 }; lm[12] = { x: 690, y: 300, v: 1 };
    lm[23] = { x: 610, y: 420, v: 1 }; lm[24] = { x: 670, y: 420, v: 1 };
    const kv = kneesSeen ? 1 : 0.1, up = (i) => (side === i ? lift * 100 : 0);
    lm[25] = { x: 610, y: 520 - up(0) - offset * 100 + j(), v: kv }; lm[26] = { x: 670, y: 520 - up(1) + j(), v: kv };
    lm[27] = { x: 610, y: 620 - up(0) + j(), v: kv }; lm[28] = { x: 670, y: 620 - up(1) + j(), v: kv };
    const av = armsSeen ? 1 : 0.1, aup = (i) => (side === i ? armAmp * 100 : 0);
    lm[15] = { x: 580, y: 400 - aup(1) + j(), v: av }; lm[16] = { x: 700, y: 400 - aup(0) + j(), v: av };
    return { player: { present: true, lm, metrics: { shouldersOk: true, scale: 100 } }, view };
  };
  // Run for 8 s; opts may change by frame. Returns steps and the average capped speed after 2 s.
  const go = (opts) => {
    const sense = new RunSense();
    let t = 10, sum = 0, n = 0;
    for (let f = 0; f < 8 * 30; f++) {
      t += DT;
      sense.update(readRun(body(t, typeof opts === 'function' ? opts(f) : opts)), t, DT);
      if (f >= 2 * 30) { sum += Math.min(MAX, sense.drive); n++; }
    }
    return { steps: sense.steps, avg: sum / n, mode: sense.mode };
  };
  const pct = (r) => `${r.steps} steps, ${Math.round(r.avg * 100)}%`;
  const steady = go({ lift: 0.14, offset: 0.15, armsSeen: false });
  const blinky = go((f) => ({ lift: 0.14, offset: 0.15, armsSeen: false, kneesSeen: f % 15 >= 4 }));
  ok(blinky.avg > steady.avg - 0.05, `knees the tracker keeps losing for a moment keep their rhythm (${pct(blinky)}; steady ${pct(steady)})`);
  const tiny = go({ lift: 0.04, armsSeen: false }), tinyArms = go({ lift: 0.04, armAmp: 0.6 });
  ok(tiny.steps === 0 && tinyArms.avg > 0.9, `pumping arms carry knee lifts too small to count (${pct(tinyArms)}; knees alone ${pct(tiny)})`);
  ok(tinyArms.mode === 'legs', `...with the legs in view, it's still legs mode, so no "pump your arms" (${tinyArms.mode})`);
  const legsOnly = go({ lift: 0.14, armsSeen: false }), both = go({ lift: 0.14, armAmp: 0.6 });
  ok(both.steps === legsOnly.steps && Math.abs(both.avg - legsOnly.avg) < 0.03, `knees and arms on the same steps count once (${pct(both)}; knees alone ${pct(legsOnly)})`);
  const blinkBoth = go((f) => ({ lift: 0.14, offset: 0.15, armAmp: 0.6, kneesSeen: f % 15 >= 4 }));
  ok(blinkBoth.avg <= MAX && blinkBoth.steps <= legsOnly.steps + 1, `knees blinking out with arms pumping don't double up (${pct(blinkBoth)})`);
  const still = go({ rate: 0, jitter: 0.04 });
  ok(still.steps === 0, `standing still with jitter on knees and wrists doesn't run (${still.steps})`);
  const rest = go({ rate: 0 });
  ok(rest.steps === 0, `arms resting at your sides don't run (${rest.steps})`);
}

// A small child at Far (scale 55 px), little-kids mode: what the tracker gets wrong there.
{
  const S = 55;
  // lift: [left, right] knee lift in body units; kneeV / footV: tracker confidence.
  const frame = (t, { rate = 1.6, lift = [0.14, 0.14], kneeV = 1, footV = 1, jitter = 0 }) => {
    const side = rate ? Math.floor(t * rate) % 2 : -1;
    const j = () => (Math.random() - 0.5) * 2 * jitter * S;
    const up = (i) => (side === i ? lift[i] * S : 0);
    const lm = Array.from({ length: 33 }, () => ({ x: 640, y: 300, v: 0.1 }));
    lm[11] = { x: 612, y: 300, v: 1 }; lm[12] = { x: 668, y: 300, v: 1 };
    lm[23] = { x: 625, y: 370, v: 0.4 }; lm[24] = { x: 655, y: 370, v: 0.4 };
    lm[25] = { x: 625, y: 425 - up(0) + j(), v: kneeV }; lm[26] = { x: 655, y: 425 - up(1) + j(), v: kneeV };
    lm[27] = { x: 625, y: 480 - up(0) + j(), v: footV }; lm[28] = { x: 655, y: 480 - up(1) + j(), v: footV };
    return { player: { present: true, lm, metrics: { shouldersOk: true, scale: S } }, view };
  };
  const go = (opts) => {
    const sense = new RunSense();
    let t = 10, sum = 0, n = 0, speed = 0;
    for (let f = 0; f < 8 * 30; f++) {
      t += DT;
      sense.update(readRun(frame(t, opts)), t, DT, { kid: true });
      speed += (sense.drive - speed) * Math.min(1, DT * 3);
      if (f >= 2 * 30) { sum += Math.min(MAX, speed); n++; }
    }
    return { steps: sense.steps, avg: sum / n };
  };
  const pct = (r) => `${r.steps} steps, ${Math.round(r.avg * 100)}%`;
  const even = go({});
  ok(even.avg > 0.9, `far away, an easy jog is full speed (${pct(even)})`);
  const weak = go({ lift: [0.03, 0.14] });
  ok(weak.avg > 0.85, `one leg lifting too little to see doesn't stall the run (${pct(weak)}; both legs ${pct(even)})`);
  const unsure = go({ kneeV: 0.4, footV: 0.4 });
  ok(unsure.avg > 0.9, `knees and feet the tracker is unsure of (0.4) still run (${pct(unsure)})`);
  const feetOnly = go({ kneeV: 0.1 });
  ok(feetOnly.avg > 0.9, `knees lost: the feet carry the run (${pct(feetOnly)})`);
  const still = go({ rate: 0, kneeV: 0.4, footV: 0.4, jitter: 0.03 });
  ok(still.steps === 0, `standing still, unsure and jittery, doesn't run (${still.steps})`);
  const held = go({ rate: 0, lift: [0, 0.3] });
  ok(held.steps === 0, `a knee held up never counts again and again (${held.steps})`);
}
// The lightly smoothed landmarks keep more of a quick knee lift than the main ones.
{
  const { PlayerManager } = await import('../engine/players.js');
  const pm = new PlayerManager();
  let fast = 0, main = 0;
  for (let f = 0; f < 300; f++) {
    const t = f / 30, ph = t % (1 / 0.7);
    const lift = ph < 0.3 ? 0.15 * 55 * Math.sin((Math.PI * ph) / 0.3) : 0;
    const set = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
    set[11] = { x: 0.48, y: 0.4, visibility: 1 }; set[12] = { x: 0.52, y: 0.4, visibility: 1 };
    set[25] = { x: 0.49, y: (425 - lift) / 720, visibility: 1 };
    pm.update([set], t, 1280, 720);
    if (t > 3) { const p = pm.primary; fast = Math.max(fast, 425 - p.lmFast[25].y); main = Math.max(main, 425 - p.lm[25].y); }
  }
  const pc = (v) => Math.round((v / (0.15 * 55)) * 100);
  ok(pc(fast) >= 88 && fast > main, `a quick knee lift far away: ${pc(fast)}% kept for stepping (main smoothing ${pc(main)}%)`);
}

// Jumping, for a small child: scale 50 px (a 4-year-old about 42" tall, standing back for Far).
// hip(t) and ankles(t) give how far up (body units) the hips and each ankle are; base: where the
// hips stand in the frame (a child who wanders closer stands lower in the picture).
{
  const S = 50;
  const frame = (hipUp, [la, ra], base = 400, feet = true) => {
    const lm = Array.from({ length: 33 }, () => ({ x: 640, y: 300, v: 0.1 }));
    const hy = base - hipUp * S;
    lm[11] = { x: 615, y: hy - 60, v: 1 }; lm[12] = { x: 665, y: hy - 60, v: 1 };
    lm[23] = { x: 625, y: hy, v: 1 }; lm[24] = { x: 655, y: hy, v: 1 };
    lm[27] = { x: 625, y: base + 90 - la * S, v: feet ? 1 : 0.1 }; lm[28] = { x: 655, y: base + 90 - ra * S, v: feet ? 1 : 0.1 };
    const m = { hipsOk: true, shouldersOk: true, hipMid: { x: 640, y: hy }, shoulderMid: { x: 640, y: hy - 60 }, scale: S };
    return { player: { present: true, lm, metrics: m }, view: { vh: 720, scale: S } };
  };
  // A little kid's jump: a dip of 0.08, then up 0.14 above standing with the feet 0.08 off the floor.
  const kidJump = (t) => {
    if (t < 0 || t > 0.6) return [0, [0, 0]];
    if (t < 0.2) return [-0.08 * Math.sin((t / 0.2) * Math.PI / 2), [0, 0]];
    if (t < 0.45) { const k = Math.sin(((t - 0.2) / 0.25) * Math.PI); return [-0.08 + 0.22 * k, [0.08 * k, 0.08 * k]]; }
    return [-0.08 * Math.sin(((0.6 - t) / 0.15) * Math.PI / 2), [0, 0]];
  };
  // Run 6 s; body(t) = [hipUp, ankles, base]. Counts Jungle Run's jumps and the engine's.
  const go = (body, { kid = true, feet = true, cal = 400 } = {}) => {
    const js = new JumpSense(), sig = new Signals();
    sig.calibrate({ useHips: true, refY: cal });
    let t = 0, own = 0, engine = 0;
    for (let f = 0; f < 6 * 30; f++) {
      t += DT;
      const [h, ankles, base] = body(t);
      const input = frame(h, ankles, base, feet);
      if (js.update(readJump(input), t, DT, { kid })) own++;
      sig.update(input.player, input.view, t, DT, false);
      if (sig.events.includes('jump')) engine++;
    }
    return { own, engine };
  };
  const jumps = (n, base = 400) => (t) => { const [h, a] = kidJump((t % 1.5) - 0.5); return [h, a, base]; };
  const four = go(jumps(4));
  ok(four.own === 4, `a 4-year-old's small jump counts, every time (${four.own} of 4; the engine's own jump alone: ${four.engine})`);
  const closer = go(jumps(4, 430));
  ok(closer.own === 4, `...also after wandering a step closer to the camera (${closer.own} of 4; engine alone: ${closer.engine})`);
  const noFeet = go((t) => { const [h] = kidJump((t % 1.5) - 0.5); return [h * 1.5, [0, 0], 400]; }, { feet: false });
  ok(noFeet.own === 4, `feet out of view: a bigger hip rise still counts (${noFeet.own} of 4)`);
  // Running in place: the hips bob 0.12, one foot up at a time.
  const jog = go((t) => { const k = Math.floor(t * 2.4) % 2, ph = (t * 2.4) % 1; const b = 0.12 * Math.sin(ph * Math.PI); return [b, k ? [0.25 * Math.sin(ph * Math.PI), 0] : [0, 0.25 * Math.sin(ph * Math.PI)], 400]; });
  ok(jog.own === 0, `running in place with a bouncy step isn't a jump (${jog.own})`);
  // Crouching down and standing back up, feet on the floor.
  const squat = go((t) => { const k = (t % 2) / 2; return [k < 0.5 ? -0.5 * Math.sin(k * 2 * Math.PI) : 0, [0, 0], 400]; });
  ok(squat.own === 0, `crouching and standing back up isn't a jump (${squat.own})`);
  const still = go(() => [(Math.random() - 0.5) * 0.06, [(Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04], 400]);
  ok(still.own === 0, `standing still with jittery tracking isn't a jump (${still.own})`);
  const grown = go(jumps(4), { kid: false });
  ok(grown.own === 0, `grown-ups need a bigger jump than that (${grown.own})`);
}

// The results-screen monkey copies the player's pose.
{
  // A front-on standing body in mirrored frame px (the player's left on the screen's left).
  const pose = (over = {}) => {
    const lm = Array.from({ length: 33 }, () => ({ x: 640, y: 300, v: 0.1 }));
    const P = { 0: [640, 220], 11: [590, 300], 12: [690, 300], 13: [570, 380], 14: [710, 380], 15: [565, 450], 16: [715, 450],
      23: [610, 470], 24: [670, 470], 25: [608, 570], 26: [672, 570], 27: [606, 660], 28: [674, 660], ...over };
    for (const [i, [x, y]] of Object.entries(P)) lm[i] = { x, y, v: 1 };
    return lm;
  };
  const deg = (a) => Math.round((a * 180) / Math.PI);
  const settle = (lm, secs = 2) => { const m = new Monkey(); for (let i = 0; i < secs * 30; i++) m.update(monkeyTargets(lm, 720), DT); return m; };
  const up = settle(pose({ 13: [585, 220], 15: [585, 140], 14: [695, 220], 16: [695, 140] }));
  ok(Math.abs(deg(up.a.lUpper) + 90) < 12 && Math.abs(deg(up.a.rFore) + 90) < 12, `both arms up: the monkey's arms go up (${deg(up.a.lUpper)}°, ${deg(up.a.rFore)}°)`);
  const leftOut = settle(pose({ 13: [510, 300], 15: [430, 300] }));
  ok(Math.cos(leftOut.a.lUpper) < -0.9 && Math.cos(leftOut.a.rUpper) > -0.2, `left arm out sideways: the screen-left arm goes out left, the other stays down (${deg(leftOut.a.lUpper)}°, ${deg(leftOut.a.rUpper)}°)`);
  const j = up.joints(400, 600, 100);
  const lowFoot = Math.max(j.lFoot.y, j.rFoot.y);
  ok(Math.abs(lowFoot - 600) < 1 && j.head.y < j.neck.y && j.lHand.y < j.head.y, `it stands on the ground with its head up and hands above it (foot ${lowFoot.toFixed(0)})`);
  // Seen from the front a lifted knee comes toward the camera: the thigh just looks shorter.
  const knee = settle(pose({ 25: [605, 500], 27: [608, 580] }));
  const kj = knee.joints(400, 600, 100);
  ok(Math.abs(kj.rFoot.y - 600) < 1 && kj.lFoot.y < 580, `a knee lift raises that foot; the other stays on the ground (${kj.lFoot.y.toFixed(0)}, ${kj.rFoot.y.toFixed(0)})`);
  ok(knee.joints(400, 600, 100, 0.5).pelvis.y < kj.pelvis.y - 49, 'a jump lifts the monkey');
  const noLegs = settle(pose({ 23: [0, 0], 24: [0, 0], 25: [0, 0], 26: [0, 0], 27: [0, 0], 28: [0, 0] }).map((p, i) => (i >= 23 ? { ...p, v: 0.1 } : p)));
  ok(Math.abs(noLegs.a.lThigh - REST.lThigh) < 0.01 && Math.abs(noLegs.a.torso - REST.torso) < 0.01, 'legs out of view: its legs and body stand at rest');
  const gone = settle(null);
  ok(Object.keys(REST).every((k) => Math.abs(gone.a[k] - REST[k]) < 1e-6), 'nobody there: it stands at rest');
  // Arm swinging across straight down (angle wraps past ±180°) doesn't spin the long way round.
  const m = new Monkey(); m.a.lUpper = Math.PI - 0.05;
  m.update({ ...monkeyTargets(null), lUpper: -Math.PI + 0.05 }, 1);
  ok(Math.abs(Math.cos(m.a.lUpper) + 1) < 0.01, `turning across ±180° takes the short way (${deg(m.a.lUpper)}°)`);
}

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
