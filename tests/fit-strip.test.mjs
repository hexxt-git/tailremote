import assert from 'node:assert/strict';
import test from 'node:test';
import { fitArea, fitStrip } from '../web/display-mode.js';

test('a phone gets a modest strip in both orientations', () => {
  assert.equal(fitStrip(915), 36);
  assert.equal(fitStrip(412), 16);
});

test('the strip covers a taller camera cutout', () => {
  assert.equal(fitStrip(915, 48), 48);
  assert.equal(fitStrip(915, 20), 36);
});

test('the short ends of the phone stay free', () => {
  assert.deepEqual(fitArea({ width: 412, height: 915 }), { width: 412, height: 843 });
  assert.deepEqual(fitArea({ width: 915, height: 412 }), { width: 843, height: 412 });
  assert.deepEqual(fitArea({ width: 915, height: 412, cutouts: { left: 50 } }), { width: 815, height: 412 });
  assert.deepEqual(fitArea({ width: 915, height: 412, sides: false }), { width: 915, height: 380 });
});

test('a tiny area keeps most of its height for the picture', () => {
  assert.equal(fitStrip(100, 90), 15);
});
