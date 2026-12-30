import {
  CARD_DEFINITIONS,
  REWARD_REROLLS_PER_RUN,
  TOWER_DEFINITIONS,
  TOWER_TYPES,
  VARIANT_DEFINITIONS,
  type CardId,
  type SeatProgression,
  type TowerType,
} from '@woodland/contracts';
import { buildStats } from './build-stats.ts';

export interface CardTowerPreview {
  type: TowerType;
  name: string;
  changes: string[];
}
const number = (value: number) => String(Number(value.toFixed(2)));

/** Type-level seat values, deliberately excluding instance items and nearby auras. */
export function cardTowerPreviews(
  cardId: CardId,
  progression: SeatProgression | undefined,
  towers: readonly { type: TowerType; seatId: number }[],
  seatId: number,
): CardTowerPreview[] {
  const card = CARD_DEFINITIONS[cardId];
  const built = new Set(
    towers.filter((tower) => tower.seatId === seatId).map((tower) => tower.type),
  );
  const upgraded: SeatProgression = {
    rerollsRemaining: REWARD_REROLLS_PER_RUN,
    seatId,
    minimumTowerLevels: {},
    builtTypes: [],
    paths: {},
    offer: null,
    storage: [],
    lastReward: null,
    ...progression,
    cards: { ...progression?.cards, [cardId]: (progression?.cards[cardId] ?? 0) + 1 },
  };
  return TOWER_TYPES.flatMap((type) => {
    const definition = TOWER_DEFINITIONS[type];
    if (
      type === 'wall' ||
      !built.has(type) ||
      !(
        card.scope === 'all' ||
        card.scope === type ||
        (card.scope === 'attack' && definition.role === 'attack')
      )
    )
      return [];
    const before = buildStats(type, progression);
    const after = buildStats(type, upgraded);
    const changes: string[] = [];
    const stat = (label: string, oldValue: number, newValue: number, percent = false) => {
      const format = (value: number) =>
        `${number(percent ? value * 100 : value)}${percent ? '%' : ''}`;
      changes.push(
        Math.abs(oldValue - newValue) < 1e-9
          ? `${label}: ${format(oldValue)} · At cap`
          : `${label}: ${format(oldValue)} → ${format(newValue)}`,
      );
    };
    if (card.bonuses.damage && definition.role === 'attack')
      stat('Dmg', before.damage, after.damage);
    if (card.bonuses.attackRate && definition.attackInterval)
      stat('Atk/s', 1 / before.attackInterval, 1 / after.attackInterval);
    if (card.bonuses.range) stat('Range', before.range, after.range);
    if (card.bonuses.slow && definition.slowPercent)
      stat('Slow', before.slowPercent, after.slowPercent, true);
    if (card.bonuses.aura && definition.auraPercent)
      stat('Speed aura', before.auraPercent, after.auraPercent, true);
    if (card.bonuses.splash && definition.splashRadius)
      stat('Splash', before.splashRadius, after.splashRadius);
    if (card.bonuses.killGoldPercent && definition.role === 'attack') {
      const current = Object.entries(progression?.cards ?? {}).reduce(
        (sum, [id, count]) =>
          sum + (CARD_DEFINITIONS[id as CardId].bonuses.killGoldPercent ?? 0) * (count ?? 0),
        0,
      );
      stat('Base bounty bonus', current, current + card.bonuses.killGoldPercent, true);
    }
    if (!changes.length) return [];
    const path = progression?.paths[type];
    return [{ type, name: path ? VARIANT_DEFINITIONS[path].name : definition.name, changes }];
  });
}
