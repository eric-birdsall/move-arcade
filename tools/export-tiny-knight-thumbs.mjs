// Capture every Tiny Knight scene into games/tiny-knight/thumbs/<id>.webp: the pictures on the
// walk map between rooms. Castle rooms as the child first sees them; the roof scenes mid-action,
// so each looks like itself. Run after changing a scene's art:
//   python3 tools/serve.py 8123 &   node tools/export-tiny-knight-thumbs.mjs
import { createRequire } from 'node:module'; import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const DIR = new URL('../games/tiny-knight/thumbs/', import.meta.url).pathname;
const PORT = process.env.PORT || 8123;
fs.mkdirSync(DIR, { recursive: true });
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(`http://localhost:${PORT}/?sim=1&game=tiny-knight`);
await page.click('#ma-startBtn');
for (let i = 0; i < 40; i++) { if (await page.evaluate(() => window.engine.state) === 'howto') break; await page.waitForTimeout(250); }
await page.evaluate(() => document.querySelector('.ma-howto .ma-primary')?.click());
for (let i = 0; i < 40; i++) { if (await page.evaluate(() => !!window.engine.game?.route)) break; await page.waitForTimeout(250); }
const shots = await page.evaluate(async () => {
  const g = window.engine.game;
  const { Turn } = await import('/games/tiny-knight/turn.js');
  const { CASTLE, SHIELDS, FINAL } = await import('/games/tiny-knight/scenes.js');
  g._drawHud = () => {}; g._drawSelfView = () => {}; g._peeks = () => false;
  const big = document.createElement('canvas'); big.width = 1280; big.height = 720;
  const small = document.createElement('canvas'); small.width = 400; small.height = 180;
  const real = g.route, out = {};
  for (const id of [...CASTLE, ...SHIELDS, FINAL]) {
    g.turn = new Turn(id, { kid: false });
    g.time = 2.3; g.landT = [];
    g.route = Object.create(real, { ringsBroken: { value: id === FINAL ? 3 : 0 }, onRoof: { value: true } });
    for (let q = 0; q < 100 && g.turn.phase !== 'input'; q++) g.turn.update(0.1, null, {});
    // the roof scenes are all on the same roof: show them mid-action so each looks like itself
    if (!CASTLE.includes(id)) {
      let d = -1;
      for (let q = 0; q < 400; q++) {
        const tn = g.turn, p = tn.play;
        if (tn.phase === 'watch' && p.i >= Math.min(1, tn.target - 1) && p.k >= 0.55) break;
        const act = tn.phase === 'input' ? (tn.s.hold ? { holding: true } : { rep: true, dir: (d = -d) }) : null;
        for (const e of tn.update(0.05, act, {})) if (e.type === 'land') g.landT[e.i] = g.time - 0.15;
      }
    }
    g.entryT = 0; g.parts = []; g.mode = 'stop';
        const ctx = big.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, 1280, 720);
    g.render(ctx, { W: 1280, H: 720, t: 2.3, dt: 0, hands: {}, signals: {}, events: [] });
    const s = small.getContext('2d'); s.imageSmoothingQuality = 'high';
    s.drawImage(big, 0, 108, 1280, 576, 0, 0, 400, 180);
    out[id] = small.toDataURL('image/webp', 0.82);
  }
  g.route = real;
  return out;
});
for (const [id, url] of Object.entries(shots)) fs.writeFileSync(DIR + id + '.webp', Buffer.from(url.split(',')[1], 'base64'));
console.log(Object.keys(shots).length, 'scenes', 'errors', errs);
await b.close();
