// Collects every sentence the arcade can say, for the Kokoro voice generator (tools/make_voice.py).
//
// It reads the string and template literals in engine/ and games/, keeps the ones that read like
// speech, splits them into sentences (engine/voice-key.js), and fills in template slots like
// ${words(n)} from the EXPAND table below. Writes voice/lines.json = {clipKey: text}.
//
// Run: node tools/voice-lines.mjs           (prints a summary; exit 1 if a template slot is unknown)
//      node tools/voice-lines.mjs --check   (no write; also lists sentences missing from the sprites)
//
// When you add a game: run this. If it reports an unknown slot, add the slot's possible values to
// EXPAND (or SENTENCES for a sentence with several linked numbers), then run tools/make_voice.sh.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sentences, clipKey, numberWord } from '../engine/voice-key.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const nums = (a, b) => range(a, b).map(numberWord);

// Template slots, by their exact source text. A list = the values the slot can take.
// SKIP = the slot holds whole sentences that are collected elsewhere (e.g. a PRAISE list); it
// marks a sentence boundary. DROP = the sentence holding the slot is collected some other way
// (SENTENCES) or isn't speech; that sentence is left out.
const SKIP = Symbol('skip');
const DROP = Symbol('drop');
const EXPAND = {
  // number words (any words()/word()/Cap(word()) call not listed here gets 0–20)
  'this.score': nums(0, 60), // Fruit Swipe score, Mole Stomp, Snowball hits
  'this.blocks': nums(0, 30),
  'this.saved': nums(0, 10),
  'this.fish': nums(0, 60),
  'this.dodged': nums(0, 60),
  'this.stars': nums(0, 40),
  'this.broken': nums(0, 30),
  'this.smashed': nums(0, 100), // Tower Smash blocks in a round
  n: nums(0, 30),
  wave: nums(1, 6), // Beach Ball Dodge: 15-second waves in a 90-second round
  'Math.round(settings.reach * 100)': range(14, 28).map((x) => numberWord(x * 5)), // the gear slider steps by 5
  // names and nouns
  'this.a.name': ['frog', 'bear', 'crab', 'bird', 'penguin', 'flamingo', 'giraffe'],
  'this.planet.name': ['the Moon', 'the red planet', 'the ringed planet', 'the ice planet', 'the purple planet', 'the green planet'],
  name: ['the Moon', 'the red planet', 'the ringed planet', 'the ice planet', 'the purple planet', 'the green planet'],
  'this.pic.a': ['a rocket', 'a fish', 'a butterfly', 'an ice cream', 'a flower', 'a turtle'],
  'box.name': ['red', 'blue'],
  'SPOTS[this.goalIdx].the': ['the bird', 'the cloud', 'the rainbow', 'the moon'],
  'this.target.tap': ['index', 'middle', 'ring', 'pinky'],
  'this.target.count': nums(0, 5),
  how: ['close your hand to pick it up', 'touch it to pick it up'],
  rel: ['one less than', 'one more than'],
  "side<0?'LEFT':'RIGHT'": ['left', 'right'],
  "b.side<0?'LEFT':'RIGHT'": ['left', 'right'],
  'b.pose.name': ['Jumping statue', 'Flamingo statue', 'Little frog statue', 'Reach for the sky statue', 'Airplane statue', 'Superhero statue', 'Ice statue'],
  'this.streak': nums(3, 20),
  'c.n': nums(2, 12),
  // Monster Soccer, Striker: targets 1–5, count on from 1–4, 8 or 10 calls a round
  'numberWord(c.n)': nums(1, 5), 'numberWord(hit.n)': nums(1, 5), 'numberWord(c.a)': nums(1, 4),
  'numberWord(this.homers)': nums(2, 10), 'numberWord(n)': nums(2, 10), // Backyard Derby 3D
  'numberWord(this.firstKick)': nums(2, 10), 'numberWord(M.calls)': ['eight', 'ten'],
  // engine/callout.js colours, and the way to go
  't.colour.name': ['red', 'blue', 'yellow', 'green', 'purple', 'orange'],
  'hit.colour.name': ['red', 'blue', 'yellow', 'green', 'purple', 'orange'],
  dir: ['left', 'right'],
  'word(t.num)': nums(1, 10), 'word(hit.num)': nums(1, 10),
  // whole sentences collected from their own literals
  'this.a.praise': SKIP, 'pick(PRAISE)': SKIP, got: SKIP, 'this.q.steps[this.q.step].line': SKIP,
  'this.a.say': SKIP, 'f.thanks': SKIP, line: SKIP, lefts: SKIP, 'st.line.replace(/^Now /, \'\')': SKIP,
  'this.message': SKIP, find: SKIP, first: SKIP, lead: SKIP, 'this._call(t)': SKIP,
  // sentences written out in SENTENCES, or not speech (error text, labels built for the screen)
  'Cap(rel)': DROP, 'word(b)': DROP, 'word(sum)': DROP, 'this.saves': DROP, 'st.hint': DROP, 'WHERE[this._target()]': DROP, where: DROP,
  'err.message': DROP, 'err && err.message ? err.message : err': DROP, 'i + 1': DROP, gameId: DROP,
  'c.label': DROP, 'nameOf(c)': DROP, "Math.ceil(clamp(this.landHold / (this.kid ? 2 : 3), 0, 1) * 100)": DROP,
  'side[0].toUpperCase()': DROP, points: DROP, 'numberWord(hint.a)': DROP,
};

// Sentences whose numbers depend on each other, written out in full instead of slot by slot.
const SENTENCES = {
  // Number Hop hints and questions: a + b = sum, sum 3–9; counting on up to 10.
  'number-hop': [...range(3, 9).flatMap((sum) => range(1, sum - 1).flatMap((a) => [
    `Hop to ${numberWord(a)} plus ${numberWord(sum - a)}!`,
    `Touch ${numberWord(a)} plus ${numberWord(sum - a)}!`,
    `${numberWord(a)} plus ${numberWord(sum - a)} is ${numberWord(sum)}!`,
  ])),
  ...range(1, 10).flatMap((a) => [
    `One more than ${numberWord(a)} is ${numberWord(a + 1)}!`,
    `One less than ${numberWord(a)} is ${numberWord(a - 1)}!`,
  ]),
  // Hints: "Four is behind you!", "One more than four is five! It's behind you!"
  ...['in front of you', 'behind you', 'to your left', 'to your right', 'up high', 'down low', 'on your left', 'on your right'].flatMap((w) => [
    `It's ${w}!`, ...range(1, 12).map((n) => `${numberWord(n)} is ${w}!`)])],
  // Monster Soccer results (Keeper; Striker's are below)
  'monster-soccer': [...range(0, 12).flatMap((t) => range(0, t).map((s) => `You saved ${numberWord(s)} of ${numberWord(t)} shots!`)),
    ...range(1, 4).map((a) => `One more than ${numberWord(a)} is ${numberWord(a + 1)}!`)],
  // Settings: "Talking: On" etc. (label: value)
  common: [...[['Little kids', 'Off', 'On'], ['Talking', 'On', 'Off'], ['Announce buttons', 'On', 'Off'], ['Menu music', 'On', 'Off'], ['Distance', 'Close', 'Far'],
    ['Camera picture', 'Silhouette', 'Dimmed', 'Bright', 'Hidden'], ['Fist moves', 'On', 'Off'], ['Race photos', 'On', 'Off'],
    ['Tracking', 'Accurate', 'Fast'], ['Voice', 'Female', 'Male']]
    .flatMap(([label, ...names]) => names.map((v) => `${label}: ${v}`)),
  ...range(1, 4).map((i) => `Camera ${numberWord(i)}`),
  // Number words on their own ("Four!" while counting) and the menu countdown
  ...range(0, 60).map((n) => `${numberWord(n)}!`),
  ...range(0, 20).map((n) => numberWord(n))],
};

// Literals that look like sentences but are never spoken.
const NOT_SPEECH = [
  /^(Arrow|Page)[A-Z]/, /^[A-Z][a-z]+[A-Z]\w*$/, /^Keyboard/, /^Tip: tilt/, /Error$/, /•|·|–\d|\//,
  /^(Loading|Starting) /, /^(Photo: |Save all |Save (race )?video|Making video)/, /^\u0001:/, /\u0001[a-z]/, /^(Could not|Couldn't|Body tracker failed|Open this through)/,
];

// ---- scanning ----

function sourceFiles() {
  const out = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) { if (f !== 'test-lab') walk(p); } // Test Lab speaks nothing
      else if (p.endsWith('.js') && !/voice(-key)?\.js$/.test(p)) out.push(p); // not the voice code itself
    }
  };
  walk(path.join(ROOT, 'engine'));
  walk(path.join(ROOT, 'games'));
  return out;
}

// String and template literals, skipping comments. Template slots stay as ${...} text.
function literals(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1, s = '';
      while (j < n && src[j] !== c && src[j] !== '\n') { if (src[j] === '\\') { s += src[j + 1]; j += 2; } else s += src[j++]; }
      out.push(s); i = j + 1; continue;
    }
    if (c === '`') {
      const j = templateEnd(src, i + 1);
      out.push(src.slice(i + 1, j)); i = j + 1; continue;
    }
    i++;
  }
  return out;
}
function templateEnd(src, j) {
  while (j < src.length) {
    if (src[j] === '\\') { j += 2; continue; }
    if (src[j] === '`') return j;
    if (src[j] === '$' && src[j + 1] === '{') { j = slotEnd(src, j + 2) + 1; continue; }
    j++;
  }
  return j;
}
function slotEnd(src, k) { // index of the } closing a ${ slot that starts at k
  let d = 1;
  while (k < src.length) {
    const ch = src[k];
    if (ch === '`') { k = templateEnd(src, k + 1) + 1; continue; }
    if (ch === '"' || ch === "'") { k++; while (k < src.length && src[k] !== ch) k += src[k] === '\\' ? 2 : 1; k++; continue; }
    if (ch === '{') d++;
    else if (ch === '}' && --d === 0) return k;
    k++;
  }
  return k;
}
// Split template text into pieces: strings and { slot: expr }.
function pieces(t) {
  const out = [];
  let i = 0, s = '';
  while (i < t.length) {
    if (t[i] === '$' && t[i + 1] === '{') {
      const e = slotEnd(t, i + 2);
      out.push(s, { slot: t.slice(i + 2, e).trim() }); s = ''; i = e + 1;
    } else s += t[i++];
  }
  out.push(s);
  return out;
}

const speechy = (s) => {
  // A slot counts as a marker plus any quoted text in it (`${good ? 'Two stars!' : 'Nice!'}`).
  const plain = pieces(s).map((p) => {
    if (typeof p === 'string') return p;
    const q = (p.slot.match(/'[^']*'|"[^"]*"/g) || []).join(' ').replace(/['"]/g, '');
    return '\u0001' + (q ? '\u0002' + q : '');
  }).join('').trim();
  if (!/^[A-Z"'\u0001]/.test(plain) || !/[A-Za-z]{2}/.test(plain.replace(/\u0001/g, ' '))) return false;
  if (/[<>{}=#;]|\bpx\b|\.(js|svg|jpg|mp3|png)\b|^https?:/.test(plain)) return false;
  return !NOT_SPEECH.some((re) => re.test(plain));
};

// HTML in templates: button text and data-say="..." are spoken when a hand hovers them.
function htmlSpeech(src) {
  const out = [];
  for (const m of src.matchAll(/data-say="([^"$]+)"/g)) out.push(m[1]);
  for (const m of src.matchAll(/>\s*([A-Z][A-Za-z' ,!?.-]{2,40}?)\s*</g)) out.push(m[1]);
  return out;
}

// Every value a slot can take, as text. Unknown -> null.
function slotValues(expr, unknown) {
  if (expr in EXPAND) return EXPAND[expr];
  const tern = splitTernary(expr);
  if (tern) {
    const vals = [];
    for (const side of tern) {
      const v = literalValues(side, unknown);
      if (!v) { unknown.add(expr); return null; }
      vals.push(...v);
    }
    return vals;
  }
  if (/^(cap|Cap)?\(?\s*words?\(/.test(expr)) return nums(0, 20);
  unknown.add(expr);
  return null;
}
function literalValues(side, unknown) {
  side = side.trim();
  const q = side.match(/^(['"])(.*)\1$/);
  if (q) return [q[2]];
  if (side.startsWith('`') && side.endsWith('`')) return expandTemplate(side.slice(1, -1), unknown);
  return null;
}
function splitTernary(expr) {
  let d = 0, q = -1, c = -1;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '`') { i = templateEnd(expr, i + 1); continue; }
    if (ch === '"' || ch === "'") { i++; while (i < expr.length && expr[i] !== ch) i++; continue; }
    if ('([{'.includes(ch)) d++;
    else if (')]}'.includes(ch)) d--;
    else if (d === 0 && ch === '?' && q < 0) q = i;
    else if (d === 0 && ch === ':' && q >= 0) { c = i; break; }
  }
  return q > 0 && c > q ? [expr.slice(q + 1, c), expr.slice(c + 1)] : null;
}
const NUMBER_WORDS = new Set(nums(0, 99));
// All texts a template can produce (every combination of its slots; a slot repeated in the
// template takes the same value each time). When a sentence has two or more number slots,
// each is limited to 0–12 so the combinations stay small; bigger counts fall back to the
// browser voice. Guarded against blow-ups.
function expandTemplate(t, unknown) {
  const ps = pieces(t);
  const slots = [...new Set(ps.filter((p) => typeof p !== 'string').map((p) => p.slot))];
  const vals = {};
  for (const e of slots) {
    const v = slotValues(e, unknown);
    if (!v || v === SKIP || v === DROP) return null;
    vals[e] = v;
  }
  const numeric = slots.filter((e) => vals[e].length > 1 && vals[e].every((x) => NUMBER_WORDS.has(x)));
  if (numeric.length > 1) numeric.forEach((e) => { vals[e] = vals[e].slice(0, 13); });
  let combos = [{}];
  for (const e of slots) {
    if (combos.length * vals[e].length > 2000) { unknown.add(`too many combinations: ${t}`); return null; }
    combos = combos.flatMap((c) => vals[e].map((v) => ({ ...c, [e]: v })));
  }
  return combos.map((c) => ps.map((p) => (typeof p === 'string' ? p : c[p.slot])).join(''));
}

// A template is expanded one sentence at a time, so slots in different sentences don't multiply.
function templateSentences(t, unknown) {
  const ps = pieces(t);
  // A SKIP slot holds whole sentences, so it also ends the sentence before it.
  const marked = ps.map((p, i) => (typeof p === 'string' ? p : EXPAND[p.slot] === SKIP ? '|' : `\u0001${i}\u0002`)).join('');
  const chunks = (marked.match(/[^.!?|]+[.!?]*/g) || []).filter((c) => /\S/.test(c));
  const out = [];
  for (const ch of chunks) {
    const re = ch.replace(/\u0001(\d+)\u0002/g, (_, i) => '${' + ps[i].slot + '}');
    const texts = expandTemplate(re, unknown);
    if (texts) out.push(...texts);
  }
  return out;
}

// Which sprite a source file's sentences go in: engine and the menu -> common, games/<id>/ -> <id>.
const groupOf = (f) => {
  const rel = path.relative(ROOT, f).split(path.sep);
  return rel[0] === 'games' && rel.length > 2 ? rel[1] : 'common';
};
// HUD and score-card text drawn on screen, not spoken: "3 / 10", "Best: 4", "12 HITS".
const HUD = /·|•| \/ |Best: \$|[A-Z]{3,} [A-Z]{3,}|\$\{[^}]*\} [A-Z]{3,}/;
// Kokoro reads ALL-CAPS words letter by letter, so speak them in sentence case.
const speakable = (s) => s.replace(/\b[A-Z]{2,}\b/g, (w, i) => (i === 0 ? w[0] + w.slice(1).toLowerCase() : w.toLowerCase()));

// Returns { groups: {group: Map(key -> text)}, unknown: Set }.
export function collect() {
  const groups = {};
  const unknown = new Set();
  const add = (group, text) => {
    const lines = (groups[group] ||= new Map());
    for (const s of sentences(text)) {
      const k = clipKey(s);
      if (k.length > 1 && !lines.has(k)) lines.set(k, speakable(s));
    }
  };
  for (const f of sourceFiles()) {
    const g = groupOf(f);
    const src = fs.readFileSync(f, 'utf8');
    const miss = new Set();
    for (const lit of literals(src)) {
      if (!lit.includes('${')) { if (speechy(lit)) add(g, lit); continue; }
      if (!speechy(lit)) continue;
      if (/<\w/.test(lit) || HUD.test(lit)) continue; // HTML is handled below; HUD text isn't spoken
      templateSentences(lit, miss).forEach((t) => add(g, t));
    }
    miss.forEach((m) => unknown.add(`${path.relative(ROOT, f)}: ${m}`));
    htmlSpeech(src).forEach((s) => { if (speechy(s)) add(g, s); });
  }
  for (const [g, list] of Object.entries(SENTENCES)) list.forEach((t) => add(g, t));
  // A game's sprite leaves out what the common sprite already has.
  const common = groups.common;
  for (const [g, lines] of Object.entries(groups)) {
    if (g !== 'common') for (const k of [...lines.keys()]) if (common.has(k)) lines.delete(k);
    if (!lines.size) delete groups[g];
  }
  return { groups, unknown };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { groups, unknown } = collect();
  const check = process.argv.includes('--check');
  const out = {};
  for (const g of Object.keys(groups).sort((a, b) => (a === 'common' ? -1 : b === 'common' ? 1 : a.localeCompare(b)))) {
    out[g] = Object.fromEntries([...groups[g]].sort(([a], [b]) => a.localeCompare(b)));
  }
  if (!check) {
    fs.mkdirSync(path.join(ROOT, 'voice'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'voice', 'lines.json'), JSON.stringify(out, null, 1) + '\n');
  }
  const total = Object.values(out).reduce((n, l) => n + Object.keys(l).length, 0);
  console.log(`${total} sentences in ${Object.keys(out).length} groups${check ? '' : ' -> voice/lines.json'}`);
  for (const [g, lines] of Object.entries(out)) {
    const status = ['f', 'm'].map((tag) => {
      const p = path.join(ROOT, 'voice', `${g}-${tag}.json`);
      if (!fs.existsSync(p)) return `${tag}: not generated`;
      const have = JSON.parse(fs.readFileSync(p, 'utf8'));
      const missing = Object.keys(lines).filter((k) => !have[k]);
      if (check) missing.slice(0, 20).forEach((k) => console.log(`    missing ${g}-${tag}: ${k}`));
      return `${tag}: ${missing.length ? missing.length + ' missing' : 'ok'}`;
    });
    console.log(`  ${g.padEnd(20)} ${String(Object.keys(lines).length).padStart(5)}   ${status.join(', ')}`);
  }
  if (unknown.size) {
    console.error('\nUnknown template slots (add them to EXPAND in tools/voice-lines.mjs):');
    for (const u of unknown) console.error('  ' + u);
    process.exit(1);
  }
}
