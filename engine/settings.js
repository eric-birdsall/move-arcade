// Grown-up settings, remembered per browser.

const KEY = 'moveArcade.settings';

export const DEFAULTS = {
  distance: 'far', // near (Close: laptop, head and shoulders) | mid (Middle: waist up) | far (Far: TV, whole body)
  reach: 1, // >1 = bigger movements needed, <1 = smaller movements
  kidMode: false,
  feed: 'silhouette', // silhouette | dim | full | off
  model: 'full', // full | lite
  voice: true,
  voiceName: 'f', // f (af_heart) | m (am_puck): who speaks the prompts
  music: true, // main-menu background music
  debug: false,
  fistSelect: true, // hand tracker: open hand vs fist (fist picks buttons, paints, grabs, smashes)
  deviceId: '',
};

export const settings = { ...DEFAULTS };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}'));
} catch {}
if (!['near', 'mid', 'far'].includes(settings.distance)) settings.distance = 'far'; // old 'auto'

const listeners = new Set();

export function setSetting(key, value) {
  if (settings[key] === value) return;
  settings[key] = value;
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {}
  listeners.forEach((fn) => fn(key, value));
}

export function onSettingChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
