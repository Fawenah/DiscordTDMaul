import { randomUUID } from 'node:crypto';
import {
  PROTOCOL_VERSION,
  RESERVATION_MS,
  MAX_SEATS,
  MAX_TOWER_LEVEL,
  isTowerType,
  isVillageSendType,
  type Action,
  type Command,
  type CommandResult,
  type Participant,
  type Seat,
  type Snapshot,
  type Welcome,
} from '@woodland/contracts';
import { GameSimulation, getMap, type SimulationOptions } from '@woodland/simulation';
type SeatControl = Omit<Seat, 'gold'>;

interface Session {
  participant: Participant;
  token: string;
  expiresAt: number | null;
  commands: Map<string, { fingerprint: string; result: CommandResult }>;
}
interface Options {
  activeSeatCount?: number;
  mapId?: string;
  reservationMs?: number;
  now?: () => number;
  simulation?: SimulationOptions;
}
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
const identifier = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

export function parseCommand(raw: unknown): Command | null {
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
      if (
        !exact(a, ['type', 'x', 'y', 'towerType']) ||
        !integer(a.x) ||
        !integer(a.y) ||
        !isTowerType(a.towerType)
      )
        return null;
      action = { type: a.type, x: a.x, y: a.y, towerType: a.towerType };
      break;
    case 'sellTower':
    case 'upgradeTower':
      if (!exact(a, ['type', 'towerId']) || !identifier(a.towerId)) return null;
      action = { type: a.type, towerId: a.towerId };
      break;
    case 'upgradeMonsters':
      if (!exact(a, ['type'])) return null;
      action = { type: a.type };
      break;
    case 'convertWalls':
      if (!exact(a, ['type', 'towerType']) || !isTowerType(a.towerType) || a.towerType === 'wall')
        return null;
      action = { type: a.type, towerType: a.towerType };
      break;
    case 'upgradeTowerType':
      if (
        !exact(a, ['type', 'towerType', 'level']) ||
        !isTowerType(a.towerType) ||
        a.towerType === 'wall' ||
        !integer(a.level) ||
        a.level < 2 ||
        a.level > MAX_TOWER_LEVEL
      )
        return null;
      action = { type: a.type, towerType: a.towerType, level: a.level };
      break;
    case 'sendMonster':
      if (!exact(a, ['type', 'monsterType']) || !isVillageSendType(a.monsterType)) return null;
      action = { type: a.type, monsterType: a.monsterType };
      break;
    case 'equipItem':
      if (
        !exact(a, ['type', 'itemId', 'towerId']) ||
        !identifier(a.itemId) ||
        !identifier(a.towerId)
      )
        return null;
      action = { type: a.type, itemId: a.itemId, towerId: a.towerId };
      break;
    case 'rerollReward':
      if (!exact(a, ['type', 'offerId']) || !identifier(a.offerId)) return null;
      action = { type: a.type, offerId: a.offerId };
      break;
    case 'chooseReward': {
      const hasTarget = Object.hasOwn(a, 'towerId');
      if (
        !exact(
          a,
          hasTarget ? ['type', 'offerId', 'choiceId', 'towerId'] : ['type', 'offerId', 'choiceId'],
        ) ||
        !identifier(a.offerId) ||
        !identifier(a.choiceId) ||
        (hasTarget && !identifier(a.towerId))
      )
        return null;
      action = {
        type: a.type,
        offerId: a.offerId,
        choiceId: a.choiceId,
        ...(hasTarget ? { towerId: a.towerId as string } : {}),
      };
      break;
    }
    case 'setCapacity':
      if (!exact(a, ['type', 'count']) || !integer(a.count) || a.count < 1 || a.count > MAX_SEATS)
        return null;
      action = { type: a.type, count: a.count };
      break;
    case 'startMatch':
    case 'startWave':
    case 'resetMatch':
      if (!exact(a, ['type'])) return null;
      action = { type: a.type };
      break;
    default:
      return null;
  }
  return { protocolVersion: PROTOCOL_VERSION, id: raw.id, action };
}

export class LobbyModel {
  private readonly now: () => number;
  private readonly reservationMs: number;
  private readonly sessions = new Map<string, Session>();
  private readonly tokens = new Map<string, string>();
  private readonly seats: SeatControl[];
  private readonly game: GameSimulation;
  private get activeSeatCount() {
    return this.game.activeSeatCount;
  }
  get phase() {
    return this.game.phase;
  }
  private hostId: string | null = null;
  private revision = 0;
  private created = false;

  constructor(
    private readonly roomId: string,
    options: Options = {},
  ) {
    if (!identifier(roomId)) throw new Error('Invalid room ID.');
    const map = getMap(options.mapId);
    const capacity = options.activeSeatCount ?? 1;
    if (
      !integer(capacity) ||
      capacity < 1 ||
      capacity > MAX_SEATS ||
      !map.supportedPlayerCounts.includes(capacity)
    )
      throw new Error('Invalid seat capacity.');
    this.seats = [...map.buildZones]
      .sort((a, b) => a.seatId - b.seatId)
      .map(({ seatId: id }) => ({
        id,
        label:
          map.mode === 'competitive' || map.mode === 'village-wars'
            ? `Lane ${id + 1}`
            : id === 0
              ? 'Village glade'
              : id === 1
                ? 'High meadow'
                : `Player ${id + 1}`,
        status: 'available',
        occupant: null,
        controllerId: null,
        reservedUntil: null,
      }));
    this.now = options.now ?? Date.now;
    this.reservationMs = options.reservationMs ?? RESERVATION_MS;
    if (
      !Number.isSafeInteger(this.reservationMs) ||
      this.reservationMs <= 0 ||
      this.reservationMs > 86_400_000
    )
      throw new Error('Invalid reservation duration.');
    this.game = new GameSimulation(map, capacity, {
      ...options.simulation,
      seed: options.simulation?.seed ?? Math.floor(Math.random() * 0x1_0000_0000),
    });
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
    const { gold, ...gameplay } = this.game.getState();
    return structuredClone({
      ...gameplay,
      protocolVersion: PROTOCOL_VERSION,
      revision: this.revision,
      roomId: this.roomId,
      map: this.game.map,
      seats: this.seats.slice(0, this.activeSeatCount).map((s) => ({ ...s, gold: gold[s.id] })),
      participants: [...this.sessions.values()].map((s) => s.participant),
      activeSeatCount: this.activeSeatCount,
      hostId: this.hostId,
      paused: !this.hasPlayingController(),
      serverTime: this.now(),
    });
  }

  step() {
    this.sweep();
    if (!this.hasPlayingController()) return;
    if (this.game.step()) this.revision++;
  }

  private hasPlayingController() {
    return this.seats
      .slice(0, this.activeSeatCount)
      .some((seat) => seat.status === 'occupied' && this.game.isSeatActive(seat.id));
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
      if (
        this.game.phase !== 'lobby' &&
        this.game.getState().seatLives.find((lane) => lane.seatId === seat.id)?.status ===
          'inactive'
      )
        return fail(
          'INACTIVE_LANE',
          'That lane was empty when this match started. Join before starting the next match, or create a new camp.',
        );
      this.assignSeat(seat, session.participant);
      this.reconcileHost();
      return ok('Seat claimed. Existing towers and gold are yours to control.');
    }
    if (action.type === 'setCapacity') {
      if (id !== this.hostId) return fail('HOST_ONLY', 'Only the host can change room capacity.');
      if (this.game.phase !== 'lobby')
        return fail('MATCH_STARTED', 'Active seats are fixed until the next match.');
      if (
        action.count < this.activeSeatCount &&
        this.seats.slice(action.count, this.activeSeatCount).some((s) => s.status !== 'available')
      )
        return fail('SEAT_IN_USE', 'Release and clear the seats being disabled first.');
      return this.game.setCapacity(action.count);
    }
    if (!owned) return fail('SPECTATOR', 'Take a seat before changing the board.');
    if (action.type === 'releaseSeat') {
      this.clearSeat(owned);
      this.reconcileHost();
      return ok('Now spectating. Your seat keeps its towers and gold.');
    }
    if (action.type === 'startMatch' || action.type === 'resetMatch') {
      if (id !== this.hostId)
        return fail('HOST_ONLY', 'Only the seated host can start or reset the match.');
      return action.type === 'startMatch'
        ? this.game.startMatch(
            this.seats
              .slice(0, this.activeSeatCount)
              .filter((seat) => seat.status !== 'available')
              .map((seat) => seat.id),
          )
        : this.game.reset();
    }
    if (action.type === 'startWave') return this.game.startWave();
    if (action.type === 'chooseReward')
      return this.game.chooseReward(owned.id, action.offerId, action.choiceId, action.towerId);
    if (action.type === 'rerollReward') return this.game.rerollReward(owned.id, action.offerId);
    if (action.type === 'equipItem')
      return this.game.equipItem(owned.id, action.itemId, action.towerId);
    if (action.type === 'upgradeMonsters') return this.game.upgradeMonsters(owned.id);
    if (action.type === 'convertWalls') return this.game.convertWalls(owned.id, action.towerType);
    if (action.type === 'upgradeTowerType')
      return this.game.upgradeTowerType(owned.id, action.towerType, action.level);
    if (action.type === 'upgradeTower') return this.game.upgradeTower(owned.id, action.towerId);
    if (action.type === 'sendMonster') return this.game.sendMonster(owned.id, action.monsterType);
    if (action.type === 'placeTower') {
      return this.game.placeTower(owned.id, action.x, action.y, action.towerType);
    }
    return this.game.sellTower(owned.id, action.towerId);
  }

  private seatFor(id: string) {
    return this.seats.find((s) => s.controllerId === id);
  }
  private assignSeat(seat: SeatControl, participant: Participant) {
    seat.status = 'occupied';
    seat.occupant = participant.name;
    seat.controllerId = participant.id;
    seat.reservedUntil = null;
  }
  private clearSeat(seat: SeatControl) {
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
    const current = this.hostId ? this.sessions.get(this.hostId) : undefined;
    if (current?.participant.connected && this.seatFor(current.participant.id)) return;
    const connected = [...this.sessions.values()].filter((s) => s.participant.connected);
    this.hostId =
      connected.find((s) => this.seatFor(s.participant.id))?.participant.id ??
      (current?.participant.connected ? current.participant.id : undefined) ??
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
