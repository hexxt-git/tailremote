const DEFAULT_PORT = '7443';

/** Finds a computer's origin in typed or shared text. Returns null when there is none. */
export function parseAddress(text) {
  const raw = String(text || '').trim();
  const link = raw.match(/https?:\/\/\S+/i)?.[0] ?? (/\s/.test(raw) ? '' : raw);
  if (!link) return null;
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(link) ? link : 'https://' + link);
  } catch {
    return null;
  }
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(url.hostname) || /^[\d.]+$/.test(url.hostname)) return null;
  url.protocol = 'https:';
  if (!url.port && url.hostname.endsWith('.ts.net')) url.port = DEFAULT_PORT;
  return url.origin;
}

/** Computers other saved ones can see, without the saved ones and without repeats. */
export function newPeers(lists, savedOrigins) {
  const found = new Map();
  for (const peer of lists.flat()) {
    const origin = peer?.available ? parseAddress(peer.url) : null;
    if (!origin || savedOrigins.includes(origin) || found.has(origin)) continue;
    found.set(origin, { origin, name: String(peer.name || hostOf(origin).split('.')[0]), os: String(peer.os || '') });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export const hostOf = (origin) => new URL(origin).hostname;

export function ago(time, now = Date.now()) {
  if (!time) return '';
  const minutes = Math.floor((now - time) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
