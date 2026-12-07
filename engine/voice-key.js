// How a spoken line maps to pre-generated voice clips. Shared by the browser (engine/voice.js)
// and the generator (tools/voice-lines.mjs), so both cut and name sentences the same way.
//
// A line is split into sentences ("Four! Two more to the bird!" -> "Four!", "Two more to the bird!"),
// each sentence is one clip, and the clips play back to back. Digits become words first,
// so "12 moles!" and "twelve moles!" share a clip.

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

export function numberWord(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  if (n < 1000) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + numberWord(n % 100) : '');
  return String(n);
}

// The sentences of a line, as they should be spoken (digits written out, tidy spacing).
export function sentences(text) {
  const clean = String(text)
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\b\d{1,3}\b/g, (d) => numberWord(Number(d)))
    .replace(/\s+/g, ' ')
    .trim();
  return (clean.match(/[^.!?]+[.!?]*/g) || []).map((s) => s.trim()).filter((s) => /[a-z]/i.test(s));
}

// The lookup key of one sentence: lower case, letters/digits/apostrophes, end punctuation kept
// (a question sounds different from an exclamation). Commas and capitals don't change the key.
export function clipKey(sentence) {
  const end = (sentence.match(/[.!?]+$/) || [''])[0].slice(-1) || '.';
  const body = sentence.toLowerCase().replace(/[^a-z0-9' -]+/g, ' ').replace(/-/g, ' ')
    .replace(/\s+/g, ' ').trim();
  return body + (end === '.' ? '' : end);
}
