import { keyHaptic } from './haptics.js';
import { t } from './i18n.js';
import { createKeyEngine, layoutKeys, nearestKey, portraitHeight } from './keyboard-core.js';
import { SETTINGS, getSetting, onSetting, setSetting } from './settings.js';

const ICONS = {
  Tab: '<path d="M3 12h13M11 6.5l5.5 5.5-5.5 5.5M20 6v12"/>',
  CapsLock: '<path d="M8.5 15.5H5L12 7l7 8.500h-3.500M8.500 19h7"/>',
  Globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5.500 5 11.500 0 17M12 3.500c-5 5.500-5 11.500 0 17"/>',
  Backspace: '<path d="M9 5.500h11v13H9L3 12zM12 9.500l5 5M17 9.500l-5 5"/>',
  Delete: '<path d="M15 5.500H4v13h11l6-6.500zM7 9.500l5 5M12 9.500l-5 5"/>',
  Enter: '<path d="M19 6v7H5M9.500 8.500 5 13l4.500 4.500"/>',
  ShiftLeft: '<path d="M12 4.500 4.500 12.500H9V19h6v-6.500h4.500z"/>',
  ShiftRight: '<path d="M12 4.500 4.500 12.500H9V19h6v-6.500h4.500z"/>',
  ControlLeft: '<path d="m6 14.500 6-6 6 6"/>',
  AltLeft: '<path d="M3.500 6H9l6 12h5.500M14.500 6h6"/>',
  MetaLeft: '<path d="M9 9h6v6H9zM9 9H6.500A2.500 2.500 0 1 1 9 6.500zM15 9V6.500A2.500 2.500 0 1 1 17.500 9zM15 15h2.500a2.500 2.500 0 1 1-2.500 2.500zM9 15v2.500A2.500 2.500 0 1 1 6.500 15z"/>',
  ArrowLeft: '<path d="M14.500 6.500 9 12l5.500 5.500"/>',
  ArrowRight: '<path d="M9.500 6.500 15 12l-5.500 5.500"/>',
  ArrowUp: '<path d="M6.500 14.500 12 9l5.500 5.500"/>',
  ArrowDown: '<path d="M6.500 9.500 12 15l5.500-5.500"/>',
  Home: '<path d="M16.500 6.500 11 12l5.500 5.500M7.500 6v12"/>',
  End: '<path d="M7.500 6.500 13 12l-5.500 5.500M16.500 6v12"/>',
  PageUp: '<path d="M7 12.500 12 7.500l5 5M7 18l5-5 5 5"/>',
  PageDown: '<path d="M7 6l5 5 5-5M7 11.500l5 5 5-5"/>',
  System: '<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M10 16.500h4"/>',
  Hide: '<rect x="3" y="4.500" width="18" height="10" rx="2"/><path d="M7 11.500h10M7 8h.01M12 8h.01M17 8h.01M9.500 18l2.500 2.500 2.500-2.500"/>',
};
const SHIFTED = {
  Digit1: '1!', Digit2: '2@', Digit3: '3#', Digit4: '4$', Digit5: '5%', Digit6: '6^', Digit7: '7&', Digit8: '8*', Digit9: '9(', Digit0: '0)',
  Backquote: '`~', Minus: '-_', Equal: '=+', BracketLeft: '[{', BracketRight: ']}', Backslash: '\\|',
  Semicolon: ';:', Quote: '\'"', Comma: ',<', Period: '.>', Slash: '/?',
};
const NAMES = {
  Escape: 'Escape', Tab: 'Tab', CapsLock: 'Caps lock', Backspace: 'Delete', Delete: 'Forward delete', Enter: 'Return', Space: 'Space',
  ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Control', AltLeft: 'Option', MetaLeft: 'Command', Fn: 'Function',
  ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Home: 'Home', End: 'End', PageUp: 'Page up', PageDown: 'Page down',
};
const MODIFIER_KEYS = new Set(['ShiftLeft', 'ShiftRight', 'ControlLeft', 'AltLeft', 'MetaLeft', 'Fn']);
const PADDING = 4;
const NARROW = 384;

const isLetter = (code) => code.startsWith('Key');

function label(code) {
  if (code === 'Globe') return t('keys.globe');
  if (code === 'System') return t('keys.system');
  if (code === 'Hide') return t('keys.hide');
  return NAMES[code] ?? (isLetter(code) ? code.slice(3) : SHIFTED[code]?.[0] ?? code);
}

function face(node, code) {
  if (ICONS[code]) {
    node.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[code]}</svg>`;
  } else if (SHIFTED[code]) {
    const [plain, shifted] = SHIFTED[code];
    node.replaceChildren(...[shifted, plain].map((text) => Object.assign(document.createElement('span'), { textContent: text })));
  } else {
    node.textContent = { Escape: 'esc', Fn: 'fn', Space: '' }[code] ?? (isLetter(code) ? code.slice(3).toLowerCase() : code);
  }
}

function kind(code) {
  if (/^F\d/.test(code)) return 'keyFn';
  return isLetter(code) || SHIFTED[code] || code === 'Space' ? 'keyChar' : 'keyMod';
}

/**
 * Our own Mac keyboard: beside the picture in landscape, under it in portrait.
 * The picture area (#viewer) shrinks to what is left, so nothing on it needs to know.
 */
export function installSplitKeyboard({ root, input, useSystemKeyboard, onToggle }) {
  const board = root.querySelector('.kbKeys');
  const divider = root.querySelector('.kbDivider');
  const { body } = document;
  let open = false;
  let keys = [];
  let layer = {};
  let nodes = new Map();
  let frame = 0;

  const engine = createKeyEngine({
    send: (action, code, options) => input.screenKey(action, code, options),
    modifierMode: () => getSetting('modifierMode'),
    repeats: () => getSetting('keyRepeat') === 'on',
  });

  const safe = (side) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-' + side)) || 0;

  function paint() {
    const pressed = engine.pressed();
    const fn = engine.phase('Fn') !== 'off';
    board.classList.toggle('shifted', engine.phase('ShiftLeft') !== 'off');
    board.classList.toggle('caps', engine.caps);
    for (const [code, node] of nodes) {
      const phase = MODIFIER_KEYS.has(code) ? engine.phase(code === 'ShiftRight' ? 'ShiftLeft' : code) : 'off';
      const on = phase !== 'off' || (code === 'CapsLock' && engine.caps);
      node.classList.toggle('down', pressed.has(code) && !on);
      node.classList.toggle('on', on);
      node.classList.toggle('locked', phase === 'locked');
      if (MODIFIER_KEYS.has(code) || code === 'CapsLock') node.setAttribute('aria-pressed', String(on));
      const shown = fn && layer[code] ? layer[code] : code;
      if (node.dataset.shown !== shown) {
        node.dataset.shown = shown;
        node.setAttribute('aria-label', label(shown));
        face(node, shown);
      }
    }
  }

  function layout() {
    frame = 0;
    if (!open) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const portrait = height >= width;
    const side = getSetting('keyboardSide');
    const functionRow = getSetting('functionRow') === 'on';
    const pads = {
      left: PADDING + (portrait || side === 'left' ? safe('left') : 0),
      right: PADDING + (portrait || side === 'right' ? safe('right') : 0),
      top: PADDING + 2,
      bottom: PADDING + safe('bottom'),
    };
    const boxWidth = portrait ? width : Math.round((width * getSetting('keyboardWidth')) / 100);
    const inner = boxWidth - pads.left - pads.right;
    const boxHeight = portrait
      ? portraitHeight({ width: inner, available: height, functionRow }) + pads.top + pads.bottom
      : height;

    body.classList.toggle('kb-narrow', (portrait ? width : width - boxWidth) < NARROW);
    body.style.setProperty('--kb-left', !portrait && side === 'left' ? boxWidth + 'px' : '0px');
    body.style.setProperty('--kb-right', !portrait && side === 'right' ? boxWidth + 'px' : '0px');
    body.style.setProperty('--kb-bottom', portrait ? boxHeight + 'px' : '0px');
    root.dataset.side = portrait ? 'bottom' : side;
    root.dataset.look = getSetting('keyboardStyle');
    root.style.width = boxWidth + 'px';
    root.style.height = boxHeight + 'px';
    board.style.inset = `${pads.top}px ${pads.right}px ${pads.bottom}px ${pads.left}px`;

    ({ keys, fn: layer } = layoutKeys({
      width: inner, height: boxHeight - pads.top - pads.bottom, portrait, functionRow,
    }));
    const old = nodes;
    nodes = new Map();
    for (const { code, x, y, w, h } of keys) {
      const node = old.get(code) ?? document.createElement('button');
      node.type = 'button';
      node.tabIndex = -1;
      node.dataset.code = code;
      node.className = 'kbKey ' + kind(code) + (['Escape', 'Fn'].includes(code) ? ' keySmall' : '');
      Object.assign(node.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      nodes.set(code, node);
    }
    board.replaceChildren(...nodes.values());
    paint();
    window.dispatchEvent(new Event('resize'));
    input.revealCursor?.();
  }
  const relayout = () => {
    if (open && !frame) frame = requestAnimationFrame(layout);
  };

  function setOpen(next) {
    if (open === next) return;
    engine.releaseAll();
    open = next;
    root.hidden = !open;
    body.classList.toggle('kb-open', open);
    if (open) layout();
    else {
      body.classList.remove('kb-narrow');
      for (const side of ['left', 'right', 'bottom']) body.style.removeProperty('--kb-' + side);
      window.dispatchEvent(new Event('resize'));
    }
    onToggle();
  }

  // These act when the finger lifts, so the lift cannot land on whatever replaces the keyboard.
  const ON_LIFT = {
    Hide: () => setOpen(false),
    System: () => {
      setSetting('keyboard', 'system');
      useSystemKeyboard();
    },
  };

  const lifts = new Map();
  function press(id, code) {
    keyHaptic();
    if (ON_LIFT[code]) lifts.set(id, code);
    else if (code === 'Globe') input.keyCombo('ControlLeft', 'Space');
    else engine.press(id, code, layer);
    paint();
    if (ON_LIFT[code] || code === 'Globe') nodes.get(code)?.classList.add('down');
  }
  function release(id, cancelled) {
    const code = lifts.get(id);
    lifts.delete(id);
    engine.release(id);
    paint();
    if (code && !cancelled) ON_LIFT[code]();
  }

  board.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    const box = board.getBoundingClientRect();
    const key = nearestKey(keys, event.clientX - box.left, event.clientY - box.top);
    if (!key) return;
    try { board.setPointerCapture(event.pointerId); } catch {}
    press(event.pointerId, key.code);
  });
  board.addEventListener('pointerup', (event) => release(event.pointerId, false));
  board.addEventListener('pointercancel', (event) => release(event.pointerId, true));
  board.addEventListener('lostpointercapture', (event) => release(event.pointerId, true));
  // Screen readers activate a key without any pointer.
  board.addEventListener('click', (event) => {
    const code = event.detail === 0 && event.target.closest('.kbKey')?.dataset.code;
    if (!code) return;
    press('click', code);
    release('click', false);
  });
  for (const type of ['contextmenu', 'mousedown', 'touchstart']) {
    root.addEventListener(type, (event) => event.preventDefault(), { passive: false });
  }

  divider.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    divider.setPointerCapture(event.pointerId);
    engine.releaseAll();
    divider.classList.add('held');
  });
  divider.addEventListener('pointermove', (event) => {
    if (!divider.hasPointerCapture(event.pointerId)) return;
    const share = event.clientX / window.innerWidth;
    const percent = Math.round(100 * (getSetting('keyboardSide') === 'left' ? share : 1 - share));
    setSetting('keyboardWidth', percent);
  });
  divider.addEventListener('lostpointercapture', () => divider.classList.remove('held'));
  divider.addEventListener('dblclick', () => setSetting('keyboardWidth', SETTINGS.keyboardWidth.value));

  input.onScreenKeysReleased = () => {
    engine.forget();
    lifts.clear();
    paint();
  };
  input.onClick = () => {
    engine.clicked();
    paint();
  };
  const releaseAll = () => {
    engine.releaseAll();
    paint();
  };
  let size = '';
  window.addEventListener('resize', (event) => {
    if (!event.isTrusted) return;
    const next = window.innerWidth + 'x' + window.innerHeight;
    if (open && next !== size) releaseAll();
    size = next;
    relayout();
  });
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') releaseAll();
  });
  for (const name of ['functionRow', 'keyboardSide', 'keyboardWidth', 'keyboardStyle']) onSetting(name, relayout);
  onSetting('modifierMode', releaseAll);
  onSetting('keyboard', (value) => {
    if (value !== 'custom') setOpen(false);
  });

  return {
    get isOpen() { return open; },
    open: () => setOpen(true),
    close: () => setOpen(false),
    releaseAll,
  };
}
