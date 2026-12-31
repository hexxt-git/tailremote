import assert from 'node:assert/strict';
import test from 'node:test';
import { EXTRAS, LAYOUT_IDS, controlsOf, layoutOf, place, pushedKeys, takesExtra } from '../web/layouts.js';

// 360 by 320 is the size everything scales down from.
const SCREENS = [[360, 320], [360, 640], [412, 915], [640, 360], [915, 412]];

const NAMES = Object.keys(EXTRAS);
const EVERY_MIX = Array.from({ length: 2 ** NAMES.length }, (_, bits) => NAMES.filter((_, i) => bits & (1 << i)));

test('every layout has room for every extra it does not already have', () => {
  for (const id of LAYOUT_IDS) {
    // The page draws its own Spaces stick.
    const wanted = layoutOf(id).page ? ['talkButton'] : NAMES.filter((name) => takesExtra(id, name));
    assert.equal(controlsOf(id, NAMES).length, (layoutOf(id).controls ?? []).length + wanted.length, id);
  }
  assert.ok(takesExtra('desktop.mouse', 'spacesStick') && !takesExtra('desktop.mouse', 'rightClick'));
  assert.ok(!takesExtra('desktop.spaces', 'spacesStick') && !takesExtra('shooter.drag', 'rightClick'));
});

test('no control overlaps another or leaves the screen, on small and large phones, either way round', () => {
  for (const id of LAYOUT_IDS) for (const mix of EVERY_MIX) {
    const controls = controlsOf(id, mix);
    for (const [width, height] of SCREENS) {
      for (const mirror of [false, true]) {
        const boxes = controls.map((control) => place(control, { width, height, mirror }));
        const where = `${id} at ${width}x${height}${mirror ? ' mirrored' : ''}`;
        boxes.forEach((a, i) => {
          assert.ok(a.x >= 0 && a.y >= 40 && a.x + a.w <= width && a.y + a.h <= height, `${where}: ${i} is outside`);
          boxes.slice(i + 1).forEach((b, j) => {
            const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
            const round = Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2) >= (Math.min(a.w, a.h) + Math.min(b.w, b.h)) / 2 &&
              a.w === a.h && b.w === b.h;
            assert.ok(apart || round, `${where}: ${i} touches ${i + 1 + j}`);
          });
        });
      }
    }
  }
});

test('every layout can open the keyboard', () => {
  for (const id of LAYOUT_IDS) {
    const { page, controls } = layoutOf(id);
    assert.ok(page || controls.some((control) => control[4].type === 'keyboard'), id);
  }
});

test('a pushed stick holds one key, or two on a diagonal', () => {
  const wasd = ['W', 'A', 'S', 'D'];
  const pushed = (dx, dy) => pushedKeys(wasd, dx, dy, 10).sort().join('');
  assert.equal(pushed(5, 5), '');
  assert.equal(pushed(0, -40), 'W');
  assert.equal(pushed(40, -40), 'DW');
  assert.equal(pushed(40, 0), 'D');
  assert.equal(pushed(40, 40), 'DS');
  assert.equal(pushed(0, 40), 'S');
  assert.equal(pushed(-40, 40), 'AS');
  assert.equal(pushed(-40, 0), 'A');
  assert.equal(pushed(-40, -0.001), 'A');
  assert.equal(pushed(-40, -40), 'AW');
});

test('a steering stick only goes left and right', () => {
  const steer = (dx, dy) => pushedKeys([null, 'A', null, 'D'], dx, dy, 10).join('');
  assert.equal(steer(20, -60), 'D');
  assert.equal(steer(-20, 60), 'A');
});
