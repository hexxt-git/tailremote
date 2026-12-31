import { t } from './i18n.js';
import { canSwapCtrlCmd } from './input.js';
import { el, glyph } from './panel-stream.js';
import { CONTROL_PRESETS, SETTINGS, controlKey, getSetting, setSetting } from './settings.js';

const CLOSE = 'm4.25 4.25 7.5 7.5m0-7.5-7.5 7.5';

/** A `session` row belongs to the live connection, so it only counts while it is usable. */
export const isChanged = (row) => row.read() !== row.initial && !(row.session && row.state() !== '');

/** Resets every changed row and hands back a function that undoes it. */
export function resetRows(rows) {
  const changed = rows.filter(isChanged).map((row) => [row, row.read()]);
  for (const [row] of changed) row.write(row.initial);
  return () => {
    for (const [row, value] of changed) row.write(value);
  };
}

const onOff = (key, extra) => ({
  id: key,
  kind: 'switch',
  initial: SETTINGS[key][0] === 'on',
  read: () => getSetting(key) === 'on',
  write: (on) => setSetting(key, on ? 'on' : 'off'),
  ...extra,
});
const stored = (key, extra) => ({
  id: key,
  kind: 'choice',
  options: SETTINGS[key],
  initial: Array.isArray(SETTINGS[key]) ? SETTINGS[key][0] : SETTINGS[key].value,
  read: () => getSetting(key),
  write: (value) => setSetting(key, value),
  ...extra,
});
const range = (key, format, extra) => stored(key, { kind: 'range', format, ...extra });

const times = (value) => Number(value.toFixed(1)) + '×';
const percent = (value) => value + '%';

/**
 * `state` says whether a row applies right now: null hides it, a string disables it and
 * gives the reason, anything empty leaves it usable.
 */
function describeSections(ctx) {
  const { touchViewer, prefDefaults } = ctx;
  const prefs = () => ctx.getPrefs();
  const host = () => ctx.getHost();
  const isMac = () => host()?.platform === 'macos';
  const connected = () => (prefs() ? '' : t('settings.needConnection'));
  const touchOnly = () => (touchViewer ? '' : null);
  const customOnly = () => (touchViewer && getSetting('keyboard') === 'custom' ? '' : null);
  const trackpadOnly = () => {
    if (!touchViewer) return null;
    return prefs()?.touch === 'direct' ? t('settings.needTrackpad') : '';
  };
  const pref = (name) => ({ session: true, initial: prefDefaults[name], read: () => prefs()?.[name] ?? prefDefaults[name] });

  return [
    ['keyboard', [
      stored('keyboard', { state: touchOnly }),
      stored('keyboardStyle', { state: customOnly }),
      onOff('functionRow', { state: customOnly }),
      stored('modifierMode', { hint: true, state: customOnly }),
      onOff('keyRepeat', { state: customOnly }),
      onOff('keyHaptics', { state: () => (navigator.vibrate ? customOnly() : null) }),
      stored('keyboardSide', { options: ['left', 'right'], state: customOnly }),
      range('keyboardWidth', percent, { state: customOnly }),
      {
        id: 'swapCtrlCmd',
        kind: 'switch',
        label: 'panel.swapCtrlCmd',
        initial: false,
        read: ctx.getSwapCtrlCmd,
        write: ctx.setSwapCtrlCmd,
        state: () => (canSwapCtrlCmd(host()?.platform, touchViewer) ? '' : null),
      },
    ]],
    ['pointer', [
      {
        ...pref('touch'),
        id: 'touchMode',
        kind: 'choice',
        options: ['mouse', 'direct'],
        hint: true,
        write: ctx.setTouchMode,
        state: () => (touchViewer ? connected() : null),
      },
      range('pointerSpeed', times, { state: trackpadOnly }),
      onOff('tapDrag', { state: trackpadOnly }),
      onOff('clickHaptics', { state: () => (navigator.vibrate ? touchOnly() : null) }),
      range('scrollSpeed', times, { state: touchOnly }),
      onOff('naturalScroll', { state: touchOnly }),
    ]],
    ['controls', [
      stored('controls', { kind: 'select', state: touchOnly }),
      ...Object.entries(CONTROL_PRESETS).flatMap(([preset, toggles]) => toggles.map((toggle) => onOff(controlKey(preset, toggle), {
        label: 'settings.control.' + toggle,
        state: () => {
          if (!touchViewer || getSetting('controls') !== preset) return null;
          if (['spaces', 'overview'].includes(toggle)) return isMac() ? '' : null;
          return ['clicks'].includes(toggle) ? trackpadOnly() : '';
        },
      }))),
      stored('dockSize', { options: ['small', 'normal', 'large'], state: touchOnly }),
    ]],
    ['display', [
      {
        ...pref('view'),
        id: 'scale',
        kind: 'choice',
        label: 'panel.scale',
        options: ['fit', 'actual'],
        optionLabel: (value) => t('panel.' + value),
        read: ctx.getScale,
        write: ctx.setScale,
        state: () => (touchViewer ? null : connected()),
      },
      {
        id: 'fitBrowser',
        kind: 'switch',
        label: 'mode.fitBrowser',
        initial: true,
        read: () => ctx.getFit().browser,
        write: (on) => ctx.setFit('browser', on),
        state: () => {
          if (!isMac()) return null;
          return ctx.getDisplay()?.isVirtual ? '' : t('settings.needVirtual');
        },
      },
      {
        id: 'fitKeyboard',
        kind: 'switch',
        label: 'mode.fitKeyboard',
        initial: false,
        read: () => ctx.getFit().keyboard,
        write: (on) => ctx.setFit('keyboard', on),
        state: () => (touchViewer && isMac() && ctx.getDisplay()?.isVirtual && ctx.getFit().browser ? '' : null),
      },
    ]],
    ['picture', [
      {
        ...pref('dataSaver'),
        id: 'quality',
        kind: 'choice',
        options: [false, true],
        optionLabel: (saver) => t(saver ? 'panel.dataSaver' : 'panel.auto'),
        write: ctx.setDataSaver,
        state: connected,
      },
      stored('frameRate', { hint: true, state: () => (prefs()?.dataSaver ? t('settings.saverFrameRate') : '') }),
      stored('codec', { state: () => (host() && !ctx.canUseHevc() ? t('settings.onlyH264') : '') }),
      { ...pref('hud'), id: 'stats', kind: 'switch', label: 'panel.statsHud', write: ctx.setLiveStats, state: connected },
      { id: 'streamDetails', kind: 'link', initial: null, read: () => null, write: ctx.openStream, state: connected },
    ]],
    ['sound', [
      {
        ...pref('audio'),
        id: 'sound',
        kind: 'switch',
        read: ctx.soundOn,
        write: ctx.setSound,
        state: () => (ctx.getCurrent()?.id ? '' : t('settings.needConnection')),
      },
    ]],
    ['toolbar', [
      {
        id: 'pinned',
        kind: 'switch',
        initial: false,
        read: ctx.getToolbarPinned,
        write: ctx.setToolbarPinned,
      },
      stored('toolbarDelay', {
        optionLabel: (seconds) => t('settings.seconds', { n: seconds }),
        state: () => (ctx.getToolbarPinned() ? null : ''),
      }),
    ]],
  ];
}

function renderRow(row, commit) {
  const labelId = 'set-' + row.id;
  const label = el('span', t(row.label ?? 'settings.' + row.id), 'setLabel');
  label.id = labelId;
  const hint = el('small', null, 'setHint');
  hint.id = labelId + '-hint';
  const text = el('span', null, 'setText');
  text.append(label, hint);
  const optionLabel = row.optionLabel ?? ((value) => t(`settings.${row.id}.${value}`));

  let node;
  let controls;
  let show;
  if (row.kind === 'link') {
    node = el('button', null, 'setRow');
    node.type = 'button';
    node.append(text, glyph('m6.25 4.25 3.75 3.75-3.75 3.75'));
    node.onclick = () => row.write();
    controls = [node];
    show = () => {};
  } else if (row.kind === 'switch') {
    node = el('button', null, 'setRow');
    node.type = 'button';
    node.setAttribute('role', 'switch');
    node.append(text, el('span', null, 'switch'));
    node.onclick = () => commit(row, !row.read());
    controls = [node];
    show = (on) => node.setAttribute('aria-checked', String(Boolean(on)));
  } else {
    node = el('div', null, 'setRow');
    node.append(text);
    if (row.kind === 'choice') {
      const group = el('div', null, 'segmented');
      group.setAttribute('role', 'group');
      controls = row.options.map((value) => {
        const button = el('button', optionLabel(value));
        button.type = 'button';
        button.onclick = () => commit(row, value);
        return button;
      });
      group.append(...controls);
      group.setAttribute('aria-labelledby', labelId);
      node.append(group);
      show = (value) => controls.forEach((button, i) =>
        button.setAttribute('aria-pressed', String(row.options[i] === value)));
    } else if (row.kind === 'select') {
      const select = el('select');
      select.append(...row.options.map((value) => new Option(optionLabel(value), value)));
      select.onchange = () => commit(row, select.value);
      controls = [select];
      node.append(select);
      show = (value) => { select.value = value; };
    } else {
      const { min, max, step } = SETTINGS[row.id];
      const slider = el('input');
      Object.assign(slider, { type: 'range', min, max, step });
      const output = el('output', null, 'setValue');
      slider.oninput = () => commit(row, Number(slider.value));
      controls = [slider];
      node.classList.add('setRange');
      node.append(output, slider);
      show = (value) => {
        if (Number(slider.value) !== value) slider.value = value;
        slider.style.setProperty('--at', (value - min) / (max - min));
        output.textContent = row.format(value);
        slider.setAttribute('aria-valuetext', output.textContent);
      };
    }
    if (row.kind !== 'choice') controls[0].setAttribute('aria-labelledby', labelId);
  }

  const sync = () => {
    const state = row.state?.() ?? (row.state ? null : '');
    node.hidden = state === null;
    if (node.hidden) return;
    const disabled = Boolean(state);
    for (const control of controls) control.disabled = disabled;
    node.classList.toggle('isOff', disabled);
    hint.textContent = state || (row.hint ? t(`settings.${row.id}.hint`) : '');
    hint.hidden = !hint.textContent;
    for (const control of controls) {
      if (hint.hidden) control.removeAttribute('aria-describedby');
      else control.setAttribute('aria-describedby', hint.id);
    }
    show(row.read());
  };
  return { node, sync };
}

export function renderSettingsPanel(ctx) {
  const header = el('header', null, 'setHeader');
  const close = el('button', null, 'setClose');
  close.type = 'button';
  close.setAttribute('aria-label', t('settings.close'));
  close.append(glyph(CLOSE));
  close.onclick = ctx.closePanel;
  header.append(el('h2', t('settings.title')), close);

  const reset = el('button', null, 'setRow setReset');
  reset.type = 'button';
  const status = el('p', null, 'setStatus');
  status.setAttribute('role', 'status');

  const rows = [];
  const views = [];
  const sections = [];
  let undo = null;

  const sync = () => {
    for (const view of views) view.sync();
    for (const section of sections) section.hidden = !section.querySelector('.setRow:not([hidden])');
    reset.textContent = t(undo ? 'settings.undoReset' : 'settings.reset');
    reset.disabled = !undo && !rows.some(isChanged);
    status.textContent = undo ? t('settings.resetDone') : '';
  };
  const commit = (row, value) => {
    undo = null;
    row.write(value);
    sync();
  };
  reset.onclick = () => {
    if (undo) {
      const restore = undo;
      undo = null;
      restore();
    } else {
      undo = resetRows(rows);
    }
    sync();
  };

  for (const [name, list] of describeSections(ctx)) {
    const section = el('section', null, 'setSection');
    const title = el('h3', t('settings.section.' + name));
    title.id = 'set-section-' + name;
    section.setAttribute('aria-labelledby', title.id);
    const card = el('div', null, 'setCard');
    for (const row of list) {
      const view = renderRow(row, commit);
      rows.push(row);
      views.push(view);
      card.append(view.node);
    }
    section.append(title, card);
    sections.push(section);
  }
  const footer = el('div', null, 'setSection');
  const card = el('div', null, 'setCard');
  card.append(reset);
  footer.append(card, status);

  const body = el('div', null, 'setBody');
  body.append(...sections, footer);
  ctx.content.append(header, body);
  sync();
  return { sync };
}
