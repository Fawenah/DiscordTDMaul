import { randomUUID } from 'node:crypto';
import {
  PROTOCOL_VERSION,
  RESERVATION_MS,
  STARTING_GOLD,
  TOWER_COST,
  type Action,
  type Command,
  type CommandResult,
  type Participant,
  type Seat,
  type Snapshot,
  type Tower,
  type Welcome,
} from '@woodland/contracts';
import { canPlaceTower, starterMap } from '@woodland/simulation';

interface Session {
  participant: Participant;
  token: string;
  expiresAt: number | null;
  commands: Map<string, { fingerprint: string; result: CommandResult }>;
}
interface Options {
  activeSeatCount?: 1 | 2;
  reservationMs?: number;
  now?: () => number;
}
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
const identifier = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

function parseCommand(raw: unknown): Command | null {
  if (
    !object(raw) ||
    !exact(raw, ['protocolVersion', 'id', 'action']) ||
    raw.protocolVersion !== PROTOCOL_VERSION ||
    !identifier(raw.id) ||
    !object(raw.action)
  )
    return null;
  const a = raw.action;
  let action: Action;
  switch (a.type) {
    case 'claimSeat':
      if (!exact(a, ['type', 'seatId']) || !integer(a.seatId)) return null;
      action = { type: a.type, seatId: a.seatId };
      break;
    case 'releaseSeat':
      if (!exact(a, ['type'])) return null;
      action = { type: a.type };
      break;
    case 'placeTower':
      if (!exact(a, ['type', 'x', 'y']) || !integer(a.x) || !integer(a.y)) return null;
      action = { type: a.type, x: a.x, y: a.y };
      break;
    case 'sellTower':
      if (!exact(a, ['type', 'towerId']) || !identifier(a.towerId)) return null;
      action = { type: a.type, towerId: a.towerId };
      break;
    case 'setCapacity':
      if (!exact(a, ['type', 'count']) || (a.count !== 1 && a.count !== 2)) return null;
      action = { type: a.type, count: a.count };
      break;
    default:
      return null;
  }
  return { protocolVersion: 1, id: raw.id, action };
}

export class LobbyModel {
  private readonly now: () => number;
  private readonly reservationMs: number;
  private readonly sessions = new Map<string, Session>();
  private readonly tokens = new Map<string, string>();
  private readonly map = structuredClone(starterMap);
  private readonly seats: Seat[] = [0, 1].map((id) => ({
    id,
    label: id === 0 ? 'Village glade' : 'High meadow',
    gold: STARTING_GOLD,
    status: 'available',
    occupant: null,
    controllerId: null,
    reservedUntil: null,
  }));
  private readonly towers: Tower[] = [];
  private activeSeatCount: 1 | 2;
  private hostId: string | null = null;
  private revision = 0;
  private created = false;

  constructor(
    private readonly roomId: string,
    options: Options = {},
  ) {
    if (!identifier(roomId)) throw new Error('Invalid room ID.');
    if (
      options.activeSeatCount !== undefined &&
      options.activeSeatCount !== 1 &&
      options.activeSeatCount !== 2
    )
      throw new Error('Invalid seat capacity.');
    this.now = options.now ?? Date.now;
    this.reservationMs = options.reservationMs ?? RESERVATION_MS;
    if (
      !Number.isSafeInteger(this.reservationMs) ||
      this.reservationMs <= 0 ||
      this.reservationMs > 86_400_000
    )
      throw new Error('Invalid reservation duration.');
    this.activeSeatCount = options.activeSeatCount ?? 1;
  }

  join(name: string, resumeToken?: string): Welcome {
    if (
      typeof name !== 'string' ||
      name.trim().length === 0 ||
      name.length > 24 ||
      /[\u0000-\u001f\u007f]/.test(name)
    )
      throw new Error('Name must contain 1–24 printable characters.');
    this.sweep();
    if (resumeToken !== undefined) {
      const id = this.tokens.get(resumeToken);
      const session = id ? this.sessions.get(id) : undefined;
      if (!session) throw new Error('Invalid or expired resume token. Join as a new spectator.');
      if (session.participant.connected) throw new Error('This session is already connected.');
      session.participant.connected = true;
      session.expiresAt = null;
      const seat = this.seatFor(session.participant.id);
      if (seat) {
        seat.status = 'occupied';
        seat.reservedUntil = null;
      }
      this.reconcileHost();
      this.revision++;
      return this.welcome(session);
    }
    if (this.sessions.size >= 128) throw new Error('This room has reached its participant limit.');
    const id = randomUUID();
    const session: Session = {
      participant: { id, name: name.trim(), connected: true },
      token: randomUUID(),
      expiresAt: null,
      commands: new Map(),
    };
    this.sessions.set(id, session);
    this.tokens.set(session.token, id);
    if (!this.created) {
      this.created = true;
      this.assignSeat(this.seats[0], session.participant);
    }
    this.reconcileHost();
    this.revision++;
    return this.welcome(session);
  }

  disconnect(id: string) {
    this.sweep();
    const session = this.sessions.get(id);
    if (!session?.participant.connected) return;
    session.participant.connected = false;
    session.expiresAt = this.now() + this.reservationMs;
    const seat = this.seatFor(id);
    if (seat) {
      seat.status = 'reserved';
      seat.reservedUntil = session.expiresAt;
    }
    this.reconcileHost();
    this.revision++;
  }

  leave(id: string) {
    this.sweep();
    const session = this.sessions.get(id);
    if (!session) return;
    this.removeSession(id, session);
    this.reconcileHost();
    this.revision++;
  }

  sweep() {
    let changed = false;
    for (const [id, session] of this.sessions) {
      if (session.expiresAt !== null && session.expiresAt <= this.now()) {
        this.removeSession(id, session);
        changed = true;
      }
    }
    if (changed) {
      this.reconcileHost();
      this.revision++;
    }
  }

  execute(id: string, raw: unknown): CommandResult {
    this.sweep();
    const fallbackId = object(raw) && identifier(raw.id) ? raw.id : '';
    const fail = (code: string, message: string): CommandResult => ({
      id: fallbackId,
      ok: false,
      code,
      message,
    });
    const session = this.sessions.get(id);
    if (!session?.participant.connected)
      return fail('NOT_CONNECTED', 'Connect before sending commands.');
    const command = parseCommand(raw);
    if (!command) return fail('INVALID_COMMAND', 'Invalid command or protocol.');
    const fingerprint = JSON.stringify(command);
    const previous = session.commands.get(command.id);
    if (previous)
      return previous.fingerprint === fingerprint
        ? { ...previous.result }
        : fail('ID_REUSED', 'Command ID already used for another action.');
    // Bound lifetime memory without evicting IDs that could then be replayed.
    if (session.commands.size >= 4096)
      return fail('COMMAND_LIMIT', 'Session command limit reached. Leave the room and rejoin.');
    const response = { id: command.id, ...this.apply(session, command.action) };
    session.commands.set(command.id, { fingerprint, result: { ...response } });
    if (response.ok) this.revision++;
    return response;
  }

  snapshot(): Snapshot {
    this.sweep();
    return structuredClone({
      protocolVersion: 1,
      revision: this.revision,
      roomId: this.roomId,
      map: this.map,
      seats: this.seats.slice(0, this.activeSeatCount),
      participants: [...this.sessions.values()].map((s) => s.participant),
      towers: this.towers,
      activeSeatCount: this.activeSeatCount,
      hostId: this.hostId,
      paused: !this.seats.slice(0, this.activeSeatCount).some((s) => s.status === 'occupied'),
      phase: 'lobby',
      serverTime: this.now(),
    });
  }

  private apply(session: Session, action: Action): Omit<CommandResult, 'id'> {
    const ok = (message: string) => ({ ok: true, code: 'OK', message });
    const fail = (code: string, message: string) => ({ ok: false, code, message });
    const id = session.participant.id,
      owned = this.seatFor(id);
    if (action.type === 'claimSeat') {
      if (owned) return fail('ALREADY_SEATED', 'Release your current seat first.');
      const seat = this.seats[action.seatId];
      if (!seat || action.seatId < 0 || action.seatId >= this.activeSeatCount)
        return fail('INVALID_SEAT', 'That seat is not active.');
      if (seat.status !== 'available')
        return fail('SEAT_UNAVAILABLE', 'That seat is occupied or reserved.');
      this.assignSeat(seat, session.participant);
      return ok('Seat claimed. Existing towers and gold are yours to control.');
    }
    if (action.type === 'setCapacity') {
      if (id !== this.hostId) return fail('HOST_ONLY', 'Only the host can change room capacity.');
      if (
        action.count < this.activeSeatCount &&
        this.seats
          .slice(action.count, this.activeSeatCount)
          .some((s) => s.status !== 'available' || this.towers.some((t) => t.seatId === s.id))
      )
        return fail('SEAT_IN_USE', 'Release and clear the upstream seat first.');
      this.activeSeatCount = action.count;
      return ok('Room capacity updated.');
    }
    if (!owned) return fail('SPECTATOR', 'Take a seat before changing the board.');
    if (action.type === 'releaseSeat') {
      this.clearSeat(owned);
      return ok('Now spectating. Your seat keeps its towers and gold.');
    }
    if (action.type === 'placeTower') {
      if (owned.gold < TOWER_COST) return fail('INSUFFICIENT_GOLD', 'Not enough gold.');
      const placement = canPlaceTower(this.map, this.towers, owned.id, action.x, action.y);
      if (!placement.ok) return fail(placement.code, placement.message);
      owned.gold -= TOWER_COST;
      this.towers.push({
        id: randomUUID(),
        seatId: owned.id,
        x: action.x,
        y: action.y,
        health: 100,
      });
      return ok('Tower placed.');
    }
    const index = this.towers.findIndex((t) => t.id === action.towerId);
    if (index < 0) return fail('TOWER_NOT_FOUND', 'That tower does not exist.');
    if (this.towers[index].seatId !== owned.id)
      return fail('NOT_YOUR_TOWER', 'You can only sell your seat’s towers.');
    this.towers.splice(index, 1);
    owned.gold += Math.floor(TOWER_COST * 0.75);
    return ok('Tower sold for 15 gold.');
  }

  private seatFor(id: string) {
    return this.seats.find((s) => s.controllerId === id);
  }
  private assignSeat(seat: Seat, participant: Participant) {
    seat.status = 'occupied';
    seat.occupant = participant.name;
    seat.controllerId = participant.id;
    seat.reservedUntil = null;
  }
  private clearSeat(seat: Seat) {
    seat.status = 'available';
    seat.occupant = null;
    seat.controllerId = null;
    seat.reservedUntil = null;
  }
  private removeSession(id: string, session: Session) {
    const seat = this.seatFor(id);
    if (seat) this.clearSeat(seat);
    this.tokens.delete(session.token);
    this.sessions.delete(id);
  }
  private reconcileHost() {
    if (this.hostId && this.sessions.get(this.hostId)?.participant.connected) return;
    const connected = [...this.sessions.values()].filter((s) => s.participant.connected);
    this.hostId =
      connected.find((s) => this.seatFor(s.participant.id))?.participant.id ??
      connected[0]?.participant.id ??
      null;
  }
  private welcome(session: Session): Welcome {
    return {
      participantId: session.participant.id,
      resumeToken: session.token,
      reservationMs: this.reservationMs,
    };
  }
}
