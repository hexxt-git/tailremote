import assert from 'node:assert/strict';
import test from 'node:test';
import { fitStrip } from '../web/display-mode.js';

test('a phone gets a modest strip in both orientations', () => {
  assert.equal(fitStrip(915), 36);
  assert.equal(fitStrip(412), 16);
});

test('the strip covers a taller camera cutout', () => {
  assert.equal(fitStrip(915, 48), 48);
  assert.equal(fitStrip(915, 20), 36);
});

test('a tiny area keeps most of its height for the picture', () => {
  assert.equal(fitStrip(100, 90), 15);
});
