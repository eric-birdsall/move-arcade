// Local, credited mini-games SVGs. Original canvas art remains the loading/error fallback.
const images = new Map();
let revision = 0;
export function artRevision() { return revision; }
export function drawReusedArt(ctx, name, x, y, width, height = width) {
  let image = images.get(name);
  if (!image) {
    if (typeof Image === 'undefined') return false;
    image = new Image();
    image.onload = () => { revision++; };
    image.src = new URL(`../assets/mini-games/${name}.svg`, import.meta.url).href;
    images.set(name, image);
  }
  if (!image.complete || !image.naturalWidth) return false;
  ctx.drawImage(image, x, y, width, height);
  return true;
}
