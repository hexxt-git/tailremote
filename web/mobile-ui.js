import { readStorage, writeStorage } from './api.js';
import { bindSpaces, bindWheel, installControls } from './controls.js';
import { clickHaptic, keyHaptic } from './haptics.js';
import { hearsMicrophone } from './mic.js';
import { t } from './i18n.js';
import { layoutOf } from './layouts.js';
import { getSetting, onSetting, setSetting } from './settings.js';
import { installSplitKeyboard } from './split-keyboard.js';

const $ = (id) => document.getElementById(id);

const KEY_ICONS = {
  Escape: '<path d="M2 8V2h6M2 2l10 10M12 2A10 10 0 1 1 2 12"/>',
  Tab: '<path d="M17 12H3M11 18l6-6-6-6M21 5v14"/>',
  KeyC: '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
  KeyV: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>',
  KeyZ: '<path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  ArrowUp: '<path d="m5 12 7-7 7 7M12 19V5"/>',
  ArrowDown: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  ArrowLeft: '<path d="m12 19-7-7 7-7M19 12H5"/>',
  ArrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  ControlLeft: '<path d="m18 15-6-6-6 6"/>',
  AltLeft: '<path d="M3 4h6l6 16h6M14 4h7"/>',
  ShiftLeft: '<path d="M9 19v-6H5l7-8 7 8h-4v6z"/>',
  MetaLeft: '<path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3"/>',
  custom: '<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M12 5v14M15 9h.01M18.5 9h.01M15 12h.01M18.5 12h.01M15 15.5h3.5"/>',
  attach: '<path d="m21.440 11.050-9.190 9.190a6 6 0 0 1-8.490-8.490l8.570-8.570A4 4 0 1 1 18 8.840l-8.590 8.570a2 2 0 0 1-2.830-2.830l8.490-8.480"/>',
  hide: '<rect x="2" y="3" width="20" height="12" rx="2"/><path d="M6 7h.01M10 7h.01M14 7h.01M18 7h.01M8 11h8M9 19l3 3 3-3"/>',
};

function el(tag, text, css) {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (css) n.className = css;
  return n;
}

export function installMobileUI({
  touchViewer,
  zoom,
  input,
  getHost,
  getPrefs,
  save,
  closePanel,
  restoreStageFocus,
  attach,
  showToast,
  mic,
}) {
  const mouseDock = $('mouseDock');
  const dockKeyboard = $('dockKeyboard');
  const dockSpaces = $('dockSpaces');
  const mouseButton = $('mouseButton');
  const keyBar = $('keyBar');
  const softKeyboard = $('softKeyboard');

  function setClass(node, name, on) {
    if (!node?.classList) return;
    if (on) node.classList.add(name);
    else node.classList.remove(name);
  }

  function setDockHidden(node, hidden) {
    if (!node) return;
    setClass(node, 'dock-hidden', hidden);
    node.setAttribute?.('aria-hidden', String(hidden));
    if ('inert' in node) node.inert = hidden;
  }

  let draggingCount = 0;
  let splitKeyboard = null;
  let controls = null;
  let controlsHidden = false;

  function refreshTouchMode() {
    if (!touchViewer) {
      mouseDock.hidden = true;
      if (dockKeyboard) dockKeyboard.hidden = true;
      return;
    }
    const prefs = getPrefs();
    if (!prefs) return;
    const mouseOn = prefs.touch !== 'direct';
    const kbOpen = !keyBar.hidden;
    if (draggingCount === 0) {
      mouseDock.style.transition = '';
      mouseDock.style.transform = '';
    }
    const isMac = getHost()?.platform === 'macos';
    const layout = getSetting('controls');
    const mouseSet = layout === 'desktop.mouse';
    const dockOn = mouseOn && mouseSet;
    $('viewer').dataset.dock = getSetting('dockSize');
    $('viewer').style.setProperty('--ctl-opacity', getSetting('controlsOpacity') / 100);
    setDockHidden(mouseDock, !dockOn || kbOpen || controlsHidden);
    mouseDock.hidden = false;
    if (dockKeyboard) {
      setClass(dockKeyboard, 'dock-solo', !dockOn);
      setDockHidden(dockKeyboard, kbOpen || splitKeyboard?.isOpen || controlsHidden);
      dockKeyboard.setAttribute('aria-pressed', String(Boolean(kbOpen || splitKeyboard?.isOpen)));
      dockKeyboard.hidden = !mouseSet;
    }
    if (dockSpaces) {
      setDockHidden(dockSpaces, kbOpen || controlsHidden);
      dockSpaces.hidden = !mouseSet || !isMac || getSetting('spacesStick') !== 'on';
    }
    controls?.update({ hidden: kbOpen || controlsHidden, direct: !mouseOn, keyboardOpen: Boolean(splitKeyboard?.isOpen), mac: isMac, canTalk: hearsMicrophone(getHost()) });
    // A camera layout uses every drag to look around, so there is nothing to choose.
    mouseButton.hidden = Boolean(layoutOf(layout).look) && !controlsHidden;
    mouseButton.dataset.mode = mouseOn ? 'trackpad' : 'touch';
    const modeLabel = t(mouseOn ? 'toolbar.trackpadMode' : 'toolbar.touchMode');
    mouseButton.setAttribute('aria-label', modeLabel);
    mouseButton.title = modeLabel;
    if (mouseOn) input.showCursor();
    else input.syncCursor();
  }
  for (const name of ['controls', 'dockSize', 'spacesStick', 'controlsOpacity', 'talkButton']) onSetting(name, () => queueMicrotask(refreshTouchMode));

  mouseButton.addEventListener('pointerdown', () => {
    input.flushPendingTap?.();
  });

  mouseButton.onclick = () => {
    input.flushPendingTap?.();
    const prefs = getPrefs();
    if (!prefs) return;
    prefs.touch = prefs.touch === 'direct' ? 'mouse' : 'direct';
    save();
    refreshTouchMode();
    showToast?.(t(prefs.touch === 'direct' ? 'toolbar.touchModeOn' : 'toolbar.trackpadModeOn'), 2500);
    restoreStageFocus?.(mouseButton);
  };

  for (const btn of mouseDock.querySelectorAll('[data-mouse-btn]')) {
    const code = Number(btn.dataset.mouseBtn);
    let activeDrag = null;
    const release = (e) => {
      if (activeDrag && e?.pointerId != null && e.pointerId !== activeDrag.id) return;
      const wasMoved = Boolean(activeDrag?.moved);
      activeDrag = null;
      if (wasMoved) {
        draggingCount = Math.max(0, draggingCount - 1);
        if (draggingCount === 0) {
          mouseDock.classList.remove('dragging');
          mouseDock.style.transition = 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)';
          mouseDock.style.transform = '';
        }
      }
      if (!btn.classList.contains('held')) return;
      btn.classList.remove('held');
      if (e?.pointerId != null && btn.hasPointerCapture?.(e.pointerId)) {
        btn.releasePointerCapture(e.pointerId);
      }
      input.mouseButtonUp(code);
    };
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (activeDrag) return;
      btn.classList.add('held');
      try { btn.setPointerCapture?.(e.pointerId); } catch {}
      activeDrag = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false,
      };
      clickHaptic();
      input.mouseButtonDown(code);
    });
    btn.addEventListener('pointermove', (e) => {
      if (!activeDrag || e.pointerId !== activeDrag.id) return;
      e.preventDefault();
      e.stopPropagation();
      const ox = e.clientX - activeDrag.startX;
      const oy = e.clientY - activeDrag.startY;
      if (!activeDrag.moved) {
        if (Math.hypot(ox, oy) < 8) return;
        activeDrag.moved = true;
        activeDrag.lastX = e.clientX;
        activeDrag.lastY = e.clientY;
        draggingCount += 1;
        mouseDock.classList.add('dragging');
      }
      const tx = (14 * Math.tanh(ox / 60)).toFixed(2);
      const ty = ((oy < 0 ? 6 : 2) * Math.tanh(oy / 50)).toFixed(2);
      mouseDock.style.transition = 'none';
      mouseDock.style.transform = `translate3d(calc(-50% + ${tx}px), ${ty}px, 0) scale(var(--dock-scale, 1))`;
      const dx = e.clientX - activeDrag.lastX;
      const dy = e.clientY - activeDrag.lastY;
      activeDrag.lastX = e.clientX;
      activeDrag.lastY = e.clientY;
      if (dx || dy) input.dragMouse(dx, dy);
    });
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
  }

  if ($('mouseWheel')) bindWheel($('mouseWheel'), input);
  if (dockSpaces) bindSpaces(dockSpaces, input);

  const KB_DISMISS_DEBOUNCE_MS = 300;
  const unobstructedHeightByWidth = new Map();
  let hadVisibleKeyboard = false;
  const initialViewportHeight = window.visualViewport?.height || window.innerHeight || 0;
  if (window.innerWidth > 0 && initialViewportHeight > 0) {
    unobstructedHeightByWidth.set(window.innerWidth, initialViewportHeight);
  }
  let kbOpenWidth = 0;
  let kbBaselineHeight = 0;
  let kbMinHeight = 0;
  let kbDismissTimer = 0;
  let kbClosedAt = -Infinity;

  function cancelKbDismissTimer() {
    if (kbDismissTimer) {
      clearTimeout(kbDismissTimer);
      kbDismissTimer = 0;
    }
  }

  function currentKeyboardMetrics() {
    const vv = window.visualViewport;
    const currentWidth = window.innerWidth || 0;
    const currentHeight = vv ? vv.height : (window.innerHeight || 0);
    const kbOffset = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    return { currentWidth, currentHeight, kbOffset };
  }

  function resetKeyboardUi({ closeInput = false, force = true } = {}) {
    cancelKbDismissTimer();
    hadVisibleKeyboard = false;
    kbClosedAt = performance.now();
    if (closeInput) input.closeSoftKeyboard();
    if (force || !keyBar.hidden) {
      keyBar.hidden = true;
      zoom?.setKeyboardInset?.(0);
      refreshTouchMode();
    }
  }

  function dismissStaleSoftKeyboard() {
    resetKeyboardUi({ closeInput: true, force: false });
  }

  function syncKeyBarPosition() {
    if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
    const { currentWidth, currentHeight, kbOffset } = currentKeyboardMetrics();
    keyBar.style.setProperty('--kb-offset', kbOffset + 'px');
    if (keyBar.hidden) {
      cancelKbDismissTimer();
      if (currentWidth > 0 && currentHeight > 0) {
        const prev = unobstructedHeightByWidth.get(currentWidth) || 0;
        const closing = performance.now() - kbClosedAt < 700;
        if (!closing || currentHeight >= prev) {
          unobstructedHeightByWidth.set(currentWidth, currentHeight);
        }
      }
    } else {
      if (currentWidth !== kbOpenWidth) {
        const prevWidth = kbOpenWidth;
        const prevBaseline = kbBaselineHeight;
        kbOpenWidth = currentWidth;
        kbMinHeight = currentHeight;
        const known = unobstructedHeightByWidth.get(currentWidth);
        if (known != null) {
          kbBaselineHeight = known;
        } else {
          const sw = window.screen?.width || 0;
          const sh = window.screen?.height || 0;
          const prevScreenH = prevWidth > 0 && sw > 0 && sh > 0
            ? (Math.abs(prevWidth - sw) <= Math.abs(prevWidth - sh) ? sh : sw)
            : 0;
          const chromeInset = prevScreenH > prevBaseline && prevBaseline > 0
            ? Math.min(120, prevScreenH - prevBaseline)
            : 0;
          kbBaselineHeight = Math.max(currentHeight, prevWidth - chromeInset);
        }
      } else if (currentHeight > 0) {
        if (kbMinHeight === 0 || currentHeight < kbMinHeight) {
          kbMinHeight = currentHeight;
        }
        if (currentHeight > kbBaselineHeight) {
          kbBaselineHeight = currentHeight;
        }
        if (currentWidth > 0 && currentHeight > (unobstructedHeightByWidth.get(currentWidth) || 0)) {
          unobstructedHeightByWidth.set(currentWidth, currentHeight);
        }
        if (kbMinHeight > 0 && currentHeight - kbMinHeight >= 80) {
          hadVisibleKeyboard = true;
        }
      }
      const layoutShrink = Math.max(0, kbBaselineHeight - currentHeight);
      const effectiveKbHeight = Math.max(kbOffset, layoutShrink);
      if (effectiveKbHeight >= 80) {
        hadVisibleKeyboard = true;
        cancelKbDismissTimer();
      } else if (hadVisibleKeyboard && effectiveKbHeight < 75 && !kbDismissTimer) {
        kbDismissTimer = setTimeout(() => {
          kbDismissTimer = 0;
          if (keyBar.hidden) return;
          const m = currentKeyboardMetrics();
          const shrink = Math.max(0, kbBaselineHeight - m.currentHeight);
          if (Math.max(m.kbOffset, shrink) < 75) {
            dismissStaleSoftKeyboard();
          }
        }, KB_DISMISS_DEBOUNCE_MS);
      }
    }
    const barHeight = keyBar.offsetHeight || 98;
    const rowHeight = keyBar.firstElementChild?.offsetHeight || 40;
    const rowMargin = rowHeight + 4;
    const inset = keyBar.hidden ? 0 : kbOffset + barHeight;
    zoom?.setKeyboardInset?.(inset, input.getAnchorClientY?.(), rowMargin);
  }
  if (touchViewer) {
    window.addEventListener('resize', syncKeyBarPosition);
    window.visualViewport?.addEventListener('resize', syncKeyBarPosition);
    window.visualViewport?.addEventListener('scroll', syncKeyBarPosition);
    $('stage')?.addEventListener?.('touchstart', () => {
      if (kbDismissTimer) dismissStaleSoftKeyboard();
    }, { capture: true, passive: true });
  }

  const modButtons = new Map();
  input.onModifiersChange = () => {
    for (const [code, b] of modButtons) {
      b.setAttribute('aria-pressed', String(input.hasModifier(code)));
    }
  };

  function buildKeyBar() {
    keyBar.replaceChildren();
    modButtons.clear();
    const platform = getHost()?.platform;
    const isWin = platform === 'windows';
    const isLinux = platform === 'linux';
    const isMac = !isWin && !isLinux;
    const comboMod = isMac ? 'MetaLeft' : 'ControlLeft';
    const mods = isMac
      ? [
          ['ControlLeft', 'Control'],
          ['AltLeft', 'Option'],
          ['ShiftLeft', 'Shift'],
          ['MetaLeft', 'Command'],
        ]
      : [
          ['ControlLeft', 'Ctrl'],
          ['MetaLeft', isWin ? 'Win' : 'Super'],
          ['AltLeft', 'Alt'],
          ['ShiftLeft', 'Shift'],
        ];

    const addKey = (key, label, onclick, { css, text } = {}) => {
      const b = el('button', text, css);
      b.type = 'button';
      b.dataset.key = key;
      b.setAttribute('aria-label', label);
      if (!text) b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${KEY_ICONS[key]}</svg>`;
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.onclick = (event) => {
        keyHaptic();
        onclick(event);
      };
      keyBar.append(b);
      return b;
    };
    const addTap = (code, label, css) => addKey(code, label, () => input.keyTap(code), { css });
    const addCombo = (code, label, css) => addKey(code, label, () => input.keyCombo(comboMod, code), { css });

    addTap('Escape', 'Escape');
    addTap('Tab', 'Tab');
    addCombo('KeyC', 'Copy');
    addCombo('KeyV', 'Paste');
    addCombo('KeyZ', 'Undo', 'keyBarSplit');
    addTap('ArrowUp', 'Up');
    // The rows have eight cells. Attach fills whichever one the Mac keyboard key leaves open.
    const addAttach = () => addKey('attach', t('toolbar.attach'), attach);
    const offerCustom = Boolean(platform === 'macos' && splitKeyboard);
    if (!offerCustom) addAttach();
    else {
      addKey('custom', t('keys.custom'), () => {
        setSetting('keyboard', 'custom');
        resetKeyboardUi({ closeInput: true });
        splitKeyboard.open();
      });
    }
    const hideBtn = addKey('hide', t('keys.hide'), () => {
      resetKeyboardUi({ closeInput: true });
      if (input.isAndroidProxy?.()) hideBtn.blur?.();
      else restoreStageFocus?.(hideBtn);
    }, { css: 'keyBarHide' });

    for (const [code, label] of mods) {
      const text = isMac || code === 'ShiftLeft' ? null : label;
      const b = addKey(code, label, () => input.toggleModifier(code), { css: 'keyBarMod', text });
      b.setAttribute('aria-pressed', String(input.hasModifier(code)));
      modButtons.set(code, b);
    }
    addTap('ArrowLeft', 'Left', 'keyBarSplit');
    addTap('ArrowDown', 'Down');
    addTap('ArrowRight', 'Right');
    if (offerCustom) addAttach();
  }

  function onSoftKeyboardOpened() {
    if (!touchViewer) return;
    cancelKbDismissTimer();
    hadVisibleKeyboard = false;
    const currentWidth = window.innerWidth || 0;
    const currentHeight = window.visualViewport?.height || window.innerHeight || 0;
    kbOpenWidth = currentWidth;
    kbMinHeight = currentHeight;
    const known = unobstructedHeightByWidth.get(currentWidth) || 0;
    kbBaselineHeight = Math.max(known, currentHeight);
    if (currentWidth > 0 && currentHeight > known && performance.now() - kbClosedAt >= 700) {
      unobstructedHeightByWidth.set(currentWidth, currentHeight);
    }
    buildKeyBar();
    keyBar.hidden = false;
    refreshTouchMode();
    syncKeyBarPosition();
    setTimeout(syncKeyBarPosition, 120);
  }
  if (input.isAndroidProxy?.()) {
    input.setOnSoftKeyboardStateChange?.((open) => {
      if (open) onSoftKeyboardOpened();
      else resetKeyboardUi();
    });
  } else {
    softKeyboard.addEventListener('focus', onSoftKeyboardOpened);
    softKeyboard.addEventListener('blur', () => {
      resetKeyboardUi();
    });
  }

  if (touchViewer && $('splitKeyboard')) {
    splitKeyboard = installSplitKeyboard({
      root: $('splitKeyboard'),
      input,
      useSystemKeyboard: () => input.openSoftKeyboard(),
      onToggle: refreshTouchMode,
    });
  }

  const toggleSoftKeyboard = () => {
    input.flushPendingTap?.();
    closePanel();
    if (splitKeyboard && getSetting('keyboard') === 'custom' && getHost()?.platform === 'macos') {
      if (splitKeyboard.isOpen) splitKeyboard.close();
      else splitKeyboard.open();
    } else if (input.isSoftKeyboardOpen()) {
      input.closeSoftKeyboard();
    } else {
      input.openSoftKeyboard();
    }
  };
  if (touchViewer && $('controls')) {
    controls = installControls({ root: $('controls'), input, toggleKeyboard: toggleSoftKeyboard, mic });
  }
  if (dockKeyboard) {
    dockKeyboard.onclick = (e) => {
      e.stopPropagation();
      toggleSoftKeyboard();
    };
  }

  return {
    refreshTouchMode,
    /** Hides or shows every on-screen button. Returns whether they are hidden now. */
    toggleControls() {
      controlsHidden = !controlsHidden;
      const label = t(controlsHidden ? 'toolbar.showButtons' : 'toolbar.hideButtons');
      const button = $('hideControlsButton');
      button.setAttribute('aria-pressed', String(controlsHidden));
      button.setAttribute('aria-label', label);
      button.title = label;
      refreshTouchMode();
      return controlsHidden;
    },
    isKeyboardOpen: () => Boolean(splitKeyboard?.isOpen),
    releaseKeys() {
      splitKeyboard?.releaseAll();
      controls?.releaseAll();
    },
    closeKeyboard() {
      if (!splitKeyboard?.isOpen) return false;
      splitKeyboard.close();
      return true;
    },
  };
}

export function installBarDrag(toolbar, clearHideTimer, scheduleHide, restoreStageFocus) {
  const viewer = $('viewer');
  const key = 'tailremote.barOffset';
  let ratio = Math.max(-1, Math.min(1, Number(readStorage('localStorage', key)) || 0));
  let limit = 0;
  let offset = 0;
  let pointer = null;
  let suppressClick = false;

  function position(x) {
    offset = x;
    viewer.style.setProperty('--bar-x', x + 'px');
  }

  function clamp(x) {
    return Math.max(-limit, Math.min(limit, x));
  }

  function resize() {
    const width = viewer.clientWidth || window.innerWidth;
    const margin = Math.max(48, Math.round(width * 0.08));
    limit = Math.max(0, Math.floor((width - toolbar.offsetWidth) / 2 - margin));
    const x = pointer?.dragging ? clamp(offset) : Math.round(ratio * limit);
    if (x !== offset) position(x);
  }
  new ResizeObserver(resize).observe(toolbar);
  window.addEventListener('resize', resize);

  function start(e) {
    if (!e.isPrimary || e.button !== 0) return;
    if (pointer) finish({ type: 'blur', pointerType: e.pointerType });
    suppressClick = false;
    resize();
    if (!limit) return;
    clearHideTimer();
    viewer.classList.add('bar-dragging');
    pointer = { id: e.pointerId, bar: e.currentTarget, start: e.clientX, offset };
    pointer.bar.addEventListener('lostpointercapture', finish);
    window.addEventListener('blur', finish);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', finish, true);
    window.addEventListener('pointercancel', finish, true);
  }

  function move(e) {
    if (e.pointerId !== pointer.id) return;
    if (!(e.buttons & 1)) return finish(e);
    const dx = e.clientX - pointer.start;
    if (!pointer.dragging) {
      if (Math.abs(dx) <= 6) return;
      pointer.dragging = true;
      try { pointer.bar.setPointerCapture(e.pointerId); } catch {}
    }
    const x = pointer.offset + dx;
    position(Math.abs(x) <= 18 ? 0 : clamp(x));
  }

  function finish(e) {
    const { id, bar, dragging } = pointer;
    if (e.type !== 'blur' && e.pointerId !== id) return;
    if (e.type === 'lostpointercapture' && e.target !== bar) return;
    bar.removeEventListener('lostpointercapture', finish);
    window.removeEventListener('blur', finish);
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', finish, true);
    window.removeEventListener('pointercancel', finish, true);
    pointer = null;
    viewer.classList.remove('bar-dragging');
    if (dragging) {
      if (bar.hasPointerCapture(id)) bar.releasePointerCapture(id);
      suppressClick = true;
      if (limit) {
        ratio = offset / limit;
        writeStorage('localStorage', key, String(ratio));
      }
    }
    restoreStageFocus(bar);
    if (e.pointerType === 'mouse' && bar === toolbar && toolbar.matches(':hover')) return;
    scheduleHide();
  }

  for (const bar of [toolbar, $('revealBar')]) {
    bar.addEventListener('pointerdown', start);
    bar.addEventListener('click', (e) => {
      if (!suppressClick || !e.detail) return;
      suppressClick = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  }
}
