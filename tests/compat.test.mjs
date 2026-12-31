import assert from 'node:assert/strict';
import test from 'node:test';
import { outdatedSide, supports } from '../web/compat.js';

test('hosts that say nothing about versions stay usable, without extras', () => {
  for (const host of [{}, null, { protocol: 'x', features: 'relativeMouse' }, { protocol: { minClient: '9' } }]) {
    assert.equal(outdatedSide(host), null);
    assert.equal(supports(host, 'relativeMouse'), false);
  }
});

test('a newer host works until it asks for a newer viewer', () => {
  assert.equal(outdatedSide({ protocol: { version: 7, minClient: 1 } }, { client: 1 }), null);
  assert.equal(outdatedSide({ protocol: { version: 7, minClient: 2 } }, { client: 1 }), 'client');
});

test('a viewer can give up on old hosts', () => {
  assert.equal(outdatedSide({}, { client: 3, minHost: 1 }), 'host');
  assert.equal(outdatedSide({ protocol: { version: 1, minClient: 0 } }, { client: 3, minHost: 1 }), null);
});

test('features are looked up by name', () => {
  assert.equal(supports({ features: ['relativeMouse'] }, 'relativeMouse'), true);
  assert.equal(supports({ features: ['relativeMouse'] }, 'other'), false);
});
