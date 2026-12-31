import assert from 'node:assert/strict';
import test from 'node:test';
import { zoomScale } from '../web/display-mode.js';

const points = (short, portrait, zoom) => Math.round(short * zoomScale({ short, portrait, zoom }));

test('phones of any size start with the same room for Mac apps', () => {
  assert.equal(points(360, true, 100), 820);
  assert.equal(points(430, true, 100), 820);
  assert.equal(points(412, false, 100), 700);
});

test('zooming out leaves more room, and a tablet keeps its own size', () => {
  assert.equal(points(412, true, 70), 1171);
  assert.equal(points(1024, true, 100), 1024);
});
