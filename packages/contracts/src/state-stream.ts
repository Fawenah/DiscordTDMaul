import { PROTOCOL_VERSION } from './index.ts';
import type { Enemy, GroundEffect, Snapshot, Tower } from './index.ts';

type RootState = Omit<Snapshot, 'enemies' | 'towers' | 'groundEffects'>;
export interface EntityDelta<T extends { id: string }> {
  added: T[];
  updated: { id: string; changes: Partial<Omit<T, 'id'>> }[];
  removed: string[];
  order?: string[];
}
export type StateMessage =
  | { kind: 'full'; sequence: number; protocolVersion: number; state: Snapshot }
  | {
      kind: 'patch';
      sequence: number;
      baseSequence: number;
      protocolVersion: number;
      changes: Partial<RootState>;
      enemies?: EntityDelta<Enemy>;
      towers?: EntityDelta<Tower>;
      groundEffects?: EntityDelta<GroundEffect>;
    };

// Only known schema fields are copied. There are no arbitrary paths or dynamic setters.
const rootKeys = [
  'villageWars',
  'mode',
  'seatLives',
  'winnerSeatIds',
  'protocolVersion',
  'revision',
  'roomId',
  'map',
  'seats',
  'participants',
  'activeSeatCount',
  'hostId',
  'paused',
  'serverTime',
  'waveInfo',
  'matchId',
  'tick',
  'phase',
  'lives',
  'maxLives',
  'wave',
  'totalWaves',
  'remainingToSpawn',
  'kills',
  'leaks',
  'combatEvents',
  'simulationError',
  'progression',
  'intermissionTicks',
  'runSeed',
] as const satisfies readonly (keyof RootState)[];
const enemyKeys = [
  'senderSeatId',
  'monsterLevel',
  'species',
  'goalId',
  'kind',
  'burnTicks',
  'freezeTicks',
  'chillTicks',
  'x',
  'y',
  'fromX',
  'fromY',
  'toX',
  'toY',
  'health',
  'maxHealth',
  'state',
  'targetTowerId',
  'speedMultiplier',
  'slowSourceId',
] as const satisfies readonly (keyof Omit<Enemy, 'id'>)[];
const towerKeys = [
  'level',
  'upgradeGold',
  'seatId',
  'type',
  'x',
  'y',
  'health',
  'stats',
  'item',
  'itemInstanceId',
  'variant',
] as const satisfies readonly (keyof Omit<Tower, 'id'>)[];
const effectKeys = [
  'kind',
  'seatId',
  'x',
  'y',
  'radius',
  'remainingTicks',
] as const satisfies readonly (keyof Omit<GroundEffect, 'id'>)[];
// A schema addition must also be added to its transport field list.
const fieldCoverage: Record<
  | Exclude<keyof RootState, (typeof rootKeys)[number]>
  | Exclude<keyof Omit<Enemy, 'id'>, (typeof enemyKeys)[number]>
  | Exclude<keyof Omit<Tower, 'id'>, (typeof towerKeys)[number]>
  | Exclude<keyof Omit<GroundEffect, 'id'>, (typeof effectKeys)[number]>,
  never
> = {};
void fieldCoverage;

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && equal(left[key], right[key]))
  );
}

function changedFields<T extends object>(
  before: T,
  after: T,
  keys: readonly (keyof T)[],
): Partial<T> {
  const changes: Partial<T> = {};
  for (const key of keys) {
    if (!equal(before[key], after[key])) changes[key] = after[key];
  }
  return changes;
}

function delta<T extends { id: string }>(
  before: T[],
  after: T[],
  keys: readonly (keyof Omit<T, 'id'>)[],
): EntityDelta<T> | undefined {
  const old = new Map(before.map((entity) => [entity.id, entity]));
  const next = new Set(after.map((entity) => entity.id));
  const result: EntityDelta<T> = { added: [], updated: [], removed: [] };
  for (const entity of after) {
    const previous = old.get(entity.id);
    if (!previous) result.added.push(entity);
    else {
      const changes = changedFields(previous, entity, keys);
      if (Object.keys(changes).length) result.updated.push({ id: entity.id, changes });
    }
  }
  result.removed = before.filter((entity) => !next.has(entity.id)).map((entity) => entity.id);
  // The natural reconstruction retains surviving order and appends new entities.
  const natural = before
    .filter((entity) => next.has(entity.id))
    .map((entity) => entity.id)
    .concat(result.added.map((entity) => entity.id));
  const order = after.map((entity) => entity.id);
  if (!equal(natural, order)) result.order = order;
  return result.added.length || result.updated.length || result.removed.length || result.order
    ? result
    : undefined;
}

function applyFields<T extends object>(
  before: T,
  changes: Partial<T>,
  keys: readonly (keyof T)[],
): T {
  const result = { ...before };
  for (const key of keys) {
    if (Object.hasOwn(changes, key)) result[key] = structuredClone(changes[key]) as T[typeof key];
  }
  return result;
}

function applyDelta<T extends { id: string }>(
  before: T[],
  patch: EntityDelta<T> | undefined,
  keys: readonly (keyof Omit<T, 'id'>)[],
): T[] {
  if (!patch) return before;
  const removed = new Set(patch.removed);
  const entities = new Map(
    before.filter((entity) => !removed.has(entity.id)).map((entity) => [entity.id, entity]),
  );
  for (const entity of patch.added) {
    if (entities.has(entity.id)) throw new Error('Duplicate entity');
    entities.set(entity.id, structuredClone(entity));
  }
  for (const update of patch.updated) {
    const entity = entities.get(update.id);
    if (!entity) throw new Error('Missing entity');
    entities.set(update.id, applyFields<T>(entity, update.changes as Partial<T>, keys));
  }
  if (!patch.order) return [...entities.values()];
  if (patch.order.length !== entities.size || new Set(patch.order).size !== entities.size) {
    throw new Error('Invalid entity order');
  }
  return patch.order.map((id) => {
    const entity = entities.get(id);
    if (!entity) throw new Error('Missing ordered entity');
    return entity;
  });
}

export class SnapshotPublisher {
  private current: Snapshot | null = null;
  private sequence = 0;

  publish(snapshot: Snapshot): StateMessage {
    const previous = this.current;
    const baseSequence = this.sequence++;
    // Keep an owned baseline even if a simulation or caller later reuses mutable objects.
    this.current = structuredClone(snapshot);
    if (!previous) return this.full();
    const enemies = delta(previous.enemies, this.current.enemies, enemyKeys);
    const towers = delta(previous.towers, this.current.towers, towerKeys);
    const groundEffects = delta(previous.groundEffects, this.current.groundEffects, effectKeys);
    return {
      kind: 'patch',
      sequence: this.sequence,
      baseSequence,
      protocolVersion: PROTOCOL_VERSION,
      changes: changedFields(previous, this.current, rootKeys),
      ...(enemies ? { enemies } : {}),
      ...(towers ? { towers } : {}),
      ...(groundEffects ? { groundEffects } : {}),
    };
  }

  full(): StateMessage {
    if (!this.current) throw new Error('Publish a snapshot before requesting its full state.');
    return {
      kind: 'full',
      sequence: this.sequence,
      protocolVersion: PROTOCOL_VERSION,
      state: structuredClone(this.current),
    };
  }
}

export class SnapshotReceiver {
  private current: Snapshot | null = null;
  private sequence = 0;

  reset(): void {
    this.current = null;
    this.sequence = 0;
  }

  receive(message: StateMessage): Snapshot | null {
    if (
      message.protocolVersion !== PROTOCOL_VERSION ||
      !Number.isSafeInteger(message.sequence) ||
      message.sequence < 1
    )
      return null;
    if (message.kind === 'full') {
      if (message.state.protocolVersion !== PROTOCOL_VERSION || message.sequence < this.sequence)
        return null;
      this.current = structuredClone(message.state);
    } else {
      if (
        !this.current ||
        message.baseSequence !== this.sequence ||
        message.sequence !== this.sequence + 1
      )
        return null;
      try {
        const next = applyFields<Snapshot>(this.current, message.changes, rootKeys);
        if (next.protocolVersion !== PROTOCOL_VERSION) return null;
        next.enemies = applyDelta(this.current.enemies, message.enemies, enemyKeys);
        next.towers = applyDelta(this.current.towers, message.towers, towerKeys);
        next.groundEffects = applyDelta(
          this.current.groundEffects,
          message.groundEffects,
          effectKeys,
        );
        this.current = next;
      } catch {
        return null;
      }
    }
    this.sequence = message.sequence;
    return this.current;
  }
}
