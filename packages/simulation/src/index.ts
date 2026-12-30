import type { GameMap, Tile, Tower } from '@woodland/contracts';
import data from '../../../maps/starter-glade.v1.json' with { type: 'json' };
import thinData from '../../../maps/starter-glade_thin.v1.json' with { type: 'json' };
import forkData from '../../../maps/fork-in-the-road.v1.json' with { type: 'json' };
import laneData from '../../../maps/five-lanes.v1.json' with { type: 'json' };

const key = (x: number, y: number) => `${x},${y}`;
function requireMap(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Invalid map: ${message}`);
}
function object(value: unknown, label: string): Record<string, unknown> {
  requireMap(
    typeof value === 'object' && value !== null && !Array.isArray(value),
    `${label} must be an object`,
  );
  return value as Record<string, unknown>;
}
function fields(value: Record<string, unknown>, allowed: string[], label: string) {
  requireMap(
    Object.keys(value).every((k) => allowed.includes(k)),
    `${label} has unsupported fields`,
  );
}
function identifier(value: unknown, label: string): string {
  requireMap(
    typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(value),
    `${label} must be a short identifier`,
  );
  return value;
}
function dimension(value: unknown, label: string): number {
  requireMap(
    typeof value === 'number' && Number.isInteger(value) && value >= 3 && value <= 128,
    `${label} must be an integer from 3 to 128`,
  );
  return value;
}

/** Normalize bounded untrusted JSON without retaining references to the source. */
export function validateMap(value: unknown): GameMap {
  const source = object(value, 'map');
  fields(
    source,
    [
      'schemaVersion',
      'id',
      'name',
      'width',
      'height',
      'terrainRows',
      'supportedPlayerCounts',
      'buildZones',
      'spawns',
      'goals',
      'mode',
      'lanes',
    ],
    'map',
  );
  requireMap(source.schemaVersion === 1, 'schemaVersion must be 1');
  requireMap(
    source.mode === undefined ||
      source.mode === 'team' ||
      source.mode === 'competitive' ||
      source.mode === 'village-wars',
    'mode must be team, competitive or village-wars',
  );
  const mode = source.mode ?? 'team';
  requireMap(mode !== 'team' || source.lanes === undefined, 'team maps cannot define lanes');
  const id = identifier(source.id, 'id');
  requireMap(
    typeof source.name === 'string' && source.name.trim().length > 0 && source.name.length <= 100,
    'name must contain 1–100 characters',
  );
  const width = dimension(source.width, 'width');
  const height = dimension(source.height, 'height');
  requireMap(
    Array.isArray(source.terrainRows) && source.terrainRows.length === height,
    'terrainRows must contain height rows',
  );
  const terrainRows = source.terrainRows.map((row, i) => {
    requireMap(
      typeof row === 'string' && row.length === width && /^[.#]+$/.test(row),
      `terrainRows[${i}] has invalid length or symbols`,
    );
    return row;
  });
  const tile = (value: unknown, label: string): Tile => {
    requireMap(
      Array.isArray(value) &&
        value.length === 2 &&
        value.every((n) => typeof n === 'number' && Number.isInteger(n)),
      `${label} requires two integer coordinates`,
    );
    const [x, y] = value as Tile;
    requireMap(x >= 0 && y >= 0 && x < width && y < height, `${label} is outside map`);
    requireMap(terrainRows[y][x] === '.', `${label} must be walkable`);
    return [x, y];
  };
  requireMap(
    Array.isArray(source.buildZones) &&
      source.buildZones.length >= 1 &&
      source.buildZones.length <= 9,
    'buildZones requires 1–9 zones',
  );
  const zoneCount = source.buildZones.length;
  const owned = new Set<string>();
  const seats = new Set<number>();
  const buildZones = source.buildZones
    .map((raw, i) => {
      const zone = object(raw, `buildZones[${i}]`);
      fields(zone, ['seatId', 'tiles'], 'build zone');
      requireMap(
        typeof zone.seatId === 'number' &&
          Number.isInteger(zone.seatId) &&
          zone.seatId >= 0 &&
          zone.seatId < zoneCount &&
          !seats.has(zone.seatId),
        'seat IDs must be unique and contiguous from zero',
      );
      const seatId = zone.seatId;
      seats.add(seatId);
      requireMap(
        Array.isArray(zone.tiles) && zone.tiles.length > 0 && zone.tiles.length <= width * height,
        'zone tiles must be nonempty and bounded',
      );
      const tiles = zone.tiles.map((rawTile, j) => {
        const parsed = tile(rawTile, `zone ${i} tile ${j}`);
        const cell = key(...parsed);
        requireMap(!owned.has(cell), `overlapping zone cell ${cell}`);
        owned.add(cell);
        return parsed;
      });
      return { seatId, tiles };
    })
    .sort((a, b) => a.seatId - b.seatId);
  requireMap(
    Array.isArray(source.supportedPlayerCounts) &&
      source.supportedPlayerCounts.length > 0 &&
      source.supportedPlayerCounts.length <= zoneCount,
    'supportedPlayerCounts must be nonempty and bounded',
  );
  const counts = new Set<number>();
  const supportedPlayerCounts = source.supportedPlayerCounts
    .map((count) => {
      requireMap(
        typeof count === 'number' &&
          Number.isInteger(count) &&
          count >= 1 &&
          count <= zoneCount &&
          !counts.has(count),
        'invalid or duplicate supported player count',
      );
      counts.add(count);
      return count;
    })
    .sort((a, b) => a - b);
  requireMap(counts.has(1), 'supportedPlayerCounts must include solo play');
  const markerCells = new Set<string>();
  const markerIds = new Set<string>();
  const marker = (raw: unknown, label: string, isSpawn: boolean) => {
    const entry = object(raw, label);
    fields(entry, isSpawn ? ['id', 'tile', 'goalId'] : ['id', 'tile'], label);
    const markerId = identifier(entry.id, `${label}.id`);
    requireMap(!markerIds.has(markerId), `duplicate marker id ${markerId}`);
    markerIds.add(markerId);
    const position = tile(entry.tile, `${label}.tile`);
    const cell = key(...position);
    requireMap(
      !markerCells.has(cell) && !owned.has(cell),
      `marker ${markerId} overlaps a marker or build zone`,
    );
    markerCells.add(cell);
    return { id: markerId, tile: position };
  };
  requireMap(
    Array.isArray(source.goals) && source.goals.length > 0 && source.goals.length <= 8,
    'goals requires 1–8 entries',
  );
  const goals = source.goals.map((raw) => marker(raw, 'goal', false));
  requireMap(
    Array.isArray(source.spawns) && source.spawns.length > 0 && source.spawns.length <= 8,
    'spawns requires 1–8 entries',
  );
  const spawns = source.spawns.map((raw) => {
    const parsed = marker(raw, 'spawn', true);
    const goalId = identifier(object(raw, 'spawn').goalId, 'spawn.goalId');
    requireMap(
      goals.some((goal) => goal.id === goalId),
      `spawn refers to missing goal ${goalId}`,
    );
    return { ...parsed, goalId };
  });
  const map: GameMap = {
    schemaVersion: 1,
    id,
    name: source.name.trim(),
    width,
    height,
    terrainRows,
    buildZones,
    supportedPlayerCounts,
    spawns,
    goals,
  };
  if (source.mode !== undefined) map.mode = mode;
  if (mode !== 'team') {
    requireMap(
      Array.isArray(source.lanes) && source.lanes.length === zoneCount,
      'competitive maps require one lane per build zone',
    );
    requireMap(
      spawns.length === zoneCount && goals.length === zoneCount,
      'competitive lanes require one unique spawn and goal per build zone',
    );
    const laneSeats = new Set<number>();
    const laneSpawns = new Set<string>();
    const laneGoals = new Set<string>();
    map.lanes = source.lanes
      .map((raw, i) => {
        const lane = object(raw, `lanes[${i}]`);
        fields(lane, ['seatId', 'spawnId', 'goalId'], 'lane');
        requireMap(
          typeof lane.seatId === 'number' &&
            Number.isInteger(lane.seatId) &&
            seats.has(lane.seatId) &&
            !laneSeats.has(lane.seatId),
          'lane seat IDs must map each build zone exactly once',
        );
        const seatId = lane.seatId;
        const spawnId = identifier(lane.spawnId, 'lane.spawnId');
        const goalId = identifier(lane.goalId, 'lane.goalId');
        const spawn = spawns.find((entry) => entry.id === spawnId);
        const goal = goals.find((entry) => entry.id === goalId);
        requireMap(
          spawn &&
            goal &&
            spawn.goalId === goalId &&
            !laneSpawns.has(spawnId) &&
            !laneGoals.has(goalId),
          'lanes require unique matching spawn and goal references',
        );
        laneSeats.add(seatId);
        laneSpawns.add(spawnId);
        laneGoals.add(goalId);
        const connected = reachableCells(map, spawn.tile);
        requireMap(connected.has(key(...goal.tile)), `lane ${seatId} cannot reach its goal`);
        for (const zone of buildZones) {
          requireMap(
            zone.tiles.every((cell) => connected.has(key(...cell)) === (zone.seatId === seatId)),
            `lane ${seatId} must contain its own build zone and be isolated from other zones`,
          );
        }
        for (const marker of [...spawns, ...goals]) {
          requireMap(
            connected.has(key(...marker.tile)) === (marker.id === spawnId || marker.id === goalId),
            `lane ${seatId} must be isolated from other lane markers`,
          );
        }
        const blocked = new Set(
          buildZones.find((zone) => zone.seatId === seatId)!.tiles.map((cell) => key(...cell)),
        );
        requireMap(
          routeBetween(map, spawn.tile, goal.tile, blocked).length === 0,
          `lane ${seatId} can bypass its build zone`,
        );
        return { seatId, spawnId, goalId };
      })
      .sort((a, b) => a.seatId - b.seatId);
    return map;
  }
  const solo = new Set(buildZones[0].tiles.map(([x, y]) => key(x, y)));
  for (const spawn of spawns) {
    const goal = goals.find((goal) => goal.id === spawn.goalId)!;
    requireMap(
      routeBetween(map, spawn.tile, goal.tile).length > 0,
      `spawn ${spawn.id} cannot reach its goal`,
    );
    requireMap(
      routeBetween(map, spawn.tile, goal.tile, solo).length === 0,
      `spawn ${spawn.id} can bypass the solo zone`,
    );
  }
  return map;
}

export function zoneAt(map: GameMap, x: number, y: number): number | null {
  return (
    map.buildZones.find((zone) => zone.tiles.some(([a, b]) => a === x && b === y))?.seatId ?? null
  );
}
export function canPlaceTower(
  map: GameMap,
  towers: ReadonlyArray<Pick<Tower, 'x' | 'y'>>,
  seatId: number,
  x: number,
  y: number,
) {
  const reject = (code: string, message: string) => ({ ok: false, code, message });
  if (!Number.isInteger(x) || !Number.isInteger(y))
    return reject('invalid-coordinate', 'Choose a whole grid cell.');
  if (x < 0 || y < 0 || x >= map.width || y >= map.height)
    return reject('out-of-bounds', 'That cell is outside the map.');
  if (!map.buildZones.some((zone) => zone.seatId === seatId))
    return reject('invalid-seat', 'That seat has no build zone.');
  if (map.terrainRows[y][x] !== '.') return reject('blocked-terrain', 'Towers need open terrain.');
  if ([...map.spawns, ...map.goals].some((marker) => marker.tile[0] === x && marker.tile[1] === y))
    return reject('map-marker', 'Keep spawn and goal cells clear.');
  if (zoneAt(map, x, y) !== seatId) return reject('wrong-zone', 'Build inside your seat’s zone.');
  if (towers.some((t) => t.x === x && t.y === y))
    return reject('occupied', 'A tower already occupies that cell.');
  // Full blockades are allowed; enemies will breach towers in milestone 2.
  return { ok: true, code: 'ok', message: 'Tower placement is valid.' };
}

function reachableCells(map: GameMap, start: Tile): Set<string> {
  const visited = new Set([key(...start)]);
  const queue: Tile[] = [start];
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head];
    for (const [a, b] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ]) {
      const cell = key(a, b);
      if (map.terrainRows[b]?.[a] !== '.' || visited.has(cell)) continue;
      visited.add(cell);
      queue.push([a, b]);
    }
  }
  return visited;
}

function routeBetween(map: GameMap, start: Tile, goal: Tile, blocked = new Set<string>()): Tile[] {
  if (blocked.has(key(...start)) || blocked.has(key(...goal))) return [];
  const previous = new Int32Array(map.width * map.height).fill(-2);
  const queue = [start[1] * map.width + start[0]];
  previous[queue[0]] = -1;
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const x = current % map.width,
      y = Math.floor(current / map.width);
    if (x === goal[0] && y === goal[1]) {
      const route: Tile[] = [];
      for (let cell = current; cell !== -1; cell = previous[cell])
        route.push([cell % map.width, Math.floor(cell / map.width)]);
      return route.reverse();
    }
    for (const [dx, dy] of [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
    ]) {
      const a = x + dx,
        b = y + dy,
        next = b * map.width + a;
      if (
        a < 0 ||
        b < 0 ||
        a >= map.width ||
        b >= map.height ||
        previous[next] !== -2 ||
        map.terrainRows[b][a] !== '.' ||
        blocked.has(key(a, b))
      )
        continue;
      previous[next] = current;
      queue.push(next);
    }
  }
  return [];
}
export function findRoute(map: GameMap, blocked = new Set<string>()): Tile[] {
  const spawn = map.spawns[0];
  const goal = map.goals.find((g) => g.id === spawn?.goalId);
  return spawn && goal ? routeBetween(map, spawn.tile, goal.tile, blocked) : [];
}
export const DEFAULT_MAP_ID = 'starter-glade';
const mapCatalog = [
  validateMap(data),
  validateMap(thinData),
  validateMap(forkData),
  validateMap(laneData),
  validateMap({
    ...laneData,
    id: 'village-wars',
    name: 'Five Quiet Villages',
    mode: 'village-wars',
  }),
];

/** Resolve only shipped maps; each room receives its own mutable copy. */
export function getMap(mapId: unknown = undefined): GameMap {
  const id = mapId === undefined ? DEFAULT_MAP_ID : mapId;
  const map = mapCatalog.find((entry) => entry.id === id);
  if (!map) throw new Error('Unknown map. Choose an available camp map.');
  return structuredClone(map);
}

/** Metadata is detached too, so callers cannot mutate the registry. */
export function getMapSummaries() {
  return mapCatalog.map(({ id, name, width, height, supportedPlayerCounts, mode }) => ({
    mode: mode ?? 'team',
    id,
    name,
    width,
    height,
    supportedPlayerCounts: [...supportedPlayerCounts],
  }));
}

export const starterMap = getMap();
export {
  GameSimulation,
  DEFAULT_WAVES,
  type SimulationOptions,
  type WaveDefinition,
} from './game.ts';

export type { BalanceReport, BalanceWave, TowerBalance, SeatBalance } from './balance.ts';
