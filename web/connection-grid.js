export const COLS = 15;
export const ROWS = 9;

const FRAME_MS = 1000 / 30;
const EASE_PER_SECOND = 9;
const MID_X = (COLS - 1) / 2;
const MID_Y = (ROWS - 1) / 2;
const GREY = [113, 113, 122];
/** Dots at rest, lit, and at their brightest. */
const COLOURS = {
  dark: [[39, 39, 42], [59, 130, 246], [147, 197, 253]],
  light: [[214, 214, 220], [59, 130, 246], [29, 78, 216]],
};
const STILL = new Set(['play', 'failed', 'done']);

const clamp = (value) => Math.min(1, Math.max(0, value));
const smooth = (from, to, value) => {
  const x = clamp((value - from) / (to - from));
  return x * x * (3 - 2 * x);
};
const mix = (from, to, amount) => from.map((channel, i) => channel + (to[i] - channel) * amount);

// XOR of the distances to a drifting centre draws symmetric figures that keep changing.
function weave(x, y, time) {
  const a = Math.round(Math.abs(x - MID_X) + 3 * Math.sin(time * 0.5));
  const b = Math.round(Math.abs(y - MID_Y) + 3 * Math.cos(time * 0.4));
  return 0.5 + 0.5 * Math.sin((a ^ b) * 0.9 - time * 2.4);
}

function radar(x, y, time) {
  const turn = 2 * Math.PI;
  const angle = Math.atan2((y - MID_Y) * 1.3, x - MID_X);
  const behind = (((time * 2.2 - angle) % turn) + turn) % turn;
  const ring = Math.abs(Math.hypot(x - MID_X, (y - MID_Y) * 1.3) - 5) < 0.6 ? 0.22 : 0;
  return x === MID_X && y === MID_Y ? 1 : Math.max(1 - behind / 1.9, ring);
}

const TRAIL = 16;
function trail(x, y, time) {
  let level = 0;
  for (let i = 0; i < TRAIL; i++) {
    const at = time * 1.7 - i * 0.075;
    const near = 1.25 - Math.hypot(x - MID_X - 6 * Math.sin(at), y - MID_Y - 3.4 * Math.sin(2 * at));
    level = Math.max(level, (1 - i / TRAIL) * near);
  }
  return clamp(level);
}

const LIFE_BEAT = 0.3;
const LIFE_BEATS = 26;

/** One step of Conway's Game of Life on a grid that wraps around. */
export function lifeStep(cells) {
  return cells.map((alive, i) => {
    let around = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx || dy) around += cells[((Math.floor(i / COLS) + dy + ROWS) % ROWS) * COLS + ((i % COLS) + dx + COLS) % COLS];
      }
    }
    return Number(around === 3 || (alive === 1 && around === 2));
  });
}

function createLife() {
  let cells = [];
  let beat = -1;
  let age = 0;
  const seed = () => {
    age = 0;
    cells = Array.from({ length: COLS * ROWS }, () => Number(Math.random() < 0.36));
    for (let i = 0; i < cells.length; i++) if (i % COLS > MID_X) cells[i] = cells[i + COLS - 1 - 2 * (i % COLS)];
  };
  return (x, y, time) => {
    const now = Math.floor(time / LIFE_BEAT);
    if (now !== beat) {
      beat = now;
      const next = lifeStep(cells);
      if (++age > LIFE_BEATS || next.every((cell, i) => cell === cells[i])) seed();
      else cells = next;
    }
    return cells[y * COLS + x] ? 0.92 : 0.04;
  };
}

const PATTERNS = [
  () => (x, y, time) => smooth(0.35, 1, weave(x, y, time)),
  () => radar,
  () => trail,
  createLife,
];
export const PATTERN_COUNT = PATTERNS.length;
export const createPattern = (index) => PATTERNS[index]();

/** How lit a cell is, 0 to 1. `time` and `since` (time in this state) are in seconds. */
export function cellLevel(state, x, y, time, since, pattern) {
  const dx = Math.abs(x - MID_X);
  const dy = Math.abs(y - MID_Y);
  switch (state) {
    case 'search':
      return 0.6 * pattern(x, y, time);
    case 'connect':
      return pattern(x, y, time);
    case 'ready': {
      const filled = smooth(0, 2.5, since * 8 - Math.hypot(dx, dy * 1.5));
      return Math.max(filled * (0.62 + 0.38 * weave(x, y, time)), pattern(x, y, time));
    }
    case 'wait':
      return 0.5 * smooth(0.1, 1, 0.5 + 0.5 * Math.sin(Math.hypot(dx, dy) * 0.7 - time * 1.5));
    case 'play':
      return x >= 5 && x - 5 <= (3.2 - dy) * 1.6 ? 0.85 : 0;
    case 'failed':
      return (dx >= 5 && dy <= 1) || (dx >= 2 && dy === 0) ? 1 : 0;
    default:
      return 1;
  }
}

/** Draws the connection screen's cell grid. `set(state)` moves it to another state. */
export function createConnectionGrid(canvas) {
  const context = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const short = matchMedia('(max-height: 480px)');
  const levels = new Float32Array(COLS * ROWS);
  let pattern = createPattern(Math.floor(Math.random() * PATTERN_COUNT));
  let state = 'search';
  let since = 0;
  let last = 0;
  let frame = 0;
  let grey = 0;
  let joined = 0;

  function draw() {
    const cell = Math.round((short.matches ? 9 : 12) * devicePixelRatio);
    if (canvas.width !== cell * COLS) {
      canvas.width = cell * COLS;
      canvas.height = cell * ROWS;
    }
    canvas.style.width = canvas.width / devicePixelRatio + 'px';
    context.clearRect(0, 0, canvas.width, canvas.height);
    const [off, accent, brightest] = COLOURS[document.documentElement.dataset.theme] ?? COLOURS.dark;
    const lit = mix(accent, GREY, grey);
    const peak = mix(brightest, lit, Math.max(grey, joined));
    for (let i = 0; i < levels.length; i++) {
      const level = levels[i];
      const color = level < 0.75 ? mix(off, lit, level / 0.75) : mix(lit, peak, (level - 0.75) * 2);
      const size = cell * (0.24 + 0.58 * level + 0.18 * level * joined);
      const inset = (cell - size) / 2;
      context.fillStyle = `rgb(${color.map(Math.round)})`;
      context.beginPath();
      context.roundRect((i % COLS) * cell + inset, Math.floor(i / COLS) * cell + inset, size, size, size * 0.28 * (1 - joined));
      context.fill();
    }
  }

  // Returns whether anything is still moving.
  function advance(now, seconds) {
    const step = reduced.matches ? 1 : 1 - Math.exp(-seconds * EASE_PER_SECOND);
    const time = reduced.matches ? 2.7 : now / 1000;
    since = reduced.matches ? 9 : since + seconds;
    let moving = 0;
    for (let i = 0; i < levels.length; i++) {
      const change = cellLevel(state, i % COLS, Math.floor(i / COLS), time, since, pattern) - levels[i];
      moving = Math.max(moving, Math.abs(change));
      levels[i] += change * step;
    }
    grey += ((state === 'failed' ? 1 : 0) - grey) * step;
    joined += ((state === 'done' ? 1 : 0) - joined) * step;
    return !reduced.matches && (!STILL.has(state) || moving > 0.004);
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now - last < FRAME_MS - 2) return;
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    const moving = advance(now, seconds);
    draw();
    if (!moving) stop();
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  function start() {
    if (!frame && document.visibilityState === 'visible') frame = requestAnimationFrame(tick);
  }

  document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? start() : stop()));
  for (const query of [reduced, short]) query.addEventListener('change', start);
  start();

  return {
    set(next) {
      if (next === state) return;
      if (STILL.has(state)) pattern = createPattern(Math.floor(Math.random() * PATTERN_COUNT));
      state = next;
      since = 0;
      start();
    },
  };
}
