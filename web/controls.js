import { clickHaptic } from './haptics.js';
import { t } from './i18n.js';
import { EXTRAS, LAYOUTS, controlsOf, layoutOf, pushedKeys } from './layouts.js';
import { getSetting, onSetting } from './settings.js';

const FIRE_PX = 22;
const REARM_PX = 10;
const REPEAT_AFTER_MS = 700;
const REPEAT_EVERY_MS = 550;
const TAP_MS = 220;
const POINTER_SPEED = 780;
const SCROLL_SPEED = 1100;
const LOOK_SPEED = 900;
/** Games look at the keyboard 20 times a second or more, and take two presses within 350 ms as a double tap. */
const TAP_AGAIN_MS = 80;
const FIRST_TAP_MS = 180;

const grab = (node, event) => {
  event.preventDefault();
  event.stopPropagation();
  try { node.setPointerCapture(event.pointerId); } catch {}
};

/** Direction of a push, or null near a diagonal, where a guess would often be wrong. */
export function pushDirection(dx, dy) {
  const wide = Math.abs(dx);
  const tall = Math.abs(dy);
  if (Math.max(wide, tall) < Math.min(wide, tall) * 1.35) return null;
  return wide > tall ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
}

/** Speed share for a stick pushed `distance` out of `radius`: a small dead zone, then ever faster. */
export function stickSpeed(distance, radius) {
  const push = Math.min(1, Math.max(0, (distance / radius - 0.12) / 0.88));
  return push ** 1.8;
}

function spacesAction(input, direction) {
  clickHaptic();
  input.flushPendingTap?.();
  if (direction === 'tap') input.keyCombo('MetaLeft', 'Space');
  else if (direction === 'down') input.keyTap('Escape');
  else input.keyCombo('ControlLeft', { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp' }[direction]);
}

/** Swipe to switch space, open or close Mission Control. Held sideways it keeps switching. */
export function bindSpaces(node, input) {
  let stick = null;
  let moved = false;
  let repeat = 0;
  const setKnob = (x, y) => {
    node.style.setProperty('--knob-x', x.toFixed(1) + 'px');
    node.style.setProperty('--knob-y', y.toFixed(1) + 'px');
  };
  const release = (event) => {
    if (event.pointerId !== stick?.id) return;
    stick = null;
    clearTimeout(repeat);
    node.classList.remove('held');
    setKnob(0, 0);
  };
  const fire = (direction, wait) => {
    spacesAction(input, direction);
    clearTimeout(repeat);
    if (direction === 'left' || direction === 'right') {
      repeat = setTimeout(() => { if (stick?.fired) fire(direction, REPEAT_EVERY_MS); }, wait);
    }
  };
  node.addEventListener('mousedown', (event) => event.preventDefault());
  node.addEventListener('pointerdown', (event) => {
    if (stick) return event.preventDefault();
    grab(node, event);
    stick = { id: event.pointerId, x: event.clientX, y: event.clientY, fired: false };
    moved = false;
    node.classList.add('held');
  });
  node.addEventListener('pointermove', (event) => {
    if (event.pointerId !== stick?.id) return;
    const dx = event.clientX - stick.x;
    const dy = event.clientY - stick.y;
    const distance = Math.hypot(dx, dy);
    if (distance >= 8) moved = true;
    const travel = node.offsetWidth * 0.11;
    const pull = distance ? (travel * Math.tanh(distance / 20)) / distance : 0;
    setKnob(dx * pull, dy * pull);
    if (stick.fired) {
      if (distance < REARM_PX) {
        stick.fired = false;
        clearTimeout(repeat);
      }
      return;
    }
    const direction = distance >= FIRE_PX && pushDirection(dx, dy);
    if (!direction) return;
    stick.fired = true;
    fire(direction, REPEAT_AFTER_MS);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(type, release);
  node.onclick = (event) => {
    event.stopPropagation();
    if (moved && event.detail) return;
    spacesAction(input, 'tap');
  };
}

/** An analog stick. `move(dx, dy)` gets pixels per frame while it is pushed, `tap` a quick press. */
function bindStick(node, { speed, move, tap }) {
  let stick = null;
  let frame = 0;
  const setKnob = (x, y) => {
    node.style.setProperty('--knob-x', x.toFixed(1) + 'px');
    node.style.setProperty('--knob-y', y.toFixed(1) + 'px');
  };
  const tick = (now) => {
    if (!stick) return;
    const seconds = Math.min(0.05, (now - stick.last) / 1000);
    stick.last = now;
    const distance = Math.hypot(stick.dx, stick.dy);
    const step = distance ? (stickSpeed(distance, stick.radius) * speed * seconds) / distance : 0;
    if (step) move(stick.dx * step, stick.dy * step);
    frame = requestAnimationFrame(tick);
  };
  const release = (event) => {
    if (event.pointerId !== stick?.id) return;
    const { at, moved } = stick;
    stick = null;
    cancelAnimationFrame(frame);
    node.classList.remove('held');
    setKnob(0, 0);
    if (event.type === 'pointerup' && !moved && performance.now() - at < TAP_MS) tap?.();
  };
  node.addEventListener('pointerdown', (event) => {
    if (stick) return event.preventDefault();
    grab(node, event);
    const now = performance.now();
    stick = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0, radius: node.offsetWidth * 0.42, at: now, last: now, moved: false };
    node.classList.add('held');
    frame = requestAnimationFrame(tick);
  });
  node.addEventListener('pointermove', (event) => {
    if (event.pointerId !== stick?.id) return;
    stick.dx = event.clientX - stick.x;
    stick.dy = event.clientY - stick.y;
    const distance = Math.hypot(stick.dx, stick.dy);
    if (distance > 6) stick.moved = true;
    const pull = distance > stick.radius ? stick.radius / distance : 1;
    setKnob(stick.dx * pull * 0.62, stick.dy * pull * 0.62);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(type, release);
}

/** Holds a mouse button. Sliding while it is down drags. */
function bindClick(node, input, button) {
  let hold = null;
  const release = (event) => {
    if (event.pointerId !== hold?.id) return;
    hold = null;
    node.classList.remove('held');
    input.mouseButtonUp(button);
  };
  node.addEventListener('pointerdown', (event) => {
    if (hold) return event.preventDefault();
    grab(node, event);
    hold = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    node.classList.add('held');
    clickHaptic();
    input.mouseButtonDown(button);
  });
  node.addEventListener('pointermove', (event) => {
    if (event.pointerId !== hold?.id) return;
    const dx = event.clientX - hold.x;
    const dy = event.clientY - hold.y;
    if (!hold.moved && Math.hypot(dx, dy) < (layoutOf(getSetting('controls')).look ? 3 : 8)) return;
    hold = { ...hold, x: event.clientX, y: event.clientY, moved: true };
    input.dragMouse(dx, dy);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(type, release);
  node.addEventListener('click', (event) => {
    if (event.detail) return;
    input.mouseButtonDown(button);
    input.mouseButtonUp(button);
  });
}

const smoothstep = (value) => {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
};

/** Drag to scroll, faster when flicked. Resting away from the start keeps scrolling. A tap is a middle click. */
export function bindWheel(node, input) {
  let drag = null;
  let offset = 0;
  const turn = (by) => {
    offset = (offset + by) % 600;
    node.style.setProperty('--wheel-offset', offset.toFixed(1) + 'px');
  };
  const tick = (now) => {
    if (!drag) return;
    const seconds = Math.min(0.05, Math.max(0, (now - drag.tickAt) / 1000));
    drag.tickAt = now;
    const away = drag.y - drag.startY;
    const reach = Math.abs(away) * (away > 0 ? 1.35 : 1);
    if (reach >= 20 && now - drag.movedAt >= 280 && seconds > 0) {
      const step = Math.sign(away) * (110 + Math.min(48, reach - 20) * 9) * seconds;
      turn(step * 0.45);
      input.scroll(0, -step);
    }
    drag.frame = requestAnimationFrame(tick);
  };
  const end = (event) => {
    if (event.pointerId !== drag?.id) return;
    const { scrolled, frame } = drag;
    drag = null;
    cancelAnimationFrame(frame);
    node.classList.remove('held', 'scrolling');
    if (event.type === 'pointerup' && !scrolled) {
      clickHaptic();
      input.mouseButtonDown(1);
      input.mouseButtonUp(1);
    }
  };
  node.addEventListener('pointerdown', (event) => {
    if (drag) return event.preventDefault();
    grab(node, event);
    node.classList.add('held');
    const now = performance.now();
    drag = { id: event.pointerId, startY: event.clientY, y: event.clientY, scrolled: false, movedAt: now, eventAt: now, tickAt: now, speed: 0, frame: 0 };
  });
  node.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.id) return;
    event.preventDefault();
    event.stopPropagation();
    const now = performance.now();
    if (!drag.scrolled) {
      if (Math.abs(event.clientY - drag.startY) < 4) return;
      drag.scrolled = true;
      node.classList.replace('held', 'scrolling');
      drag.tickAt = now;
      drag.frame = requestAnimationFrame(tick);
    }
    const dy = event.clientY - drag.y;
    const gap = now - drag.eventAt;
    drag.y = event.clientY;
    drag.eventAt = now;
    if (gap > 90) drag.speed = 0;
    if (Math.abs(dy) >= 0.5) {
      drag.movedAt = now;
      const speed = Math.abs(dy) / Math.max(4, Math.min(80, gap));
      drag.speed = drag.speed > 0 ? drag.speed * 0.6 + speed * 0.4 : speed;
    }
    turn(dy);
    input.scroll(0, -dy * 2.2 * (dy > 0 ? 1.45 : 1) * (1 + 1.4 * smoothstep((drag.speed - 0.18) / 1.32)));
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(type, end);
}

const svg = (body, box = 24) => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${body}</svg>`;
const KNOB = '<circle class="knob" cx="23" cy="23" r="11"/>';
const ART = {
  spaces: svg('<path d="M5 21.5 3.5 23 5 24.5M41 21.5l1.5 1.5-1.5 1.5M21.5 5 23 3.5 24.5 5M21.5 41l1.5 1.5 1.5-1.5"/><circle class="knob" cx="23" cy="23" r="13"/>', 46),
  pointerStick: svg(KNOB, 46),
  lookStick: svg('<path d="M4 23q2.500-3 5 0-2.500 3-5 0M37 23q2.500-3 5 0-2.500 3-5 0"/>' + KNOB, 46),
  keyStick: svg('<path d="M21 6.500 23 4.500l2 2M21 39.500l2 2 2-2M6.500 21l-2 2 2 2M39.500 21l2 2-2 2"/>' + KNOB, 46),
  steer: svg('<path d="M6.500 21l-2 2 2 2M39.500 21l2 2-2 2"/>' + KNOB, 46),
  scrollStick: svg('<path d="M21 6.500 23 4.500l2 2M21 39.500l2 2 2-2"/>' + KNOB, 46),
  keyPad: svg('<path class="padShape" d="M15.500 4a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v11.500H42a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H30.500V42a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3V30.500H4a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3h11.500z"/><path data-side="1" d="m9 20.500-2.500 2.500L9 25.500"/><path data-side="3" d="m37 20.500 2.500 2.500-2.500 2.500"/><path data-side="0" d="m20.500 9 2.500-2.500L25.500 9"/><path data-side="2" d="m20.500 37 2.500 2.500 2.500-2.500"/>', 46),
  click0: svg('<rect x="5.500" y="3" width="13" height="18" rx="6.500"/><path d="M12 3v7M5.500 10h13"/><path class="fill" d="M12 3v7H5.500V9.500A6.500 6.500 0 0 1 12 3z"/>'),
  click2: svg('<rect x="5.500" y="3" width="13" height="18" rx="6.500"/><path d="M12 3v7M5.500 10h13"/><path class="fill" d="M12 3v7h6.500V9.500A6.500 6.500 0 0 0 12 3z"/>'),
  previous: svg('<path d="M14.500 6 8.500 12l6 6"/>'),
  next: svg('<path d="m9.500 6 6 6-6 6"/>'),
  up: svg('<path d="m6 14.500 6-6 6 6"/>'),
  down: svg('<path d="m6 9.500 6 6 6-6"/>'),
  overview: svg('<rect x="3" y="4.500" width="8" height="6" rx="1.500"/><rect x="13" y="4.500" width="8" height="6" rx="1.500"/><rect x="7" y="13.500" width="10" height="6" rx="1.500"/>'),
  play: svg('<path class="fill solid" d="M4 6.500v11l8-5.500zM15 6.500h1.800v11H15zM18.700 6.500h1.800v11h-1.800z"/>'),
  rewind: svg('<path d="M11.500 6.500 6 12l5.500 5.500M18 6.500 12.500 12l5.500 5.500"/>'),
  skip: svg('<path d="M6 6.500 11.500 12 6 17.500M12.500 6.500 18 12l-5.500 5.500"/>'),
  louder: svg('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16.500 12h5M19 9.500v5"/>'),
  quieter: svg('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16.500 12h5"/>'),
  full: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  talk: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>'),
  mouse: '<svg viewBox="0 0 180 92" aria-hidden="true"><path class="padShape" d="M1 92V76A75 75 0 0 1 76 1h28a75 75 0 0 1 75 75v16"/><path class="padShape" d="M76 13C38 14 13 40 11 74q0 8 8 8h49q8 0 8-8zM104 13c38 1 63 27 65 61q0 8-8 8h-49q-8 0-8-8z"/><rect x="82" y="16" width="16" height="58" rx="8"/><path d="M87 32h6M87 39h6M87 46h6M87 53h6"/></svg>',
};
const KEYBOARD_ART = svg('<path d="M11.500 23.300a6.500 6.500 0 0 0 6.500 6.500h10a6.500 6.500 0 0 0 6.500-6.500" stroke-width="1.250" opacity=".6"/><rect x="11.500" y="10.500" width="23" height="25" rx="6.500" fill="#fff" fill-opacity=".16"/><path d="m19.400 25 3.600-9 3.600 9M20.600 22h4.800"/>', 46);
const CAPS = { Escape: 'esc', Tab: 'tab', Space: 'space', Enter: 'return', ShiftLeft: 'shift', ControlLeft: 'ctrl' };
const capOf = (code) => CAPS[code] ?? code.replace(/^(Key|Digit)/, '');

/** Stand-ins for the sets that are part of the page itself. */
const PAGE_PREVIEWS = {
  mouse: [['center', 0, -14, [180, 92], { type: 'mouse' }], ['center', 124, 0, 46, { type: 'keyboard' }]],
};

function describe(spec) {
  const name = spec.name && t('controls.' + spec.name);
  switch (spec.type) {
    case 'key': return name ? `${name}, ${capOf(spec.code)}` : t('controls.key', { key: capOf(spec.code) });
    case 'click': return name || t(spec.button ? 'mouse.right.aria' : 'mouse.left.aria');
    case 'combo': return t(spec.label);
    case 'space': return t({ left: 'controls.previousSpace', right: 'controls.nextSpace', up: 'controls.overview' }[spec.direction]);
    case 'spaces': return t('mouse.spaces.aria');
    case 'wheel': return t('mouse.mid.aria');
    case 'keyboard': return t('toolbar.keys');
    default: return t('controls.' + spec.type);
  }
}

function drawControl(spec, tag) {
  const node = document.createElement(tag);
  if (tag === 'button') node.type = 'button';
  node.className = `ctl ctl-${spec.type}`;
  if (spec.shape) node.classList.add('shape-' + spec.shape);
  if (['click', 'pointerStick'].includes(spec.type)) node.classList.add('needsPointer');
  if (/Stick$/.test(spec.type)) node.classList.add('ctlStick');
  let art = ART[spec.art] ?? ART[spec.type] ?? '';
  if (spec.type === 'keyboard') art = KEYBOARD_ART;
  if (spec.type === 'click') art = ART['click' + spec.button];
  if (spec.type === 'space') art = { left: ART.previous, right: ART.next, up: ART.overview }[spec.direction];
  if (spec.type === 'keyStick' && !spec.keys[0]) art = ART.steer;
  if (spec.type === 'wheel') art = '<span class="ctlRidges"></span>';
  node.innerHTML = art;
  if (spec.type === 'key' && !art) {
    const cap = Object.assign(document.createElement('span'), { className: 'ctlCap', textContent: capOf(spec.code) });
    if (cap.textContent.length > 1) cap.classList.add('word');
    node.append(cap);
  }
  if (spec.name) node.append(Object.assign(document.createElement('small'), { textContent: t('controls.' + spec.name) }));
  return node;
}

/** Fills `layer` with a layout's controls. `bind` gets every node with its description. */
function drawLayout(layer, controls, tag, bind) {
  const corners = {};
  for (const [anchor, x, y, size, spec] of controls) {
    if (!corners[anchor]) {
      corners[anchor] = Object.assign(document.createElement('div'), { className: 'ctlCorner ' + anchor });
      layer.append(corners[anchor]);
    }
    const [w, h] = Array.isArray(size) ? size : [size, size];
    const node = drawControl(spec, tag);
    node.classList.toggle('tiny', Math.min(w, h) < 48);
    node.style.setProperty('--x', (anchor === 'center' ? x - w / 2 : x) + 'px');
    node.style.setProperty('--y', y + 'px');
    node.style.width = w + 'px';
    node.style.height = h + 'px';
    node.style.setProperty('--knob-scale', (46 / w).toFixed(3));
    corners[anchor].append(node);
    bind?.(node, spec);
  }
}

/** A still picture of a layout for a box of 440 by 248, drawn from the same parts as the real one. */
export function previewLayout(id) {
  const layer = Object.assign(document.createElement('div'), { className: 'ctlLayer ctlPreview' });
  layer.setAttribute('aria-hidden', 'true');
  const layout = layoutOf(id);
  drawLayout(layer, layout.controls ?? PAGE_PREVIEWS[id.split('.')[1]], 'span');
  return layer;
}

/** Runs the chosen layout. The mouse sets are part of the page itself, so they draw nothing here. */
export function installControls({ root, input, toggleKeyboard, mic }) {
  const held = new Map();
  let hidden = false;
  const press = (code) => {
    const count = held.get(code) ?? 0;
    held.set(code, count + 1);
    if (!count) input.screenKey('down', code);
  };
  const release = (code) => {
    const count = held.get(code) ?? 0;
    if (count > 1) held.set(code, count - 1);
    else if (held.delete(code)) input.screenKey('up', code);
  };
  const releaseAll = () => {
    for (const code of held.keys()) input.screenKey('up', code);
    held.clear();
  };

  /** Swaps the keys one control holds, letting go only of those it no longer wants. */
  function holder() {
    let mine = [];
    return (next) => {
      const added = next.filter((code) => !mine.includes(code));
      const dropped = mine.filter((code) => !next.includes(code));
      mine = next;
      added.forEach(press);
      dropped.forEach(release);
      return added.length > 0;
    };
  }

  function track(node, { start, move, end }) {
    let id = null;
    node.addEventListener('pointerdown', (event) => {
      if (id !== null) return event.preventDefault();
      grab(node, event);
      id = event.pointerId;
      node.classList.add('held');
      start(event);
    });
    node.addEventListener('pointermove', (event) => { if (event.pointerId === id) move?.(event); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      node.addEventListener(type, (event) => {
        if (event.pointerId !== id) return;
        id = null;
        node.classList.remove('held');
        end(event);
      });
    }
  }

  function bindKey(node, { code }) {
    const hold = holder();
    let from = null;
    track(node, {
      start(event) {
        from = event;
        clickHaptic();
        hold([code]);
      },
      // With the camera on, a thumb can turn while it keeps an action pressed.
      move(event) {
        if (!layoutOf(getSetting('controls')).look) return;
        input.look(event.clientX - from.clientX, event.clientY - from.clientY);
        from = event;
      },
      end: () => hold([]),
    });
    node.addEventListener('click', (event) => { if (!event.detail) input.keyTap(code); });
  }

  function bindKeyStick(node, { keys, edge }) {
    const hold = holder();
    const [forward] = keys;
    let from = null;
    let pushed = [];
    let running = false;
    let forwardAt = 0;
    let lifted = false;
    let timer = 0;
    const apply = () => hold(lifted ? pushed.filter((code) => code !== forward) : pushed);
    /** Lets go of forward and presses it again, often enough for the game to see a double tap. */
    const tapAgain = (times) => {
      lifted = true;
      apply();
      timer = setTimeout(() => {
        lifted = false;
        apply();
        if (times > 1) timer = setTimeout(tapAgain, TAP_AGAIN_MS, times - 1);
      }, TAP_AGAIN_MS);
    };
    const settle = () => {
      clearTimeout(timer);
      lifted = false;
    };
    const setKnob = (x, y) => {
      node.style.setProperty('--knob-x', x.toFixed(1) + 'px');
      node.style.setProperty('--knob-y', y.toFixed(1) + 'px');
    };
    const steer = (event) => {
      const dx = event.clientX - from.x;
      const dy = event.clientY - from.y;
      const radius = node.getBoundingClientRect().width * 0.42;
      const distance = Math.hypot(dx, dy);
      const pull = distance > radius ? radius / distance : 1;
      setKnob(dx * pull * 0.7, dy * pull * 0.7);
      const next = pushedKeys(keys, dx, dy, radius * 0.24);
      const atEdge = Boolean(edge && next.length && distance > radius * 1.15);
      node.classList.toggle('edge', atEdge);
      if (edge !== 'doubleTap') return hold(atEdge ? [...next, edge] : next);
      const now = performance.now();
      if (next.includes(forward) && !pushed.includes(forward)) forwardAt = now;
      if (!next.includes(forward)) settle();
      const starts = atEdge && !running && next.includes(forward);
      running = atEdge && next.includes(forward);
      pushed = next;
      if (starts) settle();
      apply();
      if (starts) {
        const down = now - forwardAt;
        timer = setTimeout(tapAgain, Math.max(0, TAP_AGAIN_MS - down), down < FIRST_TAP_MS ? 1 : 2);
      }
    };
    track(node, {
      start(event) {
        const box = node.getBoundingClientRect();
        // The thumb rarely lands dead centre, so a touch near it counts as the centre.
        const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        const off = Math.hypot(event.clientX - middle.x, event.clientY - middle.y);
        from = off < box.width * 0.22 ? { x: event.clientX, y: event.clientY } : middle;
        clickHaptic();
        steer(event);
      },
      move: steer,
      end() {
        settle();
        pushed = [];
        running = false;
        hold([]);
        node.classList.remove('edge');
        setKnob(0, 0);
      },
    });
  }

  function bindKeyPad(node, { keys }) {
    const hold = holder();
    const point = (event) => {
      const box = node.getBoundingClientRect();
      const next = pushedKeys(keys, event.clientX - box.x - box.width / 2, event.clientY - box.y - box.height / 2, box.width * 0.1);
      node.dataset.push = next.map((code) => keys.indexOf(code)).join('');
      hold(next);
    };
    track(node, {
      start(event) {
        clickHaptic();
        point(event);
      },
      move: point,
      end() {
        hold([]);
        delete node.dataset.push;
      },
    });
  }

  /** Talks while held. With the microphone already on, letting go leaves it on. */
  function bindTalk(node) {
    let wasOn = false;
    track(node, {
      start() {
        clickHaptic();
        wasOn = mic.isOn;
        mic.set(true);
      },
      end() {
        if (!wasOn) mic.set(false, { keepOpen: true });
      },
    });
    node.addEventListener('click', (event) => { if (!event.detail) mic.set(!mic.isOn); });
  }

  const onTap = (node, run) => {
    node.addEventListener('pointerdown', (event) => event.preventDefault());
    node.onclick = (event) => {
      event.stopPropagation();
      run();
    };
  };

  const BIND = {
    key: bindKey,
    keyStick: bindKeyStick,
    keyPad: bindKeyPad,
    click: (node, { button }) => bindClick(node, input, button),
    wheel: (node) => bindWheel(node, input),
    talk: bindTalk,
    spaces: (node) => bindSpaces(node, input),
    space: (node, { direction }) => onTap(node, () => spacesAction(input, direction)),
    combo: (node, { code }) => onTap(node, () => {
      clickHaptic();
      input.keyCombo('MetaLeft', code);
    }),
    keyboard: (node) => onTap(node, () => {
      clickHaptic();
      toggleKeyboard();
    }),
    pointerStick: (node) => bindStick(node, {
      speed: POINTER_SPEED,
      move: (dx, dy) => input.dragMouse(dx, dy),
      tap() {
        clickHaptic();
        input.mouseButtonDown(0);
        input.mouseButtonUp(0);
      },
    }),
    lookStick: (node) => bindStick(node, { speed: LOOK_SPEED, move: (dx, dy) => input.look(dx, dy) }),
    scrollStick: (node) => bindStick(node, {
      speed: SCROLL_SPEED,
      // Pushing down always goes down the page, whichever way dragging scrolls.
      move(dx, dy) {
        const sign = getSetting('naturalScroll') === 'on' ? 1 : -1;
        input.scroll(dx * sign, dy * sign);
      },
    }),
  };

  function render() {
    releaseAll();
    const id = getSetting('controls');
    const { look } = layoutOf(id);
    const controls = controlsOf(id, Object.keys(EXTRAS).filter((name) => getSetting(name) === 'on'));
    root.replaceChildren();
    root.dataset.layout = id;
    root.classList.toggle('mirror', getSetting('controlsSide') === 'swapped');
    drawLayout(root, controls, 'button', (node, spec) => {
      node.setAttribute('aria-label', describe(spec));
      BIND[spec.type](node, spec);
    });
    input.setLook(Boolean(look) && !hidden);
  }

  // Every layout fits 360 by 320, so a smaller picture or larger buttons scale from there.
  function fit() {
    if (!root.clientWidth) return;
    const wanted = { small: 0.85, normal: 1, large: 1.18 }[getSetting('dockSize')];
    root.style.setProperty('--ctl-zoom', Math.min(wanted, root.clientWidth / 360, root.clientHeight / 320).toFixed(3));
  }

  for (const name of ['controls', 'controlsSide', ...Object.keys(EXTRAS)]) onSetting(name, render);
  onSetting('dockSize', fit);
  new ResizeObserver(fit).observe(root);
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
  render();

  return {
    releaseAll,
    /** `direct`: taps already hit their target, so nothing that moves or clicks a pointer is needed. */
    update({ hidden: hide, direct, keyboardOpen, mac, canTalk }) {
      const { page, game, look } = layoutOf(getSetting('controls'));
      if (hide && !hidden) releaseAll();
      hidden = hide;
      root.hidden = Boolean(page) && !root.childElementCount;
      root.classList.toggle('ctlOff', hide);
      root.inert = hide;
      root.classList.toggle('direct', direct && !game);
      root.classList.toggle('typing', keyboardOpen);
      root.classList.toggle('notMac', !mac);
      root.classList.toggle('noTalk', !canTalk);
      input.setLook(Boolean(look) && !hide);
      fit();
    },
  };
}

/** Workflows with the variants a host can use. */
export const layoutChoices = (mac) => Object.entries(LAYOUTS).map(([group, variants]) => [
  group,
  Object.entries(variants).filter(([, layout]) => mac || !layout.mac).map(([name]) => `${group}.${name}`),
]);
