// Tower Builder: at Far a squat grabs a block; at Close / Middle a hand on the cart grabs it, and a
// hand up high drops it on the tower. Resting hands never grab. Run: node tools/test-tower-builder.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';

const source = fs.readFileSync('games/tower-builder/tower-builder.js', 'utf8')
  .replace("import { say } from '../../engine/voice.js';", 'const say=()=>{};')
  .replace("import { settings } from '../../engine/settings.js';", 'const settings=globalThis.testSettings;')
  .replace("import { LM } from '../../engine/skeleton.js';", 'const LM={nose:0,leftWrist:15,rightWrist:16};');
globalThis.testSettings = { distance: 'mid', kidMode: false, feed: 'silhouette' };
const resolvedSource = source.replace(/from '(\.\.\/\.\.\/engine\/[^']+)'/g, (_, relative) => `from '${new URL(relative.replace('../../engine/', '../engine/'), import.meta.url).href}'`);
const { towerBuilder: g } = await import('data:text/javascript;base64,' + Buffer.from(resolvedSource).toString('base64'));

let prompt = null, finished = null;
g.engine = { state: 'running', ui: { prompt: (t) => { prompt = t; } }, finish: (r) => { finished = r; } };
g.keys = { squat: false, reach: false };

// A waist-up player (Middle): shoulders 160 px apart, hands resting at the hips.
const lm = Array.from({ length: 33 }, () => ({ x: 640, y: 500, v: 1 }));
const rest = () => {
  for (const [i, x, y] of [[0, 640, 200], [11, 560, 300], [12, 720, 300], [15, 540, 640], [16, 740, 640]]) Object.assign(lm[i], { x, y, v: 1 });
};
const signals = { squatting: false };
const input = { W: 1280, H: 720, t: 0, view: { vw: 1280, vh: 720 }, signals,
  player: { present: true, lm, metrics: { scale: 160, shoulderMid: { x: 640, y: 300 } } } };
const run = (s, dt = 0.1) => { for (let k = 0; k < s / dt; k++) g.update(dt, input); };

rest();
g.reset();
assert.equal(g.close, true, 'Middle plays close up');
run(3.5);
assert.equal(g.phase, 'ready');
assert.equal(prompt, 'Reach down and grab block one!');
run(2);
assert.equal(g.phase, 'ready', 'resting hands do not grab');
signals.squatting = true; run(0.3); signals.squatting = false;
assert.equal(g.phase, 'ready', 'up close a squat is not the grab');

// Reach the left hand down to the cart (screen left, low).
Object.assign(lm[15], { x: 215, y: 545 });
run(0.1);
assert.equal(g.phase, 'carry', 'a hand on the cart grabs the block');
assert.equal(prompt, 'Now lift it up high!');
// Lift it above the head: it flies to the tower.
Object.assign(lm[15], { x: 520, y: 120 });
run(0.1);
assert.equal(g.phase, 'fly');
run(0.8);
assert.equal(g.tower.length, 1, 'the block lands on the tower');

// Close (laptop): a hand at the top edge of the frame counts as up high, even level with the nose.
globalThis.testSettings.distance = 'near';
run(0.1);
assert.equal(g.close, true);
assert.equal(g.tower.length, 1, 'Middle to Close is the same mode, so the tower stays');
rest(); run(1);
Object.assign(lm[15], { x: 215, y: 545 }); run(0.1);
assert.equal(g.phase, 'carry');
lm[0].y = 60; Object.assign(lm[15], { x: 520, y: 70 }); run(0.1);
assert.equal(g.phase, 'fly', 'near the top of the frame counts as up high');

// Far: the same hand on the cart doesn't grab; a squat does.
globalThis.testSettings.distance = 'far';
rest(); run(0.1);
assert.equal(g.close, false);
assert.equal(g.tower.length, 0, 'switching to Far starts again');
run(3.5);
assert.equal(prompt, 'Squat down and pick up block one!');
Object.assign(lm[15], { x: 215, y: 545 }); run(0.3);
assert.equal(g.phase, 'ready', 'at Far a hand on the cart is not the grab');
signals.squatting = true; run(0.1);
assert.equal(g.phase, 'carry');
signals.squatting = false;

// The goodbye line matches the mode.
g.close = true; g._finish(); assert.match(finished.line, /Great reaching!/);
g.close = false; g._finish(); assert.match(finished.line, /Great squats!/);

// Tall screens: the camera frame is a band across the middle, and the cart stays reachable.
globalThis.testSettings.distance = 'mid';
const tall = { ...input, W: 720, H: 1280 };
rest(); g.reset(); g.update(0.1, tall);
for (let k = 0; k < 35; k++) g.update(0.1, tall);
assert.equal(g.phase, 'ready');
Object.assign(lm[15], { x: 160, y: 600 }); g.update(0.1, tall);
assert.equal(g.phase, 'carry', 'bottom-left of the frame reaches the cart on a tall screen');

console.log('tower-builder ok');
