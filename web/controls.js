import { clickHaptic } from './haptics.js';
import { t } from './i18n.js';
import { CONTROL_PRESETS, controlKey, getSetting, onSetting } from './settings.js';

const FIRE_PX = 22;
const REARM_PX = 10;
const REPEAT_AFTER_MS = 700;
const REPEAT_EVERY_MS = 550;
const TAP_MS = 220;
const POINTER_SPEED = 780;
const SCROLL_SPEED = 1100;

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

/** A four-way pad: press a side, slide to another, hold left or right to keep switching. */
function bindPad(node, input) {
  let id = null;
  let direction = null;
  let repeat = 0;
  const point = (event) => {
    const box = node.getBoundingClientRect();
    const dx = event.clientX - box.x - box.width / 2;
    const dy = event.clientY - box.y - box.height / 2;
    const next = Math.hypot(dx, dy) < box.width * 0.14 ? null : pushDirection(dx, dy);
    if (!next || next === direction) return;
    direction = next;
    node.dataset.push = next;
    press(REPEAT_AFTER_MS);
  };
  const press = (wait) => {
    spacesAction(input, direction);
    clearTimeout(repeat);
    if (direction === 'left' || direction === 'right') repeat = setTimeout(() => press(REPEAT_EVERY_MS), wait);
  };
  const release = (event) => {
    if (event.pointerId !== id) return;
    id = direction = null;
    clearTimeout(repeat);
    delete node.dataset.push;
  };
  node.addEventListener('pointerdown', (event) => {
    if (id !== null) return event.preventDefault();
    grab(node, event);
    id = event.pointerId;
    point(event);
  });
  node.addEventListener('pointermove', (event) => { if (event.pointerId === id) point(event); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(type, release);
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
    if (!hold.moved && Math.hypot(dx, dy) < 8) return;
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
const ART = {
  stick: svg('<path d="M5 21.5 3.5 23 5 24.5M41 21.5l1.5 1.5-1.5 1.5M21.5 5 23 3.5 24.5 5M21.5 41l1.5 1.5 1.5-1.5"/><circle class="knob" cx="23" cy="23" r="13"/>', 46),
  analog: svg('<circle class="knob" cx="23" cy="23" r="11"/>', 46),
  scroll: svg('<path d="M21 6.500 23 4.500l2 2M21 39.500l2 2 2-2"/><circle class="knob" cx="23" cy="23" r="10"/>', 46),
  pad: svg('<path class="padShape" d="M17.500 4.500a3 3 0 0 1 3-3h5a3 3 0 0 1 3 3v13h13a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3h-13v13a3 3 0 0 1-3 3h-5a3 3 0 0 1-3-3v-13h-13a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3h13z"/><path data-side="left" d="m9.500 20.500-2.500 2.500 2.500 2.500"/><path data-side="right" d="m36.500 20.500 2.500 2.500-2.500 2.500"/><path data-side="up" d="m20.500 9.500 2.500-2.500 2.500 2.500"/><path data-side="down" d="m20.500 36.500 2.500 2.500 2.500-2.500"/>', 46),
  left: svg('<rect x="5.500" y="3" width="13" height="18" rx="6.500"/><path d="M12 3v7M5.500 10h13"/><path class="fill" d="M12 3v7H5.500V9.500A6.500 6.500 0 0 1 12 3z"/>'),
  right: svg('<rect x="5.500" y="3" width="13" height="18" rx="6.500"/><path d="M12 3v7M5.500 10h13"/><path class="fill" d="M12 3v7h6.500V9.500A6.500 6.500 0 0 0 12 3z"/>'),
  previous: svg('<path d="M14.500 6 8.500 12l6 6"/>'),
  next: svg('<path d="m9.500 6 6 6-6 6"/>'),
  overview: svg('<rect x="3" y="4.500" width="8" height="6" rx="1.500"/><rect x="13" y="4.500" width="8" height="6" rx="1.500"/><rect x="7" y="13.500" width="10" height="6" rx="1.500"/>'),
};

/** Builds the chosen set of on-screen controls. The mouse set is part of the page itself. */
export function installControls({ root, input, keyboardButton, toggleKeyboard }) {
  function control(kind, name, art, label) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = `ctl ${kind}`;
    node.dataset.toggle = name;
    node.setAttribute('aria-label', label);
    node.innerHTML = art;
    return node;
  }
  const group = (side, ...nodes) => {
    const node = document.createElement('div');
    node.className = 'ctlGroup ' + side;
    node.append(...nodes);
    return node;
  };

  const spaces = (kind = '') => {
    const node = control('ctlSpaces ' + kind, 'spaces', ART.stick, t('mouse.spaces.aria'));
    bindSpaces(node, input);
    return node;
  };
  const click = (button, kind = 'ctlRound') => {
    const node = control(`${kind} needsPointer`, 'clicks', button ? ART.right : ART.left, t(button ? 'mouse.right.aria' : 'mouse.left.aria'));
    bindClick(node, input, button);
    return node;
  };
  const wheel = (kind = '') => {
    const node = control('ctlWheel ' + kind, 'scroll', '<span class="ctlRidges"></span>', t('mouse.mid.aria'));
    bindWheel(node, input);
    return node;
  };
  const keyboard = () => {
    const node = control('ctlRound ctlKeyboard', 'keyboard', keyboardButton.innerHTML, t('toolbar.keys'));
    node.onclick = (event) => {
      event.stopPropagation();
      clickHaptic();
      toggleKeyboard();
    };
    return node;
  };
  const step = (direction, art, label) => {
    const node = control('ctlStep', direction === 'up' ? 'overview' : 'spaces', art, label);
    node.addEventListener('pointerdown', (event) => event.preventDefault());
    node.onclick = (event) => {
      event.stopPropagation();
      spacesAction(input, direction);
    };
    return node;
  };

  const BUILD = {
    controller() {
      const pointer = control('ctlStick needsPointer', 'pointer', ART.analog, t('controls.pointerStick'));
      bindStick(pointer, {
        speed: POINTER_SPEED,
        move: (dx, dy) => input.dragMouse(dx, dy),
        tap: () => {
          clickHaptic();
          input.mouseButtonDown(0);
          input.mouseButtonUp(0);
        },
      });
      const scroll = control('ctlStick small', 'scroll', ART.scroll, t('controls.scrollStick'));
      bindStick(scroll, {
        speed: SCROLL_SPEED,
        // Pushing down always goes down the page, whichever way dragging scrolls.
        move: (dx, dy) => {
          const sign = getSetting('naturalScroll') === 'on' ? 1 : -1;
          input.scroll(dx * sign, dy * sign);
        },
      });
      const pad = control('ctlPad', 'spaces', ART.pad, t('mouse.spaces.aria'));
      bindPad(pad, input);
      return [group('left', pad, pointer), group('right', scroll, group('ctlFace', keyboard(), click(2), click(0)))];
    },
    thumbs() {
      return [group('left', spaces('large')), group('right', keyboard(), group('ctlBlock', click(0, 'ctlHalf'), wheel(), click(2, 'ctlHalf')))];
    },
    edge() {
      return [
        group('left', spaces()),
        group('middle', click(0, 'ctlWide'), click(2, 'ctlWide')),
        group('right', keyboard()),
        group('side', wheel('tall')),
      ];
    },
    spaces() {
      return [
        group('middle', step('left', ART.previous, t('controls.previousSpace')), step('up', ART.overview, t('controls.overview')), step('right', ART.next, t('controls.nextSpace')), keyboard()),
      ];
    },
    minimal() {
      return [group('right', spaces(), keyboard())];
    },
  };

  function render() {
    const preset = getSetting('controls');
    root.replaceChildren(...(BUILD[preset]?.() ?? []));
    root.dataset.preset = preset;
    root.classList.toggle('mirror', CONTROL_PRESETS[preset].includes('mirror') && getSetting(controlKey(preset, 'mirror')) === 'on');
    for (const node of root.querySelectorAll('[data-toggle]')) {
      const { toggle } = node.dataset;
      node.hidden = CONTROL_PRESETS[preset].includes(toggle) && getSetting(controlKey(preset, toggle)) === 'off';
    }
    for (const node of root.querySelectorAll('.ctlBlock')) node.hidden = !node.querySelector('.ctl:not([hidden])');
  }

  onSetting('controls', render);
  for (const [preset, toggles] of Object.entries(CONTROL_PRESETS)) {
    if (preset !== 'mouse') for (const toggle of toggles) onSetting(controlKey(preset, toggle), render);
  }
  render();

  return {
    /** `direct`: taps already hit their target, so nothing that moves or clicks a pointer is needed. */
    update({ hidden, direct, keyboardOpen, mac }) {
      root.hidden = getSetting('controls') === 'mouse';
      root.classList.toggle('ctlOff', hidden);
      root.inert = hidden;
      root.classList.toggle('direct', direct);
      root.classList.toggle('typing', keyboardOpen);
      root.classList.toggle('notMac', !mac);
    },
  };
}
