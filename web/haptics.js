import { getSetting } from './settings.js';

const buzz = (setting, ms) => {
  if (getSetting(setting) !== 'on') return;
  try { navigator.vibrate?.(ms); } catch {}
};

export const keyHaptic = () => buzz('keyHaptics', 8);
export const clickHaptic = () => buzz('clickHaptics', 12);
export const grabHaptic = () => buzz('clickHaptics', 20);
