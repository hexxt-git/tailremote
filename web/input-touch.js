import { clickHaptic, grabHaptic } from './haptics.js';
import { clearPendingWheel } from './input-sender.js';
import { installSoftKeyboard } from './input-soft-keyboard.js';
import { getSetting } from './settings.js';

const clamp = (n) => Math.max(0, Math.min(1, n));

export const scrollGain = () => getSetting('scrollSpeed') * (getSetting('naturalScroll') === 'on' ? 1 : -1);

export function mouseGain(frameWidth, speedPxPerMs) {
  if (!Number.isFinite(frameWidth) || !Number.isFinite(speedPxPerMs)) return 1;
  const t = clamp((speedPxPerMs - 0.35) / 1.15);
  return 1 + 0.6 * t * t * (3 - 2 * t);
}

export function installTouchInput({
  stage,
  zoom,
  touchViewer,
  touchCursor,
  freshPress,
  softKeyboard,
  mode,
  state,
  modifiers,
  pointAt,
  pointer,
  commitTap,
  send,
  transmit,
  emitKey,
  enqueue,
  paste,
  keyTap,
  clearLatched,
  consumeLatched,
  releaseLatchedCodes,
  onBeforePaste,
  onRemoteClipboardAction,
  onHardwareKey,
  onProxyBlur,
  isCapturingPaste,
  crossEdge,
  trackEdgeDwell,
  isLooking = () => false,
  look,
}) {
  const { latched } = state;
  const mouseDock = document.getElementById('mouseDock');
  const statsHud = document.getElementById('statsHud');
  let dockRect = null;
  let hudRect = null;
  const invalidateDockRect = () => { dockRect = null; };
  const invalidateHudRect = () => { hudRect = null; };
  if (touchViewer && mouseDock) {
    window.addEventListener('resize', invalidateDockRect, { passive: true });
    window.visualViewport?.addEventListener('resize', invalidateDockRect, { passive: true });
    let dockHidden = mouseDock.hidden || mouseDock.classList.contains('dock-hidden');
    new MutationObserver(() => {
      const hidden = mouseDock.hidden || mouseDock.classList.contains('dock-hidden');
      if (hidden !== dockHidden) {
        dockHidden = hidden;
        invalidateDockRect();
      }
    }).observe(mouseDock, { attributes: true, attributeFilter: ['hidden', 'class'] });
    mouseDock.addEventListener('transitionend', invalidateDockRect, { passive: true });
    new ResizeObserver(invalidateDockRect).observe(mouseDock);
  }
  if (statsHud) {
    window.addEventListener('resize', invalidateHudRect, { passive: true });
    window.visualViewport?.addEventListener('resize', invalidateHudRect, { passive: true });
    new MutationObserver(invalidateHudRect).observe(statsHud, {
      attributes: true,
      attributeFilter: ['hidden'],
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  function updateHudAvoidance(cx, cy) {
    if (!statsHud || statsHud.hidden) return;
    if (!hudRect) hudRect = statsHud.getBoundingClientRect();
    const pad = 12;
    const near =
      cx >= hudRect.left - pad &&
      cx <= hudRect.right + pad &&
      cy >= hudRect.top - pad &&
      cy <= hudRect.bottom + pad;
    statsHud.classList.toggle('cursor-near', near);
  }

  let clickPulseTimer = null;
  let hardwarePointer = false;
  function onHardwarePointer(event) {
    if (event.pointerType === 'mouse' && !hardwarePointer) {
      hardwarePointer = true;
      document.body.classList.add('real-mouse');
      renderCursor();
    }
  }
  if (touchCursor && !touchViewer) touchCursor.hidden = true;
  if (touchViewer) {
    window.addEventListener('pointermove', onHardwarePointer, { passive: true });
    window.addEventListener('pointerdown', onHardwarePointer, { passive: true });
  }
  function renderCursor() {
    if (!touchViewer || !touchCursor) return;
    const { frame, viewport } = zoom;
    const visible = Boolean(!hardwarePointer && mode() !== 'direct' && frame && viewport);
    touchCursor.hidden = !visible;
    if (!visible) {
      if (mouseDock?.classList.contains('cursor-under')) mouseDock.classList.remove('cursor-under');
      if (statsHud?.classList.contains('cursor-near')) statsHud.classList.remove('cursor-near');
      return;
    }
    const x = frame.left - viewport.left + state.pos.x * frame.width;
    const y = frame.top - viewport.top + state.pos.y * frame.height;
    const z = zoom.scale || 1;
    const cursorScale = 0.42 + 0.58 * Math.min(1, Math.max(0, (z - 1) / 2));
    touchCursor.style.transform =
      'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) scale(' + cursorScale.toFixed(3) + ')';
    if (mouseDock && !mouseDock.hidden && !mouseDock.classList.contains('dock-hidden')) {
      if (!dockRect) dockRect = mouseDock.getBoundingClientRect();
      const r = dockRect;
      const cx = viewport.left + x;
      const cy = viewport.top + y;
      let under = cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
      if (under) {
        // Clip hit area to the 76px top corner radius.
        const rx = Math.min(76, r.width / 2);
        const ry = Math.min(76, r.height);
        if (cy < r.top + ry) {
          const leftCx = r.left + rx;
          const rightCx = r.right - rx;
          const archCy = r.top + ry;
          if (cx < leftCx) {
            const dx = (cx - leftCx) / rx;
            const dy = (cy - archCy) / ry;
            under = dx * dx + dy * dy <= 1;
          } else if (cx > rightCx) {
            const dx = (cx - rightCx) / rx;
            const dy = (cy - archCy) / ry;
            under = dx * dx + dy * dy <= 1;
          }
        }
      }
      mouseDock.classList.toggle('cursor-under', under);
    } else {
      mouseDock?.classList.remove('cursor-under');
    }
    updateHudAvoidance(viewport.left + x, viewport.top + y);
    if (state.buttons !== 0 || gesture?.holdReady) {
      touchCursor.classList.add('pressed');
    } else if (!clickPulseTimer) {
      touchCursor.classList.remove('pressed');
    }
  }

  function pulseCursorClick() {
    if (!touchCursor || touchCursor.hidden) return;
    clearTimeout(clickPulseTimer);
    touchCursor.classList.add('pressed');
    clickPulseTimer = setTimeout(() => {
      clickPulseTimer = null;
      if (!state.buttons && !gesture?.holdReady) touchCursor.classList.remove('pressed');
    }, 45);
  }
  if (touchViewer && 'onChange' in zoom) zoom.onChange = renderCursor;

  let gesture;
  let holdTimer;
  function clampCursorToViewport() {
    const { frame, viewport } = zoom;
    if (!frame || !viewport) return;
    const left = Math.max(0, (viewport.left - frame.left) / frame.width);
    const right = Math.min(1, (viewport.right - frame.left) / frame.width);
    const top = Math.max(0, (viewport.top - frame.top) / frame.height);
    const bottom = Math.min(1, (viewport.bottom - frame.top) / frame.height);
    state.pos = {
      x: Math.max(left, Math.min(right, state.pos.x)),
      y: Math.max(top, Math.min(bottom, state.pos.y)),
    };
    renderCursor();
  }

  let mouseLastTs = 0;
  let mouseVelEma = 0;

  // Travel past an edge (screen pixels) before the pointer crosses to the next
  // display, so touching an edge does not switch by accident.
  const EDGE_PUSH = 36;
  const EDGE_PUSH_DRAG = 18;
  let edgePush = { edge: '', travel: 0, ts: 0 };

  function pushEdge(x, y, frame, now) {
    const overX = (x < 0 ? x : Math.max(0, x - 1)) * frame.width;
    const overY = (y < 0 ? y : Math.max(0, y - 1)) * frame.height;
    if (!overX && !overY) {
      edgePush.edge = '';
      return false;
    }
    const edge = Math.abs(overX) >= Math.abs(overY)
      ? (overX < 0 ? 'left' : 'right')
      : (overY < 0 ? 'top' : 'bottom');
    const fresh = edge !== edgePush.edge || now - edgePush.ts > 500;
    const travel = (fresh ? 0 : edgePush.travel) + Math.max(Math.abs(overX), Math.abs(overY));
    edgePush = { edge, travel, ts: now };
    if (travel < (state.buttons ? EDGE_PUSH_DRAG : EDGE_PUSH)) return false;
    edgePush.edge = '';
    return Boolean(crossEdge?.(edge, true));
  }

  function moveMouse(dx, dy) {
    const { frame, viewport } = zoom;
    if (!frame || !viewport) return;
    const now = performance.now();
    const dist = Math.hypot(dx, dy);
    let g = 1;
    if (dist > 0) {
      const gapMs = mouseLastTs ? now - mouseLastTs : 0;
      mouseLastTs = now;
      if (gapMs > 80) {
        mouseVelEma = 0;
      } else if (gapMs > 0) {
        const dtMs = Math.max(4, Math.min(80, gapMs));
        const instSpeed = dist / dtMs;
        mouseVelEma = mouseVelEma > 0 ? mouseVelEma * 0.55 + instSpeed * 0.45 : instSpeed;
      }
      g = mouseGain(frame.width, mouseVelEma) * getSetting('pointerSpeed');
    } else {
      mouseLastTs = now;
      mouseVelEma = 0;
    }
    const nextX = state.pos.x + (dx * g) / frame.width;
    const nextY = state.pos.y + (dy * g) / frame.height;
    state.pos = { x: clamp(nextX), y: clamp(nextY) };
    if (dist > 0 && pushEdge(nextX, nextY, frame, now)) {
      renderCursor();
      return;
    }
    if (dx || dy) revealCursor();
    else renderCursor();
  }

  /** Pans a zoomed picture until the pointer is in view. */
  function revealCursor() {
    const { frame, viewport } = zoom;
    if (frame && viewport && zoom.isZoomed) {
      const sx = frame.left + frame.width * state.pos.x;
      const sy = frame.top + frame.height * state.pos.y;
      const margin = Math.min(32, viewport.width * 0.12, viewport.height * 0.12);
      let bottom = viewport.bottom - margin;
      if (mouseDock && !mouseDock.hidden && !mouseDock.classList.contains('dock-hidden')) {
        if (!dockRect) dockRect = mouseDock.getBoundingClientRect();
        if (dockRect.height > 0) bottom = Math.max(viewport.top + margin, Math.min(bottom, dockRect.top - 28));
      }
      let panX = 0,
        panY = 0;
      if (sx < viewport.left + margin) panX = viewport.left + margin - sx;
      else if (sx > viewport.right - margin) panX = viewport.right - margin - sx;
      if (sy < viewport.top + margin) panY = viewport.top + margin - sy;
      else if (sy > bottom) panY = bottom - sy;
      if (panX || panY) zoom.panBy(panX, panY);
    }
    renderCursor();
  }

  function center(touches) {
    let x = 0,
      y = 0;
    for (const t of touches) {
      x += t.clientX;
      y += t.clientY;
    }
    return { x: x / touches.length, y: y / touches.length };
  }

  const places = (touches) => new Map(Array.from(touches, (t) => [t.identifier, { x: t.clientX, y: t.clientY }]));

  /** Follows whichever finger moved most, so another one can rest on the picture or take over. */
  function followDrag(touches) {
    let far = { x: 0, y: 0, at: gesture.last };
    for (const t of touches) {
      const from = gesture.fingers.get(t.identifier);
      const at = { x: t.clientX, y: t.clientY };
      gesture.fingers.set(t.identifier, at);
      if (from && Math.hypot(at.x - from.x, at.y - from.y) > Math.hypot(far.x, far.y)) far = { x: at.x - from.x, y: at.y - from.y, at };
    }
    gesture.last = far.at;
    if (!far.x && !far.y) return;
    gesture.moved = true;
    moveMouse(far.x, far.y);
    pointer('move', 0, modifiers());
  }

  function span(touches) {
    return Math.hypot(
      touches[1].clientX - touches[0].clientX,
      touches[1].clientY - touches[0].clientY,
    );
  }

  const EDGE_MARGIN = 40;
  const EDGE_MIN_SPEED = 140;
  const EDGE_MAX_SPEED = 360;
  let edgePanRaf = 0;
  let edgePanLastTs = 0;

  const INERTIA_FRICTION = 7.5;
  const SCROLL_INERTIA_FRICTION = 5.5;
  const INERTIA_MIN_SPEED = 140;
  const INERTIA_MAX_SPEED = 2800;
  const INERTIA_STOP_SPEED = 18;
  const INERTIA_CATCH_SPEED = 180;
  const INERTIA_MAX_IDLE_MS = 65;
  const INERTIA_BOUNCE_MIN = 220;
  const INERTIA_BOUNCE_CAP = 520;
  const PAIR_TAP_RADIUS = 12;
  const THUMB_ZOOM_WINDOW_MS = 150;
  const THUMB_ZOOM_RADIUS = 32;
  let inertiaRaf = 0;
  let inertiaKind = '';
  let inertiaLastTs = 0;
  let inertiaVx = 0;
  let inertiaVy = 0;
  let inertiaScrollX = 0.5;
  let inertiaScrollY = 0.5;
  let pendingTap = null;
  let pendingTapTimer = null;

  function clearPendingTap() {
    if (pendingTapTimer) {
      clearTimeout(pendingTapTimer);
      pendingTapTimer = null;
    }
    pendingTap = null;
  }

  function emitPendingTap(tap, direct = false) {
    if (!tap || !tap.target) return;
    state.pos = tap.target;
    clickHaptic();
    pulseCursorClick();
    pointer('move', 0, tap.mods, 0, direct, false);
    pointer('down', 0, tap.mods, 0, direct, false);
    pointer('up', 0, tap.mods, 0, direct, false);
  }

  function flushPendingTap() {
    const tap = pendingTap;
    clearPendingTap();
    if (!tap || !tap.target) return;
    commitTap(tap, emitPendingTap);
  }

  function trackVelocity(g, dx, dy) {
    const now = performance.now();
    const dt = (now - g.velTs) / 1000;
    if (dt > 0.001) {
      const ivx = dx / dt;
      const ivy = dy / dt;
      g.lastSpeed = Math.hypot(ivx, ivy);
      if (dt > 0.08) {
        g.vx = ivx;
        g.vy = ivy;
      } else {
        const alpha = Math.min(1, dt / 0.03);
        g.vx = g.vx * (1 - alpha) + ivx * alpha;
        g.vy = g.vy * (1 - alpha) + ivy * alpha;
      }
      g.velTs = now;
    }
  }

  function stopPanInertia() {
    if (inertiaRaf) {
      cancelAnimationFrame(inertiaRaf);
      inertiaRaf = 0;
    }
    if (inertiaKind === 'scroll') clearPendingWheel();
    inertiaKind = '';
    inertiaLastTs = 0;
    inertiaVx = 0;
    inertiaVy = 0;
  }

  function stepPanInertia(ts) {
    inertiaRaf = 0;
    const beforeFrame = zoom.frame;
    if (!beforeFrame || (inertiaKind === 'pan' && !zoom.isZoomed && zoom.keyboardInset <= 0)) {
      stopPanInertia();
      return;
    }
    const dt = inertiaLastTs ? Math.max(0, (ts - inertiaLastTs) / 1000) : 1 / 60;
    inertiaLastTs = ts;
    if (dt > 0) {
      const friction = inertiaKind === 'scroll' ? SCROLL_INERTIA_FRICTION : INERTIA_FRICTION;
      const decay = Math.exp(-friction * dt);
      const scale = (1 - decay) / friction;
      const stepX = inertiaVx * scale;
      const stepY = inertiaVy * scale;
      if (inertiaKind === 'scroll') {
        if (Math.hypot(stepX, stepY) >= 0.05) {
          send({ type: 'wheel', x: inertiaScrollX, y: inertiaScrollY, dx: -stepX, dy: -stepY, modifiers: modifiers() });
        }
      } else {
        const prevLeft = beforeFrame.left;
        const prevTop = beforeFrame.top;
        zoom.panBy(stepX, stepY);
        const afterFrame = zoom.frame;
        if (!afterFrame) {
          stopPanInertia();
          return;
        }
        if (Math.abs(stepX) > 0.05 && Math.abs(afterFrame.left - prevLeft) < 0.01) {
          const hitVx = inertiaVx;
          inertiaVx = 0;
          if (Math.abs(hitVx) >= INERTIA_BOUNCE_MIN && Math.abs(inertiaVy) < INERTIA_STOP_SPEED) {
            const impulse = Math.max(-INERTIA_BOUNCE_CAP, Math.min(INERTIA_BOUNCE_CAP, hitVx * 0.28));
            stopPanInertia();
            zoom.settle?.(impulse, 0);
            return;
          }
        }
        if (Math.abs(stepY) > 0.05 && Math.abs(afterFrame.top - prevTop) < 0.01) {
          const hitVy = inertiaVy;
          inertiaVy = 0;
          if (Math.abs(hitVy) >= INERTIA_BOUNCE_MIN && Math.abs(inertiaVx) < INERTIA_STOP_SPEED) {
            const impulse = Math.max(-INERTIA_BOUNCE_CAP, Math.min(INERTIA_BOUNCE_CAP, hitVy * 0.28));
            stopPanInertia();
            zoom.settle?.(0, impulse);
            return;
          }
        }
      }
      inertiaVx *= decay;
      inertiaVy *= decay;
    }
    if (Math.hypot(inertiaVx, inertiaVy) < INERTIA_STOP_SPEED) {
      stopPanInertia();
      return;
    }
    inertiaRaf = requestAnimationFrame(stepPanInertia);
  }

  function startInertia(kind, vx, vy) {
    const speed = Math.hypot(vx, vy);
    if (speed < INERTIA_MIN_SPEED) return;
    if (kind === 'pan' && !zoom.isZoomed && zoom.keyboardInset <= 0) return;
    if (speed > INERTIA_MAX_SPEED) {
      const cap = INERTIA_MAX_SPEED / speed;
      vx *= cap;
      vy *= cap;
    }
    inertiaKind = kind;
    inertiaVx = vx;
    inertiaVy = vy;
    inertiaScrollX = state.pos.x;
    inertiaScrollY = state.pos.y;
    inertiaLastTs = 0;
    if (!inertiaRaf) inertiaRaf = requestAnimationFrame(stepPanInertia);
  }

  function edgeAxisVelocity(coord, low, high) {
    const distLow = coord - low;
    if (distLow < EDGE_MARGIN) {
      return EDGE_MIN_SPEED + (EDGE_MAX_SPEED - EDGE_MIN_SPEED) * clamp(1 - distLow / EDGE_MARGIN);
    }
    const distHigh = high - coord;
    if (distHigh < EDGE_MARGIN) {
      return -(EDGE_MIN_SPEED + (EDGE_MAX_SPEED - EDGE_MIN_SPEED) * clamp(1 - distHigh / EDGE_MARGIN));
    }
    return 0;
  }

  function stopEdgeAutoPan() {
    if (edgePanRaf) {
      cancelAnimationFrame(edgePanRaf);
      edgePanRaf = 0;
    }
    edgePanLastTs = 0;
  }

  function stepEdgeAutoPan(ts) {
    edgePanRaf = 0;
    if (!gesture || !gesture.direct || !gesture.drag || !zoom.isZoomed) {
      edgePanLastTs = 0;
      return;
    }
    const vp = zoom.viewport;
    const beforeFrame = zoom.frame;
    if (!vp || !beforeFrame) {
      edgePanLastTs = 0;
      return;
    }
    const vx = edgeAxisVelocity(gesture.last.x, vp.left, vp.left + vp.width);
    const vy = edgeAxisVelocity(gesture.last.y, vp.top, vp.top + vp.height);
    if (!vx && !vy) {
      edgePanLastTs = 0;
      return;
    }
    const dt = edgePanLastTs ? Math.min(0.05, Math.max(0, (ts - edgePanLastTs) / 1000)) : 1 / 60;
    edgePanLastTs = ts;
    if (dt > 0) {
      const prevLeft = beforeFrame.left;
      const prevTop = beforeFrame.top;
      zoom.panBy(vx * dt, vy * dt);
      const afterFrame = zoom.frame;
      if (
        afterFrame &&
        afterFrame.width > 0 &&
        afterFrame.height > 0 &&
        (Math.abs(afterFrame.left - prevLeft) > 0.01 || Math.abs(afterFrame.top - prevTop) > 0.01)
      ) {
        state.pos.x = clamp((gesture.last.x - afterFrame.left) / afterFrame.width);
        state.pos.y = clamp((gesture.last.y - afterFrame.top) / afterFrame.height);
        pointer('move', 0, modifiers());
      }
    }
    edgePanRaf = requestAnimationFrame(stepEdgeAutoPan);
  }

  function updateEdgeAutoPan() {
    if (!gesture || !gesture.direct || !gesture.drag || !zoom.isZoomed || !zoom.viewport) {
      stopEdgeAutoPan();
      return;
    }
    const vp = zoom.viewport;
    const vx = edgeAxisVelocity(gesture.last.x, vp.left, vp.left + vp.width);
    const vy = edgeAxisVelocity(gesture.last.y, vp.top, vp.top + vp.height);
    if (!vx && !vy) {
      stopEdgeAutoPan();
      return;
    }
    if (!edgePanRaf) {
      edgePanLastTs = 0;
      edgePanRaf = requestAnimationFrame(stepEdgeAutoPan);
    }
  }

  function pressGestureButton(button, mods) {
    if (gesture.direct) {
      state.pos = gesture.target;
      pointer('move', 0, mods);
    }
    pointer('down', button, mods);
  }

  function clickGesture(button) {
    if (gesture.direct && !gesture.target) return;
    const mods = modifiers();
    clickHaptic();
    pulseCursorClick();
    pressGestureButton(button, mods);
    pointer('up', button, mods);
  }

  function endDrag() {
    stopEdgeAutoPan();
    if (gesture?.drag) pointer('up', 0, modifiers());
    clearTimeout(holdTimer);
  }

  // Trackpad mode: a tap, then a second touch that stays or slides, drags.
  // Direct mode uses the same movement for one-finger zoom.
  const TAP_DRAG_WINDOW_MS = 340;
  const TAP_DRAG_RADIUS = 60;
  const TAP_DRAG_HOLD_MS = 150;
  const TAP_DRAG_SLOP = 8;
  // A finger that ran out of room near the edge may land again and carry on.
  // Anywhere else the drop is immediate.
  const DRAG_LOCK_MS = 260;
  const DRAG_LOCK_EDGE = 44;
  let lastTap = null;
  let dragLockTimer = 0;

  function grab() {
    gesture.holdReady = false;
    gesture.dragArm = false;
    gesture.tapDrag = true;
    gesture.drag = true;
    // The tap before it was a click, and a double-click drag zooms windows and selects whole words.
    freshPress?.();
    pointer('down', 0, modifiers(), 1);
    grabHaptic();
  }

  function finishDragLock() {
    if (!dragLockTimer) return false;
    clearTimeout(dragLockTimer);
    dragLockTimer = 0;
    pointer('up', 0, modifiers());
    return true;
  }

  function dropDrag() {
    const { viewport } = zoom;
    const { last, tapDrag, moved } = gesture;
    const nearEdge = viewport && (
      last.x - viewport.left < DRAG_LOCK_EDGE || viewport.right - last.x < DRAG_LOCK_EDGE ||
      last.y - viewport.top < DRAG_LOCK_EDGE || viewport.bottom - last.y < DRAG_LOCK_EDGE
    );
    if (tapDrag && moved && nearEdge) dragLockTimer = setTimeout(finishDragLock, DRAG_LOCK_MS);
    else endDrag();
  }

  stage.addEventListener(
    'touchstart',
    (event) => {
      if (!touchViewer || !zoom.frame) return;
      if (hardwarePointer) {
        hardwarePointer = false;
        document.body.classList.remove('real-mouse');
        renderCursor();
      }
      if (event.cancelable) event.preventDefault();
      if (gesture?.drag && !gesture.direct) {
        gesture.fingers = places(event.targetTouches);
        return;
      }
      const caughtInertia = Boolean(inertiaRaf && Math.hypot(inertiaVx, inertiaVy) >= INERTIA_CATCH_SPEED);
      stopPanInertia();
      zoom.stopSettle?.();
      const previous = gesture;
      endDrag();
      const touches = event.targetTouches;
      const count = touches.length;
      if (!count) return;
      const p = center(touches);
      const resumed = Boolean(dragLockTimer) && count === 1;
      if (resumed) {
        clearTimeout(dragLockTimer);
        dragLockTimer = 0;
      } else {
        finishDragLock();
      }
      const direct = mode() === 'direct' && !state.buttons;
      const now = performance.now();
      const zoomArm = Boolean(
        direct &&
        count === 1 &&
        !caughtInertia &&
        pendingTap &&
        Math.hypot(p.x - pendingTap.x, p.y - pendingTap.y) <= THUMB_ZOOM_RADIUS,
      );
      if (zoomArm) {
        clearTimeout(pendingTapTimer);
        pendingTapTimer = null;
      } else if (pendingTap) {
        flushPendingTap();
      }
      if (document.activeElement !== softKeyboard) stage.focus({ preventScroll: true });
      const dragArm = Boolean(
        !direct &&
        !isLooking() &&
        count === 1 &&
        !state.buttons &&
        lastTap &&
        now - lastTap.at <= TAP_DRAG_WINDOW_MS &&
        Math.hypot(p.x - lastTap.x, p.y - lastTap.y) <= TAP_DRAG_RADIUS &&
        getSetting('tapDrag') === 'on',
      );
      lastTap = null;
      gesture = {
        dragArm,
        tapDrag: false,
        count,
        fingers: places(touches),
        last: p,
        start: p,
        direct,
        moved: false,
        startedAt: previous?.startedAt ?? now,
        swiped: false,
        drag: false,
        holdReady: false,
        caughtInertia,
        zoomArm,
        zoomAnchor: null,
        zoomStartScale: 1,
        zoomStartY: p.y,
        vx: 0,
        vy: 0,
        lastSpeed: 0,
        velTs: now,
      };
      if (resumed) {
        gesture.drag = gesture.tapDrag = gesture.moved = true;
        return;
      }
      if (count >= 3) {
        gesture.kind = 'pan';
      } else if (count === 2) {
        gesture.kind = 'pair';
        gesture.startSpan = span(touches);
        gesture.moved = Boolean(previous && (
          previous.count > 1 || previous.holdReady || previous.drag || previous.swiped ||
          (previous.moved && now - previous.startedAt >= 200)
        ));
        if (previous?.holdReady) renderCursor();
        gesture.target = direct ? pointAt(p.x, p.y) : state.pos;
        if (gesture.target) state.pos = gesture.target;
      } else {
        if (direct) {
          gesture.target = pointAt(p.x, p.y);
          if (!gesture.target) return;
          state.pos = gesture.target;
        } else if (isLooking()) {
          return;
        } else {
          moveMouse(0, 0);
          pointer('move', 0, modifiers());
          if (state.buttons) return;
        }
        holdTimer = setTimeout(() => {
          if (gesture.moved || state.buttons) return;
          if (gesture.dragArm) return grab();
          gesture.holdReady = true;
          gesture.zoomArm = false;
          clearPendingTap();
          renderCursor();
          grabHaptic();
        }, direct ? 380 : dragArm ? TAP_DRAG_HOLD_MS : 480);
      }
    },
    { passive: false },
  );

  stage.addEventListener(
    'touchmove',
    (event) => {
      if (!gesture || !zoom.frame) return;
      if (event.cancelable) event.preventDefault();
      const g = gesture;
      if (g.drag && !g.direct) return followDrag(event.changedTouches);
      const touches = event.targetTouches;
      if (touches.length !== g.count) {
        stopEdgeAutoPan();
        return;
      }
      const p = center(touches);
      const dx = p.x - g.last.x,
        dy = p.y - g.last.y;
      const travel = Math.hypot(dx, dy);
      if (g.count === 2) {
        const distance = span(touches);
        if (g.kind === 'pair') {
          const totalSpread = Math.abs(distance - g.startSpan);
          const totalTravel = Math.hypot(p.x - g.start.x, p.y - g.start.y);
          if (Math.max(totalSpread, totalTravel) < PAIR_TAP_RADIUS) return;
          // Lock once using cumulative motion: spread zooms, parallel motion scrolls.
          g.kind = totalSpread >= totalTravel * 0.7 && totalSpread >= 10 ? 'pinch' : 'scroll';
          if (g.kind === 'pinch') {
            g.pinchStartScale = zoom.scale;
            g.pinchStartSpan = distance;
          }
        }
        if (g.kind === 'pinch') {
          if (g.pinchStartSpan > 0) zoom.zoomAt((g.pinchStartScale * distance) / g.pinchStartSpan, g.last, p, true);
          if (!g.direct) {
            clampCursorToViewport();
          }
        } else {
          send({ type: 'wheel', ...state.pos, dx: -dx, dy: -dy, modifiers: modifiers() });
          trackVelocity(g, dx, dy);
        }
      } else {
        if (!g.moved && travel < (g.dragArm ? TAP_DRAG_SLOP : g.count === 1 ? 5 : 3)) return;
        if (!g.moved) clearTimeout(holdTimer);
        if (g.count === 1 && !g.swiped) g.swiped = Math.hypot(p.x - g.start.x, p.y - g.start.y) >= PAIR_TAP_RADIUS;
        if (g.dragArm) {
          grab();
        } else if (g.holdReady) {
          g.holdReady = false;
          g.drag = true;
          pressGestureButton(0, modifiers());
        }
        if (g.zoomArm) {
          const totalDx = p.x - g.start.x;
          const totalDy = p.y - g.start.y;
          if (Math.hypot(totalDx, totalDy) < 8) return;
          g.zoomArm = false;
          if (Math.abs(totalDy) >= Math.abs(totalDx) * 0.7) {
            clearPendingTap();
            const f = zoom.frame;
            g.kind = 'oneHandZoom';
            g.zoomAnchor = g.target
              ? g.start
              : { x: f.left + f.width / 2, y: f.top + f.height / 2 };
            g.zoomStartScale = zoom.scale;
            g.zoomStartY = p.y;
          } else {
            flushPendingTap();
          }
        }
        if (g.kind === 'oneHandZoom') {
          const requested = g.zoomStartScale * Math.exp((p.y - g.zoomStartY) / 150);
          zoom.zoomAt(requested, g.zoomAnchor, g.zoomAnchor, true);
          g.moved = true;
          g.last = p;
          return;
        }
        if (isLooking() && g.count === 1) {
          look(dx, dy);
        } else if (g.direct && !g.drag && g.count === 1 && !zoom.isZoomed && !(zoom.keyboardInset > 0)) {
          // Nothing to pan, so the finger scrolls what is under it. A shorter slide may
          // still turn out to be the first finger of a pinch or a two-finger tap.
          g.moved = true;
          if (!g.swiped) return;
          g.kind = 'scroll';
          send({ type: 'wheel', ...state.pos, dx: -dx, dy: -dy, modifiers: modifiers() });
          trackVelocity(g, dx, dy);
        } else if (g.kind === 'pan' || (g.direct && !g.drag)) {
          zoom.panBy(dx, dy, g.direct && g.count === 1);
          if (g.direct && g.count === 1) trackVelocity(g, dx, dy);
        } else {
          if (g.direct) {
            const next = pointAt(p.x, p.y, true);
            if (next) state.pos = next;
            trackEdgeDwell?.(p.x, p.y);
          } else {
            moveMouse(dx, dy);
          }
          pointer('move', 0, modifiers());
        }
      }
      g.moved = true;
      g.last = p;
      g.fingers = places(touches);
      if (g.direct && g.drag) updateEdgeAutoPan();
    },
    { passive: false },
  );

  stage.addEventListener(
    'touchend',
    (event) => {
      if (!gesture) return;
      if (event.cancelable) event.preventDefault();
      stopEdgeAutoPan();
      clearTimeout(holdTimer);
      if (event.targetTouches.length) {
        gesture.fingers = places(event.targetTouches);
        return;
      }
      // A thumb that rested on a game's picture was aiming, so lifting it must not click.
      const rested = isLooking() && gesture.count === 1 && performance.now() - gesture.startedAt > 300;
      if (gesture.drag) dropDrag();
      else if (rested) {
        gesture = null;
        return;
      } else if (gesture.kind === 'oneHandZoom') {
        zoom.settle?.();
      } else if (gesture.kind === 'pinch' || gesture.kind === 'pan') {
        zoom.settle?.();
        if (!gesture.direct) {
          clampCursorToViewport();
          pointer('move', 0, modifiers());
        }
      } else if (gesture.holdReady || (!gesture.moved && !gesture.caughtInertia)) {
        if (gesture.holdReady || gesture.kind === 'pair') {
          gesture.holdReady = false;
          if (gesture.kind !== 'pair' || performance.now() - gesture.startedAt < 600) clickGesture(2);
        } else if (gesture.direct) {
          if (gesture.zoomArm) {
            flushPendingTap();
            clickGesture(0);
          } else {
            softKb.resetSoftKeyboardBuffer();
            pendingTap = {
              target: gesture.target,
              mods: modifiers(),
              x: gesture.start.x,
              y: gesture.start.y,
            };
            pendingTapTimer = setTimeout(flushPendingTap, THUMB_ZOOM_WINDOW_MS);
          }
        } else {
          clickGesture(0);
          lastTap = { at: performance.now(), x: gesture.start.x, y: gesture.start.y };
        }
        if (zoom.isOutOfBounds?.()) zoom.settle?.();
      } else if (gesture.kind === 'scroll' && gesture.moved) {
        if (
          gesture.lastSpeed >= INERTIA_MIN_SPEED &&
          performance.now() - gesture.velTs <= INERTIA_MAX_IDLE_MS
        ) {
          startInertia('scroll', gesture.vx, gesture.vy);
        }
      } else if (gesture.direct && !gesture.drag && gesture.count === 1 && gesture.moved) {
        if (zoom.isOutOfBounds?.()) {
          zoom.settle?.();
        } else if (
          gesture.lastSpeed >= INERTIA_MIN_SPEED &&
          performance.now() - gesture.velTs <= INERTIA_MAX_IDLE_MS
        ) {
          startInertia('pan', gesture.vx, gesture.vy);
        }
      } else {
        if (zoom.isOutOfBounds?.()) zoom.settle?.();
      }
      gesture = null;
    },
    { passive: false },
  );

  stage.addEventListener('touchcancel', () => {
    clearPendingTap();
    stopPanInertia();
    zoom.settle?.();
    finishDragLock();
    lastTap = null;
    endDrag();
    gesture = null;
    renderCursor();
  });

  const softKb = installSoftKeyboard({
    stage,
    touchViewer,
    softKeyboard,
    latched,
    modifiers,
    send,
    transmit,
    emitKey,
    enqueue,
    paste,
    keyTap,
    clearLatched,
    consumeLatched,
    releaseLatchedCodes,
    onBeforePaste,
    onRemoteClipboardAction,
    onHardwareKey,
    onProxyBlur,
    isCapturingPaste,
  });

  return {
    renderCursor,
    updateHudAvoidance,
    clearHudAvoidance: () => statsHud?.classList.remove('cursor-near'),
    moveMouse,
    revealCursor,
    flushPendingTap,
    cancelGesture() {
      clearPendingTap();
      mouseLastTs = 0;
      mouseVelEma = 0;
      stopPanInertia();
      zoom.stopSettle?.();
      stopEdgeAutoPan();
      clearTimeout(holdTimer);
      clearTimeout(dragLockTimer);
      dragLockTimer = 0;
      lastTap = null;
      gesture = null;
      renderCursor();
    },
    isTouchGestureActive: () => Boolean(gesture || dragLockTimer),
    ...softKb,
  };
}
