// The mini-games shown on the main menu, in menu order.
// To add a game: make games/<id>/<id>.js exporting a game object (see PLAN.md, "Engine API"),
// then add an entry here. `say` is what the menu speaks when a hand hovers the card.
// `thumb` is a 16:9 screenshot (path from the site root). No emoji: use real screenshots or drawn art.

export const GAMES = [
  {
    id: 'penguin-ice-slide',
    title: 'Penguin Ice Slide',
    thumb: 'games/penguin-ice-slide/thumb.svg',
    say: 'Penguin Ice Slide',
    load: () => import('./penguin-ice-slide/penguin-ice-slide.js').then((m) => m.penguinIceSlide),
  },
  {
    id: 'monster-goalkeeper',
    title: 'Monster Goalkeeper',
    thumb: 'games/monster-goalkeeper/thumb.svg',
    say: 'Monster Goalkeeper',
    load: () => import('./monster-goalkeeper/monster-goalkeeper.js').then((m) => m.monsterGoalkeeper),
  },
  {
    id: 'mole-stomp',
    title: 'Mole Stomp',
    thumb: 'games/mole-stomp/thumb.svg',
    say: 'Mole Stomp',
    load: () => import('./mole-stomp/mole-stomp.js').then((m) => m.moleStomp),
  },
  {
    id: 'fruit-swipe',
    title: 'Fruit Swipe',
    thumb: 'games/fruit-swipe/thumb.jpg',
    say: 'Fruit Swipe',
    load: () => import('./fruit-swipe/fruit-swipe.js').then((m) => m.fruitSwipe),
  },
  {
    id: 'air-paint',
    title: 'Air Paint',
    thumb: 'games/air-paint/thumb.jpg',
    say: 'Air Paint',
    load: () => import('./air-paint/air-paint.js').then((m) => m.airPaint),
  },
  {
    id: 'jungle-run',
    title: 'Jungle Run',
    thumb: 'games/jungle-run/thumb.jpg',
    say: 'Jungle Run',
    load: () => import('./jungle-run/jungle-run.js').then((m) => m.jungleRun),
  },
  {
    id: 'tidy-up',
    title: 'Toy Tidy-Up',
    thumb: 'games/tidy-up/thumb.jpg',
    say: 'Toy tidy up',
    load: () => import('./tidy-up/tidy-up.js').then((m) => m.tidyUp),
  },
  {
    id: 'shape-gate',
    title: 'Shape Gate',
    thumb: 'games/shape-gate/thumb.jpg',
    say: 'Shape gate',
    load: () => import('./shape-gate/shape-gate.js').then((m) => m.shapeGate),
  },
  {
    id: 'rocket-pump',
    title: 'Rocket Pump',
    thumb: 'games/rocket-pump/thumb.jpg',
    say: 'Rocket pump',
    load: () => import('./rocket-pump/rocket-pump.js').then((m) => m.rocketPump),
  },
  {
    id: 'animal-parade',
    title: 'Animal Parade',
    thumb: 'games/animal-parade/thumb.jpg',
    say: 'Animal parade',
    load: () => import('./animal-parade/animal-parade.js').then((m) => m.animalParade),
  },
  {
    id: 'playground',
    title: 'Bubble Playground',
    thumb: 'games/playground/thumb.jpg',
    say: 'Bubble playground',
    load: () => import('./playground/playground.js').then((m) => m.playground),
  },
];
