import { ago, hostOf, newPeers, parseAddress } from './address.js';

const { invoke } = window.__TAURI__.core;
const $ = (id) => document.getElementById(id);
const shell = (action, payload) => invoke('shell', { action, payload });

const REFRESH_MS = 20000;
const WAKE_TIMEOUT_MS = 60000;
const OPEN_LAST_MS = 6000;
const DEFAULT_SETTINGS = { fullscreen: true, keepAwake: true, openLast: false, haptics: true, rotation: 'auto', theme: 'auto' };

const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const stored = read('computers', []);
let computers = Array.isArray(stored) ? stored.filter((c) => c && parseAddress(c.origin) === c.origin && c.name) : [];
const settings = { ...DEFAULT_SETTINGS, ...read('settings', {}) };
const states = new Map();
const waking = new Set();
let autoOpen = null;

function save() {
  localStorage.setItem('computers', JSON.stringify(computers));
  localStorage.setItem('settings', JSON.stringify(settings));
  const { fullscreen, keepAwake, rotation, theme } = settings;
  return shell('configure', { fullscreen, keepAwake, rotation, theme, origins: computers.map((c) => c.origin) });
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// ---- List ----

const byRecent = (a, b) => (b.lastUsed || b.added) - (a.lastUsed || a.added);
const stateOf = (computer) => states.get(computer.origin) ?? { kind: 'checking' };

function describe(computer) {
  const { kind, latencyMs } = stateOf(computer);
  if (waking.has(computer.origin)) return 'Waking up…';
  if (autoOpen === computer) return 'Opening…';
  if (kind === 'online') {
    const count = computer.displays?.length || 0;
    return ['Online', count > 1 && `${count} screens`, `${latencyMs} ms`].filter(Boolean).join(' · ');
  }
  if (kind === 'code') return 'Online · asks for a code';
  const used = computer.lastUsed ? `used ${ago(computer.lastUsed)}` : 'not used yet';
  return kind === 'offline' ? `Offline · ${used}` : 'Checking…';
}

const rows = new Map();

function createRow(computer) {
  const tile = icon('laptop');
  const name = el('strong');
  const status = el('span');
  const open = el('button', { type: 'button', className: 'open' },
    el('span', { className: 'tile' }, tile),
    el('span', { className: 'info' }, name, status));
  open.onclick = () => (stateOf(computer).kind === 'offline' ? showComputer(computer) : connect(computer));
  const more = el('button', { type: 'button', className: 'round' }, icon('more'));
  more.onclick = () => showComputer(computer);
  const item = el('li', { className: 'computer' }, open, more);
  const update = () => {
    tile.firstChild.setAttribute('href', computer.platform === 'macos' ? '#apple' : '#laptop');
    name.textContent = computer.name;
    status.textContent = describe(computer);
    more.setAttribute('aria-label', `Options for ${computer.name}`);
    item.dataset.state = stateOf(computer).kind;
  };
  return { item, update };
}

// Rows stay in place while their status changes, so a refresh never swallows a tap.
function render() {
  computers.sort(byRecent);
  const items = computers.map((computer) => {
    if (!rows.has(computer)) rows.set(computer, createRow(computer));
    rows.get(computer).update();
    return rows.get(computer).item;
  });
  const shown = [...$('list').children];
  if (items.length !== shown.length || items.some((item, i) => item !== shown[i])) $('list').replaceChildren(...items);
  $('empty').hidden = computers.length > 0;
  document.body.classList.toggle('has-computers', computers.length > 0);
}

// The network can need a moment after the phone wakes, so one failure is not enough.
async function probe(origin, retry) {
  try {
    return await invoke('probe', { origin });
  } catch (reason) {
    if (!retry) throw reason;
    await new Promise((resolve) => setTimeout(resolve, 900));
    return invoke('probe', { origin });
  }
}

async function check(computer, { retry = true } = {}) {
  try {
    const found = await probe(computer.origin, retry);
    states.set(computer.origin, { kind: found.needsCode ? 'code' : 'online', latencyMs: found.latencyMs });
    if (!found.needsCode) {
      if (!computer.renamed && found.name) computer.name = found.name;
      computer.platform = found.platform;
      computer.displays = found.displays.map(({ id, name, width, height, isVirtual }) => ({ id, name, width, height, isVirtual }));
      if (found.lan.length) computer.lan = found.lan.map(({ mac, broadcast }) => ({ mac, broadcast }));
    }
    return true;
  } catch (reason) {
    states.set(computer.origin, { kind: 'offline', reason });
    return false;
  }
}

let refreshing = false;
async function refresh() {
  if (refreshing || document.visibilityState !== 'visible') return;
  refreshing = true;
  try {
    await Promise.all(computers.map(async (computer) => {
      const online = await check(computer);
      const open = online && autoOpen === computer;
      if (autoOpen === computer) autoOpen = null;
      render();
      if (open) connect(computer);
    }));
    localStorage.setItem('computers', JSON.stringify(computers));
    const offline = computers.every((c) => stateOf(c).kind === 'offline');
    const { vpn, tailscale } = offline ? await shell('network') : { vpn: true };
    $('vpn').hidden = vpn;
    $('vpnText').textContent = tailscale ? 'Tailscale is off' : 'Install Tailscale to reach your computers';
    $('openTailscale').textContent = tailscale ? 'Open' : 'Install';
  } finally {
    refreshing = false;
  }
}

/** Opens the computer used last once it answers, unless the list is touched first. */
function openLast() {
  autoOpen = computers.find((c) => c.lastUsed) ?? null;
  if (!autoOpen) return;
  render();
  setTimeout(cancelOpenLast, OPEN_LAST_MS);
  addEventListener('pointerdown', cancelOpenLast, { capture: true, once: true });
  addEventListener('keydown', cancelOpenLast, { capture: true, once: true });
}

function cancelOpenLast() {
  if (!autoOpen) return;
  autoOpen = null;
  render();
}

let leaving = false;
async function connect(computer, display, path) {
  if (leaving) return;
  leaving = true;
  setTimeout(() => { leaving = false; }, 3000);
  computer.lastUsed = Date.now();
  await save().catch(() => {});
  location.href = computer.origin + (path ?? (display ? '/display/' + encodeURIComponent(display.id) : '/'));
}

async function wake(computer) {
  if (waking.has(computer.origin)) return;
  waking.add(computer.origin);
  render();
  const until = Date.now() + WAKE_TIMEOUT_MS;
  let awake = false;
  try {
    while (!awake && Date.now() < until && computers.includes(computer)) {
      await invoke('wake', { lan: computer.lan });
      awake = await check(computer, { retry: false });
      if (!awake) await new Promise((resolve) => setTimeout(resolve, 2500));
    }
  } catch {}
  waking.delete(computer.origin);
  if (!computers.includes(computer)) return;
  render();
  toast(awake ? `${computer.name} is awake` : `${computer.name} didn't wake. It only works on the same Wi-Fi.`);
}

// ---- Sheets ----

const openSheet = () => document.querySelector('dialog[open]');
function present(sheet) {
  sheet.showModal();
  sheet.focus();
}
for (const sheet of document.querySelectorAll('dialog')) {
  sheet.addEventListener('click', (event) => {
    if (event.target === sheet && event.clientY < sheet.getBoundingClientRect().top) sheet.close();
  });
}

function action(iconName, label, detail, onclick, className = '') {
  const text = el('span', {}, label);
  if (detail) text.append(el('small', { textContent: detail }));
  const button = el('button', { type: 'button', className: 'row ' + className }, icon(iconName), text);
  button.onclick = () => {
    $('computerSheet').close();
    onclick();
  };
  return button;
}

function showComputer(computer) {
  const { kind } = stateOf(computer);
  const offline = kind === 'offline';
  $('computerName').textContent = computer.name;
  $('computerHost').textContent = hostOf(computer.origin);
  const rows = [];
  if (offline) {
    if (computer.lan?.length && !waking.has(computer.origin)) {
      rows.push(action('power', 'Wake up', 'Works on the same Wi-Fi', () => wake(computer)));
    }
    rows.push(action('connect', 'Try to connect', '', () => connect(computer)));
  } else if (computer.displays?.length) {
    for (const display of computer.displays) {
      rows.push(action(display.isVirtual ? 'virtual' : 'monitor', display.name, `${display.width} × ${display.height}`,
        () => connect(computer, display)));
    }
  } else {
    rows.push(action('connect', 'Connect', '', () => connect(computer)));
  }
  rows.push(
    el('hr'),
    action('pencil', 'Rename', '', () => showRename(computer)),
    action('trash', 'Remove', '', () => remove(computer), 'danger'),
  );
  $('computerActions').replaceChildren(...rows);
  present($('computerSheet'));
}

function remove(computer) {
  computers = computers.filter((c) => c !== computer);
  save();
  render();
  toast(`Removed ${computer.name}`, 'Undo', () => {
    computers.push(computer);
    save();
    render();
  });
}

function showRename(computer) {
  $('newName').value = computer.name;
  $('renameForm').onsubmit = () => {
    const name = $('newName').value.trim();
    computer.renamed = Boolean(name);
    computer.name = name || hostOf(computer.origin).split('.')[0];
    save();
    render();
  };
  $('renameSheet').showModal();
  $('newName').select();
}

const PROBLEMS = {
  dns: "Can't find that computer. Is Tailscale on?",
  timeout: "No answer. It may be asleep or offline.",
  refused: "TailRemote isn't running there.",
  failed: "That address didn't answer as TailRemote.",
};
let addAnyway = '';
let addAttempt = 0;

function note(text, isError = false) {
  $('addNote').textContent = text;
  $('addNote').classList.toggle('error', isError);
  $('foundError').textContent = isError && $('addForm').hidden ? text : '';
}

function showAdd(text = '') {
  $('address').value = text;
  resetAdd();
  const typing = Boolean(text);
  $('addForm').hidden = !typing;
  $('typeAddress').hidden = $('scanCode').hidden = typing;
  $('found').hidden = typing || !computers.length;
  if (!$('addSheet').open) $('addSheet').showModal();
  if (typing) return $('address').focus();
  $('addSheet').focus();
  if (computers.length) findPeers();
}

function typeAddress() {
  resetAdd();
  $('typeAddress').hidden = true;
  $('addForm').hidden = false;
  $('address').focus();
}

let scanning = false;
let cameraRefused = false;
async function scan() {
  if (scanning) return;
  const status = $('scanCode').querySelector('small');
  if (cameraRefused) {
    cameraRefused = false;
    status.textContent = SCAN_HINT;
    return shell('openScannerSettings');
  }
  scanning = true;
  resetAdd();
  const attempt = addAttempt;
  let after = SCAN_HINT;
  // Only the first scan on a phone takes long enough to show this.
  const slow = setTimeout(() => { status.textContent = 'Getting the scanner ready…'; }, 700);
  try {
    const { text } = await shell('scan');
    clearTimeout(slow);
    if (!text || attempt !== addAttempt) return;
    const origin = parseAddress(text);
    if (!origin) return note("That isn't a TailRemote code", true);
    status.textContent = 'Checking…';
    await add(origin);
  } catch (error) {
    if (String(error).includes('[camera]')) {
      cameraRefused = true;
      after = 'Google Play services needs the camera. Tap here, then Permissions, Camera, Allow.';
      return;
    }
    if (attempt !== addAttempt || !$('addSheet').open) return;
    typeAddress();
    note("The scanner isn't available. Type the address instead.", true);
  } finally {
    clearTimeout(slow);
    status.textContent = after;
    scanning = false;
  }
}

const SCAN_HINT = $('scanCode').querySelector('small').textContent;
let search = 0;
async function findPeers() {
  const current = ++search;
  $('foundList').replaceChildren();
  $('foundNote').textContent = 'Looking on your network…';
  const lists = await Promise.all(computers.map(({ origin }) => invoke('peers', { origin }).catch(() => null)));
  if (current !== search) return;
  const answered = lists.filter(Array.isArray);
  const peers = newPeers(answered, computers.map((c) => c.origin));
  $('foundNote').textContent = peers.length ? 'On your network'
    : answered.length ? 'No other computers found on your network'
    : 'Turn on one of your computers to find others';
  $('foundList').replaceChildren(...peers.map((peer) => {
    const text = el('span', {}, peer.name, el('small', { textContent: hostOf(peer.origin) }));
    const button = el('button', { type: 'button', className: 'row' }, icon(/mac/i.test(peer.os) ? 'apple' : 'laptop'), text);
    button.onclick = async () => {
      resetAdd();
      text.lastChild.textContent = 'Checking…';
      await add(peer.origin);
      text.lastChild.textContent = hostOf(peer.origin);
    };
    return button;
  }));
}

function resetAdd() {
  addAttempt += 1;
  addAnyway = '';
  note('');
  $('addSubmit').disabled = false;
  $('addSubmit').textContent = 'Add';
}

async function add(text) {
  const origin = parseAddress(text);
  if (!origin) return note('Enter the address that ends in .ts.net', true);
  const existing = computers.find((c) => c.origin === origin);
  if (existing) {
    $('addSheet').close();
    return toast(`${existing.name} is already here`);
  }
  const computer = { origin, name: hostOf(origin).split('.')[0], added: Date.now() };
  if (addAnyway !== origin) {
    $('addSubmit').disabled = true;
    $('addSubmit').textContent = 'Checking…';
    const attempt = addAttempt;
    const found = await check(computer, { retry: false });
    if (attempt !== addAttempt || !$('addSheet').open) return;
    $('addSubmit').disabled = false;
    if (!found) {
      note(PROBLEMS[stateOf(computer).reason] ?? PROBLEMS.failed, true);
      $('addSubmit').textContent = 'Add anyway';
      addAnyway = origin;
      return;
    }
  }
  computers.push(computer);
  $('addSheet').close();
  render();
  await save().catch(() => {});
}

$('address').oninput = resetAdd;
$('addForm').onsubmit = (event) => {
  event.preventDefault();
  add($('address').value);
};
$('openAdd').onclick = () => showAdd();
$('typeAddress').onclick = typeAddress;
$('scanCode').onclick = scan;
$('addSheet').addEventListener('close', () => {
  // This event arrives late: shared text may already have opened the sheet again.
  if ($('addSheet').open) return;
  search += 1;
  resetAdd();
});
$('openTailscale').onclick = () => shell('openTailscale');

// ---- Settings ----

function renderSettings() {
  for (const button of document.querySelectorAll('[data-setting]')) {
    button.setAttribute('aria-checked', String(settings[button.dataset.setting]));
  }
  for (const button of document.querySelectorAll('[data-rotation]')) {
    button.setAttribute('aria-pressed', String(settings.rotation === button.dataset.rotation));
  }
  for (const button of document.querySelectorAll('[data-theme-choice]')) {
    button.setAttribute('aria-pressed', String(settings.theme === button.dataset.themeChoice));
  }
}
$('settingsSheet').addEventListener('click', (event) => {
  const button = event.target.closest('[data-setting], [data-rotation], [data-theme-choice]');
  if (!button) return;
  const { setting, rotation, themeChoice } = button.dataset;
  if (setting) settings[setting] = !settings[setting];
  else if (rotation) settings.rotation = rotation;
  else settings.theme = themeChoice;
  save();
  window.applyTheme();
  renderSettings();
});
$('openSettings').onclick = () => present($('settingsSheet'));

document.addEventListener('click', (event) => {
  if (settings.haptics && event.target.closest('button')) navigator.vibrate?.(4);
});

window.__TAURI__.app?.getVersion().then((version) => {
  $('version').textContent = `Version ${version}`;
  $('about').hidden = false;
}, () => {});

// The browser rings a button that gets focus back from a text field, even after a tap.
document.addEventListener('keydown', ({ key }) => {
  if (key === 'Tab' || key.startsWith('Arrow')) document.body.classList.add('keys');
}, true);
document.addEventListener('pointerdown', () => document.body.classList.remove('keys'), true);

// ---- Toast ----

let toastTimer;
function toast(text, label = '', onclick = null) {
  $('toastText').textContent = text;
  $('toastAction').textContent = label;
  $('toastAction').hidden = !label;
  $('toastAction').onclick = () => {
    $('toast').hidden = true;
    onclick?.();
  };
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000);
}

// ---- Called from MainActivity ----

async function pending() {
  const { text, resume } = await shell('takePending');
  if (!text) return reopen(resume);
  cancelOpenLast();
  openSheet()?.close();
  showAdd(parseAddress(text) ?? text);
  add(text);
  return true;
}

function reopen(address) {
  const computer = address && computers.find((c) => c.origin === parseAddress(address));
  if (!computer) return false;
  connect(computer, null, new URL(address).pathname);
  return true;
}

window.launcher = {
  back() {
    cancelOpenLast();
    const sheet = openSheet();
    sheet?.close();
    return Boolean(sheet);
  },
  shared: pending,
};

async function start() {
  await save().catch(() => {});
  const firstPage = !sessionStorage.getItem('started');
  sessionStorage.setItem('started', '1');
  const busy = await pending().catch(() => false);
  render();
  renderSettings();
  if (!busy && firstPage && settings.openLast) openLast();
  refresh();
  setInterval(refresh, REFRESH_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') cancelOpenLast();
    refresh();
  });
}
start();
