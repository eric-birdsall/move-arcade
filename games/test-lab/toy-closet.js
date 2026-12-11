// A quiet flashlight playground, sharing the calibrated camera detector with Test Lab.
import { flashlightTest } from './flashlight-test.js';

export const toyCloset = Object.assign(Object.create(flashlightTest), {
  id: 'toy-closet',
  title: 'Flashlight toy closet',
  start(engine, layer) {
    flashlightTest.start.call(this, engine, layer);
    this.panel.remove();
    this.beam = null;
    this.found = new Set();
    this.scene = document.createElement('canvas');
    this.dark = document.createElement('canvas');
    const help = document.createElement('div');
    help.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);width:min(640px,75vw);text-align:center;color:#fff3ca;font:16px/1.5 system-ui;pointer-events:none;text-shadow:0 2px 8px #000';
    help.innerHTML = '<b style="font-size:24px">The toy closet</b><br>Point your flashlight toward the camera. Move your hand to peek into the dark.<div data-status></div>';
    layer.appendChild(help);
    this.closetStatus = help.querySelector('[data-status]');
    if (engine.sim) {
      const fake = document.createElement('button');
      fake.textContent = 'Toggle flashlight (Q)';
      fake.style.cssText = 'position:fixed;right:16px;bottom:18px;padding:12px;border-radius:12px;pointer-events:auto;background:#293447;color:white;border:1px solid #68778e';
      fake.onclick = () => { this.fake = !this.fake; this.fakeBox.checked = this.fake; };
      layer.appendChild(fake);
    }
  },
  _guideStep() {},
  update(dt, input) {
    flashlightTest.update.call(this, dt, input);
    const candidates = ['left', 'right'].map((side) => this.det.hands[side])
      .filter((h) => h.on && h.lamp);
    const lamp = candidates.sort((a, b) => b.lamp.area - a.lamp.area)[0]?.lamp;
    if (lamp) {
      const x = lamp.x / this.canvas.width, y = lamp.y / this.canvas.height;
      const a = 1 - Math.exp(-dt * 14);
      if (!this.beam) this.beam = { x, y };
      else { this.beam.x += (x - this.beam.x) * a; this.beam.y += (y - this.beam.y) * a; }
      for (let i = 0; i < 6; i++) {
        const tx = .22 + (i % 3) * .28, ty = i < 3 ? .43 : .76;
        if (Math.hypot((tx - this.beam.x) * input.W, (ty - this.beam.y) * input.H) < input.H * .18) this.found.add(i);
      }
    } else this.beam = null;
    this.closetStatus.textContent = `${this.found.size} / 6 toys spotted · ` + (this.beam
      ? this.found.size === 6 ? 'You found them all! Keep exploring.' : 'What can you find?'
      : input.hands.left.visible || input.hands.right.visible ? 'Turn your flashlight on to look inside.' : 'Bring your flashlight hand into the camera picture.');
  },
  render(ctx, { W, H }) {
    if (this.scene.width !== W || this.scene.height !== H) {
      this.scene.width = this.dark.width = W;
      this.scene.height = this.dark.height = H;
      this._paintCloset(this.scene.getContext('2d'), W, H);
    }
    ctx.drawImage(this.scene, 0, 0);
    const g = this.dark.getContext('2d');
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#03050a'; g.fillRect(0, 0, W, H);
    if (this.beam) {
      const x = this.beam.x * W, y = this.beam.y * H, r = Math.min(W * .28, H * .32);
      const glow = g.createRadialGradient(x, y, r * .12, x, y, r);
      glow.addColorStop(0, 'rgba(0,0,0,1)');
      glow.addColorStop(.5, 'rgba(0,0,0,.96)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = glow; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
    }
    ctx.drawImage(this.dark, 0, 0);
  },
  _paintCloset(g, W, H) {
    g.fillStyle = '#684632'; g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += W / 12) {
      g.fillStyle = '#553a2c'; g.fillRect(x, 0, 3, H);
    }
    g.fillStyle = '#35261e'; g.fillRect(W * .07, H * .18, W * .86, H * .72);
    g.fillStyle = '#916344';
    for (const y of [.57, .9]) g.fillRect(W * .07, H * y, W * .86, H * .035);
    g.fillRect(W * .055, H * .16, W * .025, H * .78);
    g.fillRect(W * .92, H * .16, W * .025, H * .78);
    for (let i = 0; i < 6; i++) {
      g.save(); g.translate(W * (.22 + i % 3 * .28), H * (i < 3 ? .43 : .76));
      const s = Math.min(W * .09, H * .115); g.scale(s, s);
      const circle = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
      const box = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
      if (i === 0) { // teddy bear
        circle(-.45, -.65, .26, '#ba8050'); circle(.45, -.65, .26, '#ba8050');
        circle(0, .25, .65, '#a96e42'); circle(0, -.3, .62, '#c89059');
        circle(0, -.12, .3, '#edc996'); circle(0, -.2, .1, '#34241e');
        circle(-.23, -.45, .065, '#211b18'); circle(.23, -.45, .065, '#211b18');
        circle(-.5, .7, .27, '#c89059'); circle(.5, .7, .27, '#c89059');
      } else if (i === 1) { // robot
        box(-.5, -.8, 1, .7, '#87bec9'); box(-.4, 0, .8, .7, '#478aaf');
        circle(-.23, -.5, .1, '#ffef8a'); circle(.23, -.5, .1, '#ffef8a');
        box(-.8, .05, .25, .55, '#87bec9'); box(.55, .05, .25, .55, '#87bec9');
        box(-.4, .75, .27, .2, '#87bec9'); box(.13, .75, .27, .2, '#87bec9');
      } else if (i === 2) { // striped ball
        circle(0, 0, .8, '#ed7863');
        g.save(); g.beginPath(); g.arc(0, 0, .8, 0, Math.PI * 2); g.clip();
        box(-1, -.25, 2, .4, '#ffdc73'); box(-.2, -1, .3, 2, '#78bdb9'); g.restore();
      } else if (i === 3) { // rocket
        g.fillStyle = '#ec796c'; g.beginPath(); g.moveTo(0, -1); g.lineTo(.5, -.25); g.lineTo(-.5, -.25); g.fill();
        box(-.5, -.25, 1, .95, '#f4dfb7'); circle(0, .1, .25, '#6fb5cf');
        box(-.75, .4, .25, .5, '#ec796c'); box(.5, .4, .25, .5, '#ec796c');
      } else if (i === 4) { // alphabet blocks
        for (const [x, y, c, letter] of [[-.8, .05, '#ea9e65', 'A'], [.05, .05, '#80b99e', 'B'], [-.38, -.8, '#a49acf', 'C']]) {
          box(x, y, .75, .75, c); g.fillStyle = '#fff5d7'; g.font = 'bold .5px system-ui';
          g.save(); g.translate(x + .375, y + .55); g.scale(.01, .01); g.font = 'bold 50px system-ui'; g.textAlign = 'center'; g.fillText(letter, 0, 0); g.restore();
        }
      } else { // toy duck
        circle(-.1, .3, .7, '#f4cb55'); circle(.25, -.4, .45, '#ffdf72');
        box(.55, -.38, .4, .18, '#ee8a45'); circle(.36, -.52, .06, '#292228');
        circle(-.2, .3, .32, '#e9ac40');
      }
      g.restore();
    }
  },
});
