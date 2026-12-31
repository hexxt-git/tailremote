import { readStorage, writeStorage } from './api.js';
import { LAYOUT_IDS } from './layouts.js';

/** Allowed values, default first. Ranges are `{ min, max, step, value }`. */
export const SETTINGS = {
  controls: LAYOUT_IDS,
  controlsSide: ['normal', 'swapped'],
  controlsOpacity: { min: 20, max: 100, step: 5, value: 100 },
  spacesStick: ['off', 'on'],
  rightClick: ['off', 'on'],
  scrollWheel: ['off', 'on'],
  talkButton: ['off', 'on'],
  lookSpeed: { min: 0.3, max: 3, step: 0.1, value: 1 },
  keyboard: ['custom', 'system'],
  keyboardStyle: ['flat', 'soft', 'open'],
  keyboardSide: ['right', 'left'],
  keyboardWidth: { min: 40, max: 65, step: 1, value: 50 },
  keyHaptics: ['on', 'off'],
  keyRepeat: ['on', 'off'],
  modifierMode: ['sticky', 'hold'],
  numberRow: ['on', 'off'],
  functionRow: ['off', 'on'],
  pointerSpeed: { min: 0.5, max: 3, step: 0.1, value: 1 },
  scrollSpeed: { min: 0.5, max: 3, step: 0.1, value: 1 },
  naturalScroll: ['on', 'off'],
  tapDrag: ['on', 'off'],
  clickHaptics: ['on', 'off'],
  hapticStrength: ['light', 'medium', 'strong'],
  dockSize: ['normal', 'small', 'large'],
  frameRate: ['auto', '60', '30'],
  codec: ['auto', 'H264', 'H265'],
  toolbarDelay: ['2', '5', '10'],
  sideSpace: ['on', 'off'],
  zoom: { min: 70, max: 130, step: 5, value: 100 },
  uploadTo: ['paste', 'downloads', 'desktop'],
  theme: ['auto', 'light', 'dark'],
};

/** Values stored by earlier versions, under the name they have now. */
const RENAMED = {
  controls: {
    mouse: 'desktop.mouse', 'desktop.mouseSpaces': 'desktop.mouse', controller: 'desktop.stick', thumbs: 'desktop.thumbs',
    edge: 'reading.strip', spaces: 'desktop.spaces', minimal: 'desktop.minimal',
  },
};

const storageKey = (name) => 'tailremote.setting.' + name;
const listeners = new Map();

// The Spaces stick used to be a layout of its own.
if (['mouse', 'desktop.mouseSpaces'].includes(readStorage('localStorage', storageKey('controls'))) &&
    readStorage('localStorage', storageKey('spacesStick')) === null) {
  writeStorage('localStorage', storageKey('spacesStick'), 'on');
  writeStorage('localStorage', storageKey('controls'), 'desktop.mouse');
}

function normalise(name, raw) {
  const spec = SETTINGS[name];
  if (!spec) throw new Error('unknown setting: ' + name);
  if (Array.isArray(spec)) {
    const value = RENAMED[name]?.[raw] ?? raw;
    return spec.includes(value) ? value : spec[0];
  }
  const number = raw === null || raw === '' ? NaN : Number(raw);
  return Number.isFinite(number) ? Math.min(spec.max, Math.max(spec.min, number)) : spec.value;
}

export function getSetting(name) {
  return normalise(name, readStorage('localStorage', storageKey(name)));
}

export function setSetting(name, value) {
  const next = normalise(name, value);
  if (next === getSetting(name)) return;
  writeStorage('localStorage', storageKey(name), String(next));
  for (const listener of listeners.get(name) ?? []) listener(next);
}

/** Calls `listener` on every later change. Returns a function that stops it. */
export function onSetting(name, listener) {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name).add(listener);
  return () => listeners.get(name).delete(listener);
}
