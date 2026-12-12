// Test Lab: a grown-up's bench for trying out new tracking ideas with the real camera before they
// go into a game. Not for kids: it's marked `dev` in games/index.js, so it shows on the menu only on
// localhost or with ?all, and it can't be released. Open it directly with ?game=test-lab
// (add &test=<id> to skip the list). Mouse only; nothing is spoken.
//
// To add a test: write games/test-lab/<name>-test.js exporting
//   { id, title, start(engine, layer), update(dt, input), render(ctx, input), stop() }
// and add it to TESTS. `layer` is a div in the game layer for the test's own controls.

import { fireIce } from '../fire-ice/fire-ice.js';
import { toyCloset } from './toy-closet.js';
import { flashlightTest } from './flashlight-test.js';

const TESTS = [flashlightTest, toyCloset, fireIce];

const BTN = 'display:block;width:100%;margin:8px 0;padding:14px;border-radius:12px;border:1px solid rgba(255,255,255,.3);'
  + 'background:#1d2740;color:#fff;font:600 20px system-ui,sans-serif;cursor:pointer';

export const testLab = {
  title: 'Test Lab',
  drawsHands: true, // tests draw their own hand marks

  start(engine) {
    this.engine = engine;
    this.test = null;
    this.layer = document.createElement('div');
    this.layer.style.cssText = 'position:fixed;inset:0;pointer-events:none';
    engine.ui.gameLayer.appendChild(this.layer);
    const want = new URLSearchParams(location.search).get('test');
    const pick = TESTS.find((x) => x.id === want);
    if (pick) this._open(pick);
    else this._list();
  },

  _list() {
    this._close();
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(420px,90vw);padding:20px 24px;'
      + 'background:rgba(10,14,24,.92);border:1px solid rgba(255,255,255,.2);border-radius:18px;color:#e2e8f0;'
      + 'font:15px system-ui,sans-serif;pointer-events:auto';
    el.innerHTML = '<h2 style="margin:0 0 6px">Test Lab</h2><div style="color:#94a3b8">Pick a test (mouse).</div>';
    for (const t of TESTS) {
      const b = document.createElement('button');
      b.style.cssText = BTN;
      b.textContent = t.title;
      b.onclick = () => this._open(t);
      el.appendChild(b);
    }
    this.layer.appendChild(el);
  },

  _open(test) {
    this._close();
    this.test = test;
    const back = document.createElement('button');
    back.textContent = '← Tests';
    back.style.cssText = 'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);padding:6px 14px;border-radius:8px;'
      + 'border:1px solid rgba(255,255,255,.3);background:rgba(29,39,64,.9);color:#fff;font:14px system-ui;cursor:pointer;pointer-events:auto';
    back.onclick = () => this._list();
    this.layer.appendChild(back);
    test.start(this.engine, this.layer);
    if (test === flashlightTest) {
      const play = document.createElement('button');
      play.textContent = 'Play: dark toy closet →';
      play.style.cssText = BTN + 'background:#356b53;font-size:16px';
      play.onclick = () => this._open(toyCloset);
      test.panel.insertBefore(play, test.panel.children[1]);
    }
  },

  _close() {
    this.test?.stop?.();
    this.test = null;
    this.layer.replaceChildren();
  },

  update(dt, input) {
    this.test?.update(dt, input);
  },

  render(ctx, input) {
    if (this.test) this.test.render(ctx, input);
    else {
      ctx.fillStyle = '#05070d';
      ctx.fillRect(0, 0, input.W, input.H);
      this.engine.view.drawFeed(ctx, this.engine.video);
      ctx.fillStyle = 'rgba(5,7,13,.6)';
      ctx.fillRect(0, 0, input.W, input.H);
    }
  },

  stop() {
    this._close();
    this.layer?.remove();
  },
};
