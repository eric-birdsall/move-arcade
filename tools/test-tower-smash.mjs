// Tower Smash checks: hit geometry (smash.js) and a whole round driven through the game object.
// Run: node tools/test-tower-smash.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';

const smashUrl = 'data:text/javascript;base64,' + Buffer.from(fs.readFileSync('games/tower-smash/smash.js')).toString('base64');
const { LIMBS, limbPoints, sweepHits, segmentEnters, towerLayout } = await import(smashUrl);

// ---------- geometry ----------
const hand = LIMBS.find((l) => l.id === 'rh'), foot = LIMBS.find((l) => l.id === 'rf');
const u = 100, block = { x: 600, y: 300, w: 60, h: 40 };
assert.equal(segmentEnters({ x: 0, y: 300 }, { x: 1000, y: 300 }, { x: 570, y: 280, w: 60, h: 40 }), 0.57);
assert.equal(segmentEnters({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 570, y: 280, w: 60, h: 40 }), null);
// A fast punch through the block hits; the same path slowly does not.
assert.equal(sweepHits({ x: 450, y: 300 }, { x: 560, y: 300 }, 1 / 30, u, hand, 1.5, [block]).length, 1, 'fast punch hits');
assert.equal(sweepHits({ x: 557, y: 300 }, { x: 560, y: 300 }, 1 / 30, u, hand, 1.5, [block]).length, 0, 'slow push does not');
// The hit radius pads the block: a punch passing just under it still counts, one far below doesn't.
assert.equal(sweepHits({ x: 450, y: 330 }, { x: 750, y: 330 }, 1 / 30, u, hand, 1.5, [block]).length, 1);
assert.equal(sweepHits({ x: 450, y: 400 }, { x: 750, y: 400 }, 1 / 30, u, hand, 1.5, [block]).length, 0);
// A tracking jump (more than 3 shoulder widths in one sample) isn't a strike.
assert.equal(sweepHits({ x: 100, y: 300 }, { x: 900, y: 300 }, 1 / 30, u, hand, 1.5, [block]).length, 0, 'glitch');
// Several blocks on the path come back nearest first.
const stack = [{ x: 600, y: 300, w: 60, h: 40 }, { x: 600, y: 200, w: 60, h: 40 }];
const down = sweepHits({ x: 600, y: 120 }, { x: 600, y: 330 }, 1 / 30, u, foot, 1.5, stack);
assert.deepEqual(down.map((h) => h.index), [1, 0], 'nearest first');
assert.ok(down[0].vy > 0);
// Little kids: a gentle tap counts.
assert.equal(sweepHits({ x: 557, y: 300 }, { x: 560, y: 300 }, 1 / 30, u, hand, 0.6, [block]).length, 1, 'kids tap');

// Limb points: the fist is past the wrist; Close leaves out knees and feet.
const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0 }));
Object.assign(lm[14], { x: 600, y: 300, v: 1 }); Object.assign(lm[16], { x: 700, y: 300, v: 1 });
Object.assign(lm[28], { x: 600, y: 600, v: 1 }); Object.assign(lm[32], { x: 640, y: 610, v: 1 }); Object.assign(lm[26], { x: 600, y: 500, v: 1 });
const seen = (i) => lm[i].v >= 0.5;
const far = limbPoints(lm, seen, false), near = limbPoints(lm, seen, true);
assert.deepEqual(far.rh, { x: 725, y: 300 });
assert.deepEqual(far.rf, { x: 620, y: 605 });
assert.ok(far.rk && !far.lh, 'hidden limbs are left out');
assert.ok(near.rh && !near.rf && !near.rk, 'Close is hands only');

// Towers: beside the body (not over it), on the floor, inside the screen, below the HUD.
for (const close of [false, true]) {
  const r = close ? { x: 500, u: 270, floor: 650, top: -200 } : { x: 500, u: 110, floor: 600, top: 120 };
  for (const side of [-1, 1]) {
    const t = towerLayout({ ...r, side, close });
    assert.ok(side * (t.x - r.x) - t.w / 2 >= 0.8 * r.u, 'clear of the body');
    assert.ok(t.x - t.w / 2 >= 0 && t.x + t.w / 2 <= 1000, 'on screen');
    assert.ok(t.base - t.count * t.h >= 90, 'below the HUD');
    assert.ok(t.count >= 4);
  }
}

// ---------- a round through the game ----------
globalThis.testSettings = { distance: 'far', feed: 'skeleton' };
const said = [];
const source = fs.readFileSync('games/tower-smash/tower-smash.js', 'utf8')
  .replace("import { settings } from '../../engine/settings.js';", 'const settings=globalThis.testSettings;')
  .replace("import { say } from '../../engine/voice.js';", 'const say=(s)=>globalThis.testSaid.push(s);')
  .replace("import { saveResult, topScores } from '../../engine/storage.js';", 'const saveResult=()=>0,topScores=()=>[];')
  .replace("'./smash.js'", JSON.stringify(smashUrl));
globalThis.testSaid = said;
const { towerSmash: g } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

// A standing body in a 1280 × 720 frame, with the body box mapping it 1:1 onto 1000 × 650.
const body = Array.from({ length: 33 }, () => ({ x: 500, y: 300, v: 1 }));
function stand() {
  for (const [i, x, y] of [[0, 500, 150], [11, 450, 220], [12, 550, 220], [13, 430, 300], [14, 570, 300], [15, 430, 370], [16, 570, 370],
    [23, 465, 380], [24, 535, 380], [25, 465, 480], [26, 535, 480], [27, 465, 580], [28, 535, 580], [31, 460, 595], [32, 540, 595]]) Object.assign(body[i], { x, y, v: 1 });
}
stand();
const box = { x: 0, y: 0, w: 1000, h: 650 };
let finished = null;
const input = {
  W: 1000, H: 650, kidMode: false,
  player: { present: true, lm: body, metrics: { shouldersOk: true, scale: 100, shoulderMid: { x: 500, y: 220 } } },
  view: { box, bodyBox: () => box },
};
g.engine = { input, ui: { prompt() {} }, finish: (o) => { finished = o; }, sim: false };
g.start(g.engine);
assert.equal(g.close, false);
assert.equal(g.phase, 'ready');
for (let i = 0; i < 60; i++) g.update(0.1, input); // countdown + towers drop in
assert.equal(g.phase, 'play');
const [L, R] = g.towers;
assert.ok(L && R, 'two towers');
assert.ok(L.x < 450 && R.x > 550, 'one each side');
assert.ok(R.blocks.every((b) => Math.abs(b.y + b.h / 2 - R.base) < R.blocks.length * b.h + 1), 'stacked on the floor');
const before = R.blocks.length, top = R.blocks.at(-1).y;

// Holding a hand still inside the tower does nothing.
body[16].x = R.x; body[16].y = R.blocks[3].y; body[14].x = R.x - 60; body[14].y = R.blocks[3].y;
for (let i = 0; i < 5; i++) g.update(0.033, input);
const resting = R.blocks.length;
for (let i = 0; i < 5; i++) { body[16].x += 0.01; g.update(0.033, input); }
assert.equal(R.blocks.length, resting, 'a still hand smashes nothing');
stand(); g.update(0.033, input);
assert.ok(resting >= before - 1);

// A fast punch out to the right knocks a block off, and the blocks above drop down.
g.prev = {}; stand(); g.update(0.033, input);
const n0 = R.blocks.length, score0 = g.score;
const punchY = R.blocks[2].y;
body[14].x = 540; body[14].y = punchY; body[16].x = 560; body[16].y = punchY; g.update(0.2, input); g.update(0.033, input);
body[14].x = 650; body[16].x = R.x + 40; g.update(0.033, input);
assert.equal(R.blocks.length, n0 - 1, 'punch smashes one block');
assert.ok(g.score > score0);
assert.equal(g.debris.length >= 1, true);
for (let i = 0; i < 30; i++) { stand(); g.update(0.033, input); }
assert.ok(R.blocks.at(-1).y > top, 'the tower dropped down');

// A kick scores the kick bonus.
g.prev = {}; stand(); g.update(0.033, input);
const k0 = g.kicks;
const lowY = R.blocks[0].y;
body[28].x = 560; body[28].y = lowY; body[32].x = 570; body[32].y = lowY; g.update(0.033, input);
body[28].x = R.x + 30; body[32].x = R.x + 40; g.update(0.033, input);
assert.equal(g.kicks, k0 + 1, 'kick counted');

// Clearing a tower: bonus, then a new one builds.
const towers0 = g.towersDown;
while (g.towers[1]?.blocks.length) g._smash(g.towers[1], g.towers[1].blocks[0], LIMBS[1], { x: 0, y: 0, vx: 1, vy: 0 });
assert.equal(g.towersDown, towers0 + 1);
assert.equal(g.towers[1], null);
for (let i = 0; i < 20; i++) g.update(0.1, input);
assert.ok(g.towers[1], 'a new tower builds');

// The clock waits while you're out of view.
input.player.present = false;
const left = g.left;
for (let i = 0; i < 20; i++) g.update(0.1, input);
assert.equal(g.left, left, 'clock waits');
input.player.present = true;

// Run out the clock: the shared ending card.
for (let i = 0; i < 700 && g.phase !== 'results'; i++) g.update(0.1, input);
assert.equal(g.phase, 'results');
assert.ok(finished && finished.stars >= 1 && /blocks/.test(finished.say));
assert.equal(g.drawsHands, false);

// Close: hands only, towers rise from the bottom edge.
testSettings.distance = 'near';
g.update(0.1, input);
assert.equal(g.close, true);
for (let i = 0; i < 30; i++) g.update(0.1, input);
assert.equal(g.towers[0].base, 650);
assert.ok(!('rf' in limbPoints(g.body.lm, g.body.seen, g.close)));

// Little kids: bigger blocks, gentler swing.
input.kidMode = true; g.reset();
assert.equal(g.cfg.speed < 1, true);

// Render every phase without throwing.
const noop = () => {};
const grad = { addColorStop: noop };
const c = new Proxy({}, { get: (_, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => grad : noop), set: () => true });
for (const phase of ['ready', 'play', 'results']) { g.phase = phase; g.render(c, input); }
input.player.present = false; g.update(0.1, input); g.phase = 'play'; g.render(c, input);

assert.ok(said.some((s) => /Smash the towers/.test(s)));
console.log('tower smash ok');
