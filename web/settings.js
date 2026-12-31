import { readStorage, writeStorage } from './api.js';

/** Sets of on-screen controls and what can be switched in each. */
export const CONTROL_PRESETS = {
  mouse: ['clicks', 'spaces'],
  controller: ['spaces', 'clicks', 'scroll', 'mirror'],
  thumbs: ['spaces', 'clicks', 'scroll', 'mirror'],
  edge: ['spaces', 'clicks', 'scroll', 'mirror'],
  spaces: ['overview'],
  minimal: ['spaces', 'mirror'],
};
export const controlKey = (preset, toggle) => `controls.${preset}.${toggle}`;

/** Allowed values, default first. Ranges are `{ min, max, step, value }`. */
export const SETTINGS = {
  controls: Object.keys(CONTROL_PRESETS),
  ...Object.fromEntries(Object.entries(CONTROL_PRESETS).flatMap(([preset, toggles]) => toggles.map((toggle) => (
    [controlKey(preset, toggle), toggle === 'mirror' ? ['off', 'on'] : ['on', 'off']]
  )))),
  keyboard: ['custom', 'system'],
  keyboardStyle: ['soft', 'flat', 'open'],
  keyboardSide: ['right', 'left'],
  keyboardWidth: { min: 40, max: 65, step: 1, value: 50 },
  keyHaptics: ['on', 'off'],
  keyRepeat: ['on', 'off'],
  modifierMode: ['sticky', 'hold'],
  functionRow: ['on', 'off'],
  pointerSpeed: { min: 0.5, max: 3, step: 0.1, value: 1 },
  scrollSpeed: { min: 0.5, max: 3, step: 0.1, value: 1 },
  naturalScroll: ['on', 'off'],
  tapDrag: ['on', 'off'],
  clickHaptics: ['on', 'off'],
  dockSize: ['normal', 'small', 'large'],
  frameRate: ['auto', '60', '30'],
  codec: ['auto', 'H264', 'H265'],
  toolbarDelay: ['2', '5', '10'],
};

const storageKey = (name) => 'tailremote.setting.' + name;
const listeners = new Map();

function normalise(name, raw) {
  const spec = SETTINGS[name];
  if (!spec) throw new Error('unknown setting: ' + name);
  if (Array.isArray(spec)) return spec.includes(raw) ? raw : spec[0];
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
