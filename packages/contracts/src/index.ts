import type { TowerType, TowerStats } from './towers.ts';
import type { ItemId, VariantId, SeatProgression } from './progression.ts';
import type { EnemySpecies, WaveInfo } from './enemies.ts';
import type { VillageSendType, VillageWarsState } from './village-wars.ts';
export * from './village-wars.ts';
export * from './enemies.ts';
export * from './towers.ts';
export * from './progression.ts';
export * from './state-stream.ts';
export * from './tower-upgrades.ts';
export const PROTOCOL_VERSION = 19;
export const MAX_SEATS = 9;
export const ROOM_TYPE = 'garden';
export interface ServerHealth {
  ok: boolean;
  protocolVersion: number;
  instanceId: string;
}
export interface RoomNotice {
  reason: 'idle' | 'shutdown';
  message: string;
}
export const TOWER_COST = 20;
export const STARTING_GOLD = 40;
export const DEFAULT_KILL_BOUNTY = 2;
export const RESERVATION_MS = 60_000;
export const TOWER_HEALTH = 100;
export const TOWER_RANGE = 3.2;
export const STARTING_LIVES = 12;
export const SIMULATION_STEP = 0.05;
export type MatchPhase = 'lobby' | 'betweenWaves' | 'wave' | 'victory' | 'defeat';

export type Tile = [number, number];
export type GameMode = 'team' | 'competitive' | 'village-wars';
export interface SeatLife {
  seatId: number;
  lives: number;
  maxLives: number;
  status: 'waiting' | 'alive' | 'eliminated' | 'inactive';
  eliminatedWave: number | null;
  eliminatedTick: number | null;
}
export interface GameMap {
  mode?: GameMode;
  lanes?: { seatId: number; spawnId: string; goalId: string }[];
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
export interface MapSummary {
  mode: GameMode;
  id: string;
  name: string;
  width: number;
  height: number;
  supportedPlayerCounts: number[];
}
export interface MapCatalog {
  protocolVersion: number;
  defaultMapId: string;
  maps: MapSummary[];
}
export interface Tower {
  id: string;
  level: number;
  upgradeGold: number;
  seatId: number;
  type: TowerType;
  x: number;
  y: number;
  health: number;
  stats: TowerStats;
  item: ItemId | null;
  itemInstanceId: string | null;
  variant: VariantId | null;
}
export interface Enemy {
  senderSeatId?: number;
  monsterLevel?: number;
  species: EnemySpecies;
  goalId: string;
  kind: 'walker' | 'boss';
  burnTicks: number;
  freezeTicks: number;
  chillTicks: number;
  id: string;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  toX: number | null;
  toY: number | null;
  health: number;
  maxHealth: number;
  state: 'walking' | 'attacking';
  targetTowerId: string | null;
  speedMultiplier: number;
  slowSourceId: string | null;
}
export interface CombatEvent {
  radius?: number;
  id: number;
  tick: number;
  kind: 'shot' | 'splash' | 'breach' | 'kill' | 'leak' | 'destroy';
  x: number;
  y: number;
  toX: number;
  toY: number;
}
export interface GroundEffect {
  id: string;
  kind: 'fire';
  seatId: number;
  x: number;
  y: number;
  radius: number;
  remainingTicks: number;
}
export interface GameplayState {
  villageWars?: VillageWarsState | null;
  mode: GameMode;
  seatLives: SeatLife[];
  winnerSeatIds: number[];
  waveInfo: WaveInfo | null;
  groundEffects: GroundEffect[];
  matchId: number;
  tick: number;
  phase: MatchPhase;
  towers: Tower[];
  enemies: Enemy[];
  gold: number[];
  lives: number;
  maxLives: number;
  wave: number;
  totalWaves: number;
  remainingToSpawn: number;
  kills: number;
  leaks: number;
  combatEvents: CombatEvent[];
  simulationError: string | null;
  progression: SeatProgression[];
  intermissionTicks: number;
  runSeed: number;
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
export interface Snapshot extends Omit<GameplayState, 'gold'> {
  protocolVersion: typeof PROTOCOL_VERSION;
  revision: number;
  roomId: string;
  map: GameMap;
  seats: Seat[];
  participants: Participant[];
  activeSeatCount: number;
  hostId: string | null;
  paused: boolean;
  serverTime: number;
}
export interface Welcome {
  participantId: string;
  resumeToken: string;
  reservationMs: number;
}
export type Action =
  | { type: 'sendMonster'; monsterType: VillageSendType }
  | { type: 'upgradeMonsters' }
  | { type: 'upgradeTowerType'; towerType: TowerType; level: number }
  | { type: 'convertWalls'; towerType: TowerType }
  | { type: 'claimSeat'; seatId: number }
  | { type: 'releaseSeat' }
  | { type: 'placeTower'; x: number; y: number; towerType: TowerType }
  | { type: 'sellTower'; towerId: string }
  | { type: 'upgradeTower'; towerId: string }
  | { type: 'setCapacity'; count: number }
  | { type: 'startMatch' }
  | { type: 'startWave' }
  | { type: 'chooseReward'; offerId: string; choiceId: string; towerId?: string }
  | { type: 'rerollReward'; offerId: string }
  | { type: 'equipItem'; itemId: string; towerId: string }
  | { type: 'resetMatch' };
export interface Command {
  protocolVersion: typeof PROTOCOL_VERSION;
  id: string;
  action: Action;
}
export interface CommandResult {
  id: string;
  ok: boolean;
  code: string;
  message: string;
}
