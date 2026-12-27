import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@colyseus/sdk';
import WebSocket from 'ws';
import { existsSync, readFileSync } from 'node:fs';
import { PROTOCOL_VERSION, ROOM_TYPE, type RoomNotice } from '@woodland/contracts';
import { readServerEnvironment, validatePublicOrigin } from '../src/config.ts';
import { createGameServer } from '../src/server.ts';

const options = { name: 'Deployment check', activeSeatCount: 1, protocolVersion: PROTOCOL_VERSION };

test('built HTML revalidates while fingerprinted client assets are immutable', async (context) => {
  const index = new URL('../../../dist/client/index.html', import.meta.url);
  if (!existsSync(index)) {
    context.skip('Run npm run build to check built-asset headers.');
    return;
  }
  const asset = readFileSync(index, 'utf8').match(/(?:src|href)="(\/assets\/[^\"]+)"/);
  assert.ok(asset, 'Built HTML must reference a fingerprinted asset');
  const game = createGameServer();
  await game.server.listen(0, '127.0.0.1');
  const address = game.httpServer.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    assert.equal((await fetch(base)).headers.get('cache-control'), 'no-cache');
    assert.equal(
      (await fetch(base + asset[1])).headers.get('cache-control'),
      'public, max-age=31536000, immutable',
    );
  } finally {
    await game.server.gracefullyShutdown(false);
  }
});

test('environment validates production binding and a single explicit browser origin', () => {
  assert.deepEqual(readServerEnvironment({}), {
    port: 2567,
    host: '0.0.0.0',
    nodeEnv: 'development',
    publicOrigin: undefined,
  });
  assert.equal(
    readServerEnvironment({ PUBLIC_ORIGIN: 'https://camp.example:443/' }).publicOrigin,
    'https://camp.example',
  );
  for (const PORT of ['0', '65536', '', '1.5', '12garbage'])
    assert.throws(() => readServerEnvironment({ PORT }), /PORT/);
  for (const HOST of ['', 'https://example.com', 'host/path', 'a b'])
    assert.throws(() => readServerEnvironment({ HOST }), /HOST/);
  for (const value of [
    'file:///tmp',
    'https://user:pass@camp.example',
    'https://camp.example/path',
    'https://camp.example/?q=x',
    'https://camp.example/#hash',
    '',
  ])
    assert.throws(() => validatePublicOrigin(value), /PUBLIC_ORIGIN/);
});

test('HTTP and WebSocket origin checks accept an explicit HTTPS proxy origin and reject spoofed forwarding', async () => {
  const game = createGameServer({ publicOrigin: 'https://camp.example' });
  await game.server.listen(0, '127.0.0.1');
  const address = game.httpServer.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    assert.equal(
      (await fetch(`${base}/maps`, { headers: { Origin: 'https://camp.example' } })).status,
      200,
    );
    assert.equal(
      (await fetch(`${base}/maps`, { headers: { Origin: 'http://camp.example' } })).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${base}/maps`, {
          headers: {
            Origin: 'https://evil.example',
            'X-Forwarded-Host': 'evil.example',
            'X-Forwarded-Proto': 'https',
          },
        })
      ).status,
      403,
    );
    const wsStatus = await new Promise<number>((resolve, reject) => {
      const ws = new WebSocket(base.replace('http:', 'ws:') + '/not-a-room', {
        headers: { Origin: 'https://evil.example', 'X-Forwarded-Host': 'evil.example' },
      });
      ws.once('unexpected-response', (_req, response) => {
        response.resume();
        ws.terminate();
        resolve(response.statusCode ?? 0);
      });
      ws.once('error', () => {});
      ws.once('open', () => {
        ws.close();
        reject(new Error('Untrusted origin upgraded'));
      });
    });
    assert.equal(wsStatus, 403);
    const room = await new Client(base, { headers: { Origin: 'https://camp.example' } }).create(
      ROOM_TYPE,
      options,
    );
    room.reconnection.enabled = false;
    room.onMessage('welcome', () => {});
    room.onMessage('state', () => {});
    await room.leave();
  } finally {
    await game.server.gracefullyShutdown(false);
  }
});

test('health is instance-specific, uncached and unready during a notified shutdown; diagnostics are opt-in', async () => {
  const game = createGameServer({ collectDiagnostics: true });
  await game.server.listen(0, '127.0.0.1');
  const address = game.httpServer.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const health = await fetch(`${base}/health`);
  assert.equal(health.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await health.json(), {
    ok: true,
    protocolVersion: PROTOCOL_VERSION,
    instanceId: game.instanceId,
  });
  const room = await new Client(base).create(ROOM_TYPE, options);
  room.reconnection.enabled = false;
  room.onMessage('welcome', () => {});
  const initialState = new Promise<void>((resolve) => room.onMessage('state', () => resolve()));
  room.send('sync');
  await initialState;
  const notice = new Promise<RoomNotice>((resolve) => room.onMessage('roomNotice', resolve));
  const stop = game.shutdown();
  assert.equal((await fetch(`${base}/health`)).status, 503);
  assert.equal((await notice).reason, 'shutdown');
  await stop;
  const diagnostics = game.getDiagnostics();
  assert.equal(diagnostics.rooms.created, 1);
  assert.ok(diagnostics.snapshots.jsonBytes > 0);
  assert.ok(diagnostics.snapshots.logicalDeliveryBytes > 0);
  assert.equal(diagnostics.rooms.active, 0);
  assert.equal(createGameServer().getDiagnostics().enabled, false);
});

test(
  'a spectator-only expired camp sends an idle notice before disconnect',
  { timeout: 5000 },
  async () => {
    const game = createGameServer({ roomIdleMs: 1 });
    await game.server.listen(0, '127.0.0.1');
    const address = game.httpServer.address();
    assert.ok(address && typeof address !== 'string');
    try {
      const room = await new Client(`http://127.0.0.1:${address.port}`).create(ROOM_TYPE, options);
      room.reconnection.enabled = false;
      room.onMessage('welcome', () => {});
      room.onMessage('state', () => {});
      room.onMessage('result', () => {});
      const notice = new Promise<RoomNotice>((resolve) => room.onMessage('roomNotice', resolve));
      room.send('command', {
        protocolVersion: PROTOCOL_VERSION,
        id: 'release-for-idle',
        action: { type: 'releaseSeat' },
      });
      assert.equal((await notice).reason, 'idle');
    } finally {
      await game.server.gracefullyShutdown(false);
    }
  },
);
