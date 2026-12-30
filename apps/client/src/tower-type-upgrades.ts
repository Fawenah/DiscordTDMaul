import {
  TOWER_TYPES,
  TOWER_DEFINITIONS,
  MAX_TOWER_LEVEL,
  getTowerBuildCost,
  getTowerTypeUpgradeCost,
  getWallConversionCost,
  type Action,
  type Snapshot,
  type TowerType,
} from '@woodland/contracts';

let latest: { snapshot: Snapshot; seatId: number | null; playable: boolean } | null = null;
const types = TOWER_TYPES.filter((type) => type !== 'wall');

/** A separate button below construction, so upgrading never selects a build tool. */
export function towerTypeUpgradeMarkup(type: TowerType) {
  return type === 'wall'
    ? ''
    : '<div class="tower-type-actions"><button type="button" class="tower-minimum-upgrade" data-upgrade-type="' +
        type +
        '" disabled>Upgrade minimum</button><button type="button" class="tower-wall-convert" data-convert-walls="' +
        type +
        '" disabled>Convert Walls</button></div>';
}

export function initializeTowerTypeUpgrades(send: (action: Action) => unknown) {
  for (const type of types) {
    const button = document.querySelector<HTMLButtonElement>('[data-upgrade-type="' + type + '"]')!;
    const convert = document.querySelector<HTMLButtonElement>(
      '[data-convert-walls="' + type + '"]',
    )!;
    convert.addEventListener('click', () => {
      if (!convert.disabled) send({ type: 'convertWalls', towerType: type });
    });
    button.addEventListener('click', () => {
      if (button.disabled || !latest) return;
      const progression = latest.snapshot.progression.find(
        (seat) => seat.seatId === latest!.seatId,
      );
      const level = (progression?.minimumTowerLevels[type] ?? 1) + 1;
      send({ type: 'upgradeTowerType', towerType: type, level });
    });
  }
}

export function updateTowerTypeUpgrades(
  snapshot: Snapshot,
  seatId: number | null,
  playable: boolean,
) {
  latest = { snapshot, seatId, playable };
  const progression = snapshot.progression.find((seat) => seat.seatId === seatId);
  const seat = snapshot.seats.find((seat) => seat.id === seatId);
  const towers = snapshot.towers.filter((tower) => tower.seatId === seatId);
  for (const type of types) {
    const minimum = progression?.minimumTowerLevels[type] ?? 1;
    const button = document.querySelector<HTMLButtonElement>('[data-upgrade-type="' + type + '"]')!;
    const maxed = minimum >= MAX_TOWER_LEVEL;
    const target = Math.min(MAX_TOWER_LEVEL, minimum + 1);
    const cost = getTowerTypeUpgradeCost(towers, type, target)!;
    const count = towers.filter((tower) => tower.type === type && tower.level < target).length;
    const name = TOWER_DEFINITIONS[type].name;
    button.textContent = maxed
      ? 'Level ' + minimum + ' - Max'
      : '↑ L' + target + ' · ' + cost + 'g';
    button.title = maxed
      ? name + ' minimum is at maximum level.'
      : 'Raise ' +
        name +
        ' minimum from ' +
        minimum +
        ' to ' +
        target +
        '. Upgrade ' +
        count +
        ' owned towers for ' +
        cost +
        ' gold. Future builds cost ' +
        getTowerBuildCost(type, target) +
        ' gold, including all levels.';
    button.setAttribute(
      'aria-label',
      maxed
        ? name + ' minimum level ' + minimum + ', maximum reached'
        : 'Upgrade ' + name + ' minimum to level ' + target + ' for ' + cost + ' gold',
    );
    button.disabled = !playable || !seat || maxed || seat.gold < cost;
    const walls = towers.filter((tower) => tower.type === 'wall');
    const conversionCost = getWallConversionCost(walls, type, minimum)!;
    const convert = document.querySelector<HTMLButtonElement>(
      '[data-convert-walls="' + type + '"]',
    )!;
    convert.textContent = 'Walls → ' + conversionCost + 'g';
    convert.title = walls.length
      ? 'Convert all ' +
        walls.length +
        ' owned Walls to ' +
        name +
        ' at level ' +
        minimum +
        ' for ' +
        conversionCost +
        ' gold total, after Wall sale refunds. Existing damage is preserved. You can still build new Walls at the regular Wall price.'
      : 'Build Walls to convert them into ' + name + '.';
    convert.setAttribute(
      'aria-label',
      'Convert ' + walls.length + ' Walls to ' + name + ' for ' + conversionCost + ' gold',
    );
    convert.disabled = !playable || !seat || !walls.length || seat.gold < conversionCost;
  }
}
