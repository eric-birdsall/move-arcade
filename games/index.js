// The mini-games shown on the main menu, in menu order.
// To add a game: make games/<id>/<id>.js exporting a game object (see PLAN.md, "Engine API"),
// then add an entry here. `say` is what the menu speaks when a hand hovers the card.

export const GAMES = [
  {
    id: 'fruit-swipe',
    title: 'Fruit Swipe',
    icon: '🍉',
    say: 'Fruit Swipe',
    load: () => import('./fruit-swipe/fruit-swipe.js').then((m) => m.fruitSwipe),
  },
  {
    id: 'playground',
    title: 'Bubble Playground',
    icon: '🫧',
    say: 'Bubble playground',
    load: () => import('./playground/playground.js').then((m) => m.playground),
  },
];
