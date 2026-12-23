// Tiny Knight checks: node tools/test-tiny-knight.mjs
// Route: thousands of climbs (7 rooms, and 4 for little kids) × every order of 3 rings award a
// pennant a room, break three rings and fire the sunbeam once; replays open in a different room;
// adventures keep the variety rules. Turn: the child sets the
// pace, playback lands exactly once per star, extra moves during playback earn nothing.
// Sense: held punches and crouches don't repeat, either lean side can start, flight time keeps,
// claps need the hands apart again, freeze needs real stillness, star jumps and toe touches
// need arms down / standing tall again.
import { Route, shuffle, varietyOk, noRepeats, paced, energetic, newRooms } from '../games/tiny-knight/route.js';
import { Turn } from '../games/tiny-knight/turn.js';
import { stickers, addSticker } from '../games/tiny-knight/stickers.js';
import { Moves, wingsOut } from '../games/tiny-knight/sense.js';
import { SHOW_MOVES, SHOW_S, SCENES, CASTLE, CLIMB, KID_CLIMB, SHIELDS, RINGS, FINAL } from '../games/tiny-knight/scenes.js';

let fails = 0, passes = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else { passes++; if (!process.env.QUIET) console.log('ok  ', msg); } };


// ---------- route ----------
// Every ordered pick of k items from a list.
function picks(a, k) {
  if (k === 0) return [[]];
  return a.flatMap((x, i) => picks([...a.slice(0, i), ...a.slice(i + 1)], k - 1).map((p) => [x, ...p]));
}
{
  // Forced routes: every ring order (3 of the shield scenes) with thousands of climbs, big-kid
  // and little-kid, awards one pennant a room, three rings and one sunbeam, in route order.
  // (Every climb order is too many to try: with 13 rooms, 7 of them make 8.6 million.)
  const ringOrders = picks(SHIELDS, RINGS);
  const r = new Route();
  let bad = 0, runs = 0;
  const climbs = [];
  for (let n = 0; n < 2000; n++) {
    climbs.push(shuffle(CASTLE).slice(0, CLIMB));
    climbs.push(shuffle(CASTLE).slice(0, KID_CLIMB));
  }
  for (const castle of climbs) for (const shields of ringOrders) {
    r.newAdventure({ castle, shields });
    const expect = [...castle, ...shields, FINAL];
    let good = true, n = 0;
    while (!r.done && n < 30) {
      const id = r.current;
      if (id !== expect[n++]) good = false;
      if (r.onRoof !== (n > castle.length)) good = false;
      // A stale report for some other stop, and a repeat, are both ignored.
      if (r.complete('nope') !== null) good = false;
      const before = r.pennants + r.ringsBroken + r.sunbeams;
      r.complete(id);
      if (r.complete(id) !== null && !r.done) good = false;
      if (r.pennants + r.ringsBroken + r.sunbeams !== before + 1) good = false;
    }
    if (!(good && n === expect.length && r.done && r.pennants === castle.length && r.ringsBroken === 3 && r.sunbeams === 1)) bad++;
    runs++;
  }
  ok(bad === 0, `${runs.toLocaleString('en')} forced adventures (all ${ringOrders.length} ring orders): a pennant a room, three rings, one sunbeam, the roof right after the climb (${bad} bad)`);
}
{
  ok(varietyOk(['moat', 'wall', 'crystal', 'clock']), 'the same move twice, apart, is fine');
  ok(!varietyOk(['moat', 'crystal']), 'the same move twice in a row is not');
  ok(!varietyOk(['moat', 'wall', 'crystal', 'clock', 'moat']), 'a move three times is not');
  ok(!noRepeats(['wall', 'stars']) && noRepeats(['wall', 'crystal', 'stars']), 'no move twice in a row across the whole adventure');
  const r = new Route();
  let same = 0, badRoute = 0;
  const opened = new Set(), played = new Set(), last = new Set(), rings = new Set();
  for (let i = 0; i < 6000; i++) {
    const prev = r.castle[0], kid = i % 3 === 2, climb = kid ? KID_CLIMB : CLIMB;
    r.newAdventure(null, { kid });
    if (r.castle[0] === prev) same++;
    opened.add(r.castle[0]); last.add(r.castle.at(-1)); r.castle.forEach((id) => played.add(id)); r.shields.forEach((id) => rings.add(id));
    if (r.castle.length !== climb || new Set(r.castle).size !== climb || !r.castle.every((id) => SCENES[id]?.kind === 'castle') || !varietyOk(r.castle)) badRoute++;
    if (r.shields.length !== RINGS || new Set(r.shields).size !== RINGS || !r.shields.every((id) => SCENES[id]?.kind === 'shield')) badRoute++;
    if (!noRepeats(r.stops) || r.stops.at(-1) !== FINAL || r.pennants || r.ringsBroken || r.sunbeams || r.pos) badRoute++;
  }
  ok(same === 0, `a replay always opens in a different room, big-kid or little-kid (${same})`);
  ok(badRoute === 0, `every new adventure: the right number of different rooms and rings, variety kept, fresh progress (${badRoute})`);
  const n = CASTLE.length;
  ok(opened.size === n && last.size === n && played.size === n, `any of the ${n} rooms can open, close or appear (${opened.size}, ${last.size}, ${played.size})`);
  ok(rings.size === SHIELDS.length, `all ${SHIELDS.length} shield scenes turn up on the roof (${rings.size})`);
  ok(shuffle([1, 2, 3]).length === 3, 'shuffle keeps every item');
}
{
  // Pacing: never two energetic stops in a row, from the first room to the sunbeam.
  ok(paced(['moat', 'wall', 'tunnel']) && !paced(['moat', 'tunnel']), 'two energetic rooms in a row are not paced, apart they are');
  const r = new Route();
  let bad = 0;
  for (let i = 0; i < 4000; i++) {
    const kid = i % 2 === 1, seen = i % 4 < 2 ? null : shuffle(CASTLE).slice(0, i % (CASTLE.length + 1));
    r.newAdventure(null, { kid, seen });
    if (!paced(r.stops) || !varietyOk(r.castle) || !noRepeats(r.stops) || r.castle.filter(energetic).length < (kid ? 1 : 2)) bad++;
  }
  ok(!bad, `every adventure mixes energetic and calm stops (${bad} bad)`);
}
{
  // Sticker book: new rooms are favoured, so it fills in a sensible number of adventures.
  for (const kid of [true, false]) {
    const climb = kid ? KID_CLIMB : CLIMB, r = new Route();
    let worst = 0, sum = 0, short = 0;
    for (let n = 0; n < 300; n++) {
      let seen = [], runs = 0;
      while (seen.length < CASTLE.length && runs < 100) {
        r.newAdventure(null, { kid, seen });
        const got = r.castle.filter((id) => !seen.includes(id));
        if (!runs && got.length !== climb) short++;
        seen = [...seen, ...got]; runs++;
      }
      worst = Math.max(worst, runs); sum += runs;
    }
    ok(!short && worst <= (kid ? 12 : 8), `${kid ? 'little' : 'big'} kids fill the book in about ${(sum / 300).toFixed(1)} adventures, ${worst} at most`);
  }
  const r = new Route(), seen = CASTLE.slice(0, 10);
  let few = 0;
  for (let i = 0; i < 500; i++) { r.newAdventure(null, { seen }); if (r.castle.filter((id) => !seen.includes(id)).length < newRooms(CLIMB)) few++; }
  ok(!few, `with 12 rooms to find, every climb has at least ${newRooms(CLIMB)} new ones (${few})`);

  ok(stickers().length === 0 && addSticker('moat') && !addSticker('moat') && stickers().join() === 'moat', 'a room gives its sticker once');
  ok(!addSticker('crystal') && !addSticker('nope') && stickers().length === 1, 'only castle rooms have stickers');
  const store = {};
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  addSticker('wall');
  ok(Object.values(store).some((v) => v.includes('wall')), 'stickers are saved on this device');
  store['moveArcade.tinyKnight.stickers'] = '["gone","ice"]';
  ok(stickers().join() === 'ice', 'a saved room that no longer exists is left out');
  store['moveArcade.tinyKnight.stickers'] = '{broken';
  ok(Array.isArray(stickers()), 'a damaged save does not break the game');
  delete globalThis.localStorage;
}
{
  // Shield rings: the active ring works from the outside in.
  const castle = CASTLE.slice(0, CLIMB);
  const r = new Route().newAdventure({ castle, shields: SHIELDS.slice(0, RINGS) });
  castle.forEach((id) => r.complete(id));
  const rings = [];
  while (SCENES[r.current]?.kind === 'shield') { rings.push(r.activeRing); r.complete(r.current); }
  ok(rings.join() === '0,1,2' && r.current === FINAL && r.activeRing === -1, `rings break outside in, then the sunbeam (${rings})`);
}

// ---------- turn ----------
const FPS = 1 / 30;
function run(turn, secs, act = () => null) {
  const ev = [];
  for (let f = 0; f < Math.round(secs * 30); f++) ev.push(...turn.update(FPS, act(f)));
  return ev;
}
const types = (ev, only) => ev.filter((e) => !only || only.includes(e.type)).map((e) => e.type);
const once = (fn) => { let done = false; return (f) => (done ? null : (done = true, fn(f))); };
const REP = { rep: true, dir: 0 };
{
  const t = new Turn('moat');
  let ev = run(t, 0.5, () => REP);
  ok(t.stars === 0 && t.phase === 'intro', 'moves during the fade-in earn nothing');
  ev = run(t, 1.0);
  ok(t.phase === 'input' && ev.some((e) => e.type === 'input' && e.text === 'Jump three times!'), 'the cue plays once the scene has faded in');
  ev = run(t, 0.1, once(() => REP));
  ok(t.stars === 1 && t.cur === 0 && ev.some((e) => e.type === 'step' && e.i === 0), 'the first jump starts the knight\'s first jump right away');
  ev = run(t, 0.85);
  ok(ev.filter((e) => e.type === 'land').map((e) => e.i).join() === '0' && t.played === 1 && t.cur === -1, 'one jump: exactly one landing, then he waits');
  run(t, 0.1, once(() => REP));
  ok(t.stars === 2 && t.phase === 'input' && t.whose === 'child', 'two jumps: two stars, still the child\'s turn');
  ev = run(t, 30);
  ok(t.phase === 'input' && t.stars === 2 && t.played === 2 && ev.filter((e) => e.type === 'land').length === 1 && !ev.some((e) => e.type === 'watch'), 'resting 30 s: the knight did the second jump and waits, stars kept');
  const reminds = ev.filter((e) => e.type === 'remind');
  ok(reminds.length >= 2 && reminds.every((e) => e.text === 'One more jump!'), `reminders ask only for what remains (${reminds.length} × "${reminds[0]?.text}")`);
  ev = run(t, 0.05, once(() => REP));
  ok(t.stars === 3 && t.phase === 'watch' && t.whose === 'knight', 'third jump fills the set: the knight finishes');
  ev = run(t, 10, () => REP); // jumping all the while
  const lands = ev.filter((e) => e.type === 'land');
  ok(lands.length === 1 && lands[0].i === 2, `the third landing, once (${lands.map((e) => e.i)})`);
  ok(t.stars === 3, 'extra jumps after the set is full earn nothing');
  ok(types(ev, ['outro', 'arrive', 'done']).join() === 'outro,arrive,done', `then outro, arrive, done (${types(ev, ['outro', 'arrive', 'done'])})`);
  ev = run(t, 5);
  ok(!ev.some((e) => e.type === 'done'), 'done is reported once');
  const next = new Turn('crystal');
  ok(next.stars === 0, 'the next scene starts with empty stars');
}
{
  // Out of view during the child's turn: no reminders, stars kept; playback still finishes.
  const t = new Turn('moat');
  run(t, 1.4); run(t, 0.05, once(() => REP));
  const ev = [];
  for (let f = 0; f < 600; f++) ev.push(...t.update(FPS, null, { away: true }));
  ok(t.stars === 1 && t.phase === 'input' && !ev.some((e) => e.type === 'remind'), 'out of view for 20 s: no reminders, the star stays');
  ok(ev.filter((e) => e.type === 'land').length === 1, 'the knight still finishes the jump he started');
  run(t, 0.1, (f) => (f < 2 ? REP : null));
  const ev2 = [];
  for (let f = 0; f < 300; f++) ev2.push(...t.update(FPS, null, { away: true }));
  ok(ev2.filter((e) => e.type === 'land').length === 2, 'stepping away after the set is full doesn\'t stop the knight');
}
{
  // Pause mid-playback: no update calls. Nothing is skipped or repeated when play resumes.
  const t = new Turn('wall');
  run(t, 1.4);
  run(t, 0.2, (f) => (f % 2 ? null : REP));
  ok(t.stars === 3, 'three quick punches');
  let ev = run(t, 0.8 * 1.2); // into the second step
  const before = ev.filter((e) => e.type === 'land').length;
  // (paused here for a long time: the game simply stops calling update)
  ev = run(t, 10);
  const after = ev.filter((e) => e.type === 'land').map((e) => e.i);
  ok(before + after.length === 3 && after[0] === before, `pause mid-animation: landings ${before} then ${after} (no skips, no repeats)`);
}
{
  // Leans: either side can start; the same side twice doesn't count; playback copies the order.
  for (const first of [-1, 1]) {
    const t = new Turn('clock');
    run(t, 1.4);
    let ev = run(t, 0.05, once(() => ({ rep: true, dir: first })));
    ok(t.nextSide === -first, `first lean ${first > 0 ? 'right' : 'left'}: the other side is highlighted`);
    ev = run(t, 0.05, once(() => ({ rep: true, dir: first })));
    ok(t.stars === 1 && ev.some((e) => e.type === 'other' && e.text === 'Now lean the other way!'), 'the same side again doesn\'t count, and says to lean the other way');
    run(t, 0.05, once(() => ({ rep: true, dir: -first })));
    ev = run(t, 8);
    const dirs = ev.filter((e) => e.type === 'land').map((e) => e.dir);
    ok(t.stars === 2 && dirs.join() === [first, -first].join(), `playback leans in the same order (${dirs})`);
  }
}
{
  // Flight: one star per flap, and the knight flies one beat per flap.
  const t = new Turn('bridge');
  run(t, 1.4 + SHOW_S);
  let ev = run(t, 0.05, once(() => REP));
  ok(t.stars === 1 && ev.some((e) => e.type === 'step'), 'one flap: one star, the knight takes off');
  ev = run(t, 6);
  ok(t.stars === 1 && t.played === 1 && t.phase === 'input', 'no flapping: he waits after one beat');
  run(t, 0.05, once(() => REP)); run(t, 0.05, once(() => REP));
  ok(t.stars === 3 && t.phase === 'watch', 'three flaps fill the set');
  ev = run(t, 5);
  ok(t.played === 3 && ev.some((e) => e.type === 'outro'), 'he flies the remaining beats, then lands');
}
{
  // Quick moves queue: the knight plays each in order without skipping or overlapping.
  const t = new Turn('moat');
  run(t, 1.4);
  const ev = run(t, 6, (f) => (f < 6 && f % 2 === 0 ? REP : null));
  const order = ev.filter((e) => e.type === 'step' || e.type === 'land').map((e) => e.type[0] + e.i).join();
  ok(order === 's0,l0,s1,l1,s2,l2', `three fast jumps: steps play one after another (${order})`);
}
{
  // Every stop can run on its own and finishes once.
  let bad = [];
  for (const id of Object.keys(SCENES)) {
    const t = new Turn(id);
    const s = SCENES[id];
    let side = 1;
    const ev = run(t, 40, () => (s.hold ? { holding: true } : (side = -side, { rep: true, dir: side })));
    const lands = ev.filter((e) => e.type === 'land').length;
    if (ev.filter((e) => e.type === 'done').length !== 1 || lands !== s.target) bad.push(`${id} (${lands})`);
  }
  ok(!bad.length, `each of the ${Object.keys(SCENES).length} stops runs on its own, one landing per star ${bad}`);
}

// ---------- sense ----------
// A standing body in mirrored frame px, shoulder width 100. Options move the parts.
function body({ ankles = null, bent = 0, lwp = null, rwp = null, height = 0, lean = 0, lw = 'down', rw = 'down', knee = [0, 0], legs = true, jumping = false, squatting = false, events = [], jitter = 0, dx = 0 } = {}) {
  const s = 100, sy = 300, cx = 640;
  const lm = Array.from({ length: 33 }, () => ({ x: cx, y: sy, z: 0, v: 0.99 }));
  lm[11] = { x: cx - 50, y: sy, z: 0, v: 0.99 }; lm[12] = { x: cx + 50, y: sy, z: 0, v: 0.99 };
  lm[0] = { x: cx, y: sy - 55, z: 0, v: 0.99 };
  lm[23] = { x: cx - 35, y: sy + 125, v: 0.99 }; lm[24] = { x: cx + 35, y: sy + 125, v: 0.99 };
  for (let i = 0; i < 2; i++) lm[25 + i] = { x: cx + (i ? 35 : -35), y: sy + 125 + [90, 50, 15][knee[i]] * 1, v: legs ? 0.99 : 0.1 };
  const hand = (sh, kind, out) => {
    const S = lm[sh];
    if (kind === 'down') return { x: S.x + out * 15, y: S.y + 140, z: 0 };
    if (kind === 'guard') return { x: S.x - out * 25, y: S.y + 35, z: 0 };
    if (kind === 'punchFwd') return { x: S.x - out * 10, y: S.y + 5, z: -140 };
    if (kind === 'punchOut') return { x: S.x + out * 130, y: S.y - 10, z: 0 };
    if (kind === 'up') return { x: S.x, y: S.y - 150, z: 0 };
    if (kind === 'wing') return { x: S.x + out * 140, y: S.y + 5, z: 0 };
    if (kind === 'chest') return { x: S.x - out * 20, y: S.y + 30, z: 0 };
    if (kind === 'clap') return { x: cx + out * 8, y: S.y + 40, z: 0 };
    if (kind === 'brow') return { x: S.x, y: S.y - 50, z: 0 };
    if (kind === 'halfPunch') return { x: S.x + out * 70, y: S.y + 10, z: 0 };
    if (kind === 'cross') return { x: cx - out * 15, y: S.y + 20, z: 0 }; // wrists past each other
  };
  // ankles: [left, right] x offsets from the middle (feet in view), else out of view
  for (let i = 0; i < 2; i++) lm[27 + i] = ankles ? { x: cx + ankles[i], y: sy + 300, v: 0.99 } : { x: cx, y: sy, v: 0.1 };
  // bent over: shoulders and head drop toward the hips (px)
  if (bent) for (const i of [0, 11, 12]) lm[i] = { ...lm[i], y: lm[i].y + bent };
  lm[15] = { ...hand(11, lw, -1), v: 0.99 };
  lm[16] = { ...hand(12, rw, 1), v: 0.99 };
  // lwp / rwp: a wrist placed exactly, in px from its shoulder
  if (lwp) lm[15] = { x: lm[11].x + lwp.x, y: lm[11].y + lwp.y, z: 0, v: 0.99 };
  if (rwp) lm[16] = { x: lm[12].x + rwp.x, y: lm[12].y + rwp.y, z: 0, v: 0.99 };
  for (const p of lm) { p.x += dx + (rand() - 0.5) * jitter; p.y += (rand() - 0.5) * jitter; }
  const seen = (i) => lm[i].v >= 0.5;
  return { present: true, lm, s, legs: legs && seen(25), seen, height, lean, events, jumping, squatting };
}
let seed = 7;
function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
const feed = (mv, move, frames, opts) => frames.map((b) => mv.update(b, move, opts)).filter(Boolean);
const rep = (b, n) => Array(n).fill(b);
{
  const mv = new Moves();
  const got = feed(mv, 'punch', [...rep(body({ rw: 'guard' }), 3), ...rep(body({ rw: 'punchOut' }), 40)], {});
  ok(got.length === 1, `holding a punch out counts once (${got.length})`);
  const got2 = feed(mv, 'punch', [...rep(body({ rw: 'guard' }), 3), ...rep(body({ rw: 'punchOut' }), 3), ...rep(body({ rw: 'guard' }), 3), ...rep(body({ rw: 'punchOut' }), 3)], {});
  ok(got2.length === 2, `pull back between punches: two more (${got2.length})`);
  const mv2 = new Moves();
  const fwd = feed(mv2, 'punch', [...rep(body({ lw: 'guard' }), 3), ...rep(body({ lw: 'punchFwd' }), 3)], {});
  ok(fwd.length === 1 && fwd[0].dir === -1, `a punch straight at the camera counts (${fwd.length})`);
  const mv3 = new Moves();
  ok(feed(mv3, 'punch', rep(body({ lw: 'down', rw: 'down' }), 30), {}).length === 0, 'arms hanging down are not punches');
}
{
  const mv = new Moves();
  const sq = [body({ squatting: true, events: ['squat'] }), ...rep(body({ squatting: true }), 60)];
  ok(feed(mv, 'squat', [body(), ...sq], {}).length === 1, 'staying crouched counts once');
  const twice = feed(mv, 'squat', [body({ events: ['stand'] }), body(), ...sq], {});
  ok(twice.length === 1, 'stand up, squat again: one more');
}
{
  const mv = new Moves();
  const j = feed(mv, 'jump', [body(), body({ jumping: true, events: ['jump'] }), ...rep(body({ jumping: true }), 10), body({ events: ['land'] }), body({ jumping: true, events: ['jump'] })], {});
  ok(j.length === 2, `two jumps with a landing between (${j.length})`);
  const mv2 = new Moves();
  mv2.reset();
  const stale = feed(mv2, 'jump', [body({ jumping: true, events: ['jump'] })], {});
  ok(stale.length === 0, 'a jump already in the air when a set starts earns nothing');
}
{
  for (const first of [-1, 1]) {
    const mv = new Moves();
    const seq = [body(), ...rep(body({ lean: first * 0.6 }), 20), ...rep(body({ lean: first * 0.6 }), 20), body(), ...rep(body({ lean: -first * 0.6 }), 5)];
    const got = feed(mv, 'lean', seq, {});
    ok(got.map((g) => g.dir).join() === [first, -first].join(), `leaning ${first > 0 ? 'right' : 'left'} first, held, then the other way (${got.map((g) => g.dir)})`);
  }
  const mv = new Moves();
  ok(feed(mv, 'lean', [...rep(body({ lean: 0.7 }), 5)], {}).length === 0, 'already leaning when the set starts: back to the middle first');
}
{
  const mv = new Moves();
  const got = feed(mv, 'reach', [body(), ...rep(body({ rw: 'up' }), 20), body(), body({ lw: 'up', rw: 'up' })], {});
  ok(got.length === 2, `reach, hands down, reach again: two (${got.length})`);
}
{
  const mv = new Moves();
  const steps = feed(mv, 'march', [body(), body({ knee: [1, 0] }), body({ knee: [1, 0] }), body(), body({ knee: [0, 1] }), body(), body({ knee: [1, 0] }), body(), body({ knee: [0, 2] }), body()], {});
  ok(steps.length === 4, `four knee lifts: four steps (${steps.length})`);
  const mv2 = new Moves();
  const arms = feed(mv2, 'march', [body({ legs: false }), body({ legs: false, lw: 'chest' }), body({ legs: false }), body({ legs: false, rw: 'chest' }), body({ legs: false })], {});
  ok(arms.length === 2, `legs out of view: arm pumps march (${arms.length})`);
}
{
  ok(wingsOut(body({ lw: 'wing', rw: 'wing' })), 'arms out like wings');
  ok(!wingsOut(body({ lw: 'wing', rw: 'down' })) && !wingsOut(body({ lw: 'up', rw: 'up' })), 'one arm down, or arms up, is not wings');
  const mv = new Moves();
  const got = feed(mv, 'wings', [body({ lw: 'wing', rw: 'wing' }), body(), body({ lw: 'wing', rw: 'wing' })], {});
  ok(got.length === 2 && got.every((g) => g.holding), 'wings report a hold each frame they are out');
}
{
  // Flapping: wide arms up above the shoulders, then down below them = one flap.
  const up = body({ lwp: { x: -120, y: -60 }, rwp: { x: 120, y: -60 } });
  const level = body({ lwp: { x: -140, y: 0 }, rwp: { x: 140, y: 0 } });
  const down = body({ lwp: { x: -90, y: 50 }, rwp: { x: 90, y: 50 } });
  let mv = new Moves();
  let got = feed(mv, 'flap', [down, up, level, down, up, down, up, down], {});
  ok(got.length === 3, `three wing beats: three flaps (${got.length})`);
  mv = new Moves();
  got = feed(mv, 'flap', [down, ...rep(level, 40), ...rep(up, 30)], {});
  ok(got.length === 0, `arms held out, or held up: no flaps (${got.length})`);
  mv = new Moves();
  const narrowUp = body({ lwp: { x: 20, y: -150 }, rwp: { x: -20, y: -150 } });
  got = feed(mv, 'flap', [down, narrowUp, down, narrowUp, down], {});
  ok(got.length === 0, `hands straight up over the head, then down: not a flap (${got.length})`);
  mv = new Moves();
  const oneUp = body({ rwp: { x: 120, y: -60 } });
  got = feed(mv, 'flap', [down, oneUp, down, oneUp, down], {});
  ok(got.length === 0, `one arm only: not a flap (${got.length})`);
  mv = new Moves();
  feed(mv, 'flap', [down, up], {});
  ok(mv.near >= 0.5, `arms up: the next star is half full (${mv.near.toFixed(2)})`);
}
{
  const mv = new Moves();
  const claps = feed(mv, 'clap', [body(), body({ lw: 'clap', rw: 'clap' }), ...rep(body({ lw: 'clap', rw: 'clap' }), 20), body(), body({ lw: 'clap', rw: 'clap' })], {});
  ok(claps.length === 2, `clap, hold the hands together, apart, clap: two (${claps.length})`);
  const mv2 = new Moves();
  ok(feed(mv2, 'clap', [body(), body({ lw: 'cross', rw: 'cross' }), body()], {}).length === 0, 'crossing the arms for the pause X is not a clap');
  const mv3 = new Moves();
  ok(feed(mv3, 'clap', [body({ lw: 'clap', rw: 'clap' })], {}).length === 0, 'hands already together when the set starts: apart first');
}
{
  // Freeze: tracking jitter of a still child counts; dancing doesn't. 30 fps.
  const opts = { dt: 1 / 30 };
  const mv = new Moves();
  const still = feed(mv, 'freeze', Array.from({ length: 60 }, () => body({ jitter: 4 })), opts).length;
  ok(still > 30 && still < 60, `two seconds standing still (camera jitter): ${still} of 60 frames held (after settling)`);
  const mv2 = new Moves();
  const dance = feed(mv2, 'freeze', Array.from({ length: 90 }, (_, f) => body({ lw: f % 10 < 5 ? 'up' : 'down', rw: f % 10 < 5 ? 'down' : 'up', dx: Math.sin(f / 3) * 40 })), opts).length;
  ok(dance === 0, `three seconds of dancing: nothing held (${dance})`);
  const mv4 = new Moves();
  const wave = feed(mv4, 'freeze', Array.from({ length: 90 }, (_, f) => body({ jitter: 4, rw: f % 12 < 6 ? 'up' : 'wing' })), opts).length;
  ok(wave === 0, `standing still but waving one arm is not a freeze (${wave})`);
  const mv3 = new Moves();
  const sway = feed(mv3, 'freeze', Array.from({ length: 90 }, (_, f) => body({ dx: f * 3 })), opts).length;
  ok(sway === 0, `walking across the room is not a freeze (${sway})`);
}
{
  // Tracking drops mid-set: wait for a neutral pose when the player is back.
  const mv = new Moves();
  feed(mv, 'punch', [body({ rw: 'guard' }), body({ rw: 'guard' })], {});
  mv.update({ present: false }, 'punch', {});
  const got = feed(mv, 'punch', [body({ rw: 'punchOut' }), body({ rw: 'punchOut' })], {});
  ok(got.length === 0, 'back in view with a fist already out: no credit until it pulls back');
  const got2 = feed(mv, 'punch', [body({ rw: 'guard' }), body({ rw: 'punchOut' })], {});
  ok(got2.length === 1, '...then punches count again');
}
{
  // Near: zero while resting, for every move; climbs as an attempt gets close.
  const rest = ['jump', 'squat', 'lean', 'punch', 'reach', 'march', 'clap', 'wings', 'flap'].filter((move) => {
    const mv = new Moves();
    feed(mv, move, rep(body({ jitter: 3 }), 40), {});
    return mv.near > 0.1;
  });
  ok(!rest.length, `standing at rest looks like no attempt for any move ${rest}`);
  const nearOf = (move, frames) => { const mv = new Moves(); let best = 0, misses = 0; for (const b of frames) { mv.update(b, move, {}); best = Math.max(best, mv.near); if (mv.miss) misses++; } return { best, misses }; };
  const hop = nearOf('jump', [body(), body({ height: 0.1 }), body({ height: 0.22 }), body({ height: 0.1 }), body()]);
  ok(hop.misses === 1 && hop.best > 0.6 && hop.best < 1, `a hop that isn't quite a jump is a near miss (best ${hop.best.toFixed(2)})`);
  const jump = nearOf('jump', [body(), body({ height: 0.2 }), body({ height: 0.35, jumping: true, events: ['jump'] }), body({ height: 0.1 }), body({ events: ['land'] })]);
  ok(jump.misses === 0, 'a real jump counts and is not a near miss');
  const punch = nearOf('punch', [body({ rw: 'guard' }), body({ rw: 'halfPunch' }), body({ rw: 'guard' })]);
  ok(punch.misses === 1, `a short punch is a near miss (best ${punch.best.toFixed(2)})`);
  const reach = nearOf('reach', [body(), body({ rw: 'brow' }), body()]);
  ok(reach.misses === 1, `a hand to the forehead, not over the head, is a near miss (best ${reach.best.toFixed(2)})`);
  const clap = nearOf('clap', [body(), body({ lw: 'chest', rw: 'chest' }), body({ lw: 'wing', rw: 'wing' })]);
  ok(clap.misses === 1, `hands that don't quite meet are a near miss (best ${clap.best.toFixed(2)})`);
  const wave = nearOf('reach', Array.from({ length: 60 }, (_, f) => body({ rw: f % 10 < 5 ? 'down' : 'chest' })));
  ok(wave.misses === 0, `arms swinging at the sides are no attempt at a reach (best ${wave.best.toFixed(2)})`);
  const mv = new Moves();
  feed(mv, 'freeze', rep(body({ jitter: 3 }), 30), { dt: 1 / 30 });
  ok(mv.near > 0.9, 'a still child is as near as can be to a freeze');
}
{
  // Safety net: a child who keeps trying gets the move counted.
  const t = new Turn('moat');
  run(t, 1.4);
  const ev = [];
  const step = (o) => ev.push(...t.update(FPS, null, o));
  for (let m = 1; m <= 4; m++) { for (let f = 0; f < 20; f++) step({ near: 0.6 }); step({ near: 0.1, miss: 0.7 }); }
  const kinds = types(ev, ['miss', 'almost', 'star']).join();
  ok(kinds === 'miss,miss,almost,miss,miss,star', `near misses wiggle, the second says "so close", the fourth counts (${kinds})`);
  ok(ev.find((e) => e.type === 'almost')?.text === 'So close! Jump a little higher!', 'the tip names the move');
  ok(t.stars === 1 && ev.find((e) => e.type === 'star').helped === 'trying', 'one star, marked as helped');
  const k = new Turn('moat', { kid: true });
  run(k, 1.4);
  for (let m = 0; m < 3; m++) k.update(FPS, null, { miss: 0.6 });
  ok(k.stars === 1, 'little kids: three near misses count');
  const tr = new Turn('wall');
  run(tr, 1.4);
  const ev2 = [];
  for (let f = 0; f < 30 * 11; f++) ev2.push(...tr.update(FPS, null, { near: 0.4 }));
  ok(tr.stars === 0, '11 s of trying: not yet');
  for (let f = 0; f < 30 * 1.1; f++) ev2.push(...tr.update(FPS, null, { near: 0.4 }));
  ok(tr.stars === 1, '12 s of clear trying without a star: it counts');
  const rest = new Turn('wall');
  run(rest, 1.4); run(rest, 120);
  ok(rest.stars === 0, 'resting for two minutes earns nothing');
  const away = new Turn('wall');
  run(away, 1.4);
  for (let f = 0; f < 30 * 20; f++) away.update(FPS, null, { away: true, near: 0.5 });
  ok(away.stars === 0, 'out of view: no safety-net credit');
  // Hold: almost holding the pose.
  const h = new Turn('nursery');
  run(h, 1.4);
  const ev3 = [];
  for (let f = 0; f < 30 * 6.1; f++) ev3.push(...h.update(FPS, null, { near: 0.6 }));
  ok(types(ev3, ['almost', 'star']).join() === 'almost,star' && h.stars === 1 && h.held === 1, `freeze: almost still says "so close", then counts after 6 s (${types(ev3, ['almost', 'star'])}, held ${h.held})`);
  // Lean: a helped lean goes the side the knight needs.
  const l = new Turn('clock');
  run(l, 1.4); run(l, 0.05, once(() => ({ rep: true, dir: 1 })));
  for (let m = 0; m < 4; m++) l.update(FPS, null, { miss: 0.6 });
  ok(l.stars === 2 && l.actions.map((a) => a.dir).join() === '1,-1', `a helped lean goes the other way (${l.actions.map((a) => a.dir)})`);
}
{
  // Grown-up help: shows after 15 s without a star, counts one move.
  const t = new Turn('wing');
  run(t, 1.4);
  run(t, 14);
  ok(!t.helpOpen, 'no help button in the first 15 s');
  run(t, 1.2);
  ok(t.helpOpen, 'the help button shows after 15 s without a star');
  t.help();
  const ev = run(t, 0.05);
  ok(t.stars === 1 && ev.find((e) => e.type === 'star')?.helped === 'grown-up' && !t.helpOpen, 'a tap counts one move and the button hides');
  t.help(); t.help();
  run(t, 0.1);
  ok(t.stars === 2, 'two taps in one frame count once');
  run(t, 0.1, once(() => REP));
  ok(t.phase === 'watch', 'then the set fills as usual');
  t.help(); run(t, 5);
  ok(t.stars === 2, 'help after the set is full does nothing');
  const w = new Turn('wing');
  run(w, 1.4);
  w.help();
  w.update(FPS, null, { away: true });
  ok(w.stars === 1, 'a grown-up can help while the child is out of view');
}
{
  // Harder moves: the knight shows the move once before the cue; nothing counts until then.
  for (const id of Object.keys(SCENES)) {
    const t = new Turn(id), hard = SHOW_MOVES.has(SCENES[id].move);
    const ev = run(t, 1.4 + SHOW_S + 0.2);
    const order = types(ev, ['show', 'input']).join();
    if (order !== (hard ? 'show,input' : 'input')) ok(false, `${id}: ${order}`);
  }
  ok(['star', 'toes', 'flap', 'circle', 'step'].every((m) => SHOW_MOVES.has(m)), 'every harder move is shown once, then the cue; easy ones go straight to the cue');
  const t = new Turn('net');
  run(t, 2.5, () => REP);
  ok(t.phase === 'show' && t.whose === 'knight' && t.stars === 0 && t.showing > 0 && t.showing < 1 && !t.skipOpen, 'while he shows it, it is the knight\'s turn and moves earn nothing');
  run(t, SHOW_S); run(t, 0.05, once(() => REP));
  ok(t.stars === 1 && t.showing === -1, 'then the child\'s moves count');
}
{
  // Skip Scene: shows 10 s into the child's turn, in every scene, and finishes it as usual.
  const t = new Turn('moat');
  run(t, 1.4);
  run(t, 2, once(() => REP));
  run(t, 7);
  t.skip(); run(t, 0.1);
  ok(!t.skipOpen && t.stars === 1, 'no skip button, and skip() does nothing, before 10 s');
  run(t, 1.2);
  ok(t.skipOpen, 'the skip button shows 10 s into the child\'s turn, even after a star');
  t.skip();
  let ev = run(t, 0.05);
  ok(t.stars === 3 && t.phase === 'watch' && ev.filter((e) => e.type === 'star' && e.helped === 'skip').length === 2 && !t.skipOpen, 'a skip fills the stars left and the knight takes over');
  ev = [...ev, ...run(t, 30)];
  ok(t.landed === 3 && ev.filter((e) => e.type === 'done').length === 1, 'the knight still makes each landing once, and the scene reports done once');
  let bad = [];
  for (const id of Object.keys(SCENES)) {
    const u = new Turn(id, { kid: true });
    run(u, 1.4 + (SHOW_MOVES.has(SCENES[id].move) ? SHOW_S : 0) + 10.1);
    u.skip();
    u.update(FPS, null, { away: true }); // works with the child out of view too
    const e = run(u, 40);
    if (e.filter((x) => x.type === 'done').length !== 1 || u.landed !== u.target) bad.push(id);
  }
  ok(!bad.length, `every scene can be skipped and finishes normally ${bad}`);
  const l = new Turn('clock');
  run(l, 11.5); l.skip(); run(l, 0.05);
  ok(l.actions.map((a) => a.dir).join() === '-1,1', `a skipped lean scene leans one way, then the other (${l.actions.map((a) => a.dir)})`);
}
{
  // Pull: a hand up on the rope, then down to the chest. Either hand; both together count once.
  const mv = new Moves();
  const one = feed(mv, 'pull', [body(), body({ rw: 'up' }), body({ rw: 'up' }), body({ rw: 'down' })], {});
  ok(one.length === 1, `hand up, pulled down: one pull (${one.length})`);
  ok(feed(mv, 'pull', rep(body({ rw: 'down' }), 20), {}).length === 0, 'keeping the hand down: no more pulls');
  ok(feed(mv, 'pull', [body({ rw: 'up' }), ...rep(body({ rw: 'up' }), 20)], {}).length === 0, 'reaching up is not a pull yet');
  ok(feed(mv, 'pull', [body({ rw: 'down' })], {}).length === 1, '...pulling it down is');
  const hoh = feed(new Moves(), 'pull', [body(), body({ lw: 'up' }), body({ lw: 'down', rw: 'up' }), body({ rw: 'down', lw: 'up' }), body({ lw: 'down' })], {});
  ok(hoh.length === 3, `hand over hand: each pull counts (${hoh.length})`);
  const both = feed(new Moves(), 'pull', [body(), body({ lw: 'up', rw: 'up' }), body({ lw: 'down', rw: 'chest' }), body({ lw: 'down', rw: 'down' })], {});
  ok(both.length === 1, `both hands pulling together (one a frame behind): one pull (${both.length})`);
  const mvn = new Moves();
  let misses = 0;
  for (const b of [body(), body({ rw: 'up' }), body({ rw: 'chest' }), body({ rw: 'up' })]) { mvn.update(b, 'pull', {}); if (mvn.miss) misses++; }
  ok(misses === 1, 'a pull that stops short of the chest, then goes back up, is a near miss');
}
{
  // Big arm circles: a full turn of a wrist round its shoulder, big enough.
  const circle = (n, { r = 80, step = TAU / 24, dirn = 1, arms = 'r', from = 0 } = {}) => {
    const frames = [];
    for (let a = from; Math.abs(a - from) <= n * TAU; a += step * dirn) {
      const p = { x: Math.cos(a) * r, y: Math.sin(a) * r };
      frames.push(body(arms === 'both' ? { rwp: p, lwp: { x: -p.x, y: p.y } } : arms === 'l' ? { lwp: p } : { rwp: p }));
    }
    return frames;
  };
  const TAU = Math.PI * 2;
  const opts = { dt: 1 / 30 };
  ok(feed(new Moves(), 'circle', circle(3), opts).length === 3, 'three big circles: three');
  ok(feed(new Moves(), 'circle', circle(2, { dirn: -1, arms: 'l' }), opts).length === 2, 'the other arm, the other way round: two');
  ok(feed(new Moves(), 'circle', circle(2, { arms: 'both' }), opts).length === 2, 'both arms circling together: one per circle');
  ok(feed(new Moves(), 'circle', circle(3, { r: 30 }), opts).length === 0, 'tiny wrist circles do not count');
  const wag = [];
  for (let n = 0; n < 6; n++) for (let q = 0; q < 12; q++) { const a = (n % 2 ? 12 - q : q) * (TAU / 24); wag.push(body({ rwp: { x: Math.cos(a) * 80, y: Math.sin(a) * 80 } })); }
  ok(feed(new Moves(), 'circle', wag, opts).length === 0, 'swinging an arm back and forth (half circles) is not a circle');
  const gap = circle(1.2);
  gap.splice(8, 5, ...rep({ ...body(), lm: body().lm.map((p, i) => (i === 16 ? { ...p, v: 0.1 } : p)), seen: (i) => i !== 16 }, 5));
  ok(feed(new Moves(), 'circle', gap, opts).length === 1, 'a short tracking gap while the arm crosses the face keeps the circle');
  const mv = new Moves();
  let miss = 0;
  for (const b of [...circle(0.6), ...circle(0.3, { dirn: -1, from: TAU * 0.6 })]) { mv.update(b, 'circle', opts); if (mv.miss) miss++; }
  ok(miss === 1, `most of a circle, then turning back, is a near miss (${miss})`);
}
{
  // Side step: the hips move half a shoulder width or more from home, then count again from home.
  const opts = { dt: 1 / 30 };
  const go = (mv, dxs) => feed(mv, 'step', dxs.map((dx) => body({ dx, jitter: 3 })), opts);
  const mv = new Moves();
  const a = go(mv, [...rep(0, 15), ...rep(60, 10)]);
  ok(a.length === 1 && a[0].dir === 1, `a step to the side: one, to that side (${a.map((e) => e.dir)})`);
  ok(go(mv, rep(60, 20)).length === 0, 'standing there a moment: nothing more');
  ok(go(mv, [...rep(0, 15), ...rep(-60, 10)]).length === 1, 'back home, then a step the other way: one more');
  const sh = new Moves();
  ok(go(sh, [...rep(0, 15), ...rep(60, 45), ...rep(120, 45), ...rep(180, 45), ...rep(240, 10)]).length === 4, 'shuffling along one way, pausing on each step: each step counts');
  const lean = new Moves();
  ok(feed(lean, 'step', Array.from({ length: 90 }, (_, f) => body({ lean: Math.sin(f / 5) * 0.6, jitter: 4 })), opts).length === 0, 'leaning side to side is not a side step');
  const tiny = new Moves();
  let misses = 0;
  for (const b of [...rep(0, 15), ...rep(15, 3), ...rep(32, 8), ...rep(10, 4), ...rep(0, 10)].map((dx) => body({ dx }))) { tiny.update(b, 'step', opts); if (tiny.miss) misses++; }
  ok(misses === 1 && tiny.near < 0.3, `a little shuffle that isn't quite a step is a near miss (${misses})`);
}

{
  // Star jumps: arms down, then up and wide (and the feet apart, when they're in view).
  const star = body({ lwp: { x: -110, y: -60 }, rwp: { x: 110, y: -60 } });
  const starFeet = (w) => body({ ankles: [-w, w], lwp: { x: -110, y: -60 }, rwp: { x: 110, y: -60 } });
  const mv = new Moves();
  ok(feed(mv, 'star', [body(), ...rep(star, 30)], {}).length === 1, 'a star jump held open counts once');
  ok(feed(mv, 'star', [body(), star, body(), star], {}).length === 2, 'arms down between star jumps: one each');
  ok(feed(new Moves(), 'star', [body(), body({ lw: 'up', rw: 'up' })], {}).length === 0, 'arms straight up (a reach) is not a star jump');
  ok(feed(new Moves(), 'star', [body(), body({ lw: 'wing', rw: 'wing' })], {}).length === 0, 'arms out level (wings) is not a star jump');
  ok(feed(new Moves(), 'star', [body({ ankles: [-30, 30] }), starFeet(30)], {}).length === 0, 'feet in view and still together: not yet');
  ok(feed(new Moves(), 'star', [body({ ankles: [-30, 30] }), starFeet(70)], {}).length === 1, 'feet in view and apart: a star jump');
  ok(feed(new Moves(), 'star', [body({ ankles: [-30, 30] }), starFeet(55)], { kid: true }).length === 1, 'little kids: feet a little less far apart is enough');
  const m2 = new Moves();
  let miss = 0;
  for (const b of [body(), body({ lwp: { x: -70, y: 10 }, rwp: { x: 70, y: 10 } }), body({ lwp: { x: -100, y: -5 }, rwp: { x: 100, y: -5 } }), ...rep(body(), 3)]) { m2.update(b, 'star', {}); if (m2.miss) miss++; }
  ok(miss === 1, `arms halfway up, then down again, is a near miss (${miss})`);
}
{
  // Toe touches: from standing tall, a hand down below the knees; standing up again re-arms.
  const touch = body({ bent: 110, lwp: { x: 20, y: 240 }, rwp: { x: -20, y: 245 } });
  const mv = new Moves();
  ok(feed(mv, 'toes', [body(), ...rep(touch, 30)], {}).length === 1, 'staying bent over counts once');
  ok(feed(mv, 'toes', [...rep(body(), 3), touch, ...rep(body(), 3), touch], {}).length === 2, 'stand tall between toe touches: one each');
  const oneHand = body({ bent: 110, rwp: { x: -20, y: 245 } });
  ok(feed(new Moves(), 'toes', [body(), oneHand], {}).length === 1, 'one hand down to the toes counts');
  const knees = body({ bent: 60, lwp: { x: 20, y: 150 }, rwp: { x: -20, y: 150 } });
  ok(feed(new Moves(), 'toes', [body(), knees], {}).length === 0, 'hands only to the knees: not yet');
  ok(feed(new Moves(), 'toes', [body(), body({ bent: 60, lwp: { x: 20, y: 160 }, rwp: { x: -20, y: 160 } })], { kid: true }).length === 1, 'little kids: just below the knees is enough');
  ok(feed(new Moves(), 'toes', [body(), body({ squatting: true, height: -0.5 })], {}).length === 0, 'a squat with hands at the sides is not a toe touch');
  const m2 = new Moves();
  let miss = 0;
  for (const b of [body(), knees, ...rep(body(), 3)]) { m2.update(b, 'toes', {}); if (m2.miss) miss++; }
  ok(miss === 1, `down to the knees, then back up, is a near miss (${miss})`);
}

console.log(fails ? `\n${fails} FAILED, ${passes} passed` : `\nall ${passes} passed`);
process.exit(fails ? 1 : 0);
