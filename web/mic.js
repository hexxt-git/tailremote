const VOICE = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } };
/** Opening the microphone takes a moment, so after hold-to-talk it stays ready this long. */
const KEEP_OPEN_MS = 8000;

/** Browsers only offer the microphone on https pages. */
export const canCapture = () => Boolean(navigator.mediaDevices?.getUserMedia);

/** `ready` and `needsDriver` hosts can receive a voice. Older hosts report nothing. */
export const hearsMicrophone = (host) => canCapture() && ['ready', 'needsDriver'].includes(host?.microphone);

/**
 * Sends this device's microphone over the session's audio line. Nothing is captured until it is
 * turned on, and it survives a reconnect. `onError` gets `denied` or `failed`.
 */
export function createMicrophone({ onChange, onError }) {
  let sender = null;
  let track = null;
  let opening = false;
  let wanted = false;
  let closing = 0;

  const put = (next) => sender?.replaceTrack(next).catch(() => {});
  function close() {
    clearTimeout(closing);
    put(null);
    track?.stop();
    track = null;
  }
  function rest(keepOpen) {
    track.enabled = false;
    if (keepOpen) closing = setTimeout(close, KEEP_OPEN_MS);
    else close();
  }

  async function open() {
    if (opening) return;
    opening = true;
    try {
      const [opened] = (await navigator.mediaDevices.getUserMedia(VOICE)).getAudioTracks();
      track = opened;
      track.enabled = wanted;
      track.onended = () => {
        wanted = false;
        close();
        onChange();
      };
      put(track);
      if (!wanted) rest(true);
    } catch (error) {
      wanted = false;
      onError(['NotAllowedError', 'SecurityError'].includes(error?.name) ? 'denied' : 'failed');
    } finally {
      opening = false;
      onChange();
    }
  }

  function set(on, { keepOpen = false } = {}) {
    if (on === wanted) return;
    wanted = on;
    clearTimeout(closing);
    if (on && track) track.enabled = true;
    else if (on) open();
    else if (track) rest(keepOpen);
    onChange();
  }

  return {
    get isOn() { return wanted; },
    set,
    /** Moves to a new session's audio line, or to none. */
    attach(next) {
      sender = next;
      if (track) put(track);
    },
  };
}
