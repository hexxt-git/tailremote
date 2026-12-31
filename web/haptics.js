import { getSetting } from './settings.js';

/** Milliseconds for browsers, which can only make a buzz weaker by making it shorter. */
const LENGTHS = {
  light: { key: 4, click: 5, grab: 9 },
  medium: { key: 8, click: 12, grab: 20 },
  strong: { key: 14, click: 20, grab: 32 },
};

/** The app can also set how strong a buzz is. */
export const canBuzz = () => Boolean(window.__trApp?.haptics || navigator.vibrate);

function buzz(setting, kind) {
  if (getSetting(setting) !== 'on') return;
  const strength = getSetting('hapticStrength');
  if (window.__trApp?.haptics) {
    fetch(`/app/haptic?kind=${kind}&strength=${strength}`).catch(() => {});
    return;
  }
  try { navigator.vibrate?.(LENGTHS[strength][kind]); } catch {}
}

export const keyHaptic = () => buzz('keyHaptics', 'key');
export const clickHaptic = () => buzz('clickHaptics', 'click');
export const grabHaptic = () => buzz('clickHaptics', 'grab');
