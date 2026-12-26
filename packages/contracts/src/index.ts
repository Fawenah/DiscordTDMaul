export const PROTOCOL_VERSION = 1;
export const ROOM_TYPE = 'garden';
export const TOWER_COST = 20;
export const STARTING_GOLD = 80;
export const RESERVATION_MS = 60_000;

export type Tile = [number, number];
export interface GameMap {
  schemaVersion: 1;
  id: string;
  name: string;
  width: number;
  height: number;
  terrainRows: string[];
  supportedPlayerCounts: number[];
  buildZones: { seatId: number; tiles: Tile[] }[];
  spawns: { id: string; tile: Tile; goalId: string }[];
  goals: { id: string; tile: Tile }[];
}
export interface Tower {
  id: string;
  seatId: number;
  x: number;
  y: number;
  health: number;
}
export interface Seat {
  id: number;
  label: string;
  gold: number;
  status: 'available' | 'occupied' | 'reserved';
  occupant: string | null;
  controllerId: string | null;
  reservedUntil: number | null;
}
export interface Participant {
  id: string;
  name: string;
  connected: boolean;
}
export interface Snapshot {
  protocolVersion: 1;
  revision: number;
  roomId: string;
  map: GameMap;
  seats: Seat[];
  participants: Participant[];
  towers: Tower[];
  activeSeatCount: 1 | 2;
  hostId: string | null;
  paused: boolean;
  phase: 'lobby';
  serverTime: number;
}
export interface Welcome {
  participantId: string;
  resumeToken: string;
  reservationMs: number;
}
export type Action =
  | { type: 'claimSeat'; seatId: number }
  | { type: 'releaseSeat' }
  | { type: 'placeTower'; x: number; y: number }
  | { type: 'sellTower'; towerId: string }
  | { type: 'setCapacity'; count: 1 | 2 };
export interface Command {
  protocolVersion: 1;
  id: string;
  action: Action;
}
export interface CommandResult {
  id: string;
  ok: boolean;
  code: string;
  message: string;
}
