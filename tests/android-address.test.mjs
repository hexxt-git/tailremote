import test from 'node:test';
import assert from 'node:assert/strict';
import { ago, newPeers, parseAddress } from '../android/ui/address.js';

test('typed Tailscale names get https and the TailRemote port', () => {
  assert.equal(parseAddress(' my-mac.tail1234.ts.net '), 'https://my-mac.tail1234.ts.net:7443');
  assert.equal(parseAddress('My-Mac.tail1234.ts.net:8443'), 'https://my-mac.tail1234.ts.net:8443');
  assert.equal(parseAddress('http://my-mac.tail1234.ts.net/'), 'https://my-mac.tail1234.ts.net:7443');
});

test('shared browser text keeps only the origin', () => {
  assert.equal(
    parseAddress('TailRemote https://my-mac.tail1234.ts.net:7443/display/main?codec=h264'),
    'https://my-mac.tail1234.ts.net:7443',
  );
});

test('other https addresses keep their own port', () => {
  assert.equal(parseAddress('https://desk.example.com/'), 'https://desk.example.com');
});

test('text without a usable address is rejected', () => {
  for (const text of ['', 'my mac', 'localhost', '192.168.1.4', 'https://192.168.1.4:9000', 'a..b', 'javascript:alert(1)']) {
    assert.equal(parseAddress(text), null, text);
  }
});

test('found computers skip saved, offline and repeated ones', () => {
  const peer = (name, available = true) => ({ name, available, os: 'macOS', url: `https://${name}.tail1234.ts.net:7443` });
  const found = newPeers(
    [[peer('studio'), peer('mini'), peer('asleep', false)], [peer('studio'), peer('saved'), null, { available: true, url: '' }]],
    ['https://saved.tail1234.ts.net:7443'],
  );
  assert.deepEqual(found.map((p) => p.name), ['mini', 'studio']);
  assert.equal(found[0].origin, 'https://mini.tail1234.ts.net:7443');
});

test('ago reads naturally', () => {
  const now = Date.UTC(2026, 0, 31);
  assert.equal(ago(now - 20_000, now), 'just now');
  assert.equal(ago(now - 5 * 60_000, now), '5 min ago');
  assert.equal(ago(now - 3 * 3_600_000, now), '3 hr ago');
  assert.equal(ago(now - 30 * 3_600_000, now), 'yesterday');
  assert.equal(ago(now - 5 * 86_400_000, now), '5 days ago');
  assert.equal(ago(0, now), '');
});
