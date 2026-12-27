import { TOWER_DEFINITIONS, type TowerStats, type TowerType } from './towers.ts';
import type { Tower } from './index.ts';

export const MAX_TOWER_LEVEL = 20;

/** Levels are instance purchases; cards and evolutions still belong to seats. */
export function getTowerUpgradeCost(type: TowerType, level: number): number | null {
  if (type === 'wall' || !Number.isInteger(level) || level < 1 || level >= MAX_TOWER_LEVEL)
    return null;
  return Math.ceil(TOWER_DEFINITIONS[type].cost * 1.6 ** (level - 1));
}

export function getTowerLevelPower(level: number): number {
  return 1 + 0.2 * (level - 1);
}

export function getTowerRefund(tower: Pick<Tower, 'type' | 'upgradeGold'>): number {
  return Math.floor((TOWER_DEFINITIONS[tower.type].cost + tower.upgradeGold) * 0.75);
}

/** Effective next-level preview, including the current item's and aura's stats. */
export function getTowerUpgradePreview(tower: Tower): TowerStats | null {
  if (getTowerUpgradeCost(tower.type, tower.level) === null) return null;
  const next = { ...tower.stats };
  const powerRatio = getTowerLevelPower(tower.level + 1) / getTowerLevelPower(tower.level);
  if (TOWER_DEFINITIONS[tower.type].role === 'attack' || tower.type === 'dew-bell')
    next.abilityPower = getTowerLevelPower(tower.level + 1);
  if (TOWER_DEFINITIONS[tower.type].role === 'attack') next.damage *= powerRatio;
  if (tower.type === 'dew-bell') {
    next.range = Math.min(8, next.range + 0.15);
    next.slowPercent = Math.min(0.5, next.slowPercent + 0.01);
  }
  if (tower.type === 'wind-chime') {
    next.range = Math.min(8, next.range + 0.15);
    next.auraPercent = Math.min(1, next.auraPercent + 0.01);
  }
  if (
    tower.type === 'wind-chime' &&
    next.range === tower.stats.range &&
    next.auraPercent === tower.stats.auraPercent
  )
    return null;
  if (
    tower.type === 'dew-bell' &&
    tower.variant !== 'wide-dew' &&
    next.range === tower.stats.range &&
    next.slowPercent === tower.stats.slowPercent
  )
    return null;
  return next;
}
