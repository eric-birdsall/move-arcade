// Full-screen settings made for hands: every control is a big hover-and-hold button.
// Holding a button steps to the next choice and says the new value out loud.
// (The small gear panel in the corner has the same settings for mouse users, plus Debug.)

import { settings, setSetting } from './settings.js';
import { say, setVoiceName } from './voice.js';

const CHOICES = [
  { key: 'kidMode', label: 'Little kids', values: [false, true], names: ['Off', 'On'] },
  { key: 'voice', label: 'Talking', values: [true, false], names: ['On', 'Off'] },
  { key: 'announceButtons', label: 'Announce buttons', values: [true, false], names: ['On', 'Off'] },
  { key: 'voiceName', label: 'Voice', values: ['f', 'm'], names: ['Female', 'Male'] },
  { key: 'music', label: 'Menu music', values: [true, false], names: ['On', 'Off'] },
  { key: 'distance', label: 'Distance', values: ['near', 'far'], names: ['Close', 'Far'] },
  { key: 'feed', label: 'Camera picture', values: ['silhouette', 'dim', 'full', 'off'], names: ['Silhouette', 'Dimmed', 'Bright', 'Hidden'] },
  { key: 'fistSelect', label: 'Fist moves', values: [true, false], names: ['On', 'Off'] },
  { key: 'photos', label: 'Race photos', values: [true, false], names: ['On', 'Off'] },
  { key: 'model', label: 'Tracking', values: ['full', 'lite'], names: ['Accurate', 'Fast'] },
];
const REACH = { min: 0.7, max: 1.4, step: 0.1 };

const nameOf = (c) => c.names[Math.max(0, c.values.indexOf(settings[c.key]))];

export function buildSettingsScreen({ cameraSelect }) {
  const el = document.createElement('div');
  el.className = 'ma-big-settings ma-hidden';
  el.dataset.modal = ''; // hands can only pick buttons inside this while it is open
  el.innerHTML = `
    <div class="ma-bs-inner">
      <h2>Settings</h2>
      <div class="ma-bs-grid">
        ${CHOICES.map((c) => `
          <button class="ma-btn ma-bs-btn" data-hover data-choice="${c.key}">
            
            <span class="ma-bs-text"><span class="ma-bs-label">${c.label}</span><span class="ma-bs-value"></span></span>
          </button>`).join('')}
        <button class="ma-btn ma-bs-btn" data-hover data-camera-cycle>
          
          <span class="ma-bs-text"><span class="ma-bs-label">Camera</span><span class="ma-bs-value"></span></span>
        </button>
        <div class="ma-bs-reach">
          <button class="ma-btn ma-bs-step" data-hover data-say="Smaller moves" data-reach="-1">−</button>
          <span class="ma-bs-text"><span class="ma-bs-label">Reach</span><span class="ma-bs-value" data-reach-value></span></span>
          <button class="ma-btn ma-bs-step" data-hover data-say="Bigger moves" data-reach="1">+</button>
        </div>
        <button class="ma-btn ma-bs-btn" data-hover data-say="Check my spot" data-action="recal">
          <span class="ma-bs-text"><span class="ma-bs-value">Check my spot</span></span>
        </button>
        <button class="ma-btn ma-bs-btn" data-hover data-say="Full screen" data-action="fullscreen">
          <span class="ma-bs-text"><span class="ma-bs-value">Full screen</span></span>
        </button>
      </div>
      <button class="ma-btn ma-primary ma-bs-back" data-hover data-say="Done" data-close><span>Done</span></button>
    </div>`;

  const cameras = () => [...cameraSelect.options].map((o) => ({ id: o.value, name: o.textContent }));
  const cameraName = () => {
    const list = cameras();
    const cur = list.find((c) => c.id === cameraSelect.value) || list[0];
    return cur ? cur.name.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '') : 'None';
  };

  function sync() {
    for (const c of CHOICES) {
      const b = el.querySelector(`[data-choice="${c.key}"]`);
      b.querySelector('.ma-bs-value').textContent = nameOf(c);
      b.dataset.say = `${c.label}: ${nameOf(c)}`;
      b.classList.toggle('ma-on', settings[c.key] === true);
    }
    const cam = el.querySelector('[data-camera-cycle]');
    cam.querySelector('.ma-bs-value').textContent = cameraName();
    cam.dataset.say = cameras().length > 1 ? 'Change camera' : 'Camera';
    el.querySelector('[data-reach-value]').textContent = `${Math.round(settings.reach * 100)}%`;
  }

  for (const c of CHOICES) {
    el.querySelector(`[data-choice="${c.key}"]`).addEventListener('click', () => {
      const i = c.values.indexOf(settings[c.key]);
      setSetting(c.key, c.values[(i + 1) % c.values.length]);
      sync();
      const line = `${c.label}: ${nameOf(c)}`;
      // A new voice: wait for its clips, so the line is heard in that voice.
      if (c.key === 'voiceName') setVoiceName(settings.voiceName).then(() => say(line, { force: true }));
      else say(line, { force: true });
    });
  }
  el.querySelector('[data-camera-cycle]').addEventListener('click', () => {
    const list = cameras();
    if (list.length < 2) return say('There is only one camera.', { force: true });
    const i = list.findIndex((c) => c.id === cameraSelect.value);
    const next = list[(i + 1) % list.length];
    cameraSelect.value = next.id;
    setSetting('deviceId', next.id);
    sync();
    say('Camera changed.', { force: true });
  });
  el.querySelectorAll('[data-reach]').forEach((b) => b.addEventListener('click', () => {
    const v = settings.reach + Number(b.dataset.reach) * REACH.step;
    setSetting('reach', Math.round(Math.min(REACH.max, Math.max(REACH.min, v)) * 100) / 100);
    sync();
    say(`Reach ${Math.round(settings.reach * 100)} percent`, { force: true });
  }));

  const api = {
    el,
    sync,
    get isOpen() { return !el.classList.contains('ma-hidden'); },
    onClose: null,
    open() {
      sync();
      el.classList.remove('ma-hidden');
      say('Settings', { force: true });
    },
    close() {
      if (!api.isOpen) return;
      el.classList.add('ma-hidden');
      api.onClose?.();
    },
  };
  el.querySelector('[data-close]').addEventListener('click', () => api.close());
  return api;
}
