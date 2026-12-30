import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';
import { GameSimulation, DEFAULT_WAVES, getMap, getMapSummaries } from '@woodland/simulation';
import { PROTOCOL_VERSION, type Snapshot, type TowerType } from '@woodland/contracts';
import { parseCommand } from '../apps/server/src/model.ts';

export const CHECKPOINTS = { opening: 0, boss: 4, late: 10 } as const;
export interface WorkbenchConfig {
  checkpoint: keyof typeof CHECKPOINTS;
  mapId: string;
  activeSeatCount: number;
  seed: number;
}
export interface WorkbenchState {
  config: WorkbenchConfig;
  generation: number;
  paused: boolean;
  speed: number;
  waveOffset: number;
  testBudget: number;
  snapshot: Snapshot;
  report: ReturnType<GameSimulation['getBalanceReport']>;
  maps: ReturnType<typeof getMapSummaries>;
}
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const exact = (v: Record<string, unknown>, fields: string[]) =>
  Object.keys(v).length === fields.length && fields.every((key) => Object.hasOwn(v, key));
export function validateWorkbenchConfig(raw: unknown): WorkbenchConfig {
  if (!object(raw) || !exact(raw, ['checkpoint', 'mapId', 'activeSeatCount', 'seed']))
    throw Error('Expected checkpoint, mapId, activeSeatCount and seed.');
  if (typeof raw.checkpoint !== 'string' || !Object.hasOwn(CHECKPOINTS, raw.checkpoint))
    throw Error('Unknown checkpoint.');
  const map = getMap(raw.mapId);
  if (map.mode === 'village-wars')
    throw Error(
      'Village Wars uses sent monsters; wave checkpoints support Team and Competitive maps.',
    );
  if (
    !Number.isInteger(raw.activeSeatCount) ||
    !map.supportedPlayerCounts.includes(raw.activeSeatCount as number)
  )
    throw Error('Unsupported player count for this map.');
  if (
    !Number.isSafeInteger(raw.seed) ||
    (raw.seed as number) < 0 ||
    (raw.seed as number) > 0xffffffff
  )
    throw Error('Seed must be an integer from 0 to 4294967295.');
  return {
    checkpoint: raw.checkpoint as WorkbenchConfig['checkpoint'],
    mapId: map.id,
    activeSeatCount: raw.activeSeatCount as number,
    seed: raw.seed as number,
  };
}

/** Local test authority. It is never registered in the production server. */
export async function createWorkbenchServer(options: { port?: number } = {}) {
  let config: WorkbenchConfig = {
    checkpoint: 'opening',
    mapId: 'starter-glade',
    activeSeatCount: 1,
    seed: 42,
  };
  let simulation: GameSimulation;
  let generation = 0;
  let paused = true;
  let speed = 1;
  let accumulator = 0;
  let previous = performance.now();
  let actions: { tick: number; seatId: number; action: unknown }[] = [];
  let actionLogTruncated = false;
  let allowedHosts: string[] = [];
  const reset = (next: WorkbenchConfig) => {
    const map = getMap(next.mapId);
    const replacement = new GameSimulation(map, next.activeSeatCount, {
      seed: next.seed,
      startingGold: 1000,
      waves: DEFAULT_WAVES.slice(CHECKPOINTS[next.checkpoint]),
      collectBalanceDiagnostics: true,
    });
    const types: TowerType[] = ['watchtower', 'stone-lobber', 'dew-bell', 'wind-chime'];
    for (const zone of map.buildZones.filter((zone) => zone.seatId < next.activeSeatCount)) {
      let placed = 0;
      for (const [x, y] of zone.tiles.filter(([x, y]) => x % 2 === 1 && y % 2 === 0)) {
        if (replacement.placeTower(zone.seatId, x, y, types[placed % types.length]).ok) placed++;
        if (placed === 8) break;
      }
    }
    replacement.startMatch();
    replacement.startWave();
    config = next;
    simulation = replacement;
    generation++;
    paused = true;
    speed = 1;
    accumulator = 0;
    previous = performance.now();
    actions = [];
    actionLogTruncated = false;
  };
  reset(config);
  const snapshot = (): Snapshot => {
    const { gold, ...state } = simulation.getState();
    return {
      ...state,
      protocolVersion: PROTOCOL_VERSION,
      revision: state.tick,
      roomId: `workbench-${generation}`,
      map: simulation.map,
      activeSeatCount: config.activeSeatCount,
      hostId: 'local-0',
      paused,
      serverTime: state.tick * 50,
      participants: gold
        .slice(0, config.activeSeatCount)
        .map((_, id) => ({ id: `local-${id}`, name: `Seat ${id + 1}`, connected: true })),
      seats: gold.slice(0, config.activeSeatCount).map((value, id) => ({
        id,
        label: `Seat ${id + 1}`,
        gold: value,
        status: 'occupied',
        occupant: `Seat ${id + 1}`,
        controllerId: `local-${id}`,
        reservedUntil: null,
      })),
    };
  };
  const state = (): WorkbenchState => ({
    config,
    generation,
    paused,
    speed,
    waveOffset: CHECKPOINTS[config.checkpoint],
    testBudget: 1000,
    snapshot: snapshot(),
    report: simulation.getBalanceReport(),
    maps: getMapSummaries().filter((map) => map.mode !== 'village-wars'),
  });
  const server = await createServer({
    configFile: false,
    root: resolve('tools/balance-workbench'),
    server: {
      host: '127.0.0.1',
      port: options.port ?? 2569,
      strictPort: true,
      fs: { allow: [resolve('.')] },
    },
    plugins: [
      {
        name: 'local-balance-api',
        configureServer(vite) {
          vite.middlewares.use(async (request, response, next) => {
            const path = request.url?.split('?')[0];
            if (!path?.startsWith('/api/')) return next();
            const send = (status: number, data: unknown) => {
              response.statusCode = status;
              response.setHeader('content-type', 'application/json');
              response.setHeader('cache-control', 'no-store');
              response.end(JSON.stringify(data));
            };
            try {
              if (!allowedHosts.includes(request.headers.host ?? ''))
                return send(403, { error: 'Loopback host only.' });
              if (request.method === 'GET' && path === '/api/state') return send(200, state());
              if (request.method === 'GET' && path === '/api/export') {
                response.setHeader(
                  'content-disposition',
                  'attachment; filename="balance-diagnostic.json"',
                );
                return send(200, {
                  schemaVersion: 1,
                  ...state(),
                  actions,
                  actionLogTruncated,
                  limitations: [
                    'Diagnostic only, not a durable save or replay.',
                    'Checkpoint starts with 1000 test gold per seat and fresh progression; it does not recreate a completed earlier run.',
                    'Support contributions cannot be ranked by damage alone.',
                  ],
                });
              }
              if (request.method !== 'POST' || !['/api/control', '/api/action'].includes(path))
                return send(404, { error: 'Unknown endpoint.' });
              if (request.headers.origin !== `http://${request.headers.host}`)
                return send(403, { error: 'Same-origin requests only.' });
              if (request.headers['content-type']?.split(';')[0] !== 'application/json')
                return send(415, { error: 'Expected application/json.' });
              let text = '';
              for await (const chunk of request) {
                text += chunk;
                if (Buffer.byteLength(text) > 8192)
                  return send(413, { error: 'Payload too large.' });
              }
              const raw: unknown = JSON.parse(text);
              if (!object(raw)) return send(400, { error: 'Expected an object.' });
              if (raw.generation !== generation)
                return send(409, { error: 'Preset changed. Refresh and retry.' });
              if (path === '/api/control') {
                if (
                  raw.type === 'pause' &&
                  exact(raw, ['generation', 'type', 'paused']) &&
                  typeof raw.paused === 'boolean'
                )
                  paused = raw.paused;
                else if (
                  raw.type === 'speed' &&
                  exact(raw, ['generation', 'type', 'speed']) &&
                  [1, 2, 4].includes(raw.speed as number)
                )
                  speed = raw.speed as number;
                else if (raw.type === 'reset' && exact(raw, ['generation', 'type', 'config']))
                  reset(validateWorkbenchConfig(raw.config));
                else return send(400, { error: 'Invalid control.' });
                accumulator = 0;
                previous = performance.now();
                return send(200, state());
              }
              if (
                !exact(raw, ['generation', 'seatId', 'action']) ||
                !Number.isInteger(raw.seatId) ||
                (raw.seatId as number) < 0 ||
                (raw.seatId as number) >= config.activeSeatCount
              )
                return send(400, { error: 'Invalid active test seat.' });
              const command = parseCommand({
                protocolVersion: PROTOCOL_VERSION,
                id: 'workbench',
                action: raw.action,
              });
              if (!command) return send(400, { error: 'Invalid gameplay command.' });
              const seat = raw.seatId as number;
              const a = command.action;
              let result;
              switch (a.type) {
                case 'placeTower':
                  result = simulation.placeTower(seat, a.x, a.y, a.towerType);
                  break;
                case 'sellTower':
                  result = simulation.sellTower(seat, a.towerId);
                  break;
                case 'convertWalls':
                  result = simulation.convertWalls(seat, a.towerType);
                  break;
                case 'upgradeTowerType':
                  result = simulation.upgradeTowerType(seat, a.towerType, a.level);
                  break;
                case 'upgradeTower':
                  result = simulation.upgradeTower(seat, a.towerId);
                  break;
                case 'startWave':
                  result = simulation.startWave();
                  break;
                case 'chooseReward':
                  result = simulation.chooseReward(seat, a.offerId, a.choiceId, a.towerId);
                  break;
                case 'rerollReward':
                  result = simulation.rerollReward(seat, a.offerId);
                  break;
                case 'equipItem':
                  result = simulation.equipItem(seat, a.itemId, a.towerId);
                  break;
                default:
                  return send(400, { error: 'Command is unavailable in the workbench.' });
              }
              if (result.ok) {
                actions.push({ tick: simulation.getState().tick, seatId: seat, action: a });
                if (actions.length > 4096) {
                  actions.shift();
                  actionLogTruncated = true;
                }
              }
              return send(result.ok ? 200 : 422, { result, state: state() });
            } catch (error) {
              send(400, { error: error instanceof Error ? error.message : 'Invalid request.' });
            }
          });
        },
      },
    ],
  });
  await server.listen();
  const timer = setInterval(() => {
    const now = performance.now();
    const elapsed = Math.min(250, now - previous);
    previous = now;
    if (paused) {
      accumulator = 0;
      return;
    }
    accumulator += elapsed * speed;
    for (let steps = 0; accumulator >= 50 && steps < 20; steps++) {
      simulation.step();
      accumulator -= 50;
    }
  }, 10);
  const address = server.httpServer!.address();
  if (!address || typeof address === 'string') throw Error('Missing workbench address.');
  allowedHosts = [`127.0.0.1:${address.port}`, `localhost:${address.port}`];
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: async () => {
      clearInterval(timer);
      await server.close();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { port: { type: 'string', default: '2569' } } });
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('--port must be 1–65535.');
  const workbench = await createWorkbenchServer({ port });
  console.log(
    `Local balance workbench: ${workbench.url}\nTest budgets and controls are isolated from multiplayer. Ctrl+C to stop.`,
  );
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.once(signal, () => {
      void workbench.close();
    });
}
