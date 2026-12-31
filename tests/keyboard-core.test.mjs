import assert from 'node:assert/strict';
import test from 'node:test';
import { FN_KEYS, createKeyEngine, layoutKeys, nearestKey, portraitHeight, readTap } from '../web/keyboard-core.js';

const SIZES = [
  { name: '915x412 split', width: 440, height: 400 },
  { name: '640x360 split', width: 308, height: 348 },
  { name: '412x915 docked', width: 400, height: 388, portrait: true },
  { name: '360x640 docked', width: 348, height: 308, portrait: true },
  { name: 'tablet docked', width: 780, height: 420, portrait: true },
];
const PAGES = ['letters', 'symbols', 'more'];
const shiftOf = (code) => (code.startsWith('^') ? code.slice(1) + ' shifted' : code);
const MUST_REACH = [
  ...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => 'Key' + c),
  ...[...'0123456789'].flatMap((c) => ['Digit' + c, '^Digit' + c]),
  ...['Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Backquote', 'Slash'].flatMap((c) => [c, '^' + c]),
  'Comma', 'Period', '^Comma', '^Period',
  'Escape', 'Tab', 'Enter', 'Backspace', 'Space', 'ShiftLeft', 'ControlLeft', 'AltLeft', 'MetaLeft', 'Fn', 'Globe', 'CapsLock',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'Delete', 'F1', 'F10', 'F11', 'F12', 'System', 'Hide',
];

for (const { name, ...size } of SIZES) for (const numberRow of [true, false]) for (const functionRow of [true, false]) {
  test(`${name}, digits ${numberRow}, function keys ${functionRow}: every character can be typed and no keys overlap`, () => {
    const reachable = new Set();
    for (const page of PAGES) {
      const keys = layoutKeys({ ...size, page, numberRow, functionRow });
      const codes = keys.map((key) => key.code);
      assert.equal(new Set(codes).size, codes.length, page);
      for (const code of codes) reachable.add(shiftOf(code));
      for (const [i, a] of keys.entries()) {
        assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= size.width + 0.01 && a.y + a.h <= size.height + 0.01, a.code);
        for (const b of keys.slice(i + 1)) {
          assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, a.code + ' ' + b.code);
        }
      }
    }
    for (const code of [...reachable]) if (FN_KEYS[code]) reachable.add(FN_KEYS[code]);
    for (const code of MUST_REACH) assert.ok(reachable.has(shiftOf(code)), code);
  });
}

test('letters sit where Gboard has them', () => {
  for (const size of SIZES) {
    const keys = layoutKeys(size);
    const at = (code) => keys.find((key) => key.code === code);
    assert.ok(Math.abs(at('KeyQ').w + 5 - size.width / 10) < 1.1);
    assert.ok(Math.abs(at('KeyA').x - at('KeyQ').x - size.width / 20) < 0.01);
    assert.ok(Math.abs(at('KeyZ').x - at('KeyQ').x - size.width * 0.15) < 0.01);
    const bottom = keys.filter((key) => key.y === at('Space').y).map((key) => key.code);
    assert.deepEqual(bottom, ['Symbols', 'Comma', 'Globe', 'Space', 'Period', 'Enter']);
  }
});

const keys = layoutKeys({ width: 404, height: 291 });
const aim = (char, dx = 0, dy = 0, previous = '') => {
  const { x, y, w, h } = keys.find((key) => key.code === 'Key' + char.toUpperCase());
  return readTap(keys, x + w * (0.5 + dx), y + h * (0.5 + dy), previous).code;
};

test('the middle of a key always means that key', () => {
  for (const char of 'abcdefghijklmnopqrstuvwxyz') {
    for (const previous of ['', 'q', 'e', 't']) assert.equal(aim(char, 0.2, 0.2, previous), 'Key' + char.toUpperCase());
  }
});

test('a tap between two letters goes to the one that usually follows', () => {
  assert.equal(aim('y', 0.52, 0, 'q'), 'KeyU');
  assert.equal(aim('g', 0.52, 0, 't'), 'KeyH');
});

test('a tap just above a letter is still that letter inside a word', () => {
  assert.equal(aim('t', 0, -0.62, 's'), 'KeyT');
  assert.equal(aim('t', 0, -0.95, 's'), 'Digit5');
  assert.equal(aim('t', 0, -0.8), 'Digit5');
});

test('the docked keyboard takes at most half the screen', () => {
  assert.equal(portraitHeight({ available: 640, functionRow: true }), 320);
  assert.ok(portraitHeight({ available: 915, functionRow: true }) < 458);
});

test('a tap between keys goes to the closest one', () => {
  const keys = layoutKeys(SIZES[0]);
  const by = (code) => keys.find((key) => key.code === code);
  const q = by('KeyQ');
  const w = by('KeyW');
  assert.equal(nearestKey(keys, q.x + q.w + 1, q.y + 10).code, 'KeyQ');
  assert.equal(nearestKey(keys, w.x - 1, w.y + 10).code, 'KeyW');
  const a = by('KeyA');
  assert.equal(nearestKey(keys, a.x - 14, a.y + a.h / 2).code, 'KeyA');
  const tall = layoutKeys({ width: 440, height: 900 });
  assert.equal(nearestKey(tall, 100, 20), null);
  for (let x = 0; x <= 440; x += 3) for (let y = 0; y <= 400; y += 3) assert.ok(nearestKey(keys, x, y));
});

function rig({ mode = 'sticky', repeat = false } = {}) {
  const sent = [];
  const timers = new Map();
  let time = 0;
  let nextTimer = 1;
  const engine = createKeyEngine({
    send: (action, code, { caps, repeat: again }) => sent.push((action === 'down' ? '+' : '-') + code + (caps ? '^' : '') + (again ? '*' : '')),
    modifierMode: () => mode,
    repeats: () => repeat,
    now: () => time,
    setTimer: (run, delay) => { timers.set(nextTimer, { run, at: time + delay }); return nextTimer++; },
    clearTimer: (id) => timers.delete(id),
  });
  const wait = (ms) => {
    const end = time + ms;
    for (;;) {
      const due = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      time = due[1].at;
      due[1].run();
    }
    time = end;
  };
  let finger = 0;
  return {
    engine,
    wait,
    down: (key) => { engine.press(++finger, key, FN_KEYS); return finger; },
    up: (id) => engine.release(id),
    tap(key) { const id = this.down(key); wait(40); this.up(id); wait(40); },
    sent: () => sent.splice(0).join(' '),
  };
}

test('overlapping presses keep every key in order', () => {
  const r = rig();
  const t = r.down('KeyT');
  const h = r.down('KeyH');
  r.up(t);
  const e = r.down('KeyE');
  r.up(h);
  r.up(e);
  assert.equal(r.sent(), '+KeyT +KeyH -KeyT +KeyE -KeyH -KeyE');
});

test('two fingers on one key type it twice', () => {
  const r = rig();
  const a = r.down('KeyL');
  const b = r.down('KeyL');
  r.up(a);
  r.up(b);
  assert.equal(r.sent(), '+KeyL -KeyL +KeyL -KeyL');
});

test('a tapped shift applies to one key only, even with overlap', () => {
  const r = rig();
  r.tap('ShiftLeft');
  assert.equal(r.engine.phase('ShiftLeft'), 'armed');
  const a = r.down('KeyA');
  assert.equal(r.engine.phase('ShiftLeft'), 'off');
  const b = r.down('KeyB');
  r.up(a);
  r.up(b);
  assert.equal(r.sent(), '+ShiftLeft +KeyA -ShiftLeft +KeyB -KeyA -KeyB');
});

test('a tapped shift is for letters, not for the digit after it', () => {
  const r = rig();
  r.tap('ShiftLeft');
  r.engine.tap('Digit4');
  assert.equal(r.sent(), '+ShiftLeft -ShiftLeft +Digit4 -Digit4');
  r.tap('ShiftLeft');
  r.tap('ShiftLeft');
  r.sent();
  r.engine.tap('Digit4');
  r.engine.tap('KeyA');
  assert.equal(r.sent(), '-ShiftLeft +Digit4 -Digit4 +ShiftLeft +KeyA -KeyA');
});

test('symbols bring their own shift, once', () => {
  const r = rig();
  r.engine.tap('Digit2', true);
  assert.equal(r.sent(), '+ShiftLeft +Digit2 -Digit2 -ShiftLeft');
  const shift = r.down('ShiftLeft');
  r.engine.tap('Digit2', true);
  r.up(shift);
  assert.equal(r.sent(), '+ShiftLeft +Digit2 -Digit2 -ShiftLeft');
});

test('several armed modifiers make one shortcut', () => {
  const r = rig();
  r.tap('MetaLeft');
  r.tap('ShiftLeft');
  r.tap('Digit4');
  assert.equal(r.sent(), '+MetaLeft +ShiftLeft +Digit4 -Digit4 -MetaLeft -ShiftLeft');
});

test('double tap locks, another tap unlocks', () => {
  const r = rig();
  r.tap('ShiftRight');
  r.tap('ShiftLeft');
  assert.equal(r.engine.phase('ShiftLeft'), 'locked');
  r.tap('KeyA');
  r.tap('KeyB');
  r.tap('ShiftLeft');
  assert.equal(r.engine.phase('ShiftLeft'), 'off');
  assert.equal(r.sent(), '+ShiftLeft +KeyA -KeyA +KeyB -KeyB -ShiftLeft');
});

test('a slow second tap disarms', () => {
  const r = rig();
  r.tap('MetaLeft');
  r.wait(600);
  r.tap('MetaLeft');
  assert.equal(r.engine.phase('MetaLeft'), 'off');
  assert.equal(r.sent(), '+MetaLeft -MetaLeft');
});

test('holding a modifier works as a chord in both modes', () => {
  for (const mode of ['sticky', 'hold']) {
    const r = rig({ mode });
    const cmd = r.down('MetaLeft');
    r.tap('Tab');
    r.tap('Tab');
    r.up(cmd);
    assert.equal(r.engine.phase('MetaLeft'), 'off');
    assert.equal(r.sent(), '+MetaLeft +Tab -Tab +Tab -Tab -MetaLeft');
  }
});

test('hold mode never arms, and a long press alone does not either', () => {
  const r = rig({ mode: 'hold' });
  r.tap('ShiftLeft');
  assert.equal(r.engine.phase('ShiftLeft'), 'off');
  const sticky = rig();
  const id = sticky.down('ShiftLeft');
  sticky.wait(800);
  sticky.up(id);
  assert.equal(sticky.engine.phase('ShiftLeft'), 'off');
});

test('fn turns arrows, delete and digits into their other keys', () => {
  const r = rig();
  r.tap('Fn');
  r.tap('ArrowUp');
  r.tap('ArrowUp');
  const fn = r.down('Fn');
  r.tap('Backspace');
  r.tap('Digit5');
  r.up(fn);
  assert.equal(r.sent(), '+PageUp -PageUp +ArrowUp -ArrowUp +Delete -Delete +F5 -F5');
});

test('fn with a letter reaches the Mac as fn', () => {
  const r = rig();
  r.tap('Fn');
  r.tap('KeyF');
  assert.equal(r.sent(), '+Fn +KeyF -KeyF -Fn');
});

test('caps lock marks keys instead of being sent', () => {
  const r = rig();
  r.tap('CapsLock');
  r.tap('KeyA');
  r.tap('CapsLock');
  r.tap('KeyA');
  assert.equal(r.sent(), '+KeyA^ -KeyA^ +KeyA -KeyA');
});

test('the newest held key repeats until it is lifted', () => {
  const r = rig({ repeat: true });
  const a = r.down('ArrowLeft');
  r.wait(300);
  const b = r.down('ArrowRight');
  r.wait(420 + 45);
  r.up(b);
  r.wait(500);
  r.up(a);
  assert.equal(r.sent(), '+ArrowLeft +ArrowRight +ArrowRight* +ArrowRight* -ArrowRight -ArrowLeft');
});

test('release all lifts keys, chords, one-shots and locks, and late lifts do nothing', () => {
  const r = rig({ repeat: true });
  r.tap('ControlLeft');
  r.tap('ControlLeft');
  r.tap('AltLeft');
  const cmd = r.down('MetaLeft');
  const a = r.down('KeyA');
  r.sent();
  r.engine.releaseAll();
  assert.equal(r.sent().split(' ').sort().join(' '), '-AltLeft -ControlLeft -KeyA -MetaLeft');
  r.up(a);
  r.up(cmd);
  r.wait(2000);
  assert.equal(r.sent(), '');
  assert.ok(r.engine.idle);
});

test('forget drops all state without sending', () => {
  const r = rig({ repeat: true });
  const shift = r.down('ShiftLeft');
  const a = r.down('KeyA');
  r.sent();
  r.engine.forget();
  r.up(a);
  r.up(shift);
  r.wait(2000);
  assert.equal(r.engine.phase('ShiftLeft'), 'off');
  assert.equal(r.sent(), '');
});

test('a click uses up armed modifiers but not held ones', () => {
  const r = rig();
  r.tap('MetaLeft');
  const shift = r.down('ShiftLeft');
  r.engine.clicked();
  assert.equal(r.engine.phase('MetaLeft'), 'off');
  assert.equal(r.engine.phase('ShiftLeft'), 'held');
  r.up(shift);
  assert.equal(r.sent(), '+MetaLeft +ShiftLeft -MetaLeft -ShiftLeft');
});
