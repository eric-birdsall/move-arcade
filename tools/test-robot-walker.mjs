// Robot Walker march detection checks: node tools/test-robot-walker.mjs
import { CrossCrawl } from '../games/robot-walker/sense.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

// Limb heights: arms 'up' = 1.5, down = -1.3; knee up = 0.4 (high = 0.7), thigh follows.
function limbs({ armL = 0, armR = 0, kneeL = 0, kneeR = 0, legs = true } = {}) {
  const a = (v) => (v ? 1.5 : -1.3);
  const k = (v, o) => (v ? (v > 1 ? 0.7 : 0.4) : 0) - (o ? (o > 1 ? 0.7 : 0.4) : 0);
  const th = (v) => (v ? (v > 1 ? 0.2 : 0.55) : 0.9);
  return { legs, armH: [a(armL), a(armR)], kneeH: [k(kneeL, kneeR), k(kneeR, kneeL)], thigh: [th(kneeL), th(kneeR)] };
}

// Run a sequence of [limbs, seconds] at 30 fps; returns all events.
function run(tr, seq, opts = {}, t0 = { t: 0 }) {
  const out = [];
  for (const [L, secs] of seq) {
    for (let f = 0; f < Math.round(secs * 30); f++) { t0.t += 1 / 30; out.push(...tr.update(L, t0.t, 1 / 30, opts)); }
  }
  return out;
}
const types = (ev) => ev.map((e) => e.type + (e.pair ?? '')).join(',');
const DOWN = limbs();
const ORANGE = limbs({ armR: 1, kneeL: 1 }), BLUE = limbs({ armL: 1, kneeR: 1 });

{
  const ev = run(new CrossCrawl(), [[ORANGE, 0.5], [DOWN, 0.4], [BLUE, 0.5], [DOWN, 0.4], [ORANGE, 0.5], [DOWN, 0.4]]);
  ok(types(ev) === 'step0,step1,step0', `alternating pairs make three steps (${types(ev)})`);
}
{
  const ev = run(new CrossCrawl(), [[ORANGE, 0.5], [DOWN, 0.4], [ORANGE, 0.5], [DOWN, 0.4]]);
  ok(types(ev) === 'step0,again0', `the same side twice is 'again' (${types(ev)})`);
}
{
  const ev = run(new CrossCrawl(), [[ORANGE, 2], [DOWN, 0.1]]);
  ok(types(ev) === 'step0', `holding a pair up is one step (${types(ev)})`);
}
{
  const ev = run(new CrossCrawl(), [[limbs({ armR: 1, kneeR: 1 }), 0.6], [DOWN, 0.4]]);
  ok(types(ev) === 'wobble', `right arm + right knee wobbles (${types(ev)})`);
}
{
  const ev = run(new CrossCrawl(), [[limbs({ armR: 1 }), 1.0], [ORANGE, 0.5], [DOWN, 0.4]]);
  ok(types(ev) === 'apart0', `arm first, knee a second later (normal) is 'apart' (${types(ev)})`);
  const kid = run(new CrossCrawl(), [[limbs({ armR: 1 }), 1.0], [ORANGE, 0.5], [DOWN, 0.4]], { kid: true });
  ok(types(kid) === 'step0', `...but a step in little-kids mode (${types(kid)})`);
}
{
  const ev = run(new CrossCrawl(), [[limbs({ armR: 1 }), 2.0]]);
  ok(ev.some((e) => e.type === 'half' && e.missing === 'knee'), `arm alone for a while asks for the knee (${types(ev)})`);
}
{
  const tr = new CrossCrawl();
  const ev = run(tr, [[ORANGE, 1.2]], { need: 'knee' });
  ok(types(ev) === 'low0', `a small knee at a box asks for higher (${types(ev)})`);
  const ev2 = run(tr, [[limbs({ armR: 1, kneeL: 2 }), 0.3]], { need: 'knee' });
  ok(types(ev2) === 'step0', `lifting it higher steps over (${types(ev2)})`);
}
{
  const ev = run(new CrossCrawl(), [[limbs({ armR: 1 }), 0.4], [DOWN, 0.4], [limbs({ armL: 1 }), 0.4], [limbs({ armL: 1, armR: 1 }), 0.4], [DOWN, 0.4]], { armsOnly: true });
  ok(types(ev) === 'step0,step1', `arms-only: one arm at a time walks, both up does not (${types(ev)})`);
}
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
