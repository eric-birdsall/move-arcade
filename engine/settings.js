// Grown-up settings, remembered per browser except the session-only Kids Mode override.

const KEY = 'moveArcade.settings';

export const DEFAULTS = {
  distance: 'far', // near (Close: laptop, head and shoulders) | far (Far: TV, whole body)
  reach: 1, // >1 = bigger movements needed, <1 = smaller movements
  kidMode: true,
  feed: 'silhouette', // silhouette | dim | full | off
  model: 'full', // full | lite
  voice: true,
  announceButtons: true, // a hand moving onto a button says its name
  voiceName: 'f', // f (af_heart) | m (am_puck): who speaks the prompts
  music: true, // main-menu background music
  photos: true, // Jungle Run: snapshots of the runner on the results card (kept in memory only)
  debug: false,
  fistSelect: true, // hand tracker: open hand vs fist (fist picks buttons, paints, grabs, smashes)
  deviceId: '',
};

export const settings = { ...DEFAULTS };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}'));
} catch {}
// Every fresh launch starts gently, even if an adult disabled Kids Mode last time.
settings.kidMode = true;
// Every launch starts in the Far view; the menu's Change View button picks another for this session.
settings.distance = 'far';

const listeners = new Set();

export function setSetting(key, value) {
  if (settings[key] === value) return;
  settings[key] = value;
  try { localStorage.setItem(KEY, JSON.stringify({ ...settings, kidMode: true })); } catch {}
  listeners.forEach((fn) => fn(key, value));
}

export function onSettingChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
