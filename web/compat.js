/**
 * What this viewer speaks. An app carries its own copy of the viewer, so it can meet a host
 * that is older or newer than itself.
 *
 * Hosts report `protocol: { version, minClient }` and `features: [...]` in `/api/status`.
 * Neither exists on hosts from before this, or on the original TailRemote: those count as
 * version 0 without features, and stay usable. New abilities get a feature name. Raise
 * `minClient` on the host only when older viewers would really break.
 */
export const CLIENT_PROTOCOL = 1;

/** The oldest host this viewer still works with. */
export const MIN_HOST_PROTOCOL = 0;

const whole = (value) => (Number.isInteger(value) && value > 0 ? value : 0);

export const supports = (host, feature) => Array.isArray(host?.features) && host.features.includes(feature);

/** Says which side is too old for the other: `client`, `host`, or null when they fit. */
export function outdatedSide(host, { client = CLIENT_PROTOCOL, minHost = MIN_HOST_PROTOCOL } = {}) {
  if (whole(host?.protocol?.minClient) > client) return 'client';
  if (whole(host?.protocol?.version) < minHost) return 'host';
  return null;
}
