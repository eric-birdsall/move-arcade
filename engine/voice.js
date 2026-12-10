// Spoken prompts, in a natural voice: pre-generated Kokoro clips (see repo CLAUDE.md and
// tools/make_voice.sh). Each line is cut into sentences (engine/voice-key.js); each sentence is
// one clip, and the clips play back to back. Clips live in MP3 sprites in voice/: one shared
// sprite (menu, engine, numbers) and one per game, loaded when the game opens.
//
// A sentence with no clip (a new line not generated yet, or the sprite still loading) is spoken
// by the browser's built-in voice instead, as is everything when the page is opened as a file.

import { settings } from './settings.js';
import { sentences, clipKey } from './voice-key.js';

const BASE = new URL('../voice/', import.meta.url);
const GAP_S = 0.14; // pause between sentences
const LEAD_S = 0.04; // clip start/end padding (the sprite has silence around every clip)
const TAIL_S = 0.1;

let enabled = true;
let lastText = '';
let lastAt = 0;
let ctx = null;
let out = null;
let tag = 'f';
let gameGroup = null;
const sets = new Map(); // `${group}-${tag}` -> Promise<{ map, buf } | null>
const ready = new Map(); // same keys -> { map, buf } once decoded
let sources = [];
let token = 0; // bumps on every new line, so an older line stops queuing pieces
const misses = (window.voiceMisses = new Set());

function audio() {
  if (!ctx) {
    try {
      // 24 kHz is the clips' own rate, and halves the memory the decoded sprites take.
      ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
    } catch {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
    }
    out = ctx.createGain();
    out.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

// Browsers only start audio after a click or key press; wake the context on the first one.
for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
  addEventListener(ev, () => audio(), { once: true, capture: true, passive: true });
}

function load(group) {
  const id = `${group}-${tag}`;
  if (!sets.has(id)) {
    sets.set(id, (async () => {
      try {
        const [map, bytes] = await Promise.all([
          fetch(new URL(`${id}.json`, BASE)).then((r) => (r.ok ? r.json() : Promise.reject(r.status))),
          fetch(new URL(`${id}.mp3`, BASE)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))),
        ]);
        const a = audio();
        if (!a) return null;
        const buf = await new Promise((res, rej) => a.decodeAudioData(bytes, res, rej));
        const set = { map, buf };
        ready.set(id, set);
        return set;
      } catch {
        sets.delete(id); // try again next time (e.g. the server was down)
        return null;
      }
    })());
  }
  return sets.get(id);
}

// Forget decoded sprites other than the shared one and the current game's (they're big).
function prune() {
  const keep = new Set([`common-${tag}`, gameGroup && `${gameGroup}-${tag}`]);
  for (const id of [...sets.keys()]) if (!keep.has(id)) { sets.delete(id); ready.delete(id); }
}

function findClip(key) {
  for (const group of [gameGroup, 'common']) {
    const set = group && ready.get(`${group}-${tag}`);
    const at = set?.map[key];
    if (at) return { buf: set.buf, start: at[0], dur: at[1] };
  }
  return null;
}

// Start loading the shared clips. Called once at startup.
export function initVoice() {
  if (location.protocol === 'file:') return;
  tag = settings.voiceName === 'm' ? 'm' : 'f';
  load('common');
}

// Which voice speaks: 'f' (af_heart) or 'm' (am_puck).
export function setVoiceName(name) {
  tag = name === 'm' ? 'm' : 'f';
  prune();
  if (location.protocol === 'file:') return Promise.resolve();
  return Promise.all([load('common'), gameGroup && load(gameGroup)]);
}

// The game now playing (its id in games/index.js), or null for the menu. Loads its clips.
export function setVoiceGame(id) {
  gameGroup = id || null;
  prune();
  if (gameGroup && location.protocol !== 'file:') return load(gameGroup);
  return Promise.resolve();
}

export function setVoiceEnabled(on) {
  enabled = on;
  if (!on) hush();
}

export function hush() {
  token++;
  for (const s of sources) { try { s.stop(); } catch {} }
  sources = [];
  try { window.speechSynthesis?.cancel(); } catch {}
}

// About how long say(text) takes, in seconds (0 with talking off): the clips' own lengths when
// they're loaded, otherwise a rough guess for the browser voice. For waiting a line out.
export function speechSeconds(text) {
  if (!enabled || !text) return 0;
  return sentences(text).reduce((sum, s) => {
    const clip = findClip(clipKey(s));
    return sum + (clip ? clip.dur : s.length * 0.075) + GAP_S;
  }, 0);
}

// say(text, { force }) — repeated identical lines within 2.5 s are skipped unless forced.
// A new line cuts off the one still playing.
export function say(text, { force = false } = {}) {
  if (!enabled || !text) return;
  const now = performance.now();
  if (!force && text === lastText && now - lastAt < 2500) return;
  lastText = text;
  lastAt = now;
  hush();
  const parts = sentences(text).map((s) => ({ s, clip: findClip(clipKey(s)) }));
  // Sentences that had to use the browser voice, for finding gaps: type voiceMisses in the console.
  if (ready.has(`common-${tag}`)) for (const p of parts) if (!p.clip) misses.add(p.s);
  const a = parts.some((p) => p.clip) ? audio() : null;
  if (!a || a.state !== 'running') { speak(text); return; } // no clips (yet): one browser-voice line
  play(parts, token);
}

async function play(parts, my) {
  let t = ctx.currentTime + 0.05;
  for (const p of parts) {
    if (my !== token) return;
    if (p.clip) {
      const src = ctx.createBufferSource();
      src.buffer = p.clip.buf;
      src.connect(out);
      src.start(t, Math.max(0, p.clip.start - LEAD_S), p.clip.dur + TAIL_S);
      sources.push(src);
      src.onended = () => { sources = sources.filter((s) => s !== src); };
      t += p.clip.dur + GAP_S;
    } else {
      // A sentence without a clip: wait for the clips before it, then use the browser voice.
      const wait = (t - ctx.currentTime) * 1000;
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (my !== token) return;
      await speak(p.s);
      t = ctx.currentTime + GAP_S;
    }
  }
}

// The browser's built-in voice. Resolves when done (or after a generous timeout).
function speak(text) {
  const synth = window.speechSynthesis;
  if (!synth) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.95;
      u.pitch = 1.1;
      u.onend = finish;
      u.onerror = finish;
      synth.speak(u);
      setTimeout(finish, 1500 + text.length * 120);
    } catch { finish(); }
  });
}
