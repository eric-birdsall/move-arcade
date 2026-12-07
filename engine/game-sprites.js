// One game-specific atlas baked from mini-games' original models (see asset credits).
let atlas;
export function drawGameSprite(ctx, name, frame, x, y, width, height = width) {
  if (!atlas) {
    if (typeof Image === 'undefined') return false;
    atlas = new Image();
    atlas.src = new URL('../assets/mini-games/shoo-pool-goal.png', import.meta.url).href;
  }
  if (!atlas.complete || !atlas.naturalWidth) return false;
  const start = { squirrel: 0, dragon: 4, robot: 8, 'beach-ball': 16, 'soccer-ball': 20 }[name];
  if (start === undefined) return false;
  const count = name === 'robot' ? 8 : 4;
  const index = start + ((Math.floor(frame) % count) + count) % count;
  ctx.drawImage(atlas, index % 8 * 256, Math.floor(index / 8) * 256, 256, 256, x, y, width, height);
  return true;
}
