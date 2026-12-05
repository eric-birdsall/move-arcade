// The mini-games shown on the main menu, in menu order.
// To add a game: make games/<id>/<id>.js exporting a game object (see PLAN.md, "Engine API"),
// then add an entry here. `say` is what the menu speaks when a hand hovers the card.
// `thumb` is a 16:9 screenshot (path from the site root). No emoji: use real screenshots or drawn art.

export const GAMES = [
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
    id: 'playground',
    title: 'Bubble Playground',
    thumb: 'games/playground/thumb.jpg',
    say: 'Bubble playground',
    load: () => import('./playground/playground.js').then((m) => m.playground),
  },
];
