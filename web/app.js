import { api, readStorage, writeStorage } from './api.js';
import { canReceiveHEVC, setAudioOffer } from './codec.js';
import { outdatedSide, supports } from './compat.js';
import { bumpDisplayModeVersion, fitArea, neighbourDisplay, normalizeMacVirtualTarget, resolveOfferMaxSize, sameOfferMaxSize, viewerMatchTarget, zoomScale } from './display-mode.js';
import { installDisplaySwitcher } from './display-switcher.js';
import { clickHaptic } from './haptics.js';
import { initLanguage, onLanguageChange, t } from './i18n.js';
import { createZoom, createDesktopView } from './zoom.js';
import { installInput } from './input.js';
import { installTransfer } from './transfer.js';
import { createMicrophone, hearsMicrophone } from './mic.js';
import { installMobileUI } from './mobile-ui.js';
import { installPanels } from './panels.js';
import { $, initOverlay } from './overlay.js';
import { initSession } from './session.js';
import { getSetting, onSetting, setSetting } from './settings.js';

function measureViewerHz() {
  return new Promise((resolve) => {
    let done = false;
    let rafId = 0;
    const finish = (hz) => {
      if (done) return;
      done = true;
      clearTimeout(fallback);
      if (rafId) cancelAnimationFrame(rafId);
      resolve(hz);
    };
    const fallback = setTimeout(() => finish(60), 400);
    const deltas = [];
    let last = null;
    let skipped = 0;
    const step = (now) => {
      rafId = 0;
      if (done) return;
      if (last !== null) {
        const dt = now - last;
        if (dt > 0) {
          if (skipped < 2) skipped++;
          else deltas.push(dt);
        }
      }
      last = now;
      if (deltas.length < 14) {
        rafId = requestAnimationFrame(step);
        return;
      }
      deltas.sort((a, b) => a - b);
      const median = deltas[Math.floor(deltas.length / 2)];
      const hz = median > 0 ? 1000 / median : 60;
      finish(hz >= 110 ? 120 : hz >= 82 ? 90 : 60);
    };
    rafId = requestAnimationFrame(step);
  });
}

const DEFAULTS = {
  dataSaver: false,
  audio: true,
  touch: 'mouse',
  view: 'fit',
  hud: false,
};

startViewer();

function startViewer() {
  initLanguage();
  const codecQuery = new URLSearchParams(location.search).get('codec')?.toLowerCase();
  const debugCodec = codecQuery === 'h264' ? 'H264' : codecQuery === 'h265' ? 'H265' : 'auto';
  document.body.classList.add('view-mode');
  const video = $('screen');
  const touchViewer =
    matchMedia('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints > 0 && matchMedia('(max-width: 1024px)').matches && !matchMedia('(pointer: fine)').matches);
  const phoneViewer = touchViewer && Math.min(screen.width, screen.height) < 600;
  document.body.classList.toggle('touch-mode', touchViewer);
  $('viewer').hidden = false;
  $('viewer').classList.remove('booting');
  const stage = $('stage');
  const toolbar = $('toolbar');
  const panel = $('panel');
  let host, display, prefs, input, panels, transfer, displaySwitcher, session, overlay;
  let hideTimer;
  let viewerHz = 60;
  let probeInFlight = false;
  let reprobeQueued = false;
  let selectionGeneration = 0;

  const getHost = () => host;
  const getDisplay = () => display;
  const syncCursorBaked = () => {
    stage.classList.toggle('cursor-baked', !touchViewer && Boolean(display?.cursorBaked));
  };
  const setDisplay = (next) => {
    display = next;
    syncCursorBaked();
    displaySwitcher?.refresh();
  };
  const getPrefs = () => prefs;
  let swapCtrlCmd = readStorage('localStorage', 'tailremote.swapCtrlCmd') === '1';
  const getSwapCtrlCmd = () => swapCtrlCmd;
  const setSwapCtrlCmd = (enabled) => {
    swapCtrlCmd = Boolean(enabled);
    writeStorage('localStorage', 'tailremote.swapCtrlCmd', swapCtrlCmd ? '1' : '0');
    input?.releaseAll?.();
  };
  const getCurrent = () => session?.current;
  const beginSelection = () => ++selectionGeneration;
  const getSelectionGeneration = () => selectionGeneration;
  const isSelectionCurrent = (generation) => generation === selectionGeneration;

  function hostRefreshTier() {
    const rawHost = Number(display?.refreshRate) || 60;
    return rawHost >= 110 ? 120 : rawHost >= 82 ? 90 : 60;
  }
  function streamMode(p = prefs) {
    const dataSaver = Boolean(p?.dataSaver);
    const limit = Number(getSetting('frameRate')) || Infinity;
    return {
      fps: dataSaver ? 30 : Math.min(hostRefreshTier(), viewerHz, limit),
      ...(host?.supportsQualityMode ? { dataSaver } : { updateBitrate: true, maxBitrateMbps: dataSaver ? 3 : null }),
    };
  }

  let streamQueue = Promise.resolve();

  function enqueueStreamUpdate(cur, run) {
    const next = streamQueue.then(async () => {
      if (getCurrent() !== cur) return;
      await run();
    });
    streamQueue = next.catch(() => {});
    return streamQueue;
  }

  function applyViewerFps() {
    const cur = getCurrent();
    if (!cur?.id || !prefs || cur.switching) return;
    const mode = streamMode(prefs);
    if (cur.fps === mode.fps || cur.pendingFps === mode.fps) return;
    const targetFps = mode.fps;
    cur.pendingFps = targetFps;
    enqueueStreamUpdate(cur, async () => {
      let sentFps = targetFps;
      try {
        if (!cur.id || !prefs || cur.switching) return;
        const latest = streamMode(prefs);
        if (cur.fps === latest.fps) return;
        sentFps = latest.fps;
        cur.pendingFps = sentFps;
        await api('/api/sessions/' + encodeURIComponent(cur.id) + '/stream', 'POST', {
          ...latest,
        });
        if (getCurrent() === cur && prefs && streamMode(prefs).fps === sentFps) cur.fps = sentFps;
      } catch {} finally {
        if (cur.pendingFps === sentFps || cur.pendingFps === targetFps) cur.pendingFps = null;
      }
    });
  }

  onSetting('frameRate', () => {
    if (!display || !prefs) return;
    prefs.fps = streamMode(prefs).fps;
    save();
    applyViewerFps();
  });

  function canReprobeViewerHz() {
    return (
      document.visibilityState === 'visible' &&
      Boolean(display && prefs) &&
      !prefs.dataSaver &&
      viewerHz < hostRefreshTier()
    );
  }

  function applyMeasuredHz(hz) {
    if (hz <= viewerHz) return;
    viewerHz = hz;
    if (!display || !prefs) return;
    const prevFps = prefs.fps;
    const nextFps = streamMode(prefs).fps;
    prefs.fps = nextFps;
    refreshBadges();
    if (nextFps !== prevFps) {
      save();
      applyViewerFps();
    }
  }

  function probeViewerHz(startup = false) {
    if (!startup && !canReprobeViewerHz()) return;
    if (probeInFlight) {
      if (!startup) reprobeQueued = true;
      return;
    }
    probeInFlight = true;
    measureViewerHz()
      .then(applyMeasuredHz)
      .finally(() => {
        probeInFlight = false;
        if (reprobeQueued) {
          reprobeQueued = false;
          probeViewerHz();
        }
      });
  }

  function syncViewerRefresh() {
    applyViewerFps();
    probeViewerHz();
  }

  probeViewerHz(true);

  const prefKey = () => 'tailremote.display.' + display.id;
  const TOUCH_MODE_KEY = 'tailremote.touchMode';
  function save() {
    if (!display || !prefs) return;
    writeStorage('localStorage', TOUCH_MODE_KEY, prefs.touch);
    writeStorage('localStorage', prefKey(), JSON.stringify(Object.fromEntries(Object.entries(prefs).filter(([key]) => key !== 'codec'))));
  }
  const setLabel = (id, text) => {
    const el = $(id);
    const label = el.querySelector('.btnLabel');
    if (label) label.textContent = text;
    else el.textContent = text;
  };

  function refreshBadges() {
    if (!display || !prefs) return;
    const isWin = host?.platform === 'windows';
    const target = viewerMatchTarget(host?.platform, { virtual: isWin && Boolean(display.isVirtual) });
    const curW = isWin ? (display.pixelWidth || display.width) : display.width;
    const curH = isWin ? (display.pixelHeight || display.height) : display.height;
    const mismatch = !phoneViewer && !fitActive() && (curW !== target.width || curH !== target.height);
    $('displayMismatchDot').hidden = !mismatch;
    setLabel('qualityButton', prefs.dataSaver ? t('panel.dataSaver') : t('panel.auto'));
    $('qualityButton').title = t('toolbar.streamTitle');
    panels?.syncSettings();
  }

  function restoreStageFocus(expectedEl) {
    if (panel.open || !$('connection').hidden) return;
    const active = document.activeElement;
    if (
      !active ||
      active === document.body ||
      active === document.documentElement ||
      (expectedEl && (active === expectedEl || expectedEl.contains?.(active)))
    ) {
      stage.focus({ preventScroll: true });
    }
  }

  function refreshSound() {
    if (!prefs) return;
    const active = prefs.audio && !video.muted;
    setLabel('sound', t('toolbar.sound'));
    $('sound').setAttribute('aria-pressed', String(active));
    $('sound').title = active ? t('toolbar.mute') : t('toolbar.unmute');
    panels?.syncSettings();
  }

  const soundOn = () => Boolean(prefs?.audio && !video.muted);
  $('sound').onclick = () => setSound(!soundOn());

  async function setSound(enable) {
    const activeSession = getCurrent();
    if (!prefs || !activeSession?.id || $('sound').disabled) return;
    prefs.audio = enable;
    save();
    video.muted = !enable;
    refreshSound();
    if (!enable) {
      restoreStageFocus($('sound'));
      return;
    }
    const sound = $('sound');
    sound.title = t('toolbar.sound');
    const playing = video.play().then(() => null, (error) => error);
    try {
      if (!activeSession.audio) {
        sound.disabled = true;
        if (activeSession.audioLine) activeSession.audioLine.direction = 'sendrecv';
        else activeSession.audioLine = activeSession.pc.addTransceiver('audio', { direction: 'recvonly' });
        await setAudioOffer(activeSession.pc);
        const answer = await api('/api/sessions/' + encodeURIComponent(activeSession.id) + '/audio', 'POST', {
          sdp: activeSession.pc.localDescription.sdp,
        });
        if (getCurrent() !== activeSession) return;
        await activeSession.pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
        activeSession.audio = true;
      }
      const playbackError = await playing;
      if (playbackError) throw playbackError;
    } catch (error) {
      if (getCurrent() !== activeSession) return;
      video.muted = true;
      prefs.audio = false;
      save();
      refreshSound();
      sound.title = t('toolbar.unmute');
    } finally {
      if (getCurrent() === activeSession) sound.disabled = false;
      panels?.syncSettings();
      restoreStageFocus(sound);
    }
  }

  let explainedMic = false;
  const mic = createMicrophone({
    onChange: refreshMic,
    onError: (reason) => transfer.showToast(t('mic.' + reason), 5000),
  });
  function refreshMic() {
    const button = $('micButton');
    button.hidden = !(hearsMicrophone(host) && host.microphone === 'ready');
    button.setAttribute('aria-pressed', String(mic.isOn));
    button.title = t(mic.isOn ? 'toolbar.micOff' : 'toolbar.micOn');
    panels?.syncSettings();
  }
  $('micButton').onclick = () => {
    clickHaptic();
    mic.set(!mic.isOn);
    if (!mic.isOn) transfer.showToast(t('mic.off'), 1500);
    else if (!explainedMic) {
      explainedMic = true;
      transfer.showToast(t('mic.on'), 5000);
    }
    restoreStageFocus($('micButton'));
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) mic.set(false); });

  // Hide the toolbar fullscreen toggle in macOS standalone --app= windows; keep it on Windows.
  const isMacClient = /Mac/i.test(navigator.platform || navigator.userAgent) && !/iPhone|iPad|iPod/i.test(navigator.userAgent);
  const isMacStandalone = () =>
    isMacClient &&
    window.matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)').matches;
  const isOsFullscreen = () =>
    !document.fullscreenElement &&
    (window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.innerWidth >= screen.width - 2 && window.innerHeight >= screen.availHeight - 2));
  const syncFullscreenButton = () => {
    const active = Boolean(document.fullscreenElement);
    const hideFull = Boolean(window.__trApp) || !document.fullscreenEnabled || isMacStandalone() || (!active && isOsFullscreen());
    setLabel('full', active ? t('toolbar.exitFullscreen') : t('toolbar.fullscreen'));
    $('full').dataset.fullscreen = String(active);
    $('full').hidden = hideFull;
    const prev = $('full').previousElementSibling;
    if (prev?.classList.contains('divider')) prev.hidden = hideFull;
  };
  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    syncFullscreenButton();
    refreshBadges();
    if (active) navigator.keyboard?.lock?.()?.catch?.(() => {});
    else {
      navigator.keyboard?.unlock?.();
      input?.releaseAll?.();
    }
  });
  const onViewportChange = () => {
    syncFullscreenButton();
    refreshBadges();
  };
  window.addEventListener('resize', onViewportChange);
  screen?.orientation?.addEventListener?.('change', onViewportChange);
  syncFullscreenButton();
  $('full').onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (!isMacStandalone() && !isOsFullscreen()) await document.documentElement.requestFullscreen();
    stage.focus({ preventScroll: true });
  };

  let hasPlayedFirstFrame = false;
  let initialHideUntil = 0;
  const hideDelay = () => ({ 5: 5000, 10: 10000 })[getSetting('toolbarDelay')] ?? 2400;
  function reveal(delay = hideDelay()) {
    toolbar.classList.remove('collapsed');
    $('revealBar').classList.remove('visible');
    scheduleHide(delay);
  }
  function canCollapse() {
    return hasPlayedFirstFrame && !panel.open && $('connection').hidden &&
      !$('viewer').classList.contains('bar-dragging');
  }
  function collapse() {
    clearTimeout(hideTimer);
    if (!canCollapse()) return;
    toolbar.classList.add('collapsed');
    $('revealBar').classList.add('visible');
  }
  function scheduleHide(delay) {
    clearTimeout(hideTimer);
    if (!canCollapse()) return;
    const baseMs = typeof delay === 'number' ? delay : hideDelay();
    const waitMs = Math.max(baseMs, initialHideUntil - performance.now());
    hideTimer = setTimeout(() => {
      if (toolbar.matches(':focus-within') || panel.open) return;
      collapse();
    }, waitMs);
  }
  scheduleHide();

  function showNoDisplay(status) {
    const message = status.desktopSessionUnavailable
      ? t(status.runningAsRoot ? 'conn.desktopRoot' : 'conn.desktopUnavailable')
      : t('conn.noDisplay');
    overlay.showConnection(message, true);
    $('addVirtualButton').hidden = status.virtualDisplays === false;
  }

  async function load(visit = false) {
    const generation = beginSelection();
    panels?.closePanel();
    session.stopSession();
    display = null;
    syncCursorBaked();
    displaySwitcher?.refresh();
    prefs = null;
    session.setSuppressAutoReconnect(true);
    try {
      const status = await api('/api/status');
      if (!isSelectionCurrent(generation)) return;
      host = status;
      if (overlay.completedUpdateVersion && status.update?.current !== overlay.completedUpdateVersion) {
        overlay.clearCompletedUpdateVersion();
      }
      overlay.receiveHostUpdate(host.update);
      if (overlay.hostUpdating) return;
      $('fillButton').hidden = !supports(host, 'windowFill');
      refreshMic();
      const outdated = outdatedSide(host);
      if (outdated) {
        const message = outdated === 'host' ? 'conn.hostOutdated' : window.__trApp ? 'conn.appOutdated' : 'conn.pageOutdated';
        overlay.showConnection(t(message, { name: host.name || t('conn.computer') }), true);
        return;
      }
      if (host.sessionLocked) { overlay.showLocked(); return; }
      if (host.sameDevice) {
        overlay.showConnection(t('conn.sameDevice'), true);
        $('reconnect').hidden = true;
        return;
      }
      const routeID =
        location.pathname.split('/')[1] === 'display'
          ? decodeURIComponent(location.pathname.split('/')[2] || '')
          : null;
      const id = routeID ?? readStorage('localStorage', 'tailremote.lastDisplay');
      let next = host.displays.find((d) => d.id === id);
      const fellBackFromRoute = Boolean(routeID && !next);
      next ??= host.displays.find((d) => d.primary) || host.displays[0];
      if (!host.screenRecording && host.platform === 'macos')
        throw new Error(t('conn.needScreenPerm'));
      if (!next) {
        showNoDisplay(host);
        return;
      }
      if (fellBackFromRoute) {
        history.replaceState(null, '', '/display/' + encodeURIComponent(next.id));
      }
      await selectDisplay(next, false, generation);
    } catch (error) {
      if (!isSelectionCurrent(generation)) return;
      if (error.status === 401 || error.authRequired) {
        overlay.showAuth(visit === true);
        return;
      }
      const isPrereq = error.message === t('conn.needScreenPerm') || error.message === t('conn.displayGone');
      if (isPrereq) overlay.showConnection(error.message, true);
      else overlay.showConnection(t('conn.failed'), true, { context: 'Web Viewer status', error: error.detail || error.message || String(error) });
    }
  }

  async function selectDisplay(next, push, generation = beginSelection(), matchViewer = true) {
    if (!isSelectionCurrent(generation)) return;
    const isMac = host.platform === 'macos';
    if (next.isVirtual && matchViewer && (isMac ? fit.browser : !phoneViewer)) {
      const isWin = host.platform === 'windows';
      const target = isMac ? fitTarget(next) : viewerMatchTarget(host.platform, { virtual: true });
      const curW = isWin ? (next.pixelWidth || next.width) : next.width;
      const curH = isWin ? (next.pixelHeight || next.height) : next.height;
      const curHiDPI = !isWin && (next.pixelWidth || next.width) > next.width;
      if (target && (curW !== target.width || curH !== target.height || curHiDPI !== target.hiDPI)) {
        try {
          next = await api('/api/displays/' + encodeURIComponent(next.id) + '/mode', 'POST', target);
        } catch {
          // Keep current virtual mode if the host cannot apply this geometry.
        }
      }
    }
    if (!isSelectionCurrent(generation)) return;
    const prevSession = getCurrent();
    const prevCodec = prefs?.codec;
    adoptDisplay(next, push);
    const canSeamlessSwitch = () =>
      prevSession?.id &&
      getCurrent() === prevSession &&
      prevSession.pc?.connectionState === 'connected' &&
      !overlay.hostUpdating &&
      prevCodec === prefs.codec &&
      !session.hdrChanged() &&
      !(prefs.audio && !prevSession.audio) &&
      (isMac || sameOfferMaxSize(prevSession.offerMaxSize, resolveOfferMaxSize(touchViewer, display, Boolean(prefs.dataSaver))));
    if (canSeamlessSwitch()) {
      try {
        while (prevSession.switching) {
          await prevSession.switching;
          if (!isSelectionCurrent(generation) || getCurrent() !== prevSession) return;
        }
        await streamQueue;
        if (!isSelectionCurrent(generation) || getCurrent() !== prevSession) return;
        if (canSeamlessSwitch()) {
          await switchStream(prevSession, generation);
          return;
        }
      } catch {
        if (!isSelectionCurrent(generation)) return;
      }
    }
    session.stopSession();
    await session.connect();
  }

  // Moves the live stream to the adopted display without reconnecting.
  async function switchStream(cur, generation, extra) {
    const mode = streamMode(prefs);
    const maxSize = resolveOfferMaxSize(touchViewer, display, Boolean(prefs.dataSaver));
    const request = api('/api/sessions/' + encodeURIComponent(cur.id) + '/display', 'POST', {
      displayId: display.id,
      ...mode,
      ...(host.platform === 'macos'
        ? { updateMaxSize: true, maxWidth: maxSize?.maxWidth ?? 0, maxHeight: maxSize?.maxHeight ?? 0 }
        : {}),
      showCursor: touchViewer && prefs.touch === 'touch',
      ...extra,
    });
    cur.switching = request.catch(() => {});
    try {
      await request;
    } finally {
      if (cur.switching) cur.switching = null;
    }
    if (!isSelectionCurrent(generation) || getCurrent() !== cur) return;
    cur.offerMaxSize = maxSize;
    cur.fps = mode.fps;
    applyViewerFps();
    overlay.refreshHud();
    session.claimTab(display.id);
    if (overlay.clearPlaybackResume?.() || cur.isPlaybackBlocked?.()) {
      overlay.showConnection(host?.name ? t('conn.connectingTo', { name: host.name }) : t('conn.connecting'), false);
      overlay.startSlowConnectDiag(cur);
    }
    cur.applyAudio?.();
    cur.sendRaw?.('request-keyframe');
  }

  // The pointer left through an edge: follow it, keeping any drag alive. A
  // reconnect would drop the drag, so a failed switch stays on this display.
  async function crossDisplay(next) {
    const cur = getCurrent();
    const previous = display;
    const touch = prefs.touch;
    const generation = beginSelection();
    await streamQueue;
    if (!isSelectionCurrent(generation) || getCurrent() !== cur) return false;
    adoptDisplay(next, false, touch);
    try {
      await switchStream(cur, generation, { keepHeld: true });
      return isSelectionCurrent(generation) && getCurrent() === cur;
    } catch {
      if (isSelectionCurrent(generation) && getCurrent() === cur) adoptDisplay(previous, false, touch);
      return false;
    }
  }

  function planEdgeCross(edge, pos) {
    const cur = getCurrent();
    if (host?.platform !== 'macos' || !display || !prefs || !cur?.id || cur.switching) return null;
    if (cur.pc?.connectionState !== 'connected' || overlay.hostUpdating) return null;
    const found = neighbourDisplay(host.displays, host.displays.find((d) => d.id === display.id), edge, pos);
    return found && { pos: found.pos, run: () => crossDisplay(found.display) };
  }

  function rememberDisplay(next) {
    const known = host.displays.some((d) => d.id === next.id);
    host = { ...host, displays: known ? host.displays.map((d) => (d.id === next.id ? next : d)) : [...host.displays, next] };
  }

  const hostCodecs = () => (Array.isArray(host?.codecs) ? host.codecs : []);
  const canUseHevc = () => hostCodecs().includes('H265') && canReceiveHEVC();
  function chosenCodec() {
    if (debugCodec !== 'auto') return hostCodecs().includes(debugCodec) ? debugCodec : 'auto';
    const codec = getSetting('codec');
    return codec === 'auto' || (codec === 'H265' ? canUseHevc() : hostCodecs().includes(codec)) ? codec : 'auto';
  }
  onSetting('codec', () => {
    if (!prefs || prefs.codec === chosenCodec()) return;
    prefs.codec = chosenCodec();
    session.resetHevcAutoFallback();
    if (getCurrent()) session.connect();
  });

  function adoptDisplay(next, push, touch) {
    rememberDisplay(next);
    display = next;
    syncCursorBaked();
    let saved = {};
    try {
      const parsed = JSON.parse(readStorage('localStorage', prefKey()) || '{}');
      if (parsed && typeof parsed === 'object') saved = parsed;
    } catch {}
    prefs = Object.fromEntries(Object.entries(DEFAULTS).map(([key, value]) => [key, saved[key] ?? value]));
    if (saved.dataSaver === undefined) {
      const oldBitrate = String(saved.maxBitrate ?? '');
      prefs.dataSaver = oldBitrate === '1' || oldBitrate === '6' || (typeof saved.fps === 'number' && saved.fps <= 30);
    } else {
      prefs.dataSaver = Boolean(prefs.dataSaver);
    }
    // One choice for every display: it is about the hand, not the screen.
    prefs.touch = readStorage('localStorage', TOUCH_MODE_KEY) || touch || prefs.touch;
    prefs.codec = chosenCodec();
    prefs.fps = streamMode(prefs).fps;
    save();
    writeStorage('localStorage', 'tailremote.lastDisplay', display.id);
    const path = '/display/' + encodeURIComponent(display.id) + location.search;
    if (push) history.pushState(null, '', path);
    else if (location.pathname !== path) history.replaceState(null, '', path);
    document.title =
      host.displays.length > 1
        ? host.name + ' · ' + display.name + ' · TailRemote'
        : host.name + ' · TailRemote';
    if (!touchViewer) zoom.setViewMode(prefs.view);
    setLabel('displayButton', display.name);
    $('displayButton').title = t('toolbar.displayTitle');
    displaySwitcher?.refresh();
    refreshBadges();
    refreshTouchMode();
    refreshSound();
    overlay.resetWeakNetworkDetector();
    overlay.refreshHud();
    syncFitLayout();
    scheduleFit();
  }

  // A virtual display can take the shape of this browser. `keyboard` also
  // shrinks it to the space left above the on-screen keyboard.
  const fit = {
    browser: readStorage('localStorage', 'tailremote.fitBrowser') !== '0',
    keyboard: readStorage('localStorage', 'tailremote.fitKeyboard') === '1',
  };
  const keyBar = $('keyBar');
  const FIT_SETTLE_MS = 450;
  let fitTimer = 0;
  let fitBusy = false;

  function fitActive() {
    return Boolean(fit.browser && display?.isVirtual && host?.platform === 'macos');
  }
  const keyboardOpen = () => touchViewer && (!keyBar.hidden || document.body.classList.contains('kb-open'));
  // Its keyboard shrinks the page, which says nothing about the picture.
  const typingElsewhere = () => touchViewer && document.activeElement !== $('softKeyboard') &&
    Boolean(document.activeElement?.matches('input, textarea, [contenteditable=true]'));
  const fitsKeyboard = () => fitActive() && fit.keyboard && keyboardOpen();

  function fitTarget(target = display) {
    if ((keyboardOpen() && !fit.keyboard) || typingElsewhere()) return null;
    const custom = document.body.classList.contains('kb-open');
    const width = Math.round(custom ? $('viewer').clientWidth : window.innerWidth);
    const height = Math.round(custom
      ? $('viewer').clientHeight
      : keyboardOpen()
        ? keyBar.getBoundingClientRect().top
        : window.visualViewport?.height || window.innerHeight);
    if (width < 100 || height < 100) return null;
    const hiDPI = target?.width > 0 ? target.pixelWidth / target.width >= 1.5 : window.devicePixelRatio >= 1.5;
    if (!touchViewer) return normalizeMacVirtualTarget({ width, height, hiDPI });
    const root = getComputedStyle(document.documentElement);
    const [top, left, right] = ['top', 'left', 'right'].map((edge) => parseFloat(root.getPropertyValue('--safe-' + edge)) || 0);
    const area = fitArea({ width, height, cutouts: { top, left, right }, sides: getSetting('sideSpace') === 'on' });
    const portrait = screen.orientation?.type?.startsWith('portrait') ?? window.innerHeight >= window.innerWidth;
    // The keyboard takes height from the page, so in landscape only the screen knows the short side.
    const short = portrait ? window.innerWidth : Math.min(screen.width, screen.height);
    const scale = zoomScale({ short, portrait, zoom: getSetting('zoom') });
    const even = (length) => Math.round((length * scale) / 2) * 2;
    return normalizeMacVirtualTarget({ width: even(area.width), height: even(area.height), hiDPI });
  }

  function syncFitLayout() {
    const covered = fitsKeyboard() && !keyBar.hidden ? Math.max(0, window.innerHeight - keyBar.getBoundingClientRect().top) : 0;
    stage.style.bottom = covered ? covered + 'px' : '';
    if (covered) zoom?.setKeyboardInset?.(0);
  }

  function scheduleFit(delay = FIT_SETTLE_MS) {
    clearTimeout(fitTimer);
    if (fitActive()) fitTimer = setTimeout(runFit, delay);
  }

  async function runFit() {
    if (!fitActive() || getCurrent()?.pc?.connectionState !== 'connected') return;
    if (fitBusy || input?.isPressing()) return scheduleFit();
    const target = fitTarget();
    if (!target || (Math.abs(target.width - display.width) <= 8 && Math.abs(target.height - display.height) <= 8)) return;
    fitBusy = true;
    const id = display.id;
    bumpDisplayModeVersion();
    try {
      const updated = await api('/api/displays/' + encodeURIComponent(id) + '/mode', 'POST', target);
      bumpDisplayModeVersion();
      rememberDisplay(updated);
      if (display?.id !== id) return;
      setDisplay(updated);
      refreshBadges();
      const cur = getCurrent();
      const maxSize = resolveOfferMaxSize(touchViewer, display, Boolean(prefs.dataSaver));
      if (cur?.id && !cur.switching && !sameOfferMaxSize(cur.offerMaxSize, maxSize)) {
        await switchStream(cur, selectionGeneration);
      }
      scheduleFit();
    } catch (error) {
      transfer?.showToast(error.message, 5000);
    } finally {
      fitBusy = false;
    }
  }

  function newVirtualTarget() {
    return (host?.platform === 'macos' && fit.browser && fitTarget(null)) || viewerMatchTarget(host?.platform, { virtual: true });
  }

  function setFit(key, enabled) {
    fit[key] = enabled;
    writeStorage('localStorage', key === 'browser' ? 'tailremote.fitBrowser' : 'tailremote.fitKeyboard', enabled ? '1' : '0');
    refreshBadges();
    syncFitLayout();
    scheduleFit(0);
  }

  const onFitChange = () => {
    syncFitLayout();
    scheduleFit();
  };
  onSetting('sideSpace', () => scheduleFit(0));
  onSetting('zoom', () => scheduleFit(250));
  window.addEventListener('resize', onFitChange);
  window.visualViewport?.addEventListener('resize', onFitChange);
  document.addEventListener('fullscreenchange', onFitChange);
  new MutationObserver(onFitChange).observe(keyBar, { attributes: true, attributeFilter: ['hidden'] });

  function createDisplayConfigHandler(activeSession) {
    return async () => {
      if (getCurrent() !== activeSession) return;
      const gen = selectionGeneration;
      try {
        const status = await api('/api/status');
        if (getCurrent() !== activeSession || !isSelectionCurrent(gen)) return;
        host = status;
        const next = display ? status.displays.find((d) => d.id === display.id) : null;
        if (next) {
          await selectDisplay(next, false, beginSelection(), false);
        } else {
          const fallback = status.displays.find((d) => d.primary) || status.displays[0];
          if (fallback) {
            history.replaceState(null, '', '/display/' + encodeURIComponent(fallback.id));
            await selectDisplay(fallback, false, beginSelection(), false);
          } else {
            panels?.closePanel();
            session.stopSession();
            display = null;
            syncCursorBaked();
            displaySwitcher?.refresh();
            prefs = null;
            session.setSuppressAutoReconnect(true);
            showNoDisplay(status);
          }
        }
      } catch (err) {
        if (getCurrent() === activeSession && isSelectionCurrent(gen)) {
          overlay.showConnection(t('conn.failed'), true, { context: 'Display refresh', error: err.detail || err.message || String(err) });
        }
      }
    };
  }

  session = initSession({
    getOfferFps: hostRefreshTier,
    touchViewer,
    getHost,
    getDisplay,
    getPrefs,
    refreshSound,
    scheduleHide,
    onFirstFrame: () => {
      if (!hasPlayedFirstFrame) {
        hasPlayedFirstFrame = true;
        initialHideUntil = performance.now() + 2800;
        reveal(Math.max(2800, hideDelay()));
      } else {
        scheduleHide();
      }
    },
    onVideoPlaying: () => {
      syncViewerRefresh();
      scheduleFit();
    },
    onDisplayChange: createDisplayConfigHandler,
    onSessionReady: applyViewerFps,
    getInput: () => input,
    getTransfer: () => transfer,
    getOverlay: () => overlay,
    mic,
    onMicrophoneStatus(status) {
      if (!host) return;
      host.microphone = status;
      if (status !== 'ready') mic.set(false);
      refreshMic();
      refreshTouchMode();
    },
  });
  overlay = initOverlay({
    getHost,
    getPrefs,
    getPanels: () => panels,
    getTransfer: () => transfer,
    session,
    reveal,
    load,
  });

  $('revealBar').onclick = (e) => {
    reveal();
    if (e?.detail > 0) restoreStageFocus($('revealBar'));
  };
  // Set by the Android app, which serves this page itself.
  const appHome = window.__trApp?.home;
  $('homeButton').hidden = !appHome;
  $('homeButton').onclick = () => location.assign(appHome);
  if (appHome) {
    // Lets the app keep the screen on only while a picture is showing.
    const report = () => fetch('/app/session?live=' + ($('connection').hidden ? 1 : 0)).catch(() => {});
    new MutationObserver(report).observe($('connection'), { attributes: true, attributeFilter: ['hidden'] });
    report();
    // A hidden app would keep receiving video. Coming back reconnects.
    let backgroundTimer = 0;
    let silenced = false;
    document.addEventListener('visibilitychange', () => {
      clearTimeout(backgroundTimer);
      if (document.visibilityState !== 'visible') {
        silenced ||= !video.muted;
        video.muted = true;
        backgroundTimer = setTimeout(() => session.stopSession(), 30000);
      } else if (silenced) {
        silenced = false;
        if (prefs?.audio) video.muted = false;
      }
    });
    // The Android back button. True means something on this page was closed.
    window.__trBack = () => {
      if (!panel.open) return closeKeyboard();
      if (!panels.back()) panels.closePanel();
      return true;
    };
  }
  $('hideControlsButton').onclick = () => {
    const hidden = toggleControls();
    restoreStageFocus($('hideControlsButton'));
    if (hidden) collapse();
  };
  // A key held on screen would stay down behind the panel.
  new MutationObserver(() => { if (panel.open) releaseKeys(); }).observe(panel, { attributes: true, attributeFilter: ['open'] });
  $('switchDirection').onclick = () => session.connect(true);
  $('keepDirection').onclick = () => overlay.showConnection(t('conn.kept'), true);
  $('reconnect').onclick = () => load(true);
  $('dataSaverButton').onclick = () => {
    if (overlay.hostUpdating || !display || !prefs) return;
    session.resetStartupRecovery();
    prefs.dataSaver = true;
    prefs.fps = streamMode(prefs).fps;
    save();
    refreshBadges();
    session.connect();
  };
  $('fallbackH264Button').onclick = () => {
    if (overlay.hostUpdating || !display || !prefs) return;
    session.resetStartupRecovery();
    session.resetHevcAutoFallback();
    if (getSetting('codec') === 'H265') setSetting('codec', 'H264');
    prefs.codec = 'H264';
    save();
    refreshBadges();
    session.connect();
  };
  $('addVirtualButton').onclick = async () => {
    const button = $('addVirtualButton');
    button.disabled = true;
    const generation = beginSelection();
    try {
      const created = await api('/api/displays', 'POST', newVirtualTarget());
      await selectDisplay(created, true, generation);
    } catch (error) {
      if (!isSelectionCurrent(generation)) return;
      if (error.code === 'vdd-not-installed') overlay.showConnection(error.message, true);
      else overlay.showConnection(t('conn.failed'), true, { context: 'Add virtual display', error: error.detail || error.message || String(error) });
      button.hidden = false;
    } finally {
      button.disabled = false;
    }
  };
  toolbar.onpointerenter = () => clearTimeout(hideTimer);
  toolbar.onpointerleave = () => scheduleHide();
  toolbar.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.open) {
      e.preventDefault();
      stage.focus({ preventScroll: true });
      collapse();
    }
  });
  stage.addEventListener('pointerdown', () => {
    if (!toolbar.classList.contains('collapsed') && !panel.open) collapse();
  });

  const zoom = touchViewer ? createZoom(stage, video) : createDesktopView(stage, video, $('desktopExtent'), () => (
    display && display.width > 0 ? display.pixelWidth / display.width : 1
  ));
  transfer = installTransfer({
    stage,
    zoom,
    getCurrent,
    getDisplay,
    getHost,
    getHostName: () => host?.name || 'host',
    restoreStageFocus,
  });
  const HOLD_MS = 450;
  const fillButton = $('fillButton');
  let fillHold = 0;
  let fillHeld = false;
  const resizeWindow = (action) => {
    clickHaptic();
    api('/api/window', 'POST', { action, display: display?.id }).catch((error) => transfer.showToast(error.message, 3000));
  };
  fillButton.addEventListener('pointerdown', () => {
    fillHeld = false;
    fillHold = setTimeout(() => {
      fillHeld = true;
      resizeWindow('fullScreen');
    }, HOLD_MS);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) fillButton.addEventListener(type, () => clearTimeout(fillHold));
  fillButton.addEventListener('contextmenu', (event) => event.preventDefault());
  fillButton.onclick = () => {
    if (!fillHeld) resizeWindow('fill');
    fillHeld = false;
  };
  $('attachButton').onclick = () => $('attachInput').click();
  $('attachInput').onchange = () => {
    void transfer.attachFiles($('attachInput').files);
    $('attachInput').value = '';
  };
  input = installInput({
    zoom,
    touchViewer,
    stage,
    touchCursor: $('touchCursor'),
    softKeyboard: $('softKeyboard'),
    mode: () => (prefs?.touch === 'direct' ? 'direct' : 'mouse'),
    getHost,
    getSwapCtrlCmd,
    send: (data) => getCurrent()?.sendInput(data) ?? false,
    cancelPending: () => getCurrent()?.sendInput.cancelPending?.(),
    onBeforePaste: transfer.syncClipboardBeforePaste,
    onRemoteClipboardAction: transfer.noteRemoteClipboardAction,
    planEdgeCross,
    canMoveRelative: () => supports(host, 'relativeMouse'),
    canPressFresh: () => supports(host, 'freshPress'),
  });
  panels = installPanels({
    panel,
    toolbar,
    zoom,
    touchViewer,
    input,
    getHost,
    setHost: (next) => {
      host = next;
      displaySwitcher?.refresh();
    },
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
    connect: session.connect,
    hdrChanged: session.hdrChanged,
    onHdrChange: session.onHdrChange,
    load,
    refreshBadges,
    refreshHud: overlay.refreshHud,
    onDataSaverDisabled: syncViewerRefresh,
    subscribeRtcStats: overlay.subscribeRtcStats,
    getLatestRtcStats: overlay.getLatestRtcStats,
    scheduleHide,
    clearHideTimer: () => clearTimeout(hideTimer),
    onHostUpdate: overlay.receiveHostUpdate,
    showToast: (msg, ms) => transfer.showToast(msg, ms),
    restoreStageFocus,
    newVirtualTarget,
    getFit: () => fit,
    setFit,
    prefDefaults: DEFAULTS,
    canUseHevc,
    soundOn,
    setSound,
    mic,
    setTouchMode: (mode) => {
      input.flushPendingTap?.();
      prefs.touch = mode;
      save();
      refreshTouchMode();
    },
  });
  displaySwitcher = installDisplaySwitcher({
    toolbar,
    container: $('displaySwitcher'),
    items: $('displaySwitcherItems'),
    moreButton: $('displayMoreButton'),
    getHost,
    getDisplay,
    phoneViewer,
    onSelectDisplay: (nextDisplay) => selectDisplay(nextDisplay, true),
    onOpenPanel: (trigger) => panels.openDisplayPanel(trigger),
    onClosePanel: () => panels.closePanel(),
    restoreStageFocus,
    getMoreLabel: () => t('toolbar.displayTitle'),
  });
  // With the display fitted above the keyboard, nothing is left to scroll clear of it.
  const keyboardZoom = Object.create(zoom, {
    setKeyboardInset: { value: (...args) => zoom.setKeyboardInset?.(...(fitsKeyboard() ? [0] : args)) },
  });
  const { refreshTouchMode, closeKeyboard, releaseKeys, toggleControls } = installMobileUI({
    mic,
    attach: () => $('attachInput').click(),
    showToast: (message, ms) => transfer.showToast(message, ms),
    touchViewer,
    zoom: keyboardZoom,
    input,
    getHost,
    getPrefs,
    save,
    closePanel: panels.closePanel,
    restoreStageFocus,
  });

  onSetting('theme', () => window.__trTheme());
  window.addEventListener('popstate', load);
  window.addEventListener('pagehide', () => {
    beginSelection();
    session.retireOnPageHide();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) load(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncViewerRefresh();
  });
  onLanguageChange(() => {
    if (display) {
      setLabel('displayButton', display.name);
      $('displayButton').title = t('toolbar.displayTitle');
    }
    displaySwitcher?.refresh();
    refreshBadges();
    if (prefs) refreshSound();
    const activeFS = Boolean(document.fullscreenElement);
    setLabel('full', activeFS ? t('toolbar.exitFullscreen') : t('toolbar.fullscreen'));
    if (panel.open) panels.closePanel();
  });
  load(true);
}
