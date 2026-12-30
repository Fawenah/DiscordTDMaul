import {
  CARD_DEFINITIONS,
  getTowerLevelPower,
  TOWER_DEFINITIONS,
  VARIANT_DEFINITIONS,
  SIMULATION_STEP,
  type SeatProgression,
  type StatBonuses,
  type TowerType,
} from '@woodland/contracts';

/** New-build preview: seat cards/path only, before instance items and nearby auras. */
export function buildStats(type: TowerType, progression?: SeatProgression, level = 1) {
  const definition = TOWER_DEFINITIONS[type];
  if (type === 'wall')
    return {
      damage: 0,
      attackInterval: 0,
      range: 0,
      slowPercent: 0,
      auraPercent: 0,
      splashRadius: 0,
    };
  const bonuses: StatBonuses = {};
  const add = (value: StatBonuses, count = 1) => {
    for (const key of Object.keys(value) as (keyof StatBonuses)[])
      bonuses[key] = (bonuses[key] ?? 0) + value[key]! * count;
  };
  for (const [id, count] of Object.entries(progression?.cards ?? {})) {
    const card = CARD_DEFINITIONS[id as keyof typeof CARD_DEFINITIONS];
    if (
      card.scope === 'all' ||
      card.scope === type ||
      (card.scope === 'attack' && definition.role === 'attack')
    )
      add(card.bonuses, count);
  }
  const path = progression?.paths[type];
  if (path) add(VARIANT_DEFINITIONS[path].bonuses);
  const levels = level - 1;
  const rate = Math.min(3, bonuses.attackRate ?? 0);
  return {
    damage: definition.damage * Math.min(5, 1 + (bonuses.damage ?? 0)) * getTowerLevelPower(level),
    attackInterval: definition.attackInterval
      ? Math.max(SIMULATION_STEP, definition.attackInterval / (1 + rate))
      : 0,
    range: Math.min(
      8,
      definition.range +
        (bonuses.range ?? 0) +
        (type === 'dew-bell' || type === 'wind-chime' ? levels * 0.15 : 0),
    ),
    slowPercent: Math.min(
      0.5,
      definition.slowPercent + (bonuses.slow ?? 0) + (type === 'dew-bell' ? levels * 0.01 : 0),
    ),
    auraPercent: Math.min(
      1,
      definition.auraPercent + (bonuses.aura ?? 0) + (type === 'wind-chime' ? levels * 0.01 : 0),
    ),
    splashRadius: Math.min(3, definition.splashRadius + (bonuses.splash ?? 0)),
  };
}
