import { listCameras, startCamera, describeCameraError } from './engine/camera.js';
import { PoseTracker } from './engine/pose.js';
import { CONNECTIONS, PARTS, LM, inView, palm } from './engine/skeleton.js';

const $ = (s) => document.querySelector(s);
const video = $('#video');
const canvas = $('#view');
const ctx = canvas.getContext('2d');

const BODY_COLORS = ['#3ee6ff', '#ff5ad1', '#ffd23e'];
const TRAIL_MS = 260;
const CAMERA_HFOV_DEG = 65; // typical laptop webcam; only used for the distance estimate

// ---------- settings (remembered per browser) ----------
const DEFAULTS = { model: 'lite', numPoses: 1, feed: 'dim', fit: 'contain', skeleton: true, hands: true, deviceId: '' };
const settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem('moveArcade.sandbox') || '{}')); } catch {}
function save() { try { localStorage.setItem('moveArcade.sandbox', JSON.stringify(settings)); } catch {} }

// ---------- state ----------
const tracker = new PoseTracker();
let poses = [];
const trails = new Map(); // "body-side" -> [{x,y,t}]
const stats = { frames: 0, poseFrames: 0, inferMs: 0, tick: performance.now(), uiTick: 0 };
let running = false;

// ---------- layout ----------
let W = 0, H = 0;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// Where the camera image sits on screen (CSS px).
function viewRect() {
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  const s = settings.fit === 'cover' ? Math.max(W / vw, H / vh) : Math.min(W / vw, H / vh);
  const dw = vw * s, dh = vh * s;
  return { x: (W - dw) / 2, y: (H - dh) / 2, w: dw, h: dh };
}
// Normalised landmark -> mirrored screen point.
function toScreen(p, r) { return { x: r.x + (1 - p.x) * r.w, y: r.y + p.y * r.h }; }

// ---------- main loop ----------
function frame(now) {
  requestAnimationFrame(frame);
  const res = tracker.detect(video, now);
  if (res) {
    poses = res.landmarks;
    stats.poseFrames++;
    stats.inferMs = stats.inferMs ? stats.inferMs * 0.9 + res.ms * 0.1 : res.ms;
    updateTrails(now);
  }
  stats.frames++;
  draw(now);
  updateHud(now);
}

function updateTrails(now) {
  const seen = new Set();
  poses.forEach((lm, b) => {
    for (const side of ['left', 'right']) {
      const key = `${b}-${side}`;
      seen.add(key);
      const p = palm(lm, side);
      const list = trails.get(key) || [];
      if (p.visibility > 0.5) list.push({ x: p.x, y: p.y, t: now });
      trails.set(key, list);
    }
  });
  for (const key of trails.keys()) if (!seen.has(key)) trails.delete(key);
}

function draw(now) {
  ctx.fillStyle = '#05070d';
  ctx.fillRect(0, 0, W, H);
  const r = viewRect();

  if (settings.feed !== 'off' && video.readyState >= 2) {
    ctx.save();
    ctx.translate(r.x + r.w, r.y);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, r.w, r.h);
    ctx.restore();
    if (settings.feed === 'dim') {
      ctx.fillStyle = 'rgba(5, 7, 13, 0.5)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
  }
  if (settings.fit === 'contain') {
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  }

  const unit = Math.max(4, r.h / 120);
  poses.forEach((lm, b) => {
    const color = BODY_COLORS[b % BODY_COLORS.length];
    if (settings.skeleton) drawSkeleton(lm, r, color, unit);
    if (settings.hands) drawHands(b, lm, r, color, unit, now);
  });
}

function drawSkeleton(lm, r, color, unit) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = unit * 0.7;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  for (const [a, b] of CONNECTIONS) {
    if ((lm[a].visibility ?? 1) < 0.5 || (lm[b].visibility ?? 1) < 0.5) continue;
    const p = toScreen(lm[a], r), q = toScreen(lm[b], r);
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
  }
  ctx.stroke();
  ctx.fillStyle = '#fff';
  for (let i = 0; i < lm.length; i++) {
    if ((lm[i].visibility ?? 1) < 0.5) continue;
    const p = toScreen(lm[i], r);
    ctx.beginPath();
    ctx.arc(p.x, p.y, unit * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawHands(b, lm, r, color, unit, now) {
  for (const side of ['left', 'right']) {
    const list = trails.get(`${b}-${side}`);
    if (!list) continue;
    while (list.length && now - list[0].t > TRAIL_MS) list.shift();
    if (!list.length) continue;

    // Blade trail: tapered segments fading out with age.
    ctx.lineCap = 'round';
    for (let i = 1; i < list.length; i++) {
      const age = (now - list[i].t) / TRAIL_MS;
      const p = toScreen(list[i - 1], r), q = toScreen(list[i], r);
      ctx.strokeStyle = color;
      ctx.globalAlpha = Math.max(0, 1 - age) * 0.9;
      ctx.lineWidth = unit * 2.2 * (1 - age) + 1;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Glow at the current palm position.
    const head = toScreen(list[list.length - 1], r);
    const rad = unit * 5;
    const g = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, rad);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.3, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(head.x, head.y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------- HUD ----------
const chipEls = {};
for (const name of Object.keys(PARTS)) {
  const el = document.createElement('span');
  el.className = 'chip';
  el.textContent = name;
  $('#chips').appendChild(el);
  chipEls[name] = el;
}

function grade(el, value, good, ok) {
  el.className = value >= good ? 'good' : value >= ok ? 'meh' : 'poor';
}

function updateHud(now) {
  const dt = now - stats.tick;
  if (dt >= 1000) {
    const renderFps = (stats.frames * 1000) / dt;
    const poseFps = (stats.poseFrames * 1000) / dt;
    $('#sRender').textContent = renderFps.toFixed(0);
    $('#sPose').textContent = poseFps.toFixed(0);
    grade($('#sPose'), poseFps, 24, 18);
    $('#sInfer').textContent = `${stats.inferMs.toFixed(1)} ms`;
    stats.frames = 0;
    stats.poseFrames = 0;
    stats.tick = now;
  }
  if (now - stats.uiTick < 200) return;
  stats.uiTick = now;

  $('#sBodies').textContent = poses.length;
  const lm = poses[0];
  for (const [name, ids] of Object.entries(PARTS)) {
    chipEls[name].classList.toggle('on', !!lm && ids.every((i) => inView(lm[i])));
  }
  if (lm && inView(lm[LM.leftShoulder], 0.5) && inView(lm[LM.rightShoulder], 0.5)) {
    const frac = Math.abs(lm[LM.leftShoulder].x - lm[LM.rightShoulder].x);
    $('#sSize').textContent = `${(frac * 100).toFixed(0)}% of frame`;
    // Adult shoulders ≈ 0.40 m; frame width at distance d = 2·d·tan(hfov/2).
    const k = 2 * Math.tan((CAMERA_HFOV_DEG * Math.PI) / 360);
    const d = 0.4 / (frac * k);
    $('#sDist').textContent = `~${d.toFixed(1)} m (${d < 1.4 ? 'Near' : 'Far'})`;
  } else {
    $('#sSize').textContent = '–';
    $('#sDist').textContent = '–';
  }
}

// ---------- controls ----------
function bindSelect(id, key, onChange, parse = (v) => v) {
  const el = $(id);
  el.value = String(settings[key]);
  el.addEventListener('change', () => {
    settings[key] = parse(el.value);
    save();
    onChange?.();
  });
}
function bindCheck(id, key) {
  const el = $(id);
  el.checked = !!settings[key];
  el.addEventListener('change', () => { settings[key] = el.checked; save(); });
}

async function reloadModel() {
  $('#sModel').textContent = 'loading…';
  try {
    await tracker.load(settings.model, settings.numPoses);
    $('#sModel').textContent = `${tracker.model} · ${tracker.delegate}`;
  } catch (err) {
    console.error(err);
    $('#sModel').textContent = 'failed';
  }
}

bindSelect('#cModel', 'model', reloadModel);
bindSelect('#cBodies', 'numPoses', reloadModel, Number);
bindSelect('#cFeed', 'feed');
bindSelect('#cFit', 'fit');
bindCheck('#cSkeleton', 'skeleton');
bindCheck('#cHands', 'hands');

$('#cCam').addEventListener('change', async () => {
  settings.deviceId = $('#cCam').value;
  save();
  await openCamera();
});

async function fillCameraList() {
  const cams = await listCameras();
  const sel = $('#cCam');
  sel.innerHTML = '';
  cams.forEach((c, i) => {
    const o = document.createElement('option');
    o.value = c.deviceId;
    o.textContent = c.label || `Camera ${i + 1}`;
    sel.appendChild(o);
  });
  const current = video.srcObject?.getVideoTracks()[0]?.getSettings().deviceId;
  if (current) sel.value = current;
}

async function openCamera() {
  await startCamera(video, { deviceId: settings.deviceId || undefined, fps: 60 });
  const s = video.srcObject.getVideoTracks()[0].getSettings();
  $('#sCam').textContent = `${video.videoWidth}×${video.videoHeight}${s.frameRate ? ` @${Math.round(s.frameRate)}` : ''}`;
  $('#camDot').style.background = 'var(--ok)';
  $('#camDot').style.boxShadow = '0 0 8px var(--ok)';
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}
$('#fsBtn').addEventListener('click', toggleFullscreen);

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (k === 'h') { $('#stats').classList.toggle('hidden'); $('#controls').classList.toggle('hidden'); }
  if (k === 's') { settings.skeleton = !settings.skeleton; $('#cSkeleton').checked = settings.skeleton; save(); }
  if (k === 'f') toggleFullscreen();
});

// ---------- start ----------
const status = (msg, cls = '') => { $('#status').textContent = msg; $('#status').className = cls; };

if (location.protocol === 'file:') {
  status('Open this through the local server (tools/serve.sh), not as a file.', 'poor');
  $('#startBtn').disabled = true;
}

$('#startBtn').addEventListener('click', async () => {
  $('#startBtn').disabled = true;
  try {
    status('Loading body tracker…');
    const modelLoad = reloadModel();
    status('Starting camera…');
    try {
      settings.deviceId = settings.deviceId || '';
      await openCamera();
    } catch (err) {
      if (settings.deviceId && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) {
        settings.deviceId = ''; // remembered camera is gone; use the default
        save();
        await openCamera();
      } else {
        throw err;
      }
    }
    await fillCameraList();
    status('Loading body tracker…');
    await modelLoad;
    if (!tracker.ready) throw new Error('Body tracker failed to load (check the internet connection).');
    $('#overlay').classList.add('hidden');
    $('#stats').classList.remove('hidden');
    $('#controls').classList.remove('hidden');
    if (!running) { running = true; requestAnimationFrame(frame); }
  } catch (err) {
    console.error(err);
    status(err instanceof DOMException ? describeCameraError(err) : err.message, 'poor');
    $('#startBtn').disabled = false;
  }
});
