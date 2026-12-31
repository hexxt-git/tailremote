"""Mobile trackpad bottom clearance checks in Chrome."""

from __future__ import annotations

import base64
import os
from pathlib import Path
from typing import Any

from .web_checks import _desktop_status
from .web_desktop_checks import DIRECT_TOUCH_INIT_SCRIPT
from .web_harness import close_cdp_target, open_cdp_target


def run_spaces_stick_check(cdp: Any, base_url: str, status_state: dict[str, Any], wait_until: Any) -> None:
    previous = dict(status_state)
    target, sid = open_cdp_target(cdp)
    try:
        cdp.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5}, session_id=sid)
        layout = "localStorage.setItem('tailremote.setting.spacesStick', 'on'); localStorage.removeItem('tailremote.touchMode');"
        cdp.call('Page.addScriptToEvaluateOnNewDocument', {'source': layout + DIRECT_TOUCH_INIT_SCRIPT}, session_id=sid)

        def touch(kind: str, points: list[dict[str, float]]) -> None:
            cdp.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': points}, session_id=sid)

        def rect(element: str) -> dict[str, float]:
            return cdp.evaluate(f"document.getElementById('{element}').getBoundingClientRect().toJSON()", sid)

        def load(platform: str, width: int, height: int) -> None:
            status_state.clear()
            status_state.update(_desktop_status('spaces-stick'), platform=platform)
            cdp.call('Emulation.setDeviceMetricsOverride', {
                'width': width, 'height': height, 'deviceScaleFactor': 2, 'mobile': True,
            }, session_id=sid)
            cdp.call('Page.navigate', {'url': f'{base_url}/display/spaces-stick'}, session_id=sid)
            wait_until(lambda: cdp.evaluate("window.__directInputOpen === true && !document.getElementById('dockKeyboard').hidden", sid),
                       'Spaces stick input did not open')
            cdp.evaluate("document.getElementById('connection').hidden = true", sid)

        load('windows', 390, 844)
        if not cdp.evaluate("document.getElementById('dockSpaces').hidden", sid):
            raise RuntimeError('Spaces stick is visible for a Windows host')

        for width, height in [(320, 568), (390, 844), (430, 932), (844, 390)]:
            load('macos', width, height)
            stick, keyboard = rect('dockSpaces'), rect('dockKeyboard')
            if stick['left'] < 0 or abs(stick['left'] + keyboard['right'] - width) > 1 or abs(stick['top'] - keyboard['top']) > 1:
                raise RuntimeError(f'Spaces stick does not mirror the keyboard button at {width}x{height}: {stick} {keyboard}')
            middle = stick['top'] + stick['height'] / 2
            hits = [cdp.evaluate(f"document.elementFromPoint({x}, {y})?.closest('button, #mouseDock')?.id", sid) for x, y in [
                (stick['left'] - 10, middle), (stick['right'] + 9, middle),
                (stick['left'] + 23, stick['top'] - 13), (stick['left'] + 23, stick['bottom'] + 13),
            ]]
            if hits != ['dockSpaces'] * 4:
                raise RuntimeError(f'Spaces stick hit area is too small at {width}x{height}: {hits}')
            dock = rect('mouseDock')
            if cdp.evaluate(f"document.elementFromPoint({dock['left'] + 2}, {dock['bottom'] - 10})?.closest('button, #mouseDock')?.id", sid) != 'mouseDock':
                raise RuntimeError(f'Spaces stick hit area covers the mouse dock at {width}x{height}')
            if os.environ.get('TAILREMOTE_WEB_SCREENSHOTS'):
                path = Path(os.environ['TAILREMOTE_WEB_SCREENSHOTS'])
                path.mkdir(parents=True, exist_ok=True)
                shot = cdp.call('Page.captureScreenshot', {'format': 'png'}, session_id=sid)
                (path / f'spaces-{width}x{height}.png').write_bytes(base64.b64decode(shot['data']))

        load('macos', 390, 844)
        cdp.evaluate("""(() => {
          window.__stickKeys = [];
          window.__directInputCh.send = (data) => {
            const b = new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength);
            if (b[0] === 5 || b[0] === 6)
              window.__stickKeys.push([b[0], b[1], new TextDecoder().decode(b.subarray(4, 4 + b[3]))]);
          };
        })()""", sid)

        def combo(modifier: str, bit: int, code: str) -> list[list[Any]]:
            return [[5, bit, modifier], [5, bit, code], [6, bit, code], [6, 0, modifier]]

        left, right, up = (combo('ControlLeft', 2, code) for code in ('ArrowLeft', 'ArrowRight', 'ArrowUp'))
        gestures: list[tuple[str, list[tuple[int, int]], list[list[Any]]]] = [
            ('tap', [], combo('MetaLeft', 8, 'Space')),
            ('left', [(-12, 0), (-30, 2), (-60, 4)], left),
            ('right', [(12, 0), (30, 2), (60, 4)], right),
            ('up', [(0, -12), (2, -30), (4, -60)], up),
            ('down', [(0, 12), (0, 30)], [[5, 0, 'Escape'], [6, 0, 'Escape']]),
            ('short drag', [(8, 0), (14, 0)], []),
            ('right twice', [(30, 0), (2, 0), (30, 0)], right + right),
        ]
        stick = rect('dockSpaces')
        cx, cy = stick['left'] + stick['width'] / 2, stick['top'] + stick['height'] / 2
        for name, moves, expected in gestures:
            cdp.evaluate('window.__stickKeys.length = 0', sid)
            touch('touchStart', [{'x': cx, 'y': cy, 'id': 1}])
            for dx, dy in moves:
                touch('touchMove', [{'x': cx + dx, 'y': cy + dy, 'id': 1}])
            touch('touchEnd', [])
            cdp.evaluate('new Promise(r => setTimeout(r, 100))', sid)
            actual = cdp.evaluate('window.__stickKeys', sid)
            if actual != expected:
                raise RuntimeError(f'Spaces stick {name} failed: expected={expected} actual={actual}')
    finally:
        close_cdp_target(cdp, target, sid, clear_touch=True)
        status_state.clear()
        status_state.update(previous)


def run_trackpad_bottom_check(cdp: Any, base_url: str, status_state: dict[str, Any], wait_until: Any) -> None:
    previous = dict(status_state)
    status_state.clear()
    status_state.update(_desktop_status('trackpad-bottom'))
    target, sid = open_cdp_target(cdp)
    try:
        cdp.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5}, session_id=sid)
        cdp.call('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]}, session_id=sid)
        cdp.call('Page.addScriptToEvaluateOnNewDocument', {'source': "localStorage.removeItem('tailremote.touchMode');" + DIRECT_TOUCH_INIT_SCRIPT}, session_id=sid)

        def touch(kind: str, points: list[dict[str, float]]) -> None:
            cdp.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': points}, session_id=sid)

        def read() -> dict[str, float]:
            return cdp.evaluate("""(async () => {
              await new Promise(requestAnimationFrame);
              const v = document.getElementById('screen').getBoundingClientRect();
              const s = document.getElementById('stage').getBoundingClientRect();
              const d = document.getElementById('mouseDock').getBoundingClientRect();
              const keyboard = document.getElementById('dockKeyboard');
              const keyboardInset = keyboard.hidden || keyboard.classList.contains('dock-hidden')
                ? 0 : s.bottom - keyboard.getBoundingClientRect().top;
              const c = new DOMMatrixReadOnly(getComputedStyle(document.getElementById('touchCursor')).transform);
              return {top: v.top, bottom: v.bottom, width: v.width, viewTop: s.top,
                viewBottom: s.bottom, viewHeight: s.height, dockTop: d.top, keyboardInset, cursorY: s.top + c.m42};
            })()""", sid)

        for width, height in [(390, 844), (844, 390), (844, 240)]:
            cdp.call('Emulation.setDeviceMetricsOverride', {
                'width': width, 'height': height, 'deviceScaleFactor': 2, 'mobile': True,
            }, session_id=sid)
            cdp.call('Page.navigate', {'url': f'{base_url}/display/trackpad-bottom'}, session_id=sid)
            wait_until(lambda: cdp.evaluate("window.__directInputOpen === true", sid), 'Trackpad input did not open')
            cdp.evaluate("""(async () => {
              const canvas = document.createElement('canvas');
              canvas.width = 1920; canvas.height = 1080;
              const ctx = canvas.getContext('2d');
              ctx.fillStyle = '#39566b'; ctx.fillRect(0, 0, 1920, 1080);
              ctx.fillStyle = '#e6b750'; ctx.fillRect(0, 1020, 1920, 60);
              const video = document.getElementById('screen');
              video.srcObject = canvas.captureStream(5); await video.play();
              video.dispatchEvent(new Event('resize'));
            })()""", sid)
            wait_until(lambda: cdp.evaluate("document.body.classList.contains('touch-mode') && !document.getElementById('touchCursor').hidden && !document.getElementById('mouseDock').hidden", sid), 'Mobile trackpad did not render')
            base = read()
            cy = height * 0.45
            cx = width / 2
            touch('touchStart', [{'x': cx - 30, 'y': cy, 'id': 1}, {'x': cx + 30, 'y': cy, 'id': 2}])
            for spread in range(40, 176, 15):
                touch('touchMove', [{'x': cx - spread, 'y': cy, 'id': 1}, {'x': cx + spread, 'y': cy, 'id': 2}])
            touch('touchEnd', [])
            if read()['width'] < base['width'] * 2:
                raise RuntimeError(f'Trackpad pinch did not zoom: {read()}')

            def swipe(dy: float) -> list[dict[str, float]]:
                start_y = 110 if dy > 0 else height - 110
                touch('touchStart', [{'x': 50, 'y': start_y, 'id': 1}])
                samples = []
                for step in range(1, 11):
                    touch('touchMove', [{'x': 50, 'y': start_y + step * dy, 'id': 1}])
                    samples.append(read())
                touch('touchEnd', [])
                return samples

            for visibility in ['visible', 'class-hidden', 'attribute-hidden', 'visible-again']:
                cdp.evaluate(f"""(() => {{
                  const dock = document.getElementById('mouseDock');
                  dock.hidden = {str(visibility == 'attribute-hidden').lower()};
                  dock.classList.toggle('dock-hidden', {str(visibility == 'class-hidden').lower()});
                }})()""", sid)
                cdp.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))', sid)
                distance = min(40, (height - 120) / 10)
                for _ in range(16):
                    top = swipe(-distance)[-1]
                    if abs(top['cursorY'] - top['top']) < 1:
                        break
                samples = []
                for _ in range(16):
                    samples.extend(swipe(distance))
                    if abs(samples[-1]['cursorY'] - samples[-1]['bottom']) < 1:
                        break
                end = samples[-1]
                visible = visibility in ['visible', 'visible-again']
                margin = min(32, width * .12, end['viewHeight'] * .12)
                line = end['viewBottom'] - margin
                if visible:
                    line = max(end['viewTop'] + margin, min(line, end['dockTop'] - 28))
                inset = max(end['keyboardInset'], end['viewBottom'] - end['dockTop'] if visible else 0)
                expected = max(end['viewHeight'] / 3, inset + 12 if inset > 0 else 72)
                limit = end['viewBottom'] - expected
                moving = [b for a, b in zip(samples, samples[1:]) if b['top'] < a['top'] - .5]
                at_line = [s for s in moving if abs(s['cursorY'] - line) <= 1]
                if len(at_line) < 2 or any(s['cursorY'] > line + 1 for s in moving if s['bottom'] > limit + 1):
                    raise RuntimeError(f'Bottom auto-pan line failed ({width}x{height}, {visibility}): line={line}, moving={moving[:3]}, first={samples[0]}, end={end}')
                if abs(end['cursorY'] - max(line, limit)) > 1 or (visible and end['cursorY'] >= end['dockTop']):
                    raise RuntimeError(f'Cursor did not stop above the bottom controls: {end}')
                def pan_points(y: float) -> list[dict[str, float]]:
                    return [{'x': x, 'y': y, 'id': i} for i, x in enumerate([30, 60, 90], 1)]
                touch('touchStart', pan_points(height * .7))
                for step in range(1, 6):
                    touch('touchMove', pan_points(height * (.7 - step * .1)))
                    read()
                touch('touchEnd', [])
                wait_until(lambda: abs(read()['viewBottom'] - read()['bottom'] - expected) < 1,
                           f'Canvas did not settle at bottom slack {expected}')
                end = read()
                slack = end['viewBottom'] - end['bottom']
                if abs(slack - expected) > 1:
                    raise RuntimeError(f'Bottom slack failed ({width}x{height}, {visibility}): {slack} != {expected}')
                print(f'trackpad {width}x{height} {visibility}: slack={slack:.2f}px, line={line:.2f}px, dockTop={end["dockTop"]:.2f}px, movingSamples={len(moving)}')
                if os.environ.get('TAILREMOTE_WEB_SCREENSHOTS'):
                    path = Path(os.environ['TAILREMOTE_WEB_SCREENSHOTS'])
                    path.mkdir(parents=True, exist_ok=True)
                    shot = cdp.call('Page.captureScreenshot', {'format': 'png'}, session_id=sid)
                    (path / f'trackpad-{width}x{height}-{visibility}.png').write_bytes(base64.b64decode(shot['data']))
        cdp.call('Emulation.setDeviceMetricsOverride', {
            'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True,
        }, session_id=sid)
        wait_until(lambda: read()['viewHeight'] == 844, 'Viewport did not rotate back to portrait')
        touch('touchStart', pan_points(650))
        for y in [550, 450, 350, 250, 150]:
            touch('touchMove', pan_points(y))
            read()
        touch('touchEnd', [])
        wait_until(lambda: abs(read()['bottom'] - 844 * 2 / 3) < 1, 'Bottom slack cache did not refresh after rotation')
        print(f'trackpad rotation: bottom={read()["bottom"]:.2f}px, slack={844 / 3:.2f}px')
    finally:
        close_cdp_target(cdp, target, sid, clear_touch=True)
        status_state.clear()
        status_state.update(previous)


def run_long_drag_check(cdp: Any, base_url: str, status_state: dict[str, Any], wait_until: Any) -> None:
    """A drag survives a second finger, and goes on when that finger takes over."""
    previous = dict(status_state)
    status_state.clear()
    status_state.update(_desktop_status('long-drag'), platform='macos')
    target, sid = open_cdp_target(cdp)
    try:
        cdp.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5}, session_id=sid)
        cdp.call('Page.addScriptToEvaluateOnNewDocument', {'source': "localStorage.removeItem('tailremote.touchMode');" + DIRECT_TOUCH_INIT_SCRIPT}, session_id=sid)
        cdp.call('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 2, 'mobile': True}, session_id=sid)
        cdp.call('Page.navigate', {'url': f'{base_url}/display/long-drag'}, session_id=sid)
        wait_until(lambda: cdp.evaluate("window.__directInputOpen === true", sid), 'Trackpad input did not open')
        cdp.evaluate("""(async () => {
          document.getElementById('connection').hidden = true;
          const canvas = document.createElement('canvas');
          canvas.width = 1920; canvas.height = 1080;
          canvas.getContext('2d').fillRect(0, 0, 1920, 1080);
          const video = document.getElementById('screen');
          video.srcObject = canvas.captureStream(5); await video.play();
          video.dispatchEvent(new Event('resize'));
          window.__buttons = [];
          window.__directInputCh.send = (data) => {
            const b = new Uint8Array(data.buffer || data, data.byteOffset || 0, data.byteLength);
            if (b[0] === 2 || b[0] === 3) window.__buttons.push(b[0] === 2 ? 'down' : 'up');
          };
        })()""", sid)
        wait_until(lambda: cdp.evaluate("!document.getElementById('touchCursor').hidden", sid), 'Trackpad did not render')

        def touch(kind: str, *points: tuple[int, int, int]) -> None:
            cdp.call('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'id': i, 'x': x, 'y': y} for i, x, y in points]}, session_id=sid)

        def cursor() -> float:
            return cdp.evaluate("new DOMMatrixReadOnly(getComputedStyle(document.getElementById('touchCursor')).transform).m41", sid)

        touch('touchStart', (1, 120, 300))
        touch('touchEnd')
        touch('touchStart', (1, 120, 300))
        for x in range(130, 171, 10):
            touch('touchMove', (1, x, 300))
        first = cursor()
        touch('touchStart', (1, 170, 300), (2, 120, 420))
        for x in range(180, 221, 10):
            touch('touchMove', (1, x, 300), (2, 120, 420))
        second = cursor()
        touch('touchEnd', (2, 120, 420))
        for x in range(130, 171, 10):
            touch('touchMove', (2, x, 420))
        third = cursor()
        held = cdp.evaluate('window.__buttons', sid)
        touch('touchEnd')
        cdp.evaluate('new Promise(r => setTimeout(r, 350))', sid)
        done = cdp.evaluate('window.__buttons', sid)
        if held != ['down', 'up', 'down'] or done != held + ['up'] or not first < second < third:
            raise RuntimeError(f'Long drag failed: held={held}, done={done}, cursor={first}, {second}, {third}')
        print(f'long drag: cursor {first:.0f} -> {second:.0f} -> {third:.0f}, buttons {done}')
    finally:
        close_cdp_target(cdp, target, sid, clear_touch=True)
        status_state.clear()
        status_state.update(previous)
