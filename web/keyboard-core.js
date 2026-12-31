const letters = (row) => [...row].map((letter) => 'Key' + letter);
const DIGITS = [...'1234567890'].map((digit) => 'Digit' + digit);
const FUNCTION_ROW = Array.from({ length: 12 }, (_, i) => 'F' + (i + 1));
const STRIP = ['Escape', 'Tab', 'ControlLeft', 'AltLeft', 'MetaLeft', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight', 'Hide'];
const bottom = (first, second) => [[first, 1.5], 'Comma', second, ['Space', 4], 'Period', ['Enter', 1.5]];

/**
 * Gboard's pages. Each entry is a key one unit wide, [key, units], or a number for an empty gap.
 * '^' marks the character a key types with Shift.
 */
const PAGES = {
  letters: [
    letters('QWERTYUIOP'),
    [0.5, ...letters('ASDFGHJKL'), 0.5],
    [['ShiftLeft', 1.5], ...letters('ZXCVBNM'), ['Backspace', 1.5]],
    bottom('Symbols', 'Globe'),
  ],
  symbols: [
    ['^Digit2', '^Digit3', '^Digit4', '^Minus', '^Digit7', 'Minus', '^Equal', '^Digit9', '^Digit0', 'Slash'],
    ['Equal', '^Digit5', '^Backslash', 'Backslash', '^BracketLeft', '^BracketRight', 'BracketLeft', 'BracketRight', '^Comma', '^Period'],
    [['More', 1.5], '^Digit8', '^Quote', 'Quote', '^Semicolon', 'Semicolon', '^Digit1', '^Slash', ['Backspace', 1.5]],
    bottom('Letters', 'System'),
  ],
  more: [
    FUNCTION_ROW.slice(0, 10),
    ['Fn', 'CapsLock', 'Home', 'End', 'PageUp', 'PageDown', 'Delete'],
    [['Symbols', 1.5], 'F11', 'F12', '^Backquote', 'Backquote', '^Digit6', '^Digit5', 'Equal', ['Backspace', 1.5]],
    bottom('Letters', 'System'),
  ],
};
/** Without a number row the digits move onto the symbols page, as on Gboard. */
const SYMBOLS_WITH_DIGITS = [DIGITS, PAGES.symbols[0], ...PAGES.symbols.slice(2)];
const MORE_WITHOUT_DIGITS = [
  ['^Backquote', 'Backquote', '^Backslash', 'Backslash', '^BracketLeft', '^BracketRight', 'BracketLeft', 'BracketRight', '^Comma', '^Period'],
  ['Fn', 'CapsLock', 'Home', 'End', 'PageUp', 'PageDown', 'Delete'],
  [['Symbols', 1.5], 'F11', 'F12', '^Digit6', '^Digit5', 'Equal', '^Equal', 'Minus', ['Backspace', 1.5]],
  PAGES.more[3],
];

const holds = (row, characters) => letters(row).map((code, i) => [code, characters[i]]);
/** What holding a key types instead, as on Gboard. */
const HELD = new Map([
  ...holds('QWERTYUIOP', ['^Digit5', 'Backslash', '^Backslash', 'Equal', 'BracketLeft', 'BracketRight', '^Comma', '^Period', '^BracketLeft', '^BracketRight']),
  ...holds('ASDFGHJKL', ['^Digit2', '^Digit3', '^Digit4', '^Minus', '^Digit7', 'Minus', '^Equal', '^Digit9', '^Digit0']),
  ...holds('ZXCVBNM', ['^Digit8', '^Quote', 'Quote', '^Semicolon', 'Semicolon', '^Digit1', '^Slash']),
]);
const HELD_DIGITS = new Map(letters('QWERTYUIOP').map((code, i) => [code, DIGITS[i]]));

/** What fn turns the other keys into. */
export const FN_KEYS = {
  ArrowLeft: 'Home',
  ArrowRight: 'End',
  ArrowUp: 'PageUp',
  ArrowDown: 'PageDown',
  Backspace: 'Delete',
  Minus: 'F11',
  Equal: 'F12',
  ...Object.fromEntries(DIGITS.map((code, i) => [code, 'F' + (i + 1)])),
};

const HEIGHTS = { functions: 0.62, strip: 0.76, digits: 0.84, key: 1 };
const MAX_ROW = 72;
const PORTRAIT_ROW = 52;

function rowsOf({ page = 'letters', functionRow = false, numberRow = true }) {
  const rows = numberRow ? PAGES[page] : { ...PAGES, symbols: SYMBOLS_WITH_DIGITS, more: MORE_WITHOUT_DIGITS }[page];
  return [
    ...(functionRow ? [['functions', page === 'more' ? FUNCTION_ROW.map(() => 1) : FUNCTION_ROW]] : []),
    ['strip', STRIP],
    ...(numberRow ? [['digits', DIGITS]] : []),
    ...rows.map((row) => ['key', row]),
  ];
}
const unitsOf = (rows) => rows.reduce((sum, [kind]) => sum + HEIGHTS[kind], 0);

/** Height of the keyboard docked under a portrait screen, padding not included. */
export function portraitHeight({ available, ...options }) {
  return Math.round(Math.min(available / 2, unitsOf(rowsOf(options)) * PORTRAIT_ROW));
}

/** Key rectangles for a `width` x `height` area, bottom aligned. */
export function layoutKeys({ width, height, ...options }) {
  const rows = rowsOf(options);
  const rowHeight = Math.min(MAX_ROW, height / unitsOf(rows));
  const gap = width / 10 < 32 ? 4 : 5;
  const held = options.numberRow === false ? new Map([...HELD, ...HELD_DIGITS]) : HELD;
  const keys = [];
  let end = height;
  for (const [kind, row] of rows.reverse()) {
    const h = rowHeight * HEIGHTS[kind];
    const cells = row.map((cell) => (typeof cell === 'number' ? [null, cell] : Array.isArray(cell) ? cell : [cell, 1]));
    const unit = width / cells.reduce((sum, [, units]) => sum + units, 0);
    const placed = [];
    let left = 0;
    for (const [code, units] of cells) {
      const w = units * unit;
      if (code) placed.push({ code, row: kind, held: held.get(code), x: left + gap / 2, y: end - h + gap / 2, w: w - gap, h: h - gap });
      left += w;
    }
    keys.unshift(...placed);
    end -= h;
  }
  return keys;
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

/**
 * -ln(chance) of each letter a-z following another, one digit each, measured on English prose.
 * The first row is the start of a word, then one row per letter.
 */
const FOLLOWS = (
  '23333354366334337332443746' + '93338547474232938222446648' + '38662979357247369246258829' +
  '28482682383479259242399949' + '36731756267466269436366959' + '35324456589332745223745358' +
  '36672369298477189364399759' + '35771643399363359334377867' + '27971799299657389454599959' +
  '43344449795331257422949595' + '37571777274775357727257777' + '35761668278584456624486858' +
  '36631669296278359633466929' + '24751889299547229938359969' + '38323528375465359722448948' +
  '55335359555431449243243688' + '27752765396267229243399959' + '77566777777476677667075777' +
  '26441547294534269433345939' + '38461693295556348531386949' + '38562591297478269334395949' +
  '44353549399332739212799596' + '29670979298968499867599779' + '29992862199693299336899989' +
  '16362785288648618752686767' + '75683755497453129523765897' + '23671767277367366567356753'
);
const LETTER_WEIGHT = 0.4;
/** Spread of taps around a key's centre, in key widths and heights. */
const SPREAD_X = 0.36;
const SPREAD_Y = 0.34;
/** Fingers land a little below what they aim at. */
export const TAP_DROP = 0.08;
const MAX_COST = 6;

const isLetter = (code) => /^Key[A-Z]$/.test(code);

const costOf = ({ x, y, w, h }, atX, atY) =>
  ((atX - x - w / 2) / w / SPREAD_X) ** 2 / 2 + ((atY - y - h / 2) / h / SPREAD_Y) ** 2 / 2;

function surprise(previous, code) {
  const row = previous ? previous.charCodeAt(0) - 96 : 0;
  return Number(FOLLOWS[row * 26 + code.charCodeAt(3) - 65]);
}

/**
 * Which letter a tap meant, given the letter before it ('' at the start of a word).
 * The middle of a key always means that key.
 */
function readLetter(keys, x, y, previous) {
  const near = [];
  let centre = null;
  for (const key of keys) {
    const { code } = key;
    if (!isLetter(code)) continue;
    if (Math.abs(x - key.x - key.w / 2) < 0.28 * key.w && Math.abs(y - key.y - key.h / 2) < 0.36 * key.h) centre = code;
    const cost = costOf(key, x, y);
    if (cost < MAX_COST) near.push({ code, cost });
  }
  if (!near.length) return null;
  const total = (tap) => tap.cost + LETTER_WEIGHT * surprise(previous, tap.code);
  return {
    code: centre ?? near.reduce((best, tap) => (total(tap) < total(best) ? tap : best)).code,
    cost: Math.min(...near.map((tap) => tap.cost)),
  };
}

/** A digit in the middle of a word is far more often a letter tapped too high. */
const DIGIT_PENALTY = 1.6;

/** The key a tap meant. `previous` as in `readLetter`. */
export function readTap(keys, x, y, previous) {
  const hit = nearestKey(keys, x, y);
  if (!hit) return null;
  const letter = readLetter(keys, x, y, previous);
  const digit = hit.row === 'digits';
  const mayBeLetter = digit || (previous && hit.code === 'Space');
  const allowance = digit ? DIGIT_PENALTY / (previous ? 1 : 2) : 0;
  if (!isLetter(hit.code) && !(letter && mayBeLetter && letter.cost < costOf(hit, x, y) + allowance)) return hit;
  return keys.find((key) => key.code === letter.code);
}

const MODIFIERS = {
  ShiftLeft: 'ShiftLeft',
  ShiftRight: 'ShiftLeft',
  ControlLeft: 'ControlLeft',
  AltLeft: 'AltLeft',
  MetaLeft: 'MetaLeft',
  Fn: 'Fn',
};
const CHORD = ['ControlLeft', 'AltLeft', 'MetaLeft', 'Fn'];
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
    /** Lifts a tapped (not held) modifier for one key. Returns what puts a locked one back. */
    pause(code) {
      const state = get(code);
      if (state.holds || state.phase === 'off') return () => {};
      const locked = state.phase === 'locked';
      state.phase = 'off';
      lift(code);
      return () => {
        if (!locked) return;
        state.phase = 'locked';
        press(code);
      };
    },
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
    /**
     * Types one character at once, `shifted` or not. A tapped Shift is for letters only:
     * it must not turn the next digit or comma into something else.
     */
    tap(key, shifted = false) {
      mods.liftSpent();
      const resume = key.startsWith('Key') || CHORD.some(mods.active) ? () => {} : mods.pause('ShiftLeft');
      const shift = shifted && !mods.active('ShiftLeft');
      if (shift) wire('down', 'ShiftLeft');
      this.press('tap', key);
      this.release('tap');
      if (shift) wire('up', 'ShiftLeft');
      resume();
    },
    /** A modifier other than Shift is down, so keys are shortcuts and not text. */
    get chord() { return CHORD.some(mods.active); },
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
