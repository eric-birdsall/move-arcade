// Spoken prompts. For now this uses the browser's built-in speech as a stand-in.
// Milestone 4 swaps in pre-generated Kokoro clips (see repo CLAUDE.md); the say() API stays the same.

let enabled = true;
let lastText = '';
let lastAt = 0;

export function setVoiceEnabled(on) {
  enabled = on;
  if (!on) window.speechSynthesis?.cancel();
}

// say(text, { force }) — repeated identical lines within 2.5 s are skipped unless forced.
export function say(text, { force = false } = {}) {
  if (!enabled || !text || !window.speechSynthesis) return;
  const now = performance.now();
  if (!force && text === lastText && now - lastAt < 2500) return;
  lastText = text;
  lastAt = now;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.95;
  u.pitch = 1.1;
  window.speechSynthesis.speak(u);
}
