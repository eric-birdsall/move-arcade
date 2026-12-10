// Backyard Derby swing judging: node tools/test-backyard-derby.mjs
// Sweeps a pretend bat through (or past) the ring at different moments and checks the verdicts.
import { MODES, SWINGS, SwingJudge, planPitch, ringSpot, ballAt, sweepHits } from '../games/backyard-derby/sense.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const DT = 1 / 30;
const RING = { x: 500, y: 420 };

// A level swing: hands sweep across from x0 to x1 at height y over `secs`, centred on time `at`.
// The bat points the way it's moving, 150 units long. Returns the judge's result.
function swing(mode, { at, y = RING.y, secs = 0.25, x0 = 760, x1 = 240, flight = mode.flight, still = false } = {}) {
  const j = new SwingJudge(mode);
  j.start(0, flight, RING);
  let prev = null, res = null;
  for (let t = 0; t < flight + 1.5 && !res; t += DT) {
    const k = still ? 0.5 : Math.max(0, Math.min(1, (t - (at - secs / 2)) / secs));
    const hx = x0 + (x1 - x0) * k, dir = Math.sign(x1 - x0);
    const b = { visible: true, hx, hy: y, tx: hx + dir * 150, ty: y - 20 };
    Object.assign(b, prev ? { phx: prev.hx, phy: prev.hy, ptx: prev.tx, pty: prev.ty } : { phx: b.hx, phy: b.hy, ptx: b.tx, pty: b.ty });
    j.frame(t, b, DT);
    prev = b;
    res = j.result(t);
  }
  return res;
}

for (const [name, m] of Object.entries(MODES)) {
  const sweet = m.flight + m.lag;
  ok(swing(m, { at: sweet })?.kind === 'hit', `${name}: a swing right on time through the ring is a home run`);
  ok(swing(m, { at: sweet - m.window * 0.8 })?.kind === 'hit', `${name}: a little early still connects`);
  ok(swing(m, { at: sweet + m.window * 0.8 })?.kind === 'hit', `${name}: a little late still connects`);
  const early = swing(m, { at: sweet - m.window - 0.35 });
  ok(early?.kind === 'miss' && early.why === 'early', `${name}: way early is a miss, "early" (${early?.why})`);
  const late = swing(m, { at: sweet + m.window + 0.3 });
  ok(late?.kind === 'miss' && late.why === 'late', `${name}: way late is a miss, "late" (${late?.why})`);
  ok(swing(m, { at: sweet, still: true })?.kind === 'take', `${name}: holding the bat still in the ring is no swing`);
  ok(swing(m, { at: 0.3, x0: 760, x1: 680, secs: 0.05 })?.kind === 'take', `${name}: a quick little move getting ready is no swing`);
  ok(swing(m, { at: sweet, secs: 3 })?.kind !== 'hit', `${name}: a slow push through the ring isn't a swing`);
  const dir = swing(m, { at: sweet, x0: 240, x1: 760 });
  ok(dir?.kind === 'hit' && dir.dir === 1, `${name}: the other way round works too, and sends it the other way`);
}

// Location: normal mode needs the right height; little kids get lots of help.
const n = MODES.normal, k = MODES.kid;
const high = swing(n, { at: n.flight + n.lag, y: RING.y - 140 });
ok(high?.kind === 'miss' && high.why === 'spot', `normal: on time but well over the ball is a miss, "spot" (${high?.why})`);
ok(swing(k, { at: k.flight + k.lag, y: RING.y - 110 })?.kind === 'hit', 'kids: the ball drifts to a swing a bit too high');
ok(swing(n, { at: n.flight + n.lag, y: RING.y - 55 })?.kind === 'hit', 'normal: a swing near the ring edge connects');

// No swing at all: a taken pitch.
{
  const j = new SwingJudge(k); j.start(0, k.flight, RING);
  let r = null; for (let t = 0; t < 3 && !r; t += DT) { j.frame(t, { visible: false }, DT); r = j.result(t); }
  ok(r?.kind === 'take', 'no bat in view: the pitch is taken, not a swing');
}

// Pitches.
{
  let lo = Infinity, hi = 0, loopy = 0, heights = new Set();
  for (let i = 0; i < 4000; i++) {
    const p = planPitch(n, i % SWINGS);
    if (!p.loopy) { lo = Math.min(lo, p.flight); hi = Math.max(hi, p.flight); }
    loopy += p.loopy; heights.add(p.height);
  }
  ok(lo > 0.65 && hi < 1.2, `normal: pitch times vary within reason (${lo.toFixed(2)}–${hi.toFixed(2)} s)`);
  ok(loopy > 200 && loopy < 800, `normal: an occasional loopy pitch (${loopy} of 4000)`);
  ok(heights.size === 3, 'normal: high, middle and low pitches');
  const first = planPitch(n, 0, () => 0.5), last = planPitch(n, 9, () => 0.5);
  ok(last.flight < first.flight, 'normal: pitches speed up over the round');
  const kids = new Set(Array.from({ length: 500 }, (_, i) => JSON.stringify(planPitch(k, i % SWINGS))));
  ok(kids.size === 1, 'kids: every pitch is the same');
}

// Ring and flight.
{
  const body = { x: 500, shoulderY: 300, hipY: 500 };
  const h = ringSpot('high', body), m = ringSpot('mid', body), l = ringSpot('low', body);
  ok(h.y < m.y && m.y < l.y, 'ring: high above middle above low');
  ok(ringSpot('mid', { x: 20, shoulderY: 300, hipY: 500 }).x >= 160, 'ring: stays on the field');
  const from = { x: 520, y: 330 };
  const a = ballAt(0, from, RING), b = ballAt(1, from, RING), c = ballAt(1.3, from, RING);
  ok(Math.abs(a.x - from.x) < 1 && Math.abs(a.y - from.y) < 1, 'ball starts in the pitcher\'s hand');
  ok(Math.abs(b.x - RING.x) < 1 && Math.abs(b.y - RING.y) < 1 && Math.abs(b.s - 1) < 1e-6, 'ball reaches the ring at full size');
  ok(c.s > 1 && c.y > RING.y, 'a missed ball carries on past you');
  ok(ballAt(0.5, from, RING).s < 0.3, 'halfway it still looks far away');
}

// sweepHits: a fast bat that jumps right over the ring between frames still counts.
{
  const b = { hx: 900, hy: 420, tx: 1050, ty: 420, phx: 100, phy: 420, ptx: 250, pty: 420 };
  ok(sweepHits(b, 500, 420, 20) >= 0, 'a bat sweeping past between frames hits');
  ok(sweepHits({ ...b, hy: 600, ty: 600, phy: 600, pty: 600 }, 500, 420, 20) < 0, 'a sweep well below misses');
}

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall ok');
