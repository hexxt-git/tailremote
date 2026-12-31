import { installBarDrag } from './mobile-ui.js';
import { api } from './api.js';
import { displayModeControls, getDisplayModeVersion, resolveOfferMaxSize, windowsDisplayModes } from './display-mode.js';
import { localizeError, onLanguageChange, t } from './i18n.js';
import { el, formatNetworkPath, glyph, renderStreamPanel, segmentedField, switchField } from './panel-stream.js';
import { renderSettingsPanel } from './settings-panel.js';

export { formatNetworkPath };

const $ = (id) => document.getElementById(id);

function formatDisplayMeta(d) {
  const scaleText = Number((d.pixelWidth / d.width).toFixed(2)) + '×';
  return `${d.width} × ${d.height} · ${scaleText}`;
}

const LAPTOP = 'M3.25 11V4.5A1.25 1.25 0 0 1 4.5 3.25h7a1.25 1.25 0 0 1 1.25 1.25V11M1.5 13h13';
const MONITOR = 'M3.25 2.5h9.5a1.5 1.5 0 0 1 1.5 1.5v5.5a1.5 1.5 0 0 1-1.5 1.5h-9.5a1.5 1.5 0 0 1-1.5-1.5V4a1.5 1.5 0 0 1 1.5-1.5ZM5.5 13.75h5M8 11v2.75';
const TRASH = 'M2.75 4.25h10.5M6.25 4.25v-1a.75.75 0 0 1 .75-.75h2a.75.75 0 0 1 .75.75v1M4 4.25l.6 8.1a1.25 1.25 0 0 0 1.25 1.15h4.3a1.25 1.25 0 0 0 1.25-1.15l.6-8.1M6.75 7v3.75M9.25 7v3.75';
const NEW_TAB = 'M9.25 2.75h4v4M13.25 2.75 7.5 8.5M6.75 3.75h-2.5a1.5 1.5 0 0 0-1.5 1.5v6.5a1.5 1.5 0 0 0 1.5 1.5h6.5a1.5 1.5 0 0 0 1.5-1.5v-2.5';
const PLUS = 'M8 3.25v9.5M3.25 8h9.5';

export function installPanels({
  panel,
  toolbar,
  zoom,
  touchViewer,
  input,
  getHost,
  setHost,
  getDisplay,
  setDisplay,
  getPrefs,
  getSwapCtrlCmd,
  setSwapCtrlCmd,
  getCurrent,
  save,
  streamMode,
  enqueueStreamUpdate,
  selectDisplay,
  beginSelection,
  getSelectionGeneration,
  isSelectionCurrent,
  connect,
  hdrChanged,
  onHdrChange,
  load,
  refreshBadges,
  refreshHud,
  onDataSaverDisabled,
  subscribeRtcStats,
  getLatestRtcStats,
  scheduleHide,
  clearHideTimer,
  onHostUpdate,
  showToast,
  restoreStageFocus,
  newVirtualTarget,
  getFit,
  setFit,
  prefDefaults,
  canUseHevc,
  soundOn,
  setSound,
  getToolbarPinned,
  setToolbarPinned,
  setTouchMode,
}) {
  installBarDrag(toolbar, clearHideTimer, scheduleHide, restoreStageFocus);
  const content = $('panelContent');
  let activeTrigger = null;
  let disposeStream = null;
  let disposeModes = () => {};
  let syncDataSaverUi = null;
  let syncOpenDisplayPanel = null;
  let settingsView = null;
  let creatingVirtualDisplay = false;

  let update = null;
  const updateButton = $('updateButton');
  const busyUpdate = () => ['downloading', 'verifying', 'installing'].includes(update?.state);

  function refreshUpdate(next) {
    update = next;
    const state = update?.state || 'available';
    updateButton.hidden = !update || !(update.available || ['available', 'downloading', 'verifying', 'installing', 'error'].includes(state));
    updateButton.dataset.state = state;
    const pct = Math.round(Math.min(1, Math.max(0, Number(update?.progress) || 0)) * 100);
    updateButton.style.setProperty('--update-progress', state === 'downloading' ? pct : 30);
    updateButton.title = t('update.buttonTitle', { version: update?.available || '' });
    if (panel.open && activeTrigger === updateButton) {
      if (update) renderUpdate();
      else closePanel();
    }
  }

  function renderUpdate() {
    if (!update) return;
    content.replaceChildren();
    const card = el('div', null, 'updateCard');
    const header = el('div', null, 'updateHeader');
    header.append(el('span', t('update.panelTitle'), 'updateTitle'),
      el('span', update.available ? `v${update.available}` : '', 'updateVersion'));
    card.append(header);
    if (update.notes) card.append(el('div', update.notes, 'updateNotes'));
    if (busyUpdate()) {
      const wrap = el('div', null, 'updateProgressWrap');
      const track = el('div', null, 'updateProgressTrack');
      const fill = el('div', null, 'updateProgressFill');
      const pct = Math.round(Math.min(1, Math.max(0, Number(update.progress) || 0)) * 100);
      if (update.state === 'downloading') fill.style.transform = `scaleX(${pct / 100})`;
      else fill.classList.add('indeterminate');
      track.append(fill);
      wrap.append(track, el('div', t('update.' + update.state, { version: update.available, pct }), 'updateStatus'));
      card.append(wrap);
    }
    if (update.state === 'error') card.append(el('div', update.error ? localizeError(update.error) : t('update.failed'), 'updateError'));
    if (!busyUpdate()) {
      const button = el('button', t('update.action'), 'updatePrimary');
      button.onclick = async () => {
        button.disabled = true;
        try {
          const result = await api('/api/update/install', 'POST');
          onHostUpdate(result.update);
          if (result?.ok && result.update?.state === 'available') closePanel();
        } catch (error) {
          onHostUpdate({ ...update, state: 'error', error: error.detail || error.message });
        }
      };
      card.append(button);
    }
    content.append(card);
  }

  updateButton.onclick = () => {
    if (update && openPanel(t('update.panelTitle'), updateButton)) renderUpdate();
  };

  function closePanel() {
    if (!panel.open) return;
    disposeModes();
    panel.close();
  }

  function openPanel(title, trigger, kind = '') {
    const modal = kind === 'settings';
    if (!modal && (!getPrefs() || !getDisplay())) return false;
    if (panel.open && activeTrigger === trigger) {
      closePanel();
      return false;
    }
    if (activeTrigger) activeTrigger.setAttribute('aria-expanded', 'false');
    disposeStream?.();
    disposeStream = null;
    input.releaseAll();
    disposeModes();
    syncDataSaverUi = null;
    syncOpenDisplayPanel = null;
    settingsView = null;
    content.replaceChildren();
    if (kind) panel.dataset.kind = kind;
    else delete panel.dataset.kind;
    panel.setAttribute('aria-label', title);
    activeTrigger = trigger || null;
    if (activeTrigger) activeTrigger.setAttribute('aria-expanded', 'true');
    if (modal) {
      if (panel.open) panel.close();
      panel.showModal();
    } else if (!panel.open) panel.show();
    clearHideTimer();
    return true;
  }

  panel.addEventListener('close', () => {
    if (panel.open) return;
    delete panel.dataset.kind;
    disposeModes();
    syncDataSaverUi = null;
    syncOpenDisplayPanel = null;
    settingsView = null;
    disposeStream?.();
    disposeStream = null;
    const trigger = activeTrigger;
    if (activeTrigger) {
      activeTrigger.setAttribute('aria-expanded', 'false');
      activeTrigger = null;
    }
    restoreStageFocus?.(panel);
    if (trigger) restoreStageFocus?.(trigger);
    scheduleHide();
  });
  panel.addEventListener('click', (e) => {
    if (e.target !== panel || !panel.matches(':modal')) return;
    const box = panel.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) closePanel();
  });
  document.addEventListener('pointerdown', (e) => {
    if (!panel.open) return;
    if (panel.contains(e.target) || toolbar.contains(e.target)) return;
    if (panel.querySelector('details[open]')) return;
    closePanel();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panel.open) {
      e.preventDefault();
      closePanel();
    }
  });

  function setScale(mode) {
    const prefs = getPrefs();
    if (!prefs || (prefs.view === mode && zoom.viewMode === mode)) return;
    prefs.view = mode;
    save();
    zoom.setViewMode(mode);
  }

  function setLiveStats(on) {
    const prefs = getPrefs();
    if (!prefs) return;
    prefs.hud = on;
    save();
    refreshHud();
  }

  async function openDisplayPanel(trigger = $('displayButton')) {
    if (!openPanel(t('toolbar.display'), trigger, 'display')) return;
    const listBox = el('div', null, 'displaySection');
    content.append(listBox);

    const hostSnapshot = getHost();
    const clearDisplayError = () => listBox.querySelectorAll('.displayError').forEach((n) => n.remove());
    const showDisplayError = (msg) => {
      clearDisplayError();
      listBox.append(el('p', msg, 'sub displayError'));
    };

    const renderDisplayList = (hostData) => {
      const nodes = [];
      const activeDisplay = getDisplay();
      for (const d of hostData.displays || []) {
        const isCurrent = d.id === activeDisplay?.id;
        const row = el('div', null, 'displayRow' + (isCurrent ? ' active' : ''));
        const main = el('button', null, 'displayRowMain');
        main.type = 'button';
        main.disabled = isCurrent;
        if (isCurrent) main.setAttribute('aria-current', 'true');
        const info = el('span', null, 'rowInfo');
        info.append(
          el('span', d.name, 'rowTitle'),
          el('span', formatDisplayMeta(d), 'rowMeta'),
        );
        main.append(glyph(/built-in/i.test(d.name) ? LAPTOP : MONITOR), info);
        main.onclick = () => {
          if (d.id === getDisplay()?.id) return;
          closePanel();
          selectDisplay(d, true);
        };

        const actions = el('div', null, 'displayRowActions');
        if (d.isVirtual) {
          const remove = el('button', null, 'rowIconBtn danger');
          remove.type = 'button';
          remove.title = t('panel.removeVirtual');
          remove.setAttribute('aria-label', t('panel.removeVirtual'));
          remove.append(glyph(TRASH));
          remove.onclick = async () => {
            clearDisplayError();
            remove.disabled = true;
            const removalGeneration = getSelectionGeneration();
            try {
              await api('/api/displays/' + encodeURIComponent(d.id), 'DELETE');
              if (!isSelectionCurrent(removalGeneration)) return;
              closePanel();
              if (getDisplay()?.id === d.id) {
                const refreshed = await api('/api/status');
                if (!isSelectionCurrent(removalGeneration)) return;
                setHost(refreshed);
                const fallback = refreshed.displays.find((item) => item.primary) || refreshed.displays[0];
                if (fallback) await selectDisplay(fallback, true);
                else {
                  history.replaceState(null, '', '/');
                  await load();
                }
              }
            } catch (error) {
              remove.disabled = false;
              showDisplayError(error.message);
            }
          };
          actions.append(remove);
        }

        if (!window.__trApp) {
          const link = el('a', null, 'rowIconBtn');
          link.href = '/display/' + encodeURIComponent(d.id);
          link.target = '_blank';
          link.rel = 'noopener';
          link.title = t('panel.openNewTab');
          link.setAttribute('aria-label', t('panel.openNamedNewTab', { name: d.name }));
          link.append(glyph(NEW_TAB));
          actions.append(link);
        }
        row.append(main, actions);
        nodes.push(row);
      }

      if (hostData.virtualDisplays !== false && !(hostData.displays || []).some((d) => d.isVirtual)) {
        const add = el('button', null, 'addVirtualRow');
        add.append(glyph(PLUS), el('span', t('panel.addVirtualRow').replace(/^\+\s*/, '')));
        add.type = 'button';
        add.title = t('panel.addVirtualTitle');
        add.disabled = creatingVirtualDisplay;
        add.onclick = async () => {
          if (creatingVirtualDisplay) return;
          clearDisplayError();
          creatingVirtualDisplay = true;
          add.disabled = true;
          const creationGeneration = beginSelection();
          closePanel();
          const driverHintTimer =
            hostData.platform === 'windows' && showToast
              ? setTimeout(() => {
                  if (isSelectionCurrent(creationGeneration)) showToast(t('panel.addingVirtualDriver'), 8000);
                }, 1000)
              : null;
          try {
            const created = await api('/api/displays', 'POST', newVirtualTarget());
            if (!isSelectionCurrent(creationGeneration)) return;
            await selectDisplay(created, true, creationGeneration);
          } catch (error) {
            if (!isSelectionCurrent(creationGeneration)) return;
            if (showToast) showToast(error.message, 5000);
            else showDisplayError(error.message);
          } finally {
            creatingVirtualDisplay = false;
            if (driverHintTimer) clearTimeout(driverHintTimer);
            const activeAdd = content.querySelector('.addVirtualRow');
            if (activeAdd) activeAdd.disabled = false;
          }
        };
        nodes.push(add);
      }
      listBox.replaceChildren(...nodes);
    };

    // Render cached displays immediately on open.
    renderDisplayList(hostSnapshot);

    const showModes =
      hostSnapshot.displayModes !== false &&
      (hostSnapshot.platform !== 'linux' || Boolean(getDisplay()?.isVirtual));
    let modeHost = null;
    const geometryChanged = (a, b) =>
      !a || !b || a.width !== b.width || a.height !== b.height || a.pixelWidth !== b.pixelWidth || a.pixelHeight !== b.pixelHeight;
    const renderModeControls = (hostData) => {
      if (!modeHost || !showModes) return;
      disposeModes();
      modeHost.replaceChildren();
      const generation = getSelectionGeneration();
      const modeChanged = (updated, applied) => {
        const prevDisplay = getDisplay();
        if (!isSelectionCurrent(generation) || prevDisplay?.id !== updated.id) return;
        const resized = geometryChanged(prevDisplay, updated);
        const currentHost = getHost();
        if (currentHost?.displays) {
          setHost({
            ...currentHost,
            displays: currentHost.displays.map((d) => (d.id === updated.id ? updated : d)),
          });
        }
        setDisplay(updated);
        refreshBadges();
        if (!touchViewer && getPrefs() && (applied || resized)) zoom.setViewMode(getPrefs().view);
        if (listBox.isConnected) {
          const activeMeta = listBox.querySelector('.displayRow.active .rowMeta');
          if (activeMeta) activeMeta.textContent = formatDisplayMeta(updated);
        } else if (applied) {
          syncOpenDisplayPanel?.(updated);
        }
        if (!applied) return onHdrChange();
        const connState = getCurrent()?.pc?.connectionState;
        if (hdrChanged() || updated.reconnectRequired || !getCurrent()?.id || connState === 'failed' || connState === 'disconnected' || connState === 'closed') return connect();
      };
      if (hostData.platform === 'windows') {
        disposeModes = windowsDisplayModes(modeHost, getDisplay(), modeChanged, () => getCurrent()?.id);
      } else {
        disposeModes = displayModeControls(modeHost, getDisplay().id, modeChanged, hostData, () => getFit().browser);
      }
    };
    syncOpenDisplayPanel = (updated) => {
      if (!listBox.isConnected || getDisplay()?.id !== updated.id) return;
      const activeMeta = listBox.querySelector('.displayRow.active .rowMeta');
      if (activeMeta) activeMeta.textContent = formatDisplayMeta(updated);
      if (!modeHost?.querySelector('fieldset:disabled')) renderModeControls(getHost());
    };
    if (!touchViewer || showModes) {
      content.append(el('div', null, 'panelDivider'));

      const controlsBox = el('div', null, 'controlsSection');
      content.append(controlsBox);
      if (!touchViewer) {
        segmentedField(
          controlsBox,
          t('panel.scale'),
          [
            ['fit', t('panel.fit')],
            ['actual', t('panel.actual')],
          ],
          zoom.viewMode,
          setScale,
        );
      }
      if (showModes) {
        const virtualMac = hostSnapshot.platform === 'macos' && getDisplay()?.isVirtual;
        if (virtualMac) {
          let keyboardRow = null;
          switchField(controlsBox, t('mode.fitBrowser'), getFit().browser, (on) => {
            setFit('browser', on);
            if (keyboardRow) keyboardRow.hidden = !on;
            renderModeControls(getHost());
          });
          if (touchViewer) {
            keyboardRow = switchField(controlsBox, t('mode.fitKeyboard'), getFit().keyboard, (on) => setFit('keyboard', on));
            keyboardRow.hidden = !getFit().browser;
          }
        }
        modeHost = el('div', null, 'modeHost');
        controlsBox.append(modeHost);
        renderModeControls(hostSnapshot);
      }
    }
    const generation = getSelectionGeneration();
    const listSignature = (h) =>
      JSON.stringify([
        h.virtualDisplays !== false,
        (h.displays || []).map((d) => [d.id, d.name, d.width, d.height, d.pixelWidth, d.pixelHeight, Boolean(d.isVirtual), Boolean(d.canRestore)]),
      ]);
    const initialSignature = listSignature(hostSnapshot);

    const statusVersion = getDisplayModeVersion();
    let latestHost;
    try {
      latestHost = await api('/api/status');
      if (!isSelectionCurrent(generation) || !listBox.isConnected) return;
      if (statusVersion !== getDisplayModeVersion() || modeHost?.querySelector('fieldset:disabled')) return;
      setHost(latestHost);
    } catch (error) {
      if (listBox.isConnected) listBox.append(el('p', error.message, 'sub'));
      return;
    }
    const prevDisplay = getDisplay();
    if (!prevDisplay) return;
    const latestDisplay = (latestHost.displays || []).find((d) => d.id === prevDisplay.id);
    const resized = Boolean(latestDisplay && geometryChanged(prevDisplay, latestDisplay));
    const displayChanged =
      resized ||
      (latestDisplay &&
        (Boolean(latestDisplay.hdr) !== Boolean(prevDisplay.hdr) ||
          Boolean(latestDisplay.canRestore) !== Boolean(prevDisplay.canRestore) ||
          Boolean(latestDisplay.isVirtual) !== Boolean(prevDisplay.isVirtual)));
    if (displayChanged) {
      setDisplay(latestDisplay);
      onHdrChange();
      refreshBadges();
      if (!touchViewer && resized && getPrefs()) zoom.setViewMode(getPrefs().view);
    }
    if (listSignature(latestHost) !== initialSignature) {
      renderDisplayList(latestHost);
    }
    if (displayChanged) {
      renderModeControls(latestHost);
    }
  }
  $('displayButton').onclick = () => openDisplayPanel($('displayButton'));

  function updateLiveStream(payload, onSuccess) {
    const session = getCurrent();
    if (session) session.pendingFps = payload.fps;
    enqueueStreamUpdate(session, async () => {
      try {
        while (session?.switching) {
          await session.switching;
          if (getCurrent() !== session) return;
        }
        await applyLiveStream(payload, (cur) => {
          if (cur.pendingFps === payload.fps) cur.pendingFps = null;
          onSuccess?.(cur);
        });
      } finally {
        if (session && session.pendingFps === payload.fps) session.pendingFps = null;
      }
    });
  }

  async function applyLiveStream(payload, onSuccess) {
    const current = getCurrent();
    if (current?.id) {
      try {
        const sizeChanged = payload.updateMaxSize &&
          ((current.offerMaxSize?.maxWidth ?? 0) !== payload.maxWidth ||
           (current.offerMaxSize?.maxHeight ?? 0) !== payload.maxHeight);
        const res = await api('/api/sessions/' + encodeURIComponent(current.id) + '/stream', 'POST', payload);
        if (!sizeChanged || res?.maxSizeApplied === true) {
          if (getCurrent() === current) onSuccess?.(current);
          return;
        }
      } catch {
      }
    }
    if (current !== getCurrent()) return;
    connect();
  }

  function setDataSaver(enabled) {
    const currentPrefs = getPrefs();
    if (!currentPrefs) return;
    currentPrefs.dataSaver = Boolean(enabled);
    const mode = streamMode(currentPrefs);
    currentPrefs.fps = mode.fps;
    save();
    refreshBadges();
    syncDataSaverUi?.(currentPrefs.dataSaver);
    if (hdrChanged()) return connect();
    const nextMaxSize = resolveOfferMaxSize(touchViewer, getDisplay(), currentPrefs.dataSaver);
    updateLiveStream({
      ...mode,
      updateMaxSize: true,
      maxWidth: nextMaxSize?.maxWidth ?? 0,
      maxHeight: nextMaxSize?.maxHeight ?? 0,
    }, (session) => {
      session.offerMaxSize = nextMaxSize;
      session.fps = mode.fps;
      if (!enabled && !getPrefs()?.dataSaver) onDataSaverDisabled?.();
    });
  }

  $('qualityButton').onclick = () => {
    if (!openPanel(t('toolbar.stream'), $('qualityButton'))) return;
    const streamPanel = renderStreamPanel({
      panel,
      content,
      touchViewer,
      input,
      getHost,
      getPrefs,
      getSwapCtrlCmd,
      setSwapCtrlCmd,
      getCurrent,
      setDataSaver,
      setLiveStats,
      subscribeRtcStats,
      getLatestRtcStats,
      closePanel,
    });
    syncDataSaverUi = streamPanel.syncDataSaverUi;
    disposeStream = streamPanel.dispose;
  };

  $('settingsButton').onclick = () => {
    if (!openPanel(t('settings.title'), $('settingsButton'), 'settings')) return;
    input.closeSoftKeyboard?.();
    settingsView = renderSettingsPanel({
      content,
      touchViewer,
      getHost,
      getDisplay,
      getPrefs,
      getCurrent,
      prefDefaults,
      closePanel,
      getSwapCtrlCmd,
      setSwapCtrlCmd,
      getScale: () => zoom.viewMode,
      setScale,
      getFit,
      setFit,
      setDataSaver,
      setLiveStats,
      canUseHevc,
      soundOn,
      setSound,
      getToolbarPinned,
      setToolbarPinned,
      setTouchMode,
      openStream() {
        closePanel();
        $('qualityButton').onclick();
      },
    });
    panel.scrollTop = 0;
    panel.focus({ preventScroll: true });
  };

  return { closePanel, openDisplayPanel, refreshUpdate, setDataSaver, syncSettings: () => settingsView?.sync(), back: () => Boolean(settingsView?.back()) };
}

function viewerName() {
  const ua = navigator.userAgent;
  const browser = /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' :
    /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Web Viewer';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' :
    /Macintosh/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' :
    /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? browser + ' on ' + os : browser;
}

export function initConnectionAuth({ showConnection, getHost, load }) {
  const authForm = $('authForm');
  const connection = $('connection');
  const syncAuthViewport = () => {
    const vv = window.visualViewport;
    if (!vv || connection.hidden || (authForm.hidden && $('unlockForm').hidden)) {
      connection.style.removeProperty('--auth-lift');
      return;
    }
    const card = connection.querySelector('.connectionCard').getBoundingClientRect();
    const currentLift = parseFloat(connection.style.getPropertyValue('--auth-lift')) || 0;
    const top = vv.offsetTop + Math.max(8, (vv.height - card.height) / 2);
    const lift = top - card.top + currentLift;
    connection.style.setProperty('--auth-lift', lift + 'px');
  };
  window.addEventListener('resize', syncAuthViewport);
  window.visualViewport?.addEventListener('resize', syncAuthViewport);
  window.visualViewport?.addEventListener('scroll', syncAuthViewport);
  new MutationObserver(syncAuthViewport).observe(connection, {
    attributes: true, attributeFilter: ['hidden'], subtree: true,
  });
  const authCells = [...authForm.querySelectorAll('.authCode input')];
  let authPending = false;
  let authComposing = false;
  let gate;
  const authReady = () => authForm.classList.toggle('pending', authPending);
  const canSubmitAuth = () => !authPending && authCells.every(cell => cell.value);
  const editAuth = () => {
    authForm.classList.remove('invalid');
    $('authError').hidden = true;
    for (const cell of authCells) cell.removeAttribute('aria-invalid');
  };
  const fillAuth = (text, index) => {
    editAuth();
    const code = text.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length > 6) {
      resetCode(true);
      return;
    }
    if (code.length >= 6) index = 0;
    const chars = code.slice(0, 6 - index);
    for (let i = 0; i < chars.length; i++) authCells[index + i].value = chars[i];
    if (!chars.length) authCells[index].value = '';
    authCells[Math.min(index + chars.length, 5)].focus();
    authReady();
    if (canSubmitAuth()) authForm.requestSubmit();
  };
  authCells.forEach((cell, index) => {
    cell.onfocus = () => cell.select();
    cell.addEventListener('compositionstart', () => { authComposing = true; });
    cell.addEventListener('compositionend', () => { authComposing = false; fillAuth(cell.value, index); });
    cell.oninput = event => {
      if (!authComposing && !event.isComposing) fillAuth(event.data || cell.value, index);
    };
    cell.onpaste = event => {
      event.preventDefault();
      fillAuth(event.clipboardData.getData('text'), index);
    };
    cell.onkeydown = event => {
      if (authComposing || event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Backspace') {
        event.preventDefault();
        editAuth();
        const target = cell.value ? index : Math.max(index - 1, 0);
        authCells[target].value = '';
        authCells[target].focus();
        authReady();
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        authCells[Math.max(0, Math.min(5, index + (event.key === 'ArrowLeft' ? -1 : 1)))].focus();
      }
    };
  });
  const resetCode = invalid => {
    authForm.reset();
    authForm.classList.remove('invalid');
    if (invalid) {
      void authForm.offsetWidth;
      authForm.classList.add('invalid');
    }
    for (const cell of authCells) cell.setAttribute('aria-invalid', String(invalid));
    authCells[0].focus();
  };
  const showDenied = () => {
    $('authError').textContent = t('conn.denied');
    $('authError').hidden = false;
  };
  onLanguageChange(() => {
    if (!$('authError').hidden) showDenied();
    if (!authForm.hidden) $('connectionTitle').textContent = t('conn.authPlaceholder');
    if (!$('unlockForm').hidden) $('connectionTitle').textContent = t('unlock.title');
  });
  const hideAuth = () => {
    gate?.abort();
    authForm.hidden = true;
    $('authError').hidden = true;
  };
  const connect = signal => {
    if (signal.aborted) return;
    authForm.reset();
    showConnection(t('conn.connecting'));
    load();
  };
  const startApproval = async signal => {
    const controller = new AbortController();
    let timer, expiry;
    const stop = () => {
      clearTimeout(timer);
      clearTimeout(expiry);
      controller.abort();
      $('approvalNote').hidden = true;
    };
    signal.onabort = stop;
    const post = (path, body) => fetch(path, {
      method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const finish = status => {
      stop();
      if (status === 403) showDenied();
    };
    try {
      const info = await api('/api/auth-info', 'GET', undefined, { signal });
      if (signal.aborted || !info.methods.includes('approval')) return;
      const response = await post('/api/pair-request', { name: viewerName(), platform: 'web' });
      if (signal.aborted) return;
      if (response.status !== 202) return finish(response.status);
      const { request, expiresIn } = await response.json();
      if (signal.aborted) return;
      $('approvalNote').hidden = false;
      expiry = setTimeout(stop, expiresIn * 1000);
      const poll = async () => {
        try {
          const result = await post('/api/pair-result', { request });
          if (controller.signal.aborted) return;
          if (result.status === 200) return connect(signal);
          if (result.status === 202) timer = setTimeout(poll, 1200);
          else if (result.status === 429) {
            const delay = Number(result.headers.get('Retry-After')) * 1000;
            timer = setTimeout(poll, Math.max(2400, delay || 0));
          } else finish(result.status);
        } catch {
          if (!signal.aborted) stop();
        }
      };
      timer = setTimeout(poll, 1200);
    } catch {
      if (!signal.aborted) stop();
    }
  };
  const showAuth = (visit = false) => {
    if (!authForm.hidden && !gate?.signal.aborted) return;
    showConnection(t('conn.authPlaceholder'));
    gate = new AbortController();
    authForm.hidden = false;
    resetCode(false);
    if (visit) startApproval(gate.signal);
  };
  window.addEventListener('pagehide', () => gate?.abort());
  authForm.onsubmit = async event => {
    event.preventDefault();
    if (!canSubmitAuth()) return;
    const { signal } = gate;
    const code = authCells.map(cell => cell.value).join('');
    authPending = true;
    authReady();
    try {
      await api('/api/auth', 'POST', { method: 'code', code }, { signal });
      connect(signal);
    } catch (error) {
      if (signal.aborted) return;
      resetCode(true);
      if (error.status === 403) showDenied();
    } finally {
      authPending = false;
      authReady();
    }
  };

  const unlockForm = $('unlockForm');
  const unlockInput = $('unlockInput');
  const showLocked = (canUnlock = getHost()?.canUnlock) => {
    if (!canUnlock) { showConnection(t('conn.sessionLocked'), true); return; }
    showConnection(t('unlock.title'));
    unlockForm.classList.remove('invalid');
    unlockInput.removeAttribute('aria-invalid');
    $('unlockError').hidden = true;
    $('unlockSubmit').disabled = false;
    unlockForm.hidden = false;
    setTimeout(() => unlockInput.focus(), 0);
  };
  unlockInput.oninput = () => {
    unlockForm.classList.remove('invalid');
    unlockInput.removeAttribute('aria-invalid');
    $('unlockError').hidden = true;
  };
  unlockForm.onsubmit = async event => {
    event.preventDefault();
    if ($('unlockSubmit').disabled) return;
    const password = unlockInput.value;
    unlockInput.value = '';
    if (!password) return;
    $('unlockSubmit').disabled = true;
    $('unlockError').hidden = true;
    try {
      await api('/api/unlock', 'POST', { password });
      showConnection(t('conn.connecting'));
      await load();
    } catch (error) {
      if (error.authRequired || error.status === 401 && !error.code) showAuth(true);
      else {
        unlockForm.classList.remove('invalid');
        void unlockForm.offsetWidth;
        unlockForm.classList.add('invalid');
        unlockInput.setAttribute('aria-invalid', 'true');
        const showMsg = error.status === 429 || error.code === 'unlock-rate-limited';
        $('unlockError').textContent = showMsg ? error.message : '';
        $('unlockError').hidden = !showMsg;
        unlockInput.focus();
      }
    } finally {
      $('unlockSubmit').disabled = false;
    }
  };
  return { showAuth, hideAuth, showLocked };
}
