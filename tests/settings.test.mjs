import assert from 'node:assert/strict';
import test from 'node:test';

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, value),
  removeItem: (key) => store.delete(key),
};
const { SETTINGS, getSetting, onSetting, setSetting } = await import('../web/settings.js');

test('every setting starts at its declared default', () => {
  for (const [name, spec] of Object.entries(SETTINGS)) {
    assert.equal(getSetting(name), Array.isArray(spec) ? spec[0] : spec.value, name);
  }
});

test('bad stored values fall back, ranges are clamped', () => {
  store.set('tailremote.setting.keyboard', 'nonsense');
  assert.equal(getSetting('keyboard'), 'custom');
  store.set('tailremote.setting.pointerSpeed', 'NaN');
  assert.equal(getSetting('pointerSpeed'), 1);
  setSetting('pointerSpeed', 99);
  assert.equal(getSetting('pointerSpeed'), 3);
});

test('the old Spaces layout becomes the mouse with the Spaces stick on', async () => {
  store.set('tailremote.setting.controls', 'desktop.mouseSpaces');
  store.delete('tailremote.setting.spacesStick');
  const later = await import('../web/settings.js?later');
  assert.equal(later.getSetting('controls'), 'desktop.mouse');
  assert.equal(later.getSetting('spacesStick'), 'on');
});

test('listeners hear real changes until they are removed', () => {
  const heard = [];
  const stop = onSetting('keyHaptics', (value) => heard.push(value));
  setSetting('keyHaptics', 'on');
  setSetting('keyHaptics', 'off');
  stop();
  setSetting('keyHaptics', 'on');
  assert.deepEqual(heard, ['off']);
});
