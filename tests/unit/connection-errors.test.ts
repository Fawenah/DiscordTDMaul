import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectionFailure } from '../../apps/client/src/connection-errors.ts';

test('connection errors distinguish absent rooms, credentials, versions and transport failures', () => {
  assert.equal(connectionFailure({ code: 4212, message: 'room unavailable' }), 'camp-gone');
  assert.equal(connectionFailure(new Error('room xyz not found')), 'camp-gone');
  assert.equal(connectionFailure(new Error('Invalid or expired resume token.')), 'credential');
  assert.equal(connectionFailure(new Error('This session is already connected.')), 'credential');
  assert.equal(
    connectionFailure(new Error('Please refresh: incompatible client version.')),
    'version',
  );
  assert.equal(connectionFailure(new Error('Failed to fetch')), 'network');
  assert.equal(connectionFailure(undefined), 'network');
});
