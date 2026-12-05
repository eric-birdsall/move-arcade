// "What's new" screen: one update per page, with big Newer / Older / Done buttons for hands.

import { say } from './voice.js';

export const formatTime = (iso) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function buildChangelogScreen(entries) {
  const el = document.createElement('div');
  el.className = 'ma-changelog ma-hidden';
  el.dataset.modal = '';
  el.innerHTML = `
    <div class="ma-cl-inner">
      <h2>What's new</h2>
      <div class="ma-cl-entry"></div>
      <div class="ma-cl-nav">
        <button class="ma-btn" data-hover data-say="Newer" data-cl="-1"><span class="ma-icon">◀</span><span>Newer</span></button>
        <span class="ma-cl-page"></span>
        <button class="ma-btn" data-hover data-say="Older" data-cl="1"><span>Older</span><span class="ma-icon">▶</span></button>
      </div>
      <button class="ma-btn ma-primary" data-hover data-say="Done" data-cl-close><span class="ma-icon">✓</span><span>Done</span></button>
    </div>`;

  let page = 0;
  const show = () => {
    const e = entries[page];
    el.querySelector('.ma-cl-entry').innerHTML = e
      ? `<div class="ma-cl-time">${esc(formatTime(e.time))}</div>
         <h3>${esc(e.title)}</h3>
         <ul>${e.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`
      : '<p>No updates yet.</p>';
    el.querySelector('.ma-cl-page').textContent = entries.length ? `${page + 1} / ${entries.length}` : '';
    el.querySelector('[data-cl="-1"]').disabled = page <= 0;
    el.querySelector('[data-cl="1"]').disabled = page >= entries.length - 1;
  };
  el.querySelectorAll('[data-cl]').forEach((b) => b.addEventListener('click', () => {
    page = Math.min(entries.length - 1, Math.max(0, page + Number(b.dataset.cl)));
    show();
  }));

  const api = {
    el,
    get isOpen() { return !el.classList.contains('ma-hidden'); },
    open() {
      page = 0;
      show();
      el.classList.remove('ma-hidden');
      say("What's new", { force: true });
    },
    close() { el.classList.add('ma-hidden'); },
  };
  el.querySelector('[data-cl-close]').addEventListener('click', () => api.close());
  return api;
}
