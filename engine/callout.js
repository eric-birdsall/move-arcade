// Call-outs: several targets are on screen at once, each with a number and a colour, and the voice
// names the one to hit ("Stomp number four!", "Stomp the red mole!"). Hitting another one is never
// a buzz: the game says what it was and which one to find, and if nobody finds it for a while it
// glows and the voice says which way to go. This is the pattern Hose Heroes and Number Hop use.
//
// The helper only does the bookkeeping: dealing labels, picking the target, the wrong-hit
// throttle and the stuck timer. The game owns the words, so tools/voice-lines.mjs finds every
// line in the game's own file (and its sprite), and the game owns the art.
//
//   const co = new CallOut({ kid });
//   const round = co.deal(3);       // { kind: 'number' | 'colour', items: [{ num, colour }], target }
//   co.isTarget(item)               // the one the voice asked for
//   co.wrong(item)                  // true when it's time to say the redirect (at most every 3 s)
//   co.update(dt)                   // true when it's time for a spoken nudge
//   co.glow                         // true once the player has been stuck for a while
//   co.found()                      // call on a right hit
//   CallOut.dir(targetX, playerX)   // 'left' | 'right' | null, in screen terms (the view is mirrored)
//
// No imports, so tools/test-callout.mjs can run it in node.

// Colours a young child can name, bold enough to tell apart on any background. Little kids get the
// first four.
export const COLOURS = [
  { name: 'red', fill: '#e8453c', dark: '#a8231c' },
  { name: 'blue', fill: '#3d7be0', dark: '#1f4fa0' },
  { name: 'yellow', fill: '#f8c81c', dark: '#b08800' },
  { name: 'green', fill: '#3fae4a', dark: '#22722b' },
  { name: 'purple', fill: '#9b5bd4', dark: '#64309a' },
  { name: 'orange', fill: '#f58a1f', dark: '#b05800' },
];

const shuffle = (a, rnd) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

export class CallOut {
  // kinds: which labels the voice may call. maxNum: highest number (default 5 little kids, 10 otherwise).
  // hintAfter: seconds stuck before the glow and the first nudge; nudgeEvery: seconds between nudges.
  constructor({ kid = false, kinds = ['number', 'colour'], maxNum, hintAfter, nudgeEvery = 8, rnd = Math.random } = {}) {
    this.kid = kid;
    this.kinds = kinds;
    this.maxNum = maxNum ?? (kid ? 5 : 10);
    this.colours = kid ? COLOURS.slice(0, 4) : COLOURS;
    this.hintAfter = hintAfter ?? (kid ? 4 : 5);
    this.nudgeEvery = nudgeEvery;
    this.rnd = rnd;
    this.round = null;
    this.last = null; // the previous target's label, so the same call doesn't come twice in a row
    this.stuck = 0;
    this.lastNudge = -99;
    this.lastWrong = -99;
    this.t = 0;
  }

  // n targets with distinct numbers and distinct colours; one of them is the target.
  deal(n) {
    n = Math.max(1, Math.min(n, this.maxNum, this.colours.length));
    const kind = this.kinds[Math.floor(this.rnd() * this.kinds.length)];
    const nums = shuffle(Array.from({ length: this.maxNum }, (_, i) => i + 1), this.rnd).slice(0, n);
    const cols = shuffle([...this.colours], this.rnd).slice(0, n);
    const items = nums.map((num, i) => ({ num, colour: cols[i] }));
    const label = (it) => (kind === 'number' ? it.num : it.colour.name);
    let ti = Math.floor(this.rnd() * n);
    if (n > 1 && label(items[ti]) === this.last) ti = (ti + 1) % n;
    this.last = label(items[ti]);
    this.round = { kind, items, target: items[ti] };
    this.stuck = 0;
    return this.round;
  }

  get target() { return this.round?.target ?? null; }
  get kind() { return this.round?.kind ?? null; }
  get glow() { return !!this.round && this.stuck >= this.hintAfter; }
  isTarget(item) { return !!item && item === this.round?.target; }

  // A wrong hit. Returns true when the game should say the redirect now.
  wrong() {
    if (this.t - this.lastWrong < 3) return false;
    this.lastWrong = this.t;
    this.lastNudge = this.t; // a redirect counts as help, so a nudge doesn't follow straight after
    return true;
  }

  found() { this.stuck = 0; this.round = null; }

  // Returns true when it's time for a spoken nudge: once on reaching hintAfter, then every
  // nudgeEvery seconds (a redirect resets that clock).
  update(dt) {
    this.t += dt;
    if (!this.round) return false;
    const was = this.stuck;
    this.stuck += dt;
    if (this.stuck < this.hintAfter) return false;
    if (was < this.hintAfter || this.t - this.lastNudge >= this.nudgeEvery) { this.lastNudge = this.t; return true; }
    return false;
  }

  // Which way the target is from the player, in screen x. The view is mirrored, so the screen's
  // left is the player's left. Null when the player is already close enough.
  static dir(targetX, playerX, near = 0.06) {
    const d = targetX - playerX;
    return Math.abs(d) < near ? null : d < 0 ? 'left' : 'right';
  }
}
