import { mimeToExt, richOrPlain } from './clipboard-data.js';

const PATH = '/app/clipboard/';
const APP_HEADER = { 'X-TailRemote-App': '1' };

async function request(action, query = '', headers = {}) {
  const response = await fetch(PATH + action + query, { cache: 'no-store', headers: { ...APP_HEADER, ...headers } });
  if (!response.ok) throw new Error('clipboard ' + response.status);
  return response;
}

async function call(...args) {
  const result = await (await request(...args)).json();
  if (result.failed) throw new Error('clipboard failed');
  return result;
}

function fileName({ name, type }, index) {
  if (/\.[a-z0-9]{1,8}$/i.test(name)) return name;
  const stem = name || `clipboard-${Date.now()}${index ? '-' + (index + 1) : ''}`;
  return type.startsWith('image/') ? `${stem}.${mimeToExt(type)}` : stem;
}

const bridge = {
  /** `{ focused, empty, stamp }`. `stamp` is when the clip was copied. Shows no notice on the phone. */
  info: () => call('info'),

  /** Same payloads as `extractClipboardData`, plus `{ kind: 'tooBig' }`. Android shows a notice. */
  async read({ images = true } = {}) {
    const clip = await call('read');
    if (clip.empty) return { kind: 'empty' };
    const wanted = clip.files.map((file, index) => ({ ...file, index }))
      .filter((file) => images || !file.type.startsWith('image/'));
    if (wanted.some((file) => file.tooBig)) return { kind: 'tooBig' };
    if (wanted.length) {
      const files = [];
      for (const file of wanted) {
        const blob = await (await request('item', '?index=' + file.index)).blob();
        files.push(new File([blob], fileName(file, file.index), { type: file.type }));
      }
      return { kind: 'files', files };
    }
    const payload = richOrPlain(clip.html, clip.text);
    return payload.kind === 'empty' && clip.files.length ? { kind: 'imagesOff' } : payload;
  },

  writeText: (text) => call('text', '', { 'X-Clip-Text': encodeURIComponent(text.toWellFormed?.() ?? text) }),

  writeImage: ({ token, name }) => call('image', '?' + new URLSearchParams({ token, name })),
};

/** The Android app's clipboard, or null in a browser. */
export const nativeClipboard = () => (globalThis.window?.__trApp?.clipboard ? bridge : null);
