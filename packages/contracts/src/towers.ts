export type TowerType = 'watchtower' | 'stone-lobber' | 'dew-bell' | 'wind-chime' | 'wall';
export interface TowerDefinition {
  name: string;
  role: 'attack' | 'effect' | 'aura' | 'blocker';
  cost: number;
  health: number;
  range: number;
  damage: number;
  attackInterval: number;
  splashRadius: number;
  maxTargets: number;
  slowPercent: number;
  auraPercent: number;
  description: string;
}
export const TOWER_TYPES: readonly TowerType[] = [
  'watchtower',
  'stone-lobber',
  'dew-bell',
  'wind-chime',
  'wall',
];
export const TOWER_DEFINITIONS: Readonly<Record<TowerType, Readonly<TowerDefinition>>> = {
  wall: {
    name: 'Wall',
    role: 'blocker',
    cost: 5,
    health: 100,
    range: 0,
    damage: 0,
    attackInterval: 0,
    splashRadius: 0,
    maxTargets: 0,
    slowPercent: 0,
    auraPercent: 0,
    description:
      'Blocks paths. No attacks, upgrades or item slots. Enemies quickly break a complete blockade.',
  },
  watchtower: {
    name: 'Watchtower',
    role: 'attack',
    cost: 20,
    health: 100,
    range: 3.2,
    damage: 8,
    attackInterval: 0.65,
    splashRadius: 0,
    maxTargets: 1,
    slowPercent: 0,
    auraPercent: 0,
    description: 'Reliable single-target damage. A steady foundation for your maze.',
  },
  'stone-lobber': {
    name: 'Stone lobber',
    role: 'attack',
    cost: 35,
    health: 100,
    range: 3.5,
    damage: 12,
    attackInterval: 1.4,
    splashRadius: 1.25,
    maxTargets: 8,
    slowPercent: 0,
    auraPercent: 0,
    description: 'Slow, heavy shots hit up to 8 creatures in a small area.',
  },
  'dew-bell': {
    name: 'Dew bell',
    role: 'effect',
    cost: 25,
    health: 100,
    range: 2.5,
    damage: 0,
    attackInterval: 0,
    splashRadius: 0,
    maxTargets: 0,
    slowPercent: 0.25,
    auraPercent: 0,
    description:
      'Slows nearby creatures by 25% while in range. No damage; multiple bells do not stack.',
  },
  'wind-chime': {
    name: 'Wind chime',
    role: 'aura',
    cost: 30,
    health: 100,
    range: 2.5,
    damage: 0,
    attackInterval: 0,
    splashRadius: 0,
    maxTargets: 0,
    slowPercent: 0,
    auraPercent: 0.1,
    description:
      'Nearby attack towers in your seat attack 10% faster. Multiple chimes do not stack.',
  },
};
export function isTowerType(value: unknown): value is TowerType {
  return typeof value === 'string' && Object.hasOwn(TOWER_DEFINITIONS, value);
}
export interface TowerStats {
  abilityPower: number;
  auraDamagePercent: number;
  auraIncomePercent: number;
  damageAuraSourceId: string | null;
  incomeAuraSourceId: string | null;
  healthRegen: number;
  auraPercent: number;
  maxHealth: number;
  damage: number;
  range: number;
  baseAttackInterval: number;
  attackInterval: number;
  attackRateBonus: number;
  auraSourceId: string | null;
  splashRadius: number;
  slowPercent: number;
}
