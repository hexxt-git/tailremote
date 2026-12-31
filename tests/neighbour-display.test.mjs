import test from 'node:test';
import assert from 'node:assert/strict';
import { neighbourDisplay } from '../web/display-mode.js';

const main = { id: 'main', x: 0, y: 0, width: 1800, height: 1169 };
const right = { id: 'virtual', x: 1800, y: 0, width: 640, height: 1386 };
const above = { id: 'above', x: 200, y: -1080, width: 1920, height: 1080 };

test('crossing right enters the facing edge at the same height', () => {
  const found = neighbourDisplay([main, right], main, 'right', { x: 1, y: 0.5 });
  assert.equal(found.display.id, 'virtual');
  assert.equal(found.pos.x, 0.02);
  assert.ok(Math.abs(found.pos.y - 584.5 / 1386) < 1e-9);
});

test('crossing back left clamps to a shorter display', () => {
  const found = neighbourDisplay([main, right], right, 'left', { x: 0, y: 1 });
  assert.equal(found.display.id, 'main');
  assert.deepEqual(found.pos, { x: 0.98, y: 1 });
});

test('edges with nothing beyond them do not cross', () => {
  assert.equal(neighbourDisplay([main, right], main, 'left', { x: 0, y: 0.5 }), null);
  assert.equal(neighbourDisplay([main, right], main, 'bottom', { x: 0.5, y: 1 }), null);
  assert.equal(neighbourDisplay([main], main, 'right', { x: 1, y: 0.5 }), null);
});

test('vertical neighbours map the horizontal position', () => {
  const found = neighbourDisplay([main, right, above], main, 'top', { x: 0.5, y: 0 });
  assert.equal(found.display.id, 'above');
  assert.equal(found.pos.y, 0.98);
  assert.ok(Math.abs(found.pos.x - 700 / 1920) < 1e-9);
});

test('a display beside the pointer wins over a nearer one that is not', () => {
  const low = { id: 'low', x: 1800, y: 900, width: 800, height: 600 };
  const high = { id: 'high', x: 1900, y: 0, width: 800, height: 600 };
  assert.equal(neighbourDisplay([main, low, high], main, 'right', { x: 1, y: 0.1 }).display.id, 'high');
});

test('hosts that do not report positions never cross', () => {
  const plain = { id: 'a', width: 100, height: 100 };
  assert.equal(neighbourDisplay([plain, { id: 'b', width: 100, height: 100 }], plain, 'right', { x: 1, y: 0 }), null);
});
