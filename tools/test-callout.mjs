// Call-out helper checks: node tools/test-callout.mjs
const { CallOut, COLOURS } = await import('../engine/callout.js');

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const DT = 1 / 30;
const tick = (co, secs) => { let n = 0; for (let i = 0; i < Math.round(secs * 30); i++) if (co.update(DT)) n++; return n; };

{
  let good = true, kinds = new Set();
  const co = new CallOut();
  for (let r = 0; r < 300; r++) {
    const { items, target, kind } = co.deal(3);
    kinds.add(kind);
    const nums = new Set(items.map((i) => i.num)), cols = new Set(items.map((i) => i.colour.name));
    if (items.length !== 3 || nums.size !== 3 || cols.size !== 3 || !items.includes(target)) good = false;
    if (items.some((i) => i.num < 1 || i.num > 10)) good = false;
  }
  ok(good, 'every deal has distinct numbers 1-10 and colours, and the target is one of them');
  ok(kinds.has('number') && kinds.has('colour'), 'both numbers and colours get called');
}
{
  const co = new CallOut({ kid: true });
  let good = true;
  for (let r = 0; r < 300; r++) {
    const { items } = co.deal(2);
    if (items.some((i) => i.num > 5 || COLOURS.indexOf(i.colour) > 3)) good = false;
  }
  ok(good, 'little kids get numbers 1-5 and the first four colours');
}
{
  const co = new CallOut({ kinds: ['number'] });
  let repeats = 0, last = null;
  for (let r = 0; r < 300; r++) { const t = co.deal(3).target.num; if (t === last) repeats++; last = t; }
  ok(repeats === 0, `the same number is never called twice in a row (${repeats})`);
}
{
  const co = new CallOut({ hintAfter: 5, nudgeEvery: 8 });
  co.deal(3);
  ok(!co.glow && tick(co, 4.9) === 0, 'no glow or nudge before 5 s');
  ok(tick(co, 0.2) === 1 && co.glow, 'a nudge and the glow at 5 s');
  ok(tick(co, 7.7) === 0 && tick(co, 0.4) === 1, 'then a nudge every 8 s');
  co.found();
  ok(!co.glow && tick(co, 30) === 0, 'found() clears it until the next deal');
}
{
  const co = new CallOut();
  co.deal(3);
  ok(co.wrong() === true, 'the first wrong hit is redirected');
  tick(co, 1);
  ok(co.wrong() === false, '...a second within 3 s is not repeated');
  tick(co, 2.1);
  ok(co.wrong() === true, '...after 3 s it is again');
}
ok(CallOut.dir(0.2, 0.5) === 'left' && CallOut.dir(0.8, 0.5) === 'right' && CallOut.dir(0.52, 0.5) === null, 'dir() points left, right, or nowhere when close');

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
