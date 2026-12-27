import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  Server,
  Room,
  ServerError,
  type Client,
  type AuthContext,
  CloseCode,
} from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { MAX_SEATS, PROTOCOL_VERSION, ROOM_TYPE, type Welcome } from '@woodland/contracts';
import { LobbyModel } from './model.ts';
import {
  DEFAULT_MAP_ID,
  getMap,
  getMapSummaries,
  type SimulationOptions,
} from '@woodland/simulation';

export interface ServerConfig {
  reservationMs?: number;
  roomIdleMs?: number;
  simulation?: SimulationOptions;
}

export function createGameServer(config: ServerConfig = {}) {
  const liveRooms = new Set<string>();
  function allowedOrigin(origin: string | null | undefined, host: string | null | undefined) {
    if (!origin) return true;
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  class GardenRoom extends Room {
    maxClients = 12;
    autoDispose = false;
    private model!: LobbyModel;
    private identities = new Map<string, Welcome>();
    private rates = new Map<string, { at: number; count: number }>();
    private idleSince = Date.now();

    onCreate(options: Record<string, unknown>) {
      if (options.protocolVersion !== PROTOCOL_VERSION)
        throw new ServerError(400, 'Please refresh: incompatible client version.');
      if (
        typeof options.activeSeatCount !== 'number' ||
        !Number.isSafeInteger(options.activeSeatCount) ||
        options.activeSeatCount < 1 ||
        options.activeSeatCount > MAX_SEATS
      )
        throw new ServerError(400, `Choose between one and ${MAX_SEATS} active seats.`);
      let selectedMap;
      try {
        selectedMap = getMap(options.mapId);
      } catch {
        throw new ServerError(400, 'Choose an available map.');
      }
      if (!selectedMap.supportedPlayerCounts.includes(options.activeSeatCount))
        throw new ServerError(400, 'That map does not support the selected number of seats.');
      if (liveRooms.size >= 32) throw new ServerError(503, 'All camps are busy. Try again later.');
      this.model = new LobbyModel(this.roomId, {
        activeSeatCount: options.activeSeatCount,
        mapId: selectedMap.id,
        reservationMs: config.reservationMs,
        simulation: config.simulation,
      });
      liveRooms.add(this.roomId);
      this.setPrivate(true);
      this.onMessage('sync', (client) => {
        if (!this.permit(client)) return;
        const welcome = this.identities.get(client.sessionId);
        if (welcome) {
          client.send('welcome', welcome);
          client.send('snapshot', this.model.snapshot());
        }
      });
      this.onMessage('command', (client, value: unknown) => {
        if (!this.permit(client)) return;
        const identity = this.identities.get(client.sessionId);
        if (!identity) return;
        const result = this.model.execute(identity.participantId, value);
        client.send('result', result);
        this.publish();
      });
      let step = 0;
      this.clock.setInterval(() => {
        this.model.step();
        if (
          ++step % 2 === 0 &&
          (this.model.phase === 'wave' || this.model.phase === 'betweenWaves')
        )
          this.publish();
      }, 50);
      this.clock.setInterval(() => {
        this.model.sweep();
        const snapshot = this.model.snapshot();
        if (!snapshot.paused) this.idleSince = Date.now();
        if (Date.now() - this.idleSince > (config.roomIdleMs ?? 600_000)) {
          void this.disconnect();
          return;
        }
        // Also publishes terminal transitions and idle reservation countdowns.
        if (this.clients.length) this.broadcast('snapshot', snapshot);
      }, 500);
    }

    onAuth(_client: Client, _options: unknown, context: AuthContext) {
      if (!allowedOrigin(context.headers.get('origin'), context.headers.get('host')))
        throw new ServerError(403, 'Origin not allowed.');
      return true;
    }

    onDispose() {
      liveRooms.delete(this.roomId);
    }

    onJoin(client: Client, options: Record<string, unknown>) {
      if (options.protocolVersion !== PROTOCOL_VERSION)
        throw new ServerError(400, 'Please refresh: incompatible client version.');
      if (
        typeof options.name !== 'string' ||
        options.name.trim().length < 1 ||
        options.name.length > 24
      )
        throw new ServerError(400, 'Name must contain 1–24 characters.');
      if (
        options.resumeToken !== undefined &&
        (typeof options.resumeToken !== 'string' || options.resumeToken.length > 100)
      )
        throw new ServerError(400, 'Invalid reconnect credential.');
      try {
        const welcome = this.model.join(options.name, options.resumeToken as string | undefined);
        this.identities.set(client.sessionId, welcome);
        client.send('welcome', welcome);
        this.publish();
      } catch (error) {
        throw new ServerError(400, error instanceof Error ? error.message : 'Unable to join room.');
      }
    }

    onDrop(client: Client) {
      const identity = this.identities.get(client.sessionId);
      if (identity) this.model.disconnect(identity.participantId);
      this.identities.delete(client.sessionId);
      this.rates.delete(client.sessionId);
      this.publish();
    }

    onLeave(client: Client, code?: number) {
      const identity = this.identities.get(client.sessionId);
      if (!identity) return; // onDrop already reserved this participant.
      if (code === CloseCode.CONSENTED) this.model.leave(identity.participantId);
      else this.model.disconnect(identity.participantId);
      this.identities.delete(client.sessionId);
      this.rates.delete(client.sessionId);
      this.publish();
    }

    private permit(client: Client) {
      const now = Date.now();
      let rate = this.rates.get(client.sessionId);
      if (!rate || now - rate.at >= 1_000) {
        rate = { at: now, count: 0 };
        this.rates.set(client.sessionId, rate);
      }
      if (++rate.count <= 30) return true;
      client.send('result', {
        id: '',
        ok: false,
        code: 'RATE_LIMIT',
        message: 'Too many requests. Wait a moment.',
      });
      return false;
    }

    private publish() {
      if (this.model) this.broadcast('snapshot', this.model.snapshot());
    }
  }

  const httpServer = createServer();
  const transport = new WebSocketTransport({
    server: httpServer,
    maxPayload: 16_384,
    beforeUpgrade: (context) => {
      const origin = context.headers.get('origin');
      const host = context.headers.get('host');
      if (!allowedOrigin(origin, host)) return new Response('Origin not allowed', { status: 403 });
    },
  });
  const server = new Server({
    transport,
    greet: false,
    gracefullyShutdown: false,
    express: (app) => {
      // Same-origin admission for browser requests; Node smoke clients omit Origin.
      app.use((req, res, next) => {
        const origin = req.headers.origin;
        if (!allowedOrigin(origin, req.headers.host)) {
          res.status(403).json({ error: 'Origin not allowed' });
          return;
        }
        next();
      });
      app.get('/health', (_req, res) => res.json({ ok: true, protocolVersion: PROTOCOL_VERSION }));
      app.get('/maps', (_req, res) =>
        res.json({
          protocolVersion: PROTOCOL_VERSION,
          defaultMapId: DEFAULT_MAP_ID,
          maps: getMapSummaries(),
        }),
      );
      app.use(express.static(fileURLToPath(new URL('../../../dist/client', import.meta.url))));
    },
  });
  server.define(ROOM_TYPE, GardenRoom);
  return { server, httpServer };
}
