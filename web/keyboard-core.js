const letters = (row) => [...row].map((letter) => 'Key' + letter);
const DIGITS = [...'1234567890'].map((digit) => 'Digit' + digit);
const FUNCTION_ROW = Array.from({ length: 12 }, (_, i) => 'F' + (i + 1));

// Each entry is a key one unit wide, [key, units], or a number for an empty gap.
const WIDE = {
  units: 12,
  fn: {},
  rows: [
    [['Escape', 1.5], ['Tab', 1.5], 'CapsLock', 'Globe', 'Backquote', 'Backslash', 'Semicolon', 'Minus', 'Equal', 'System', 'Hide'],
    [...DIGITS, ['Backspace', 2]],
    [...letters('QWERTYUIOP'), 'BracketLeft', 'BracketRight'],
    [0.5, ...letters('ASDFGHJKL'), 'Quote', ['Enter', 1.5]],
    ['ShiftLeft', ...letters('ZXCVBNM'), 'Comma', 'Period', 'Slash', 'ShiftRight'],
    ['Fn', 'ControlLeft', 'AltLeft', 'MetaLeft', ['Space', 4], 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'],
  ],
};
const COMPACT = {
  units: 10,
  fn: { Tab: 'CapsLock' },
  rows: [
    ['Escape', 'Tab', ...['Globe', 'Backquote', 'Backslash', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'System', 'Hide'].map((code) => [code, 8 / 9])],
    DIGITS,
    letters('QWERTYUIOP'),
    [0.5, ...letters('ASDFGHJKL'), 0.5],
    [['ShiftLeft', 1.5], ...letters('ZXCVBNM'), ['Backspace', 1.5]],
    ['Semicolon', 'Quote', 'Comma', 'Period', 'Slash', ...['ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'].map((code) => [code, 1.25])],
    ['Fn', 'ControlLeft', 'AltLeft', 'MetaLeft', ['Space', 4], ['Enter', 2]],
  ],
};

const FN_KEYS = {
  ArrowLeft: 'Home',
  ArrowRight: 'End',
  ArrowUp: 'PageUp',
  ArrowDown: 'PageDown',
  Backspace: 'Delete',
  Minus: 'F11',
  Equal: 'F12',
  ...Object.fromEntries(DIGITS.map((code, i) => [code, 'F' + (i + 1)])),
};

const WIDE_MIN_LANDSCAPE = 372;
const WIDE_MIN_PORTRAIT = 560;
const FUNCTION_ROW_HEIGHT = 0.62;
const MAX_ROW = 72;
const PORTRAIT_ROW = 52;

const pickLayout = (width, portrait) => (width >= (portrait ? WIDE_MIN_PORTRAIT : WIDE_MIN_LANDSCAPE) ? WIDE : COMPACT);
const rowUnits = (layout, functionRow) => layout.rows.length + (functionRow ? FUNCTION_ROW_HEIGHT : 0);

/** Height of the keyboard docked under a portrait screen, padding not included. */
export function portraitHeight({ width, available, functionRow }) {
  return Math.round(Math.min(available / 2, rowUnits(pickLayout(width, true), functionRow) * PORTRAIT_ROW));
}

/** Key rectangles for a `width` x `height` area, bottom aligned. */
export function layoutKeys({ width, height, portrait = false, functionRow = true }) {
  const layout = pickLayout(width, portrait);
  const rowHeight = Math.min(MAX_ROW, height / rowUnits(layout, functionRow));
  const gap = width / layout.units < 32 ? 4 : 5;
  const rows = functionRow ? [FUNCTION_ROW, ...layout.rows] : layout.rows;
  const keys = [];
  let bottom = height;
  for (let i = rows.length - 1; i >= 0; i--) {
    const cells = rows[i].map((cell) => (typeof cell === 'number' ? [null, cell] : Array.isArray(cell) ? cell : [cell, 1]));
    const unit = width / cells.reduce((sum, [, units]) => sum + units, 0);
    const h = functionRow && i === 0 ? rowHeight * FUNCTION_ROW_HEIGHT : rowHeight;
    let left = 0;
    for (const [code, units] of cells) {
      const w = units * unit;
      if (code) keys.push({ code, x: left + gap / 2, y: bottom - h + gap / 2, w: w - gap, h: h - gap });
      left += w;
    }
    bottom -= h;
  }
  return { keys: keys.reverse(), fn: { ...FN_KEYS, ...layout.fn } };
}

const REACH = 28;

/** The key under a point, or the closest one within reach, so gaps between keys never swallow a tap. */
export function nearestKey(keys, x, y) {
  let best = null;
  let bestDistance = REACH * REACH;
  for (const key of keys) {
    const dx = Math.max(key.x - x, 0, x - key.x - key.w);
    const dy = Math.max(key.y - y, 0, y - key.y - key.h);
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      best = key;
      bestDistance = distance;
    }
  }
  return best;
}

const MODIFIERS = {
  ShiftLeft: 'ShiftLeft',
  ShiftRight: 'ShiftLeft',
  ControlLeft: 'ControlLeft',
  AltLeft: 'AltLeft',
  MetaLeft: 'MetaLeft',
  Fn: 'Fn',
};
const DOUBLE_TAP_MS = 350;
const TAP_MS = 500;

/**
 * Tap to arm for one key, double tap to lock, hold for a chord. In 'hold' mode only holding counts.
 * `press` and `lift` put the modifier on the wire; a used one-shot stays down until its key comes up.
 */
export function createModifiers({ mode, press, lift, now = () => performance.now() }) {
  const states = new Map();
  let spent = [];

  const get = (code) => {
    if (!states.has(code)) states.set(code, { phase: 'off', holds: 0, used: false, at: 0, armedAt: -Infinity });
    return states.get(code);
  };
  const isActive = (state) => state.holds > 0 || state.phase !== 'off';

  function liftSpent() {
    const codes = spent;
    spent = [];
    for (const code of codes) lift(code);
  }

  return {
    down(code) {
      const state = get(code);
      if (state.holds++ > 0) return;
      state.used = false;
      state.at = now();
      if (state.phase !== 'off') return;
      if (spent.includes(code)) spent = spent.filter((other) => other !== code);
      else press(code);
    },
    up(code) {
      const state = get(code);
      if (!state.holds || --state.holds > 0) return;
      const was = state.phase;
      const time = now();
      state.phase = 'off';
      if (mode() === 'sticky' && !state.used) {
        if (was === 'off' && time - state.at < TAP_MS) {
          state.phase = 'armed';
          state.armedAt = time;
        } else if (was === 'armed' && state.at - state.armedAt < DOUBLE_TAP_MS) {
          state.phase = 'locked';
        }
      }
      if (state.phase === 'off') lift(code);
    },
    /** Call before a key goes down, so an earlier one-shot cannot leak into it. */
    use() {
      liftSpent();
      for (const [code, state] of states) {
        if (state.holds) state.used = true;
        else if (state.phase === 'armed') {
          state.phase = 'off';
          spent.push(code);
        }
      }
    },
    liftSpent,
    phase(code) {
      const state = states.get(code);
      return !state || !isActive(state) ? 'off' : state.holds && state.phase === 'off' ? 'held' : state.phase;
    },
    active: (code) => Boolean(states.get(code) && isActive(states.get(code))),
    /** Forgets everything without touching the wire. */
    reset() {
      states.clear();
      spent = [];
    },
    /** Lifts whatever is down. */
    release() {
      liftSpent();
      const codes = [...states].filter(([, state]) => isActive(state)).map(([code]) => code);
      states.clear();
      for (const code of codes) lift(code);
    },
  };
}

const REPEAT_DELAY_MS = 420;
const REPEAT_EVERY_MS = 45;
const NO_REPEAT = new Set(['Escape']);

/**
 * Turns finger presses into key downs and ups. `send(action, code, { caps, repeat })` reaches the wire.
 * Pointers are independent, so overlapping presses keep their order.
 */
export function createKeyEngine({ send, modifierMode, repeats, now, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const pointers = new Map();
  let caps = false;
  let fnOnWire = false;
  let repeating = null;

  const wire = (action, code, repeat = false) => send(action, code, { caps, repeat });
  const mods = createModifiers({
    mode: modifierMode,
    now,
    // Most fn combinations are keys of their own, so fn itself only goes out when one is not.
    press: (code) => { if (code !== 'Fn') wire('down', code); },
    lift: (code) => {
      if (code !== 'Fn') wire('up', code);
      else if (fnOnWire) {
        fnOnWire = false;
        wire('up', 'Fn');
      }
    },
  });

  function stopRepeat() {
    if (repeating) clearTimer(repeating.timer);
    repeating = null;
  }
  function startRepeat(code) {
    stopRepeat();
    if (!repeats() || NO_REPEAT.has(code)) return;
    const run = { code, timer: 0 };
    const tick = () => {
      if (repeating !== run) return;
      run.timer = setTimer(tick, REPEAT_EVERY_MS);
      wire('down', code, true);
    };
    run.timer = setTimer(tick, REPEAT_DELAY_MS);
    repeating = run;
  }

  function letGo(entry) {
    if (entry.modifier) {
      mods.up(entry.modifier);
      return;
    }
    if (!entry.code) return;
    if (repeating?.code === entry.code) stopRepeat();
    wire('up', entry.code);
    if (entry.latest) mods.liftSpent();
  }

  return {
    press(id, key, fn = {}) {
      if (pointers.has(id)) this.release(id);
      const modifier = MODIFIERS[key];
      if (modifier) {
        pointers.set(id, { key, modifier });
        mods.down(modifier);
        return;
      }
      const layered = mods.active('Fn');
      const code = (layered && fn[key]) || key;
      const entry = { key, code, latest: true };
      for (const [other, held] of pointers) {
        held.latest = false;
        if (held.code === code) {
          pointers.set(other, { key: held.key });
          wire('up', code);
        }
      }
      mods.use();
      pointers.set(id, entry);
      if (code === 'CapsLock') {
        entry.code = '';
        caps = !caps;
        mods.liftSpent();
        return;
      }
      if (layered && code === key && !fnOnWire) {
        fnOnWire = true;
        wire('down', 'Fn');
      }
      wire('down', code);
      startRepeat(code);
    },
    release(id) {
      const entry = pointers.get(id);
      if (!entry) return;
      pointers.delete(id);
      letGo(entry);
    },
    /** A click used the armed modifiers. */
    clicked() {
      mods.use();
      mods.liftSpent();
    },
    releaseAll() {
      stopRepeat();
      const codes = [...pointers.values()].map((entry) => entry.code).filter(Boolean);
      pointers.clear();
      for (const code of codes) wire('up', code);
      mods.release();
    },
    /** The wire was already released by someone else. */
    forget() {
      stopRepeat();
      pointers.clear();
      fnOnWire = false;
      mods.reset();
    },
    phase: mods.phase,
    pressed: () => new Set([...pointers.values()].map((entry) => entry.key)),
    get caps() { return caps; },
    get idle() { return pointers.size === 0; },
  };
}
