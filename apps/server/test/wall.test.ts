import assert from 'node:assert/strict';
import test from 'node:test';
import { PROTOCOL_VERSION } from '@woodland/contracts';
import { LobbyModel } from '../src/model.ts';

test('wall commands enforce spectator, zone, price and duplicate-charge rules', () => {
  const model = new LobbyModel('wall-room', { activeSeatCount: 2 });
  const owner = model.join('Owner'),
    spectator = model.join('Spectator');
  const action = { type: 'placeTower', towerType: 'wall', x: 2, y: 12 };
  const command = (id: string, key: string, value = action) =>
    model.execute(id, { protocolVersion: PROTOCOL_VERSION, id: key, action: value });
  assert.equal(command(spectator.participantId, 'spectator').code, 'SPECTATOR');
  assert.equal(command(owner.participantId, 'foreign', { ...action, y: 3 }).code, 'wrong-zone');
  assert.equal(command(owner.participantId, 'once').ok, true);
  assert.equal(command(owner.participantId, 'once').ok, true);
  assert.equal(model.snapshot().seats[0].gold, 75);
  assert.equal(model.snapshot().towers[0].type, 'wall');
});
