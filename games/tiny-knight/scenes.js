// Tiny Knight scene library: every stop the knight can visit, as plain data.
// No DOM, no engine: the route controller, the turn controller and the tests all read this.
//
// A scene says what the child is asked to do (cue, move, target) and how the knight plays it
// back afterwards (step, land, outro). Scenes never pick what comes next: route.js does.
//
//   move    which detector counts it (sense.js): jump | march | squat | lean | punch | reach | clap
//           | flap | freeze | pull | circle | step | star | toes  (freeze is held: one star per second)
//   target  how many stars (repetitions, or seconds held)
//   step    seconds of knight playback per accepted action
//   land    fraction of a step at which it lands (a star flashes, a chime plays)
//   lead    (unused since the knight moves as the child does)
//   outro   seconds after the last step for the scene's own finish (passage opens, ring pops ...)
//   remind  what is said when the child stops for a while, by how many moves are left
//   praise  what the knight says once playback is done

// Every castle scene. Each adventure plays CLIMB of them (route.js picks which).
export const CASTLE = ['moat', 'gatehouse', 'tunnel', 'clock', 'wall', 'wing', 'bridge', 'fireflies', 'nursery',
  'drawbridge', 'well', 'crank', 'cauldron', 'library', 'drum', 'armory', 'ice', 'gong', 'stable', 'ledge', 'net', 'pebbles'];
// What to say after near misses: the move almost counted. One line per move.
export const ALMOST = {
  jump: 'So close! Jump a little higher!',
  march: 'So close! Lift your knees a little higher!',
  squat: 'So close! Squat a little lower!',
  lean: 'So close! Lean a little more!',
  punch: 'So close! Punch a little farther!',
  reach: 'So close! Reach a little higher!',
  clap: 'So close! Bring your hands all the way together!',
  wings: 'So close! Arms out wide, like wings!',
  flap: 'So close! Flap your arms all the way up and down!',
  freeze: 'So close! Stay very, very still!',
  pull: 'So close! Pull all the way down!',
  circle: 'So close! Make a big, round circle!',
  step: 'So close! Take a bigger step to the side!',
  star: 'So close! Arms up high and feet out wide!',
  toes: 'So close! Reach all the way down to your toes!',
};

// The tiring moves. The rest (lean, punch, reach, clap, freeze, pull, circle, step) are a breather.
// route.js never puts two energetic stops in a row.
export const ENERGETIC = new Set(['jump', 'star', 'squat', 'march', 'flap', 'toes']);

export const CLIMB = 7; // castle rooms per adventure = pennant slots on the map
export const KID_CLIMB = 4; // little-kids mode: a shorter climb
// Every shield ring scene; each adventure breaks RINGS of them (route.js picks which).
export const SHIELDS = ['crystal', 'sparks', 'stars', 'spool', 'tug'];
export const RINGS = 3;
export const FINAL = 'sunbeam';

export const SCENES = {
  moat: {
    kind: 'castle', move: 'jump', target: 3,
    cue: 'Jump three times!',
    remind: { 1: 'One more jump!', 2: 'Two more jumps!', 3: 'Jump three times!' },
    step: 0.85, land: 0.8, lead: 1.1, outro: 0.5,
    praise: 'Splash! We made it across!',
  },
  gatehouse: {
    kind: 'castle', move: 'march', target: 4,
    cue: 'March four steps!',
    remind: { 1: 'One more step!', 2: 'Two more steps!', 3: 'Three more steps!', 4: 'March four steps!' },
    step: 0.7, land: 0.75, lead: 1.1, outro: 0.6,
    praise: 'All the torches are lit!',
  },
  tunnel: {
    kind: 'castle', move: 'squat', target: 2,
    cue: 'Squat down and stand up twice!',
    remind: { 1: 'One more squat!', 2: 'Squat down and stand up twice!' },
    step: 1.5, land: 0.55, lead: 1.1, outro: 0.6,
    praise: 'Under the gates we go!',
  },
  clock: {
    kind: 'castle', move: 'lean', target: 2,
    cue: 'Lean to one side, then the other!',
    remind: { 1: 'Now lean the other way!', 2: 'Lean to one side, then the other!' },
    step: 1.4, land: 0.55, lead: 1.1, outro: 1.0,
    praise: 'Ding dong! The bells missed me!',
  },
  wall: {
    kind: 'castle', move: 'punch', target: 3,
    cue: 'Punch the air three times!',
    remind: { 1: 'One more punch!', 2: 'Two more punches!', 3: 'Punch the air three times!' },
    step: 0.8, land: 0.45, lead: 1.1, outro: 0.9,
    praise: 'Bonk! The wall is open!',
  },
  wing: {
    kind: 'castle', move: 'reach', target: 2,
    cue: 'Reach up high twice!',
    remind: { 1: 'One more reach!', 2: 'Reach up high twice!' },
    step: 1.4, land: 0.6, lead: 1.1, outro: 0.8,
    praise: 'The golden bird opened its wings!',
  },
  bridge: {
    kind: 'castle', move: 'flap', target: 3,
    cue: 'Flap your wings three times!',
    remind: { 1: 'One more flap!', 2: 'Two more flaps!', 3: 'Flap your wings three times!' },
    step: 1.0, land: 0.9, lead: 1.6, outro: 0.8,
    praise: 'Wheee! I can fly!',
  },
  fireflies: {
    kind: 'castle', move: 'clap', target: 3,
    cue: 'Clap three times!',
    remind: { 1: 'One more clap!', 2: 'Two more claps!', 3: 'Clap three times!' },
    step: 1.3, land: 0.35, lead: 1.1, outro: 0.6,
    praise: 'The fireflies lit the way!',
  },
  nursery: {
    kind: 'castle', move: 'freeze', target: 3, hold: true,
    cue: 'Freeze like a statue! Hold still for three!',
    remind: { 1: 'Hold still like a statue!', 2: 'Hold still like a statue!', 3: 'Freeze like a statue! Hold still for three!' },
    step: 1.5, land: 0.6, lead: 1.1, outro: 0.6,
    praise: 'Shh! The baby dragon is still asleep!',
  },
  drawbridge: {
    kind: 'castle', move: 'pull', target: 3,
    cue: 'Pull the rope three times!',
    remind: { 1: 'One more pull!', 2: 'Two more pulls!', 3: 'Pull the rope three times!' },
    step: 1.2, land: 0.6, lead: 1.1, outro: 0.9,
    praise: 'Thump! The drawbridge is down!',
  },
  well: {
    kind: 'castle', move: 'pull', target: 2,
    cue: 'Pull the rope two times!',
    remind: { 1: 'One more pull!', 2: 'Pull the rope two times!' },
    step: 1.4, land: 0.6, lead: 1.1, outro: 1.4,
    praise: 'A key! The door is open!',
  },
  crank: {
    kind: 'castle', move: 'circle', target: 3,
    cue: 'Make three big circles with your arms!',
    remind: { 1: 'One more circle!', 2: 'Two more circles!', 3: 'Make three big circles with your arms!' },
    step: 1.3, land: 0.8, lead: 1.1, outro: 0.6,
    praise: 'Going up! We made it to the top!',
  },
  cauldron: {
    kind: 'castle', move: 'circle', target: 2,
    cue: 'Stir the pot! Make two big circles!',
    remind: { 1: 'One more circle!', 2: 'Stir the pot! Make two big circles!' },
    step: 1.5, land: 0.7, lead: 1.1, outro: 1.3,
    praise: 'Magic potion! The door is open!',
  },
  library: {
    kind: 'castle', move: 'reach', target: 3,
    cue: 'Reach up high three times!',
    remind: { 1: 'One more reach!', 2: 'Two more reaches!', 3: 'Reach up high three times!' },
    step: 1.1, land: 0.55, lead: 1.1, outro: 1.2,
    praise: 'A secret door! Books are magic!',
  },
  drum: {
    kind: 'castle', move: 'jump', target: 2,
    cue: 'Jump two times!',
    remind: { 1: 'One more jump!', 2: 'Jump two times!' },
    step: 1.1, land: 0.85, lead: 1.1, outro: 0.5,
    praise: 'Boom, boom! What a bounce!',
  },
  armory: {
    kind: 'castle', move: 'squat', target: 3,
    cue: 'Squat down and stand up three times!',
    remind: { 1: 'One more squat!', 2: 'Two more squats!', 3: 'Squat down and stand up three times!' },
    step: 1.2, land: 0.6, lead: 1.1, outro: 1.3,
    praise: 'Shield steps! Up we go!',
  },
  ice: {
    kind: 'castle', move: 'lean', target: 2,
    cue: 'Lean to one side, then the other!',
    remind: { 1: 'Now lean the other way!', 2: 'Lean to one side, then the other!' },
    step: 1.4, land: 0.5, lead: 1.1, outro: 0.7,
    praise: 'Wheee! Slippery slide!',
  },
  gong: {
    kind: 'castle', move: 'punch', target: 2,
    cue: 'Punch the air two times!',
    remind: { 1: 'One more punch!', 2: 'Punch the air two times!' },
    step: 1.3, land: 0.4, lead: 1.1, outro: 1.0,
    praise: 'Bong! The door shook open!',
  },
  stable: {
    kind: 'castle', move: 'march', target: 4,
    cue: 'March four steps!',
    remind: { 1: 'One more step!', 2: 'Two more steps!', 3: 'Three more steps!', 4: 'March four steps!' },
    step: 0.75, land: 0.6, lead: 1.1, outro: 0.5,
    praise: 'Giddy up! Clip clop!',
  },
  ledge: {
    kind: 'castle', move: 'step', target: 4,
    cue: 'Step to the side four times!',
    remind: { 1: 'One more step to the side!', 2: 'Two more steps to the side!', 3: 'Three more steps to the side!', 4: 'Step to the side four times!' },
    step: 0.9, land: 0.7, lead: 1.1, outro: 0.5,
    praise: 'Steady, steady! We made it!',
  },
  net: {
    kind: 'castle', move: 'star', target: 3,
    cue: 'Do three star jumps!',
    remind: { 1: 'One more star jump!', 2: 'Two more star jumps!', 3: 'Do three star jumps!' },
    step: 1.0, land: 0.5, lead: 1.1, outro: 1.6,
    praise: 'Boing! The star net held me!',
  },
  pebbles: {
    kind: 'castle', move: 'toes', target: 3,
    cue: 'Touch your toes three times!',
    remind: { 1: 'One more toe touch!', 2: 'Two more toe touches!', 3: 'Touch your toes three times!' },
    step: 1.5, land: 0.35, lead: 1.1, outro: 0.5,
    praise: 'The glowing pebbles lit the way!',
  },

  // ---------- the rooftop: three shield rings, then the sunbeam ----------
  crystal: {
    kind: 'shield', move: 'jump', target: 2,
    cue: 'Jump two times!',
    remind: { 1: 'One more jump!', 2: 'Jump two times!' },
    step: 0.85, land: 0.8, lead: 1.1, outro: 0.9,
    praise: 'Pop! One ring is gone!',
  },
  sparks: {
    kind: 'shield', move: 'lean', target: 2,
    cue: 'Lean one way, then the other!',
    remind: { 1: 'Now lean the other way!', 2: 'Lean one way, then the other!' },
    step: 1.5, land: 0.75, lead: 1.1, outro: 0.8,
    praise: 'The sparks bounced back! Crack!',
  },
  stars: {
    kind: 'shield', move: 'punch', target: 3,
    cue: 'Punch the air three times!',
    remind: { 1: 'One more punch!', 2: 'Two more punches!', 3: 'Punch the air three times!' },
    step: 0.9, land: 0.6, lead: 1.1, outro: 0.5,
    praise: 'Smash! One ring is gone!',
  },
  spool: {
    kind: 'shield', move: 'circle', target: 2,
    cue: 'Make two big circles with your arms!',
    remind: { 1: 'One more circle!', 2: 'Make two big circles with your arms!' },
    step: 1.4, land: 0.7, lead: 1.1, outro: 0.6,
    praise: 'Spin, spin! The ring unwound!',
  },
  tug: {
    kind: 'shield', move: 'pull', target: 3,
    cue: 'Pull the rope three times!',
    remind: { 1: 'One more pull!', 2: 'Two more pulls!', 3: 'Pull the rope three times!' },
    step: 1.1, land: 0.55, lead: 1.4, outro: 0.6,
    praise: 'Heave ho! The ring came off!',
  },
  sunbeam: {
    kind: 'final', move: 'reach', target: 2,
    cue: 'Reach up high two times!',
    remind: { 1: 'One more reach!', 2: 'Reach up high two times!' },
    step: 1.6, land: 0.55, lead: 1.1, outro: 0.6,
  },
};

// Seconds the knight spends arriving once a stop is done: planting a pennant and walking
// through the arch (castle), or watching the ring break apart (shield).
export const ARRIVE = { castle: 3.2, shield: 3.4, final: 0 }; // shield: the ring shatters, then the dragon reacts
// Seconds the next scene takes to fade in before its cue plays.
// Moves a child may not know by name: the knight shows one, once, before the cue ("Watch me!").
export const SHOW_MOVES = new Set(['star', 'toes', 'flap', 'circle', 'step']);
export const SHOW_S = 2.5;
export const INTRO_S = 1.3;
