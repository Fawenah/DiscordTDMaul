import { ENEMY_DEFINITIONS, type EnemySpecies } from './enemies.ts';

export const VILLAGE_INCOME_TICKS = 300;
export const VILLAGE_STARTING_INCOME = 10;
export const VILLAGE_CARD_KILLS = 20;
export const VILLAGE_REWARD_TICKS = 600;
export const VILLAGE_BOSS_COOLDOWN_TICKS = 1200;
export const VILLAGE_MAX_ENEMIES = 600;
export const VILLAGE_SEND_INTERVAL_TICKS = 2;

export interface VillageSendDefinition {
  name: string;
  species: EnemySpecies;
  cost: number;
  income: number;
  health: number;
  speed: number;
  bounty: number;
  boss: boolean;
}
/** Base health/speed receive the existing species traits on creation. */
export const VILLAGE_SENDS = {
  leafling: {
    name: 'Leafling',
    species: 'leafling',
    cost: 5,
    income: 1,
    health: 22,
    speed: 4,
    bounty: 2,
    boss: false,
  },
  runner: {
    name: 'Gale runner',
    species: 'runner',
    cost: 10,
    income: 2,
    health: 45,
    speed: 4,
    bounty: 2,
    boss: false,
  },
  armored: {
    name: 'Pebbleback',
    species: 'armored',
    cost: 15,
    income: 3,
    health: 75,
    speed: 4,
    bounty: 3,
    boss: false,
  },
  regenerator: {
    name: 'Mossling',
    species: 'regenerator',
    cost: 20,
    income: 4,
    health: 105,
    speed: 4,
    bounty: 4,
    boss: false,
  },
  steadfast: {
    name: 'Emberling',
    species: 'steadfast',
    cost: 25,
    income: 5,
    health: 145,
    speed: 4,
    bounty: 5,
    boss: false,
  },
  'meadow-warden': {
    name: 'Meadow Warden',
    species: 'meadow-warden',
    cost: 100,
    income: 10,
    health: 450,
    speed: 2.2,
    bounty: 10,
    boss: true,
  },
  'moss-elder': {
    name: 'Moss Elder',
    species: 'moss-elder',
    cost: 175,
    income: 18,
    health: 900,
    speed: 2.1,
    bounty: 15,
    boss: true,
  },
  'ember-ancient': {
    name: 'Ember Ancient',
    species: 'ember-ancient',
    cost: 250,
    income: 25,
    health: 1600,
    speed: 2,
    bounty: 20,
    boss: true,
  },
} as const satisfies Record<string, VillageSendDefinition>;
export type VillageSendType = keyof typeof VILLAGE_SENDS;
export const VILLAGE_SEND_TYPES = Object.keys(VILLAGE_SENDS) as VillageSendType[];
export function isVillageSendType(value: unknown): value is VillageSendType {
  return typeof value === 'string' && Object.hasOwn(VILLAGE_SENDS, value);
}
export interface VillageWarsSeatState {
  monsterLevel: number;
  monsterUpgradeCost: number | null;
  bossSendsAtLevel: number;
  bossRewardsClaimed: VillageSendType[];
  seatId: number;
  income: number;
  sent: number;
  sentKilled: number;
  /** Current send level only; one ordinary draft per type after 20 attributed deaths. */
  cardRewards: { monsterType: VillageSendType; kills: number; claimed: boolean }[];
  bossCooldownTicks: number;
  nextSeatId: number | null;
  pendingRewards: number;
}
export interface VillageWarsState {
  incomeTicks: number;
  incomePeriodTicks: number;
  rewardChoiceTicks: number;
  seats: VillageWarsSeatState[];
}

/** Safety limits; normal upgrades stop when their price exceeds the gold purse bound. */
export const MAX_VILLAGE_MONSTER_LEVEL = 40;
export const VILLAGE_VALUE_LIMIT = 1_000_000_000;
export function getVillageSendDefinition(type: VillageSendType, level = 1): VillageSendDefinition {
  if (!Number.isInteger(level) || level < 1 || level > MAX_VILLAGE_MONSTER_LEVEL)
    throw new RangeError('Invalid monster level');
  const base = VILLAGE_SENDS[type];
  const steps = level - 1;
  const economy = 1.5 ** steps;
  return {
    ...base,
    cost: Math.min(VILLAGE_VALUE_LIMIT, Math.ceil(base.cost * economy)),
    income: Math.min(VILLAGE_VALUE_LIMIT, Math.ceil(base.income * economy)),
    health: Math.min(VILLAGE_VALUE_LIMIT, base.health * 2 ** steps),
    speed: base.speed * Math.min(2, 1.05 ** steps),
  };
}
export function getVillageMonsterUpgradeCost(level: number): number | null {
  if (!Number.isInteger(level) || level < 1 || level >= MAX_VILLAGE_MONSTER_LEVEL) return null;
  const price =
    4 * Math.max(...VILLAGE_SEND_TYPES.map((type) => getVillageSendDefinition(type, level).cost));
  return price <= VILLAGE_VALUE_LIMIT ? price : null;
}
export function getVillageBossCooldownTicks(previousBossSends: number): number {
  return Math.max(
    20,
    Math.ceil(VILLAGE_BOSS_COOLDOWN_TICKS / 2 ** Math.min(30, Math.max(0, previousBossSends))),
  );
}
export function getVillageEnemyTraits(species: EnemySpecies, level = 1) {
  const base = ENEMY_DEFINITIONS[species];
  if (level <= 1) return base;
  const growth = 1.1 ** Math.max(0, level - 1);
  return {
    ...base,
    armorPercent: Math.min(0.75, base.armorPercent * growth),
    regenerationPercent: Math.min(0.1, base.regenerationPercent * growth),
    slowResistance: Math.min(0.9, base.slowResistance * growth),
  };
}
