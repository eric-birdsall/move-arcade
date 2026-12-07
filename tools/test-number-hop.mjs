// Number Hop touch mode (Close / Middle): touch the right lily pad with a hand. A wrong pad says its
// number, a hand left resting on a pad never answers, and hints say "up high" / "down low" instead
// of "behind you". Run: node tools/test-number-hop.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';

const source = fs.readFileSync('games/number-hop/number-hop.js', 'utf8')
  .replace("import { say } from '../../engine/voice.js';", 'const say=()=>{};')
  .replace("import { settings } from '../../engine/settings.js';", 'const settings=globalThis.testSettings;');
globalThis.testSettings = { distance: 'mid', kidMode: true };
const resolvedSource = source.replace(/from '(\.\.\/\.\.\/engine\/[^']+)'/g, (_, relative) => `from '${new URL(relative.replace('../../engine/', '../engine/'), import.meta.url).href}'`);
const { numberHop: g } = await import('data:text/javascript;base64,' + Buffer.from(resolvedSource).toString('base64'));

let prompt = null, finished = null;
g.engine = { state: 'running', ui: { prompt: (t) => { prompt = t; } }, finish: (r) => { finished = r; } };
const W = 1280, H = 720;
const hands = { left: { visible: false, x: 0, y: 0 }, right: { visible: false, x: 0, y: 0 } };
const input = { W, H, t: 0, hands, signals: {}, player: { present: true, metrics: { shouldersOk: true, scale: 160, shoulderMid: { x: 640, y: 300 } } } };
const run = (s, dt = 0.05) => { for (let k = 0; k < s / dt; k++) { input.t += dt; g.update(dt, input); } };
const L = g._layout(W, H);
const touch = (slot, side = 'right') => Object.assign(hands[side], { visible: true, ...L.pad[slot] });
const lift = (side = 'right') => Object.assign(hands[side], { visible: true, x: 40, y: 40 });

g.start(g.engine);
assert.equal(g.touch, true, 'Middle plays by touch');
assert.equal(g.drawsHands, false, 'the engine draws the hand glows in touch mode');
assert.equal(prompt, 'Touch the lily pads with your hands!');
run(2.7);
assert.equal(g.phase, 'ask', 'no need to stand still on a middle pad');
assert.match(prompt, /^Touch number \w+!$/);

// A wrong pad says its number and leads back to the question.
const target = g._target();
const wrong = ['front', 'back', 'left', 'right'].find((s) => s !== target);
touch(wrong); run(0.25);
assert.equal(prompt, `That's ${['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][g.pads[wrong]]}. ${g.q.steps[0].line}`);
assert.equal(g.phase, 'ask');
// Keeping the hand there doesn't repeat it.
const wrongs = g.wrongs; run(0.5); assert.equal(g.wrongs, wrongs, 'one touch counts once');

// Two wrong touches give the hint, in touch words.
lift(); run(0.1); touch(wrong); run(0.25);
assert.equal(g.hinted, true);
assert.match(prompt, /(up high|down low|on your left|on your right)!$/);
assert.doesNotMatch(prompt, /behind you|in front of you/);

// The right pad: praise, and the frog hops there.
lift(); run(0.1); touch(target); run(0.25);
assert.equal(g.phase, 'good');
assert.equal(g.solved, 1);
assert.equal(g.frogAt.slot, target);

// The next question comes without hopping back to the middle, and a hand still resting on a pad
// doesn't answer it.
run(1.7);
assert.equal(g.phase, 'ask');
const held = ['front', 'back', 'left', 'right'].find((s) => hands.right.x === L.pad[s].x && hands.right.y === L.pad[s].y);
assert.equal(g.spent[held], true, 'a resting hand is already spent');
run(0.5);
assert.equal(g.solved, 1);

// Play to the end with taps on the right pads.
let n = 0;
while (g.phase !== 'done' && n++ < 400) {
  if (g.phase === 'ask') { lift(); run(0.1); touch(g._target()); run(0.25); } else run(0.1);
}
assert.equal(g.phase, 'done');
assert.equal(g.solved, 8);
assert.match(finished.say, /super frog/);

// Counting on and adding say "touch".
globalThis.testSettings.kidMode = false;
g.reset(); g.solved = 6; g._ask();
assert.match(g.q.steps[0].line, /^Touch \w+ plus \w+!$/);
g.solved = 4; let sawNow = false;
for (let i = 0; i < 20; i++) { g._ask(); if (g.q.steps[1]) { assert.match(g.q.steps[1].line, /^Now touch one (more|less) than \w+!$/); sawNow = true; } }
assert.ok(sawNow);

// Far: back to hopping (the engine's hand glows stay off; the frog follows the body).
globalThis.testSettings.distance = 'far';
run(0.1);
assert.equal(g.touch, false);
assert.equal(prompt, 'Stand still on the middle lily pad!');
assert.equal(g.drawsHands, true);
g._phase('ask'); g.q = g._makeQ(); g.pads = g.q.pads;
assert.match(g.q.steps[0].line, /^Hop to/);

// Renders in both modes.
const noop = () => {};
const c = new Proxy({}, { get: (_, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop: noop }) : noop), set: () => true });
g.render(c, input);
globalThis.testSettings.distance = 'near'; run(0.1); g.render(c, input);

console.log('number-hop ok');
