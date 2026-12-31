import { keyHaptic } from './haptics.js';
import { t } from './i18n.js';
import { FN_KEYS, TAP_DROP, createKeyEngine, layoutKeys, portraitHeight, readTap } from './keyboard-core.js';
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
  ArrowLeft: '<path d="M11 6.500 5.500 12l5.500 5.500M5.500 12h13"/>',
  ArrowRight: '<path d="M13 6.500 18.500 12 13 17.500M18.500 12h-13"/>',
  ArrowUp: '<path d="M6.500 11 12 5.500l5.500 5.500M12 5.500v13"/>',
  ArrowDown: '<path d="M6.500 13 12 18.500l5.500-5.500M12 18.500v-13"/>',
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
const PAGE_KEYS = { Symbols: 'symbols', More: 'more', Letters: 'letters' };
const PADDING = 4;
const NARROW = 384;
const HOLD_MS = 350;
const SLIDE_START = 18;
const SLIDE_STEP = 11;

const isLetter = (code) => code.startsWith('Key');
const isShifted = (code) => code.startsWith('^');
const bare = (code) => (isShifted(code) ? code.slice(1) : code);
const isText = (code) => isLetter(code) || code === 'Space' || Boolean(SHIFTED[bare(code)]);

/** The character a key types. */
function charOf(code, shift = false) {
  if (code === 'Space') return ' ';
  if (isLetter(code)) return shift ? code.slice(3) : code.slice(3).toLowerCase();
  return SHIFTED[bare(code)][isShifted(code) || shift ? 1 : 0];
}
function label(code) {
  if (code === 'Globe') return t('keys.globe');
  if (code === 'System') return t('keys.system');
  if (code === 'Hide') return t('keys.hide');
  if (PAGE_KEYS[code]) return t('keys.' + PAGE_KEYS[code]);
  return NAMES[code] ?? (isText(code) ? charOf(code, true) : code);
}

const TEXT = { Escape: 'esc', Fn: 'fn', Space: '', Symbols: '?123', More: '=\\<', Letters: 'ABC' };
function face(node, code, held) {
  if (ICONS[code]) {
    node.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[code]}</svg>`;
    return;
  }
  node.textContent = TEXT[code] ?? (isText(code) ? charOf(code) : code);
  if (held) node.append(Object.assign(document.createElement('small'), { textContent: charOf(held) }));
}

function classOf({ code, row }) {
  const kind = /^F\d/.test(code) ? 'keyFn' : isText(code) ? 'keyChar' : 'keyMod';
  return ['kbKey', kind, row === 'strip' && 'keyStrip', TEXT[code] && 'keySmall'].filter(Boolean).join(' ');
}
const placeAt = (node, { x, y, w, h }) =>
  Object.assign(node.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });

/** A still picture of the keyboard in one of its styles. */
export function previewKeyboard(style, { width, height }) {
  const root = document.createElement('div');
  root.className = 'kbPreview';
  root.dataset.look = style;
  root.setAttribute('aria-hidden', 'true');
  const board = Object.assign(document.createElement('div'), { className: 'kbKeys' });
  board.append(...layoutKeys({ width, height }).map((key) => {
    const node = document.createElement('span');
    node.className = classOf(key);
    placeAt(node, key);
    face(node, key.code, key.held);
    return node;
  }));
  root.append(board);
  return root;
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
  let page = 'letters';
  let symbolTyped = false;
  /** The letter typed just before, '' at the start of a word. */
  let previous = '';
  let shownBox = '';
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
      const shown = (fn && FN_KEYS[code]) || code;
      if (node.dataset.shown !== shown) {
        node.dataset.shown = shown;
        node.setAttribute('aria-label', label(shown));
        face(node, shown, shown === code ? node.held : undefined);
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
    const rows = {
      page, functionRow: getSetting('functionRow') === 'on', numberRow: getSetting('numberRow') === 'on',
    };
    const pads = {
      left: PADDING + (portrait || side === 'left' ? safe('left') : 0),
      right: PADDING + (portrait || side === 'right' ? safe('right') : 0),
      top: PADDING + 2,
      bottom: PADDING + safe('bottom'),
    };
    const boxWidth = portrait ? width : Math.round((width * getSetting('keyboardWidth')) / 100);
    const inner = boxWidth - pads.left - pads.right;
    const boxHeight = portrait
      ? portraitHeight({ available: height, ...rows }) + pads.top + pads.bottom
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

    keys = layoutKeys({ width: inner, height: boxHeight - pads.top - pads.bottom, ...rows });
    const old = nodes;
    nodes = new Map();
    for (const key of keys) {
      const node = old.get(key.code) ?? document.createElement('button');
      if (node.held !== key.held) delete node.dataset.shown;
      node.held = key.held;
      node.type = 'button';
      node.tabIndex = -1;
      node.dataset.code = key.code;
      node.className = classOf(key);
      placeAt(node, key);
      nodes.set(key.code, node);
    }
    board.replaceChildren(...nodes.values());
    paint();
    const box = [root.dataset.side, boxWidth, boxHeight].join();
    if (box === shownBox) return;
    shownBox = box;
    window.dispatchEvent(new Event('resize'));
    input.revealCursor?.();
  }
  const relayout = () => {
    if (open && !frame) frame = requestAnimationFrame(layout);
  };

  function setPage(next) {
    page = next;
    symbolTyped = false;
    layout();
  }

  function setOpen(next) {
    if (open === next) return;
    releaseAll();
    page = 'letters';
    open = next;
    root.hidden = !open;
    body.classList.toggle('kb-open', open);
    if (open) layout();
    else {
      shownBox = '';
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
  /** Fingers on keys that type text. They type when lifted, so a slip can still be corrected. */
  const typing = new Map();
  const popups = new Map();

  function popup(id, entry) {
    popups.get(id)?.remove();
    popups.delete(id);
    if (!entry || entry.key.code === 'Space') return;
    const { x, y, w, h } = entry.key;
    const shift = board.classList.contains('shifted') !== engine.caps;
    const node = Object.assign(document.createElement('div'), {
      className: 'kbPop', textContent: charOf(entry.held ? entry.key.held : entry.key.code, shift && isLetter(entry.key.code) && !entry.held),
    });
    const width = Math.max(44, w + 10);
    const left = Math.min(board.clientWidth - width, Math.max(0, x + w / 2 - width / 2));
    placeAt(node, { x: left, y: y - h - 10, w: width, h: h + 4 });
    board.append(node);
    popups.set(id, node);
  }

  function track(id, entry, key) {
    clearTimeout(entry.timer);
    nodes.get(entry.key?.code)?.classList.remove('touched');
    entry.key = key;
    nodes.get(key.code)?.classList.add('touched');
    popup(id, entry);
    if (!key.held) return;
    entry.timer = setTimeout(() => {
      entry.held = true;
      keyHaptic();
      popup(id, entry);
    }, HOLD_MS);
  }

  function drop(id) {
    const entry = typing.get(id);
    if (!entry) return null;
    clearTimeout(entry.timer);
    typing.delete(id);
    nodes.get(entry.key.code)?.classList.remove('touched');
    popup(id, null);
    return entry;
  }

  function type(id) {
    const entry = drop(id);
    if (!entry || entry.slid) return;
    const code = entry.held ? entry.key.held : entry.key.code;
    previous = isLetter(code) ? charOf(code) : '';
    if (isLetter(code)) engine.tap(code);
    else {
      const char = charOf(code);
      engine.tap(bare(code), isShifted(code));
      if (page !== 'letters' && (char === "'" || (char === ' ' && symbolTyped))) setPage('letters');
      else symbolTyped = page !== 'letters';
    }
    paint();
  }
  const typeAll = () => {
    for (const id of [...typing.keys()]) type(id);
  };

  function press(id, key, x = 0, y = 0) {
    const { code } = key;
    keyHaptic();
    typeAll();
    if (isText(code) && !engine.chord) {
      const entry = { x, y };
      typing.set(id, entry);
      track(id, entry, key);
      return;
    }
    if (!MODIFIER_KEYS.has(code)) previous = '';
    if (ON_LIFT[code]) lifts.set(id, code);
    else if (PAGE_KEYS[code]) setPage(PAGE_KEYS[code]);
    else if (code === 'Globe') input.keyCombo('ControlLeft', 'Space');
    else if (isShifted(code)) engine.tap(bare(code), true);
    else engine.press(id, code, FN_KEYS);
    paint();
    if (ON_LIFT[code] || code === 'Globe') nodes.get(code)?.classList.add('down');
  }
  function move(id, x, y) {
    const entry = typing.get(id);
    if (!entry || entry.held) return;
    if (entry.key.code === 'Space') {
      if (!entry.slid && Math.abs(x - entry.x) < SLIDE_START) return;
      if (!entry.slid) {
        entry.slid = true;
        entry.x = x;
        previous = '';
      }
      const steps = Math.trunc((x - entry.x) / SLIDE_STEP);
      entry.x += steps * SLIDE_STEP;
      for (let i = 0; i < Math.abs(steps); i += 1) engine.tap(steps < 0 ? 'ArrowLeft' : 'ArrowRight');
      return;
    }
    if (Math.hypot(x - entry.x, y - entry.y) < entry.key.w * 0.45) return;
    const key = readTap(keys, x, y, '');
    if (key && key !== entry.key && isText(key.code) && key.code !== 'Space') track(id, entry, key);
  }
  function release(id, cancelled) {
    if (cancelled) drop(id);
    else type(id);
    const code = lifts.get(id);
    lifts.delete(id);
    engine.release(id);
    paint();
    if (code && !cancelled) ON_LIFT[code]();
  }

  const at = (event) => {
    const box = board.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  board.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    const [x, y] = at(event);
    const aim = y - TAP_DROP * (nodes.get('Space')?.offsetHeight ?? 0);
    // Whatever another finger still holds comes first, and decides which letter is likely next.
    typeAll();
    const key = readTap(keys, x, aim, previous);
    if (!key) return;
    try { board.setPointerCapture(event.pointerId); } catch {}
    press(event.pointerId, key, x, aim);
  });
  board.addEventListener('pointermove', (event) => {
    if (!typing.has(event.pointerId)) return;
    const [x, y] = at(event);
    move(event.pointerId, x, y - TAP_DROP * (nodes.get('Space')?.offsetHeight ?? 0));
  });
  board.addEventListener('pointerup', (event) => release(event.pointerId, false));
  board.addEventListener('pointercancel', (event) => release(event.pointerId, true));
  board.addEventListener('lostpointercapture', (event) => release(event.pointerId, true));
  // Screen readers activate a key without any pointer.
  board.addEventListener('click', (event) => {
    const code = event.detail === 0 && event.target.closest('.kbKey')?.dataset.code;
    if (!code) return;
    press('click', keys.find((key) => key.code === code));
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
    for (const id of [...typing.keys()]) drop(id);
    paint();
  };
  input.onClick = () => {
    engine.clicked();
    previous = '';
    paint();
  };
  function releaseAll() {
    for (const id of [...typing.keys()]) drop(id);
    engine.releaseAll();
    previous = '';
    paint();
  }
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
  for (const name of ['functionRow', 'numberRow', 'keyboardSide', 'keyboardWidth', 'keyboardStyle']) onSetting(name, relayout);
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
