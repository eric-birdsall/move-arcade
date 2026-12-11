// Backyard Derby Sideways swing reading: node tools/test-backyard-derby-sideways.mjs
// A pretend batter in 3D, standing side-on to the camera, is projected onto the screen and fed to
// SideBatter and SideJudge: real swings should hit (when on time), everything else should not swing.
import { MODES, SideBatter, SideJudge, sideRingSpot } from '../games/backyard-derby-sideways/side-sense.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const DT = 1 / 30, U = 100, H = 720; // body unit = 100 screen px
const lerp = (a, b, k) => a + (b - a) * k;
const lerp3 = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
const smooth = (k) => k * k * (3 - 2 * k);

// Body frame, relative to the shoulders, in body units: x toward the plate (screen right for
// facing +1), y down. Keyframes for the hands and the lead elbow (the back elbow trails the hands).
const SH_Y = 300, CX = 500;
const KEYS = { // [hands, lead elbow]
  load: [[-0.35, -0.1], [-0.05, 0.45]],
  hit: [[0.55, 0.75], [0.3, 0.45]],
  fin: [[0.05, -0.1], [0.15, 0.3]],
};
const lerp2 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];

// A pose for a swing phase p: 0 loaded, 1 contact (bat out over the plate), 2 finished.
// facing ±1 mirrors it. Returns 33 screen points.
function pose(p, { facing = 1, frontOn = false, handsDy = 0 } = {}) {
  const [A0, A1, k] = p <= 1 ? [KEYS.load, KEYS.hit, smooth(p)] : [KEYS.hit, KEYS.fin, smooth(Math.min(1, p - 1))];
  const hand = lerp2(A0[0], A1[0], k), el = lerp2(A0[1], A1[1], k);
  hand[1] += handsDy / U;
  const leadSh = frontOn ? [-0.5, 0] : [0.03, 0], backSh = frontOn ? [0.5, 0] : [-0.03, 0];
  const A = { el: el.map((v) => v * U), wr: hand.map((v) => v * U) };
  const B = { el: [(hand[0] - 0.35) * U, (hand[1] + 0.35) * U], wr: [(hand[0] - 0.08) * U, (hand[1] + 0.08) * U] };
  if (frontOn) { // facing the screen the arms hang from their own shoulders
    A.el[0] -= 0.4 * U; A.wr[0] -= 0.2 * U; B.el[0] += 0.4 * U; B.wr[0] += 0.2 * U;
  }
  const scaleU = (q) => q.map((v) => v * U);
  const P = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0.1 }));
  const put = (i, q) => { P[i] = { x: CX + facing * q[0], y: SH_Y + q[1], v: 0.95 }; };
  const [ls, le, lw, rs, re, rw] = facing > 0 ? [11, 13, 15, 12, 14, 16] : [12, 14, 16, 11, 13, 15];
  put(ls, scaleU(leadSh)); put(le, A.el); put(lw, A.wr);
  put(rs, scaleU(backSh)); put(re, B.el); put(rw, B.wr);
  put(23, [frontOn ? -0.35 * U : 0.02 * U, 1.25 * U]); put(24, [frontOn ? 0.35 * U : -0.02 * U, 1.25 * U]);
  // Face and feet point toward the plate in profile; front on they point at the camera.
  const fwd = frontOn ? 0 : 1;
  put(0, [0.15 * U * fwd, -0.55 * U]);
  if (frontOn) { put(7, [-0.2 * U, -0.55 * U]); put(8, [0.2 * U, -0.55 * U]); } else put(facing > 0 ? 7 : 8, [-0.05 * U, -0.55 * U]);
  for (const [heel, toe, x] of [[29, 31, -0.1], [30, 32, 0.1]]) {
    put(heel, [x * U - 0.1 * U * fwd, 3.4 * U]); put(toe, [x * U + 0.15 * U * fwd, 3.5 * U]);
  }
  return P;
}

// Plays a pitch: the batter holds the load, then follows `plan(t)` → swing phase (null = hold load).
// Returns { res, batter, maxActive }.
function play(mode, plan, opts = {}) {
  const m = MODES[mode];
  const b = new SideBatter(m), j = new SideJudge(m);
  // Settle in the stance first.
  let t = 0;
  for (; t < 1.5; t += DT) b.update(pose(0, opts), t, DT, U, H);
  // The judge runs in screen px here: the ring out over the plate, about where the bat's sweet spot passes.
  const ring = { x: CX + (opts.facing ?? 1) * 1.05 * U, y: SH_Y + 1.0 * U };
  const T0 = t;
  j.start(T0, m.flight, ring);
  let res = null, active = 0, prev = null;
  for (; !res && t < T0 + m.flight + 2; t += DT) {
    const p = plan(t - T0);
    const P = typeof p === 'function' ? p() : pose(p ?? 0, opts);
    const bl = b.update(P, t, DT, U, H);
    const blade = { ...bl, active: b.active, swing: b.swing };
    if (b.active) active++;
    j.frame(t, blade, DT);
    res = j.result(t);
    prev = bl;
  }
  void prev;
  return { res, batter: b, active };
}

// A swing: load → contact over `secs` (contact at `at`), then finish over 0.3 s.
const swingAt = (at, secs = 0.22) => (t) => {
  const start = at - secs;
  if (t < start) return 0;
  if (t < at) return (t - start) / secs;
  return Math.min(2, 1 + (t - at) / 0.3);
};

for (const mode of ['normal', 'kid']) {
  const m = MODES[mode], sweet = m.flight + m.lag;
  for (const facing of [1, -1]) {
    const tag = `${mode}, plate ${facing > 0 ? 'right' : 'left'}`;
    const r = play(mode, swingAt(sweet), { facing });
    ok(r.batter.sideways, `${tag}: standing side-on reads as sideways`);
    ok(r.batter.facing === facing, `${tag}: knows which way the chest faces (${r.batter.facing})`);
    ok(r.res?.kind === 'hit' && Math.abs(r.res.off) <= m.window, `${tag}: a real swing on time is a home run (${r.res?.kind} ${r.res?.off?.toFixed(3)})`);
    ok(r.res?.dir === -facing, `${tag}: a pulled ball goes toward the batter's back`);
  }
  const early = play(mode, swingAt(sweet - m.contact - 0.35));
  ok(early.res?.kind === 'miss' && early.res.why === 'early', `${mode}: way early is a miss, "early" (${early.res?.kind} ${early.res?.why})`);
  const late = play(mode, swingAt(sweet + m.contact + 0.2));
  ok(late.res?.kind === 'miss' && late.res.why === 'late', `${mode}: way late is a miss, "late" (${late.res?.kind} ${late.res?.why})`);
  const nice = play(mode, swingAt(sweet + (m.window + m.contact) / 2));
  ok(nice.res?.kind === 'hit' && nice.res.off > m.window, `${mode}: a bit late still connects, outside the home run window`);

  const lazy = play(mode, swingAt(sweet, mode === 'kid' ? 0.45 : 0.32));
  ok(lazy.res?.kind === 'hit', `${mode}: an easier, slower swing still connects (${lazy.res?.kind})`);
  ok(play(mode, () => 0).res?.kind === 'take', `${mode}: standing in the stance is a take`);
  // Getting ready: the hands bob up and down by the back shoulder.
  const bob = play(mode, (t) => () => pose(0, { handsDy: Math.sin(t * 14) * 0.25 * U }));
  ok(bob.res?.kind === 'take', `${mode}: bouncing the bat while getting ready is no swing (${bob.res?.kind})`);
  // A slow push of the bat through the zone.
  const slow = play(mode, (t) => Math.min(2, t / 2.2));
  ok(slow.res?.kind === 'take', `${mode}: a slow push through the ring is no swing (${slow.res?.kind})`);
  // Half a swing: the bat starts round but stops well short (a check swing).
  const check = play(mode, (t) => (t < sweet - 0.2 ? 0 : Math.min(0.3, (t - (sweet - 0.2)) / 0.22)));
  ok(check.res?.kind !== 'hit', `${mode}: a check swing doesn't hit (${check.res?.kind})`);
  // Facing the screen (not sideways): the swing isn't read.
  const front = play(mode, swingAt(sweet), { frontOn: true });
  ok(!front.batter.sideways && front.res?.kind === 'take', `${mode}: facing the screen isn't batting sideways (${front.res?.kind})`);
}

// After a swing, going back to the stance and bouncing there is not another swing.
{
  const m = MODES.normal, sweet = m.flight + m.lag, at = sweet - m.contact - 0.5;
  const back = play('normal', (t) => {
    if (t < at + 0.3) return swingAt(at)(t);
    const k = Math.min(1, (t - at - 0.3) / 0.3); // finish → stance
    return () => { const a = pose(2), b = pose(0); return a.map((q, i) => ({ x: lerp(q.x, b[i].x, k), y: lerp(q.y, b[i].y, k), v: q.v })); };
  });
  ok(back.res?.kind === 'miss' && back.res.why === 'early' && back.batter.swings === 1, `normal: back to the stance after an early swing is still one early miss (${back.res?.kind} ${back.res?.why}, ${back.batter.swings} swings)`);
}

// The ring sits out over the plate.
{
  const body = { x: 500, shoulderY: 250, hipY: 420 };
  ok(sideRingSpot('mid', body, 1, 230).x > 700, 'ring: out over the plate to the right');
  ok(sideRingSpot('mid', body, -1, 230).x < 300, 'ring: and to the left');
}

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
