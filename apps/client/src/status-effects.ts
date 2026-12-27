import type { Enemy, GameplayState } from '@woodland/contracts';

export type EnemyStatus = 'slowed' | 'burning' | 'frozen';
export const STATUS_LABELS: Record<EnemyStatus, string> = {
  slowed: 'Slowed',
  burning: 'Burning',
  frozen: 'Frozen',
};

/** Use authoritative timers/positions, including continuous fire without a lingering burn. */
export function enemyStatusEffects(
  enemy: Enemy,
  state: Pick<GameplayState, 'groundEffects' | 'towers'>,
): EnemyStatus[] {
  const statuses: EnemyStatus[] = [];
  if (
    enemy.slowSourceId ||
    enemy.chillTicks > 0 ||
    (enemy.speedMultiplier > 0 && enemy.speedMultiplier < 1)
  )
    statuses.push('slowed');
  const fire =
    enemy.burnTicks > 0 ||
    state.groundEffects.some(
      (patch) =>
        patch.remainingTicks > 0 &&
        Math.hypot(enemy.x - patch.x, enemy.y - patch.y) <= patch.radius,
    ) ||
    state.towers.some(
      (tower) =>
        tower.variant === 'wide-dew' &&
        Math.hypot(enemy.x - tower.x, enemy.y - tower.y) <= tower.stats.range,
    );
  if (fire) statuses.push('burning');
  if (enemy.freezeTicks > 0) statuses.push('frozen');
  return statuses;
}
