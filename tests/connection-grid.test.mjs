import assert from 'node:assert/strict';
import test from 'node:test';
import { COLS, PATTERN_COUNT, ROWS, cellLevel, createPattern, lifeStep } from '../web/connection-grid.js';

test('every pattern stays in range and keeps moving', () => {
  for (let index = 0; index < PATTERN_COUNT; index++) {
    const pattern = createPattern(index);
    const frames = [0, 1, 2].map((time) => {
      const levels = [];
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) levels.push(cellLevel('connect', x, y, time, time, pattern));
      return levels;
    });
    for (const level of frames.flat()) assert.ok(level >= 0 && level <= 1, `pattern ${index}: ${level}`);
    assert.notDeepEqual(frames[0], frames[1], `pattern ${index}`);
    assert.ok(frames.some((levels) => Math.max(...levels) > 0.5), `pattern ${index} is lit`);
  }
});

test('a blinker turns in the game of life', () => {
  const at = (x, y) => y * COLS + x;
  const cells = Array(COLS * ROWS).fill(0);
  for (const x of [4, 5, 6]) cells[at(x, 4)] = 1;
  const next = lifeStep(cells);
  assert.deepEqual(next.flatMap((alive, i) => (alive ? [i] : [])), [at(5, 3), at(5, 4), at(5, 5)]);
});
