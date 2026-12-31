export const I18N_VERSION = '8a3b9477cd78';

export const SUPPORTED_LOCALES = [
  'en',
  'zh-Hans',
  'zh-Hant',
  'ja',
  'ko',
  'de',
  'fr',
  'es',
  'pt',
];

const SUPPORTED_SET = new Set(SUPPORTED_LOCALES);
const DEFAULT_CDN_BASE = 'https://dl.tailremote.com/i18n';
const DEFAULT_FETCH_TIMEOUT_MS = 4000;
const STORAGE_PREFIX = 'tailremote.i18n.';

const EN_DICT = {
  "stage.aria": "Remote desktop",
  "hud.connecting": "Connecting…",
  "hud.waiting": "Waiting…",
  "hud.loss": "{pct}% loss",
  "net.slowHint": "Slow connection",
  "net.slowHintCheckRelay": "Slow connection · Check relay in Stream",
  "net.switchedH264": "Switched to H.264 for smoother playback.",
  "toast.dismiss": "Dismiss",
  "drop.downloads.title": "Downloads",
  "drop.desktop.title": "Desktop",
  "drop.clipboard.title": "Clipboard",
  "drop.default": "Default",
  "drop.copyToDesktop": "Copy to Desktop",
  "drop.copyToFolder": "Copy to {name}",
  "drop.copyToDownloads": "Copy to Downloads",
  "drop.pasteInto": "Drop to paste into {name}",
  "mouse.controls": "Mouse controls",
  "mouse.left.aria": "Left click or hold to drag",
  "mouse.mid.aria": "Middle click or hold to drag",
  "mouse.right.aria": "Right click or hold to drag",
  "mouse.spaces.aria": "Spotlight. Swipe left or right to switch space, up to open Mission Control, down to close it",
  "keys.special": "Special keys",
  "keys.hide": "Hide keyboard",
  "keys.system": "Phone keyboard",
  "keys.custom": "Mac keyboard",
  "keys.globe": "Switch input language",
  "keys.symbols": "Symbols",
  "keys.more": "More symbols",
  "keys.letters": "Letters",
  "conn.connecting": "Connecting to your computer…",
  "conn.connectingTo": "Connecting to {name}…",
  "conn.reconnectingTo": "Reconnecting to {name}…",
  "conn.authPrompt": "Enter access code to connect",
  "conn.approvalHint": "Or allow this device on the computer.",
  "conn.denied": "Access was denied on the computer.",
  "conn.authPlaceholder": "Access code",
  "conn.connect": "Connect",
  "conn.badToken": "Incorrect passcode.",
  "conn.switchDirection": "Disconnect and switch",
  "conn.cancel": "Cancel",
  "conn.reconnect": "Try again",
  "conn.failed": "Couldn’t connect. Make sure the computer is awake and online.",
  "ai.copy": "Copy for AI",
  "ai.copied": "Copied · Paste to AI",
  "conn.enableDataSaver": "Enable Data Saver",
  "conn.tryH264": "Switch to H.264",
  "conn.diagIce": "This is taking longer than usual.",
  "conn.diagNoVideo": "Connected · waiting for video…",
  "conn.diagDecode": "Connected · starting video…",
  "conn.resumeTitle": "Video is paused",
  "conn.resumeSub": "Tap anywhere to resume.",
  "conn.resumeButton": "Resume video",
  "conn.addVirtual": "Add virtual display",
  "conn.sameDevice": "This is the computer you’re using. Pick another one to control it.",
  "conn.displayGone": "This display is no longer connected.",
  "conn.needScreenPerm": "Screen Recording is off. Allow it for TailRemote on the computer.",
  "conn.noDisplay": "No screen is connected to the computer.",
  "conn.desktopUnavailable": "Sign in to your Linux desktop to start streaming.",
  "conn.desktopRoot": "Sign in to your Linux desktop and run TailRemote as your regular user instead of root.",
  "conn.activeOtherTab": "This display is already open in another window.",
  "conn.noWebRTC": "Video isn’t supported here. Update your browser or Android System WebView, then try again.",
  "conn.directionSwitched": "The other computer took control.",
  "conn.lost": "Connection lost.",
  "conn.computer": "The computer",
  "conn.appOutdated": "{name} needs a newer version of this app. Update TailRemote on this phone.",
  "conn.pageOutdated": "This page is out of date. Reload it to connect.",
  "conn.hostOutdated": "{name} runs an older TailRemote. Update it there to connect.",
  "unlock.title": "Unlock your computer",
  "unlock.password": "Password",
  "unlock.submit": "Unlock",
  "unlock.incorrect": "Incorrect password. Try again.",
  "unlock.limited": "Too many attempts. Try again in a minute.",
  "unlock.failed": "Could not unlock. Try again.",
  "unlock.unavailable": "Unlock it on the computer itself.",
  "conn.sessionLocked": "The computer is locked. Unlock it there, then try again.",
  "conn.reverseControl": "{name} is controlling this device. Switching disconnects it so you can control it instead.",
  "conn.kept": "Existing connection kept.",
  "toolbar.aria": "Desktop controls",
  "toolbar.home": "Computers",
  "toolbar.hideButtons": "Hide buttons",
  "toolbar.showButtons": "Show buttons",
  "toolbar.display": "Display",
  "toolbar.displayTitle": "Display & resolution",
  "toolbar.stream": "Stream",
  "toolbar.streamTitle": "Stream & connection",
  "toolbar.attach": "Send files",
  "toolbar.fill": "Fill screen",
  "toolbar.fillAria": "Fill the screen with the front window. Hold for full screen",
  "toolbar.sound": "Sound",
  "toolbar.mute": "Mute remote sound",
  "toolbar.unmute": "Unmute remote sound",
  "toolbar.mic": "Microphone",
  "toolbar.micOn": "Turn on microphone",
  "toolbar.micOff": "Turn off microphone",
  "mic.on": "Microphone on. In your Mac app, choose BlackHole 2ch as the input",
  "mic.off": "Microphone off",
  "mic.denied": "Allow microphone access for this app, then try again",
  "mic.failed": "Couldn't open the microphone",
  "mic.needsDriver": "Install BlackHole 2ch on your Mac first",
  "toolbar.mouse": "Mouse",
  "toolbar.trackpadMode": "Trackpad mode. Switch to touchscreen",
  "toolbar.touchMode": "Touchscreen mode. Switch to trackpad",
  "toolbar.trackpadModeOn": "Trackpad: drag to move the pointer",
  "toolbar.touchModeOn": "Touchscreen: tap what you want to click",
  "toolbar.keys": "Keys",
  "toolbar.fullscreen": "Full screen",
  "toolbar.exitFullscreen": "Exit full screen",
  "toolbar.fullscreenAria": "Toggle full screen",
  "toolbar.showControls": "Show controls",
  "toolbar.remoteInput": "Remote text input",
  "panel.displays": "Displays",
  "panel.scale": "Scale",
  "panel.fit": "Fit",
  "panel.actual": "1:1",
  "panel.openNewTab": "Open in new tab",
  "panel.openNamedNewTab": "Open {name} in new tab",
  "panel.removeVirtual": "Remove virtual display",
  "panel.addVirtualRow": "Add virtual display",
  "panel.addingVirtualDriver": "Setting up virtual display… approve any Windows driver prompt if shown",
  "panel.addVirtualTitle": "Create a virtual display matched 1:1 to this screen",
  "panel.streamMode": "Mode",
  "panel.auto": "Best quality",
  "panel.dataSaver": "Data Saver",
  "panel.streamModeDesc": "Best quality keeps the picture sharp and smooth. Data Saver uses less bandwidth.",
  "panel.statsHud": "Show live stats",
  "panel.off": "Off",
  "panel.on": "On",
  "panel.sendCad": "Send Ctrl+Alt+Del",
  "sas.requiresUnlock": "Enable Remote Unlock in the Windows TailRemote app to send Ctrl+Alt+Del.",
  "panel.advanced": "Advanced & diagnostics",
  "panel.swapCtrlCmd": "Swap Ctrl / Cmd",
  "panel.relayFixAction": "Copy AI fix prompt",
  "panel.relayFixCopied": "Copied",
  "panel.relayFixPrompt": "Read https://tailremote.com/SKILL.md and diagnose why TailRemote on {host} is relayed via {path}{detail}, then help me switch to a direct P2P connection.",
  "mode.fitBrowser": "Fit to screen",
  "mode.fitKeyboard": "Shrink for keyboard",
  "mode.retina": "Retina",
  "mode.retinaAria": "Retina scaling",
  "mode.retinaNote": "macOS uses 1× or 2× scaling.",
  "mode.match": "Match my screen",
  "mode.matchSize": "Match my screen ({size})",
  "mode.matchedSize": "Matched ({size})",
  "mode.matchVirtualTitle": "Apply this resolution to the virtual display",
  "mode.matchPhysicalTitle": "Change the resolution on the host Mac’s monitor",
  "mode.restore": "Restore",
  "mode.useVirtual": "Use a virtual display",
  "mode.noPhysicalMonitor": "No physical monitor detected. Add a virtual display to match this screen.",
  "mode.hostResolution": "Host resolution",
  "transfer.uploadFailed": "Upload failed.",
  "transfer.networkError": "Network error during upload.",
  "transfer.tooBig": "Too large to paste. Send it as a file instead.",
  "transfer.clipboardFailed": "Couldn’t read this phone’s clipboard. Nothing was pasted.",
  "transfer.copiedOn": "Copied on {name}",
  "transfer.copy": "Copy",
  "transfer.pasteTo": "Paste to {name}",
  "transfer.paste": "Paste",
  "transfer.downloadLabel": "Download \"{name}\" ({size})",
  "transfer.download": "Download",
  "transfer.fileCount": "{count} files",
  "transfer.queueAria": "File transfers",
  "transfer.queueTitle": "Transfers ({active} active)",
  "transfer.queueDone": "Transfers",
  "transfer.collapse": "Collapse",
  "transfer.expand": "Expand",
  "transfer.cancel": "Cancel",
  "transfer.cancelled": "Cancelled",
  "transfer.emptyFolder": "No files found in dropped folder.",
  "transfer.savedToDownloads": "Saved to Downloads",
  "transfer.savedToDesktop": "Saved to Desktop",
  "transfer.copiedToClipboard": "Copied to remote clipboard",
  "transfer.toastSavedDownloads": "Saved to Downloads · {summary}",
  "transfer.toastSavedDesktop": "Saved to Desktop · {summary}",
  "transfer.toastCopiedClipboard": "Copied to remote clipboard · {summary}",
  "transfer.savedToFolder": "Saved to {name}",
  "transfer.toastSavedFolder": "Saved to {name} · {summary}",
  "transfer.toastPastedInto": "Pasted into {name} · {summary}",
  "transfer.toastPasteManual": "Ready to paste. Press {shortcut}",
  "transfer.etaSeconds": "{s}s left",
  "transfer.etaMinutes": "{m}m {s}s left",
  "transfer.folderProgress": "{name}/ ({done}/{total} files)",
  "transfer.multiProgress": "{count} items ({done}/{total} files)",
  "update.buttonAria": "Update host",
  "update.buttonTitle": "Update host to v{version}",
  "update.panelTitle": "New Version",
  "update.action": "Update Host",
  "update.downloading": "Downloading v{version}… {pct}%",
  "update.verifying": "Verifying update…",
  "update.installing": "Installing & restarting…",
  "update.reconnectingTitle": "Updating TailRemote to v{version}…",
  "update.reconnectingSub": "It reconnects by itself when the update is done.",
  "update.completedToast": "Host updated to v{version}",
  "update.failed": "Host update failed.",
  "settings.title": "Settings",
  "settings.close": "Close",
  "settings.section.general": "General",
  "settings.section.keyboard": "Keyboard",
  "settings.section.pointer": "Pointer",
  "settings.section.display": "Display",
  "settings.section.picture": "Picture",
  "settings.section.sound": "Sound",
  "settings.section.files": "Files",
  "settings.zoom": "Zoom",
  "settings.zoom.hint": "Lower fits more on the screen",
  "settings.sideSpace": "Space at the sides",
  "settings.sideSpace.hint": "In landscape, keeps clear of the camera and edges",
  "settings.uploadTo": "Send files to",
  "settings.uploadTo.paste": "The open app",
  "settings.uploadTo.downloads": "Downloads",
  "settings.uploadTo.desktop": "Desktop",
  "settings.section.look": "Appearance",
  "settings.theme": "Theme",
  "settings.theme.auto": "Auto",
  "settings.theme.light": "Light",
  "settings.theme.dark": "Dark",
  "settings.microphone": "Microphone",
  "settings.microphone.hint": "Your Mac hears this device as BlackHole 2ch",
  "settings.talkButton": "Hold-to-talk button",
  "settings.talkButton.hint": "The microphone is only on while you hold it",
  "settings.keyboard": "Keyboard",
  "settings.keyboard.custom": "Custom",
  "settings.keyboard.system": "System",
  "settings.keyboardStyle": "Style",
  "settings.keyboardStyle.soft": "Rounded",
  "settings.keyboardStyle.flat": "Classic",
  "settings.keyboardStyle.open": "Borderless",
  "settings.numberRow": "Number row",
  "settings.functionRow": "Function row",
  "settings.modifierMode": "Modifier keys",
  "settings.modifierMode.hint": "Sticky applies them to the next key",
  "settings.modifierMode.sticky": "Sticky",
  "settings.modifierMode.hold": "Hold",
  "settings.keyRepeat": "Key repeat",
  "settings.keyHaptics": "Haptic feedback",
  "settings.keyboardSide": "Side in landscape",
  "settings.keyboardSide.left": "Left",
  "settings.keyboardSide.right": "Right",
  "settings.keyboardWidth": "Width in landscape",
  "settings.touchMode": "Touch mode",
  "settings.touchMode.hint": "Trackpad moves a pointer, Touchscreen clicks where you tap",
  "settings.touchMode.mouse": "Trackpad",
  "settings.touchMode.direct": "Touchscreen",
  "settings.pointerSpeed": "Pointer speed",
  "settings.tapDrag": "Double-tap and hold to drag",
  "settings.clickHaptics": "Haptic feedback",
  "settings.hapticStrength": "Haptic strength",
  "settings.hapticStrength.light": "Light",
  "settings.hapticStrength.medium": "Medium",
  "settings.hapticStrength.strong": "Strong",
  "settings.scrollSpeed": "Scroll speed",
  "settings.naturalScroll": "Natural scrolling",
  "controls.talk": "Hold to talk",
  "controls.pointerStick": "Pointer stick. Tap to click",
  "controls.scrollStick": "Scroll stick",
  "controls.previousSpace": "Previous space",
  "controls.nextSpace": "Next space",
  "controls.overview": "Mission Control",
  "controls.lookStick": "Camera stick",
  "controls.keyStick": "Movement stick",
  "controls.keyPad": "Direction pad",
  "controls.key": "{key} key",
  "controls.back": "Back",
  "controls.forward": "Forward",
  "controls.fire": "Fire",
  "controls.aim": "Aim",
  "controls.jump": "Jump",
  "controls.crouch": "Crouch",
  "controls.reload": "Reload",
  "controls.use": "Use",
  "controls.mine": "Mine",
  "controls.place": "Place",
  "controls.sneak": "Sneak",
  "controls.items": "Items",
  "controls.drop": "Drop",
  "controls.start": "Start",
  "controls.select": "Select",
  "controls.move": "Move",
  "controls.attack": "Attack",
  "controls.stop": "Stop",
  "controls.hold": "Hold",
  "controls.gas": "Gas",
  "controls.brake": "Brake",
  "controls.drift": "Drift",
  "controls.boost": "Boost",
  "layouts.desktop": "Desktop",
  "layouts.desktop.mouse": "Mouse",
  "layouts.desktop.mouse.hint": "Click buttons and a wheel",
  "layouts.desktop.thumbs": "Right thumb",
  "layouts.desktop.thumbs.hint": "Clicks and wheel in the corner",
  "layouts.desktop.stick": "Pointer stick",
  "layouts.desktop.stick.hint": "Move and scroll with sticks",
  "layouts.desktop.spaces": "Spaces bar",
  "layouts.desktop.spaces.hint": "Jump between spaces",
  "layouts.desktop.minimal": "Clean",
  "layouts.desktop.minimal.hint": "Touch only, plus the keyboard",
  "layouts.reading": "Reading",
  "layouts.reading.strip": "Scroll strip",
  "layouts.reading.strip.hint": "Scroll along the edge",
  "layouts.reading.pages": "Page keys",
  "layouts.reading.pages.hint": "One tap per page",
  "layouts.shooter": "Shooter",
  "layouts.shooter.drag": "Drag to look",
  "layouts.shooter.drag.hint": "Drag the picture to turn",
  "layouts.shooter.sticks": "Twin sticks",
  "layouts.shooter.sticks.hint": "Turn with the right stick",
  "layouts.shooter.blocks": "Building",
  "layouts.shooter.blocks.hint": "Mine, place and switch items",
  "layouts.platformer": "Platformer",
  "layouts.platformer.arrows": "Arrows and ZXC",
  "layouts.platformer.arrows.hint": "Direction pad",
  "layouts.platformer.wasd": "WASD and JKL",
  "layouts.platformer.wasd.hint": "Movement stick",
  "layouts.platformer.retro": "Retro pad",
  "layouts.platformer.retro.hint": "For emulators",
  "layouts.strategy": "Strategy",
  "layouts.strategy.abilities": "Abilities",
  "layouts.strategy.abilities.hint": "QWER, for MOBAs",
  "layouts.strategy.groups": "Unit groups",
  "layouts.strategy.groups.hint": "Commands and camera pad",
  "layouts.racing": "Racing",
  "layouts.racing.pedals": "Arrow keys",
  "layouts.racing.pedals.hint": "Two steering buttons",
  "layouts.racing.stick": "Steering stick",
  "layouts.racing.stick.hint": "WASD with pedals",
  "layouts.media": "Media",
  "layouts.media.player": "Player",
  "layouts.media.player.hint": "Play, skip and volume",
  "layouts.media.slides": "Slides",
  "layouts.media.slides.hint": "Big back and next",
  "settings.section.controls": "On-screen controls",
  "settings.controls": "Layout",
  "settings.lookSpeed": "Camera speed",
  "settings.controlsSide": "Swap left and right",
  "settings.spacesStick": "Spaces stick",
  "settings.rightClick": "Right-click button",
  "settings.scrollWheel": "Scroll wheel",
  "settings.controlsOpacity": "Opacity",
  "settings.back": "Back",
  "settings.streamDetails": "Connection details",
  "settings.dockSize": "Button size",
  "settings.dockSize.small": "Small",
  "settings.dockSize.normal": "Normal",
  "settings.dockSize.large": "Large",
  "settings.quality": "Quality",
  "settings.frameRate": "Frame rate",
  "settings.frameRate.hint": "Lower uses less data",
  "settings.frameRate.auto": "Auto",
  "settings.frameRate.60": "60",
  "settings.frameRate.30": "30",
  "settings.codec": "Video format",
  "settings.codec.auto": "Auto",
  "settings.codec.H264": "H.264",
  "settings.codec.H265": "H.265",
  "settings.sound": "Sound",
  "settings.toolbarDelay": "Hide toolbar after",
  "settings.seconds": "{n} s",
  "settings.reset": "Reset to defaults",
  "settings.undoReset": "Undo reset",
  "settings.resetDone": "Settings reset",
  "settings.needConnection": "Connect first",
  "settings.needTrackpad": "Trackpad mode only",
  "settings.needVirtual": "Only for virtual displays",
  "settings.saverFrameRate": "Fixed at 30 in Data Saver",
  "settings.onlyH264": "Only H.264 is available",
};

const packs = Object.create(null);
const inFlight = new Map();
const listeners = new Set();
let localeOverride = null;
let currentLang = 'en';
let languageListenerBound = false;

function storageKey(lang) {
  return STORAGE_PREFIX + lang + '.' + I18N_VERSION;
}

function validatePack(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null) return null;
  const out = Object.create(null);
  let count = 0;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v !== 'string') return null;
    if (!Object.prototype.hasOwnProperty.call(EN_DICT, k)) continue;
    out[k] = v;
    count++;
  }
  return count > 0 ? out : null;
}

function readCachedPack(lang) {
  try {
    if (typeof localStorage === 'undefined') return null;
    const key = storageKey(lang);
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const valid = validatePack(JSON.parse(raw));
    if (!valid) {
      localStorage.removeItem(key);
      return null;
    }
    return valid;
  } catch {
    return null;
  }
}

function writeCachedPack(lang, pack) {
  try {
    if (typeof localStorage === 'undefined') return;
    const prefix = STORAGE_PREFIX + lang + '.';
    const key = storageKey(lang);
    const stale = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix) && k !== key) stale.push(k);
    }
    for (const k of stale) localStorage.removeItem(k);
    localStorage.setItem(key, JSON.stringify(pack));
  } catch {}
}

function resolveBaseUrl() {
  const custom = typeof globalThis !== 'undefined' ? globalThis.__TAILREMOTE_I18N_BASE__ : null;
  if (typeof custom === 'string' && custom.trim()) {
    return custom.trim().replace(/\/+$/, '');
  }
  return DEFAULT_CDN_BASE;
}

function resolveTimeoutMs() {
  const custom = typeof globalThis !== 'undefined' ? globalThis.__TAILREMOTE_I18N_TIMEOUT_MS__ : null;
  return Number.isFinite(custom) && custom > 0 ? custom : DEFAULT_FETCH_TIMEOUT_MS;
}

function fetchPack(lang) {
  if (typeof fetch !== 'function') return Promise.resolve(null);
  const existing = inFlight.get(lang);
  if (existing) return existing;
  const url = resolveBaseUrl() + '/' + encodeURIComponent(lang) + '.json?v=' + encodeURIComponent(I18N_VERSION);
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timer = null;
  const promise = (async () => {
    try {
      if (controller) {
        timer = setTimeout(() => controller.abort(), resolveTimeoutMs());
      }
      const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
      if (!res || !res.ok) return null;
      return validatePack(await res.json());
    } catch {
      return null;
    } finally {
      if (timer !== null) clearTimeout(timer);
      inFlight.delete(lang);
    }
  })();
  inFlight.set(lang, promise);
  return promise;
}

function matchSupportedLanguage(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  if (SUPPORTED_SET.has(s)) return s;
  const lower = s.toLowerCase();
  if (lower.startsWith('zh')) {
    if (lower.includes('hant') || lower.includes('tw') || lower.includes('hk') || lower.includes('mo')) {
      return 'zh-Hant';
    }
    return 'zh-Hans';
  }
  const base = lower.split(/[-_]/)[0];
  return SUPPORTED_SET.has(base) ? base : null;
}

export function normalizeLanguage(raw) {
  return matchSupportedLanguage(raw) ?? 'en';
}

export function detectBrowserLanguage() {
  if (typeof navigator === 'undefined') return 'en';
  const list = Array.isArray(navigator.languages) && navigator.languages.length
    ? navigator.languages
    : (navigator.language ? [navigator.language] : []);
  for (const raw of list) {
    const matched = matchSupportedLanguage(raw);
    if (matched) return matched;
  }
  return 'en';
}

currentLang = detectBrowserLanguage();
if (currentLang !== 'en') {
  const cached = readCachedPack(currentLang);
  if (cached) packs[currentLang] = cached;
}

export function t(key, vars) {
  const table = packs[currentLang];
  let text = (table && table[key]) ?? (Object.prototype.hasOwnProperty.call(EN_DICT, key) ? EN_DICT[key] : key);
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll('{' + k + '}', String(v));
    }
  }
  return text;
}

const appliedText = new WeakMap();
const appliedTitle = new WeakMap();
const appliedPlaceholder = new WeakMap();
const appliedAria = new WeakMap();

export function applyDomI18n(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) {
    if (appliedText.has(el) && el.textContent !== appliedText.get(el)) continue;
    const next = t(el.dataset.i18n);
    el.textContent = next;
    appliedText.set(el, next);
  }
  for (const el of root.querySelectorAll('[data-i18n-title]')) {
    if (appliedTitle.has(el) && el.title !== appliedTitle.get(el)) continue;
    const next = t(el.dataset.i18nTitle);
    el.title = next;
    appliedTitle.set(el, next);
  }
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) {
    if (appliedPlaceholder.has(el) && el.placeholder !== appliedPlaceholder.get(el)) continue;
    const next = t(el.dataset.i18nPlaceholder);
    el.placeholder = next;
    appliedPlaceholder.set(el, next);
  }
  for (const el of root.querySelectorAll('[data-i18n-aria]')) {
    const cur = typeof el.getAttribute === 'function' ? el.getAttribute('aria-label') : undefined;
    if (appliedAria.has(el) && cur !== undefined && cur !== appliedAria.get(el)) continue;
    const next = t(el.dataset.i18nAria);
    el.setAttribute('aria-label', next);
    appliedAria.set(el, next);
  }
}

export function getLanguage() {
  return currentLang;
}

export function onLanguageChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notifyListeners(lang) {
  for (const fn of listeners) {
    try { fn(lang); } catch {}
  }
}

function applyDom(lang) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    applyDomI18n(document);
  }
}

function applyTargetLanguage(next) {
  const prev = currentLang;
  currentLang = next;
  if (next === 'en') {
    applyDom('en');
    if (prev !== 'en') notifyListeners('en');
    return Promise.resolve(true);
  }
  if (!packs[next]) {
    const cached = readCachedPack(next);
    if (cached) packs[next] = cached;
  }
  if (packs[next]) {
    applyDom(next);
    if (prev !== next) notifyListeners(next);
    return Promise.resolve(true);
  }
  applyDom('en');
  if (prev !== next) notifyListeners(next);
  return fetchPack(next).then((pack) => {
    if (!pack) return false;
    packs[next] = pack;
    writeCachedPack(next, pack);
    if (currentLang !== next) return false;
    applyDom(next);
    notifyListeners(next);
    return true;
  });
}

export function setLocale(lang) {
  if (lang === null || lang === undefined || lang === '') {
    localeOverride = null;
    return applyTargetLanguage(detectBrowserLanguage());
  }
  localeOverride = normalizeLanguage(lang);
  return applyTargetLanguage(localeOverride);
}

export function initLanguage() {
  const apply = () => applyTargetLanguage(localeOverride || detectBrowserLanguage());
  const pending = apply();
  if (!languageListenerBound && typeof window !== 'undefined') {
    languageListenerBound = true;
    window.addEventListener('languagechange', () => {
      if (!localeOverride) apply();
    });
  }
  return pending;
}

export function localizeError(raw, code, status) {
  if (code?.startsWith('unlock-')) {
    const key = code.slice(7);
    return t('unlock.' + (key === 'password' ? 'password' : ['incorrect', 'limited', 'unavailable'].includes(key) ? key : 'failed'));
  }
  if (code === 'no-physical-monitor') return t('mode.noPhysicalMonitor');
  if (code === 'vdd-not-installed') {
    return "Virtual display isn't installed yet. Add it in TailRemote on Windows.";
  }
  if (code === 'reverse-control') {
    return 'Another device is already controlling this host.';
  }
  if (code === 'session-locked') {
    return t('conn.sessionLocked');
  }
  const msg = typeof raw === 'string' ? raw.trim() : '';
  if (/^could not identify physical monitor\.?$/i.test(msg)) {
    return t('mode.noPhysicalMonitor');
  }
  if (!msg) return status ? 'Request failed. Please try again.' : 'File upload failed.';
  if (/\bsha-?256\b/i.test(msg) || /\b[0-9a-f]{64}\b/i.test(msg)) {
    return 'Could not verify the downloaded file. Please try again.';
  }
  if (
    /\bhttp(?:\s+status(?:\s+code)?)?\s+\d{3}\b/i.test(msg) ||
    /\bstatus(?:\s+code)?\s*[:=]?\s*\d{3}\b/i.test(msg)
  ) {
    return 'The host could not complete the request. Please try again.';
  }
  const cleaned = msg
    .replace(/\s*\(\s*(?:-?\d+|0x[0-9a-f]+)\s*\)/gi, '')
    .replace(/\s+\./g, '.')
    .trim();
  if (
    !cleaned ||
    /\b(?:coregraphics|cgerror|kcgerror|osstatus|hresult|nserror|nscocoaerrordomain|errno|webrtc|ice|sdp|hevc|h26[45]|decoder|decode|gpu|domexception|typeerror|invalidstateerror|operationerror|notallowederror|networkerror)\b/i.test(cleaned) ||
    /\b0x[0-9a-f]{4,}\b/i.test(cleaned)
  ) {
    return 'The host could not complete the request. Please try again.';
  }
  return cleaned;
}

export function localizeUnexpectedResponse() {
  return 'Host returned an unexpected response.';
}
