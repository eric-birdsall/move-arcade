// Big Step Adventure: checks the ottoman sensing in games/big-step/sense.js with made-up bodies.
// Run: node tools/test-big-step.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
const src = fs.readFileSync('games/big-step/sense.js', 'utf8');
const { readBody, StepSense } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

const VW = 1280, VH = 720, S = 100; // shoulder width in frame px
// A standing body; lift raises everything (ottoman), hipExtra raises only the hips (jump push).
function body({ x = 640, lift = 0, hipExtra = 0, oneFoot = 0, noFeet = false, noHead = false } = {}) {
  const lm = Array.from({ length: 33 }, () => ({ x, y: 300, v: 0.99 }));
  const sy = 250 - lift;
  lm[0] = { x, y: noHead ? -20 : sy - 55, v: 0.99 };
  lm[11] = { x: x - S / 2, y: sy, v: 0.99 }; lm[12] = { x: x + S / 2, y: sy, v: 0.99 };
  lm[23] = { x: x - 35, y: sy + 125 - hipExtra, v: 0.99 }; lm[24] = { x: x + 35, y: sy + 125 - hipExtra, v: 0.99 };
  lm[27] = { x: x - 30, y: sy + 305 - oneFoot, v: noFeet ? 0.1 : 0.99 };
  lm[28] = { x: x + 30, y: sy + 305, v: noFeet ? 0.1 : 0.99 };
  return readBody(lm, VW, VH);
}
function run(sense, frames, dt = 1 / 30) {
  const evs = [];
  for (const f of frames) { sense.t = (sense.t || 0) + dt; sense.update(dt, f, sense.t); evs.push(...sense.events); }
  return evs;
}
const rep = (b, n) => Array(n).fill(b);
const fresh = (top = 1.2) => { const s = new StepSense(); const b = body(); s.setFloor({ footY: b.footY, hipY: b.hipY, scale: b.scale, x: b.x }); s.top = top; return s; };
const H = 1.2 * S; // ottoman height in px

assert.equal(body().feet, 2);
assert.equal(body({ noHead: true }).head, false);

// Climb up and stay: one 'up'. A plain jump on the floor (0.3 s high): nothing.
let s = fresh();
assert.deepEqual(run(s, rep(body({ lift: 45 }), 9).concat(rep(body(), 10))).map((e) => e.type), [], 'quick hop is not on top');
assert.deepEqual(run(s, rep(body({ lift: H }), 20)).map((e) => e.type), ['up'], 'standing on top');
assert.equal(s.on, true);

// One foot lifted (knee up) is not standing on top.
s = fresh();
assert.deepEqual(run(s, rep(body({ oneFoot: H }), 30)), [], 'one foot up is not on top');

// Step down: 'down', not jumped.
s = fresh();
run(s, rep(body({ lift: H }), 40));
let ev = run(s, [body({ lift: H * 0.7 }), body({ lift: H * 0.4 }), ...rep(body(), 10)]);
assert.equal(ev.length, 1); assert.equal(ev[0].type, 'down'); assert.equal(ev[0].jumped, false, 'stepped down');

// Jump off: hips rise above the on-top level first.
s = fresh();
run(s, rep(body({ lift: H }), 40));
ev = run(s, [body({ lift: H, hipExtra: 10 }), body({ lift: H + 40 }), body({ lift: H + 50 }), body({ lift: H + 20 }), body({ lift: 40 }), ...rep(body(), 10)]);
assert.equal(ev.at(-1).type, 'down'); assert.equal(ev.at(-1).jumped, true, 'jumped off');

// Crossing: up from the left of the ottoman, down on its right.
s = fresh();
run(s, rep(body({ x: 540 }), 10));
run(s, rep(body({ x: 640, lift: H }), 40));
ev = run(s, rep(body({ x: 740 }), 10));
assert.equal(ev[0].crossed, true, 'crossed to the far side');
s = fresh();
run(s, rep(body({ x: 540 }), 10));
run(s, rep(body({ x: 640, lift: H }), 40));
ev = run(s, rep(body({ x: 545 }), 10));
assert.equal(ev[0].crossed, false, 'came back down the same side');

// Feet out of view: hips still tell us.
s = fresh();
assert.deepEqual(run(s, rep(body({ lift: H, noFeet: true }), 20)).map((e) => e.type), ['up'], 'hip fallback');

// Body lost while on top: stays on top.
s = fresh();
run(s, rep(body({ lift: H }), 20));
run(s, rep(null, 20));
assert.equal(s.on, true, 'tracking loss keeps state');

console.log('Big Step sensing tests passed');
