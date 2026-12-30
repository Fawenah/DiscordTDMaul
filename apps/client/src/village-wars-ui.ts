import {
  ENEMY_DEFINITIONS,
  SIMULATION_STEP,
  VILLAGE_CARD_KILLS,
  VILLAGE_SENDS,
  getVillageSendDefinition,
  getVillageEnemyTraits,
  getVillageBossCooldownTicks,
  VILLAGE_SEND_TYPES,
  type Action,
  type Snapshot,
  type VillageSendType,
} from '@woodland/contracts';

export const villageWarsMarkup = `<details id="village-sends" class="village-sends" open hidden>
  <summary>Send monsters <span id="village-income"></span></summary>
  <div class="village-send-status"><span id="village-target"></span><span id="village-progress"></span><span id="village-boss-cooldown"></span></div>
  <div class="village-monster-upgrade"><strong id="village-monster-level">Monster level 1</strong><button id="upgrade-monsters" type="button" disabled>Upgrade monsters</button><small id="village-monster-upgrade-help">No income on upgrade. Applies to future sends.</small></div>
  <div class="village-send-buttons" role="group" aria-label="Send monsters">${VILLAGE_SEND_TYPES.map(
    (type) => {
      const definition = VILLAGE_SENDS[type];
      return `<button type="button" data-send-monster="${type}" title="${ENEMY_DEFINITIONS[definition.species].description}" disabled><strong>${definition.name}</strong><span>${definition.cost} gold · +${definition.income} income</span><small>${definition.boss ? 'Boss · ' : ''}${ENEMY_DEFINITIONS[definition.species].description}</small></button>`;
    },
  ).join('')}</div>
</details>`;

export function initializeVillageSends(send: (action: Action) => unknown) {
  document
    .getElementById('upgrade-monsters')!
    .addEventListener('click', () => send({ type: 'upgradeMonsters' }));
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-send-monster]')) {
    button.addEventListener('click', () => {
      if (!button.disabled)
        send({ type: 'sendMonster', monsterType: button.dataset.sendMonster as VillageSendType });
    });
  }
}

export function updateVillageSends(snapshot: Snapshot, seatId: number | null, playable: boolean) {
  const panel = document.getElementById('village-sends')!;
  panel.hidden = snapshot.mode !== 'village-wars';
  if (panel.hidden) return;
  const state = snapshot.villageWars;
  const own = state?.seats.find((seat) => seat.seatId === seatId);
  const seat = snapshot.seats.find((seat) => seat.id === seatId);
  const target = snapshot.seats.find((seat) => seat.id === own?.nextSeatId);
  document.getElementById('village-income')!.textContent = own
    ? ` · ${own.income} gold / 15s · ${snapshot.paused ? 'Paused · ' : ''}${((state?.incomeTicks ?? 0) * SIMULATION_STEP).toFixed(1)}s`
    : ' · Take a seat to send';
  document.getElementById('village-target')!.textContent = target
    ? `Target: ${target.label}${target.id === seatId ? ' (solo loop)' : ''}`
    : snapshot.phase === 'lobby'
      ? 'Targets lock when the match starts.'
      : 'No active target';
  document.getElementById('village-progress')!.textContent = own
    ? `Cards: ${own.cardRewards.filter((reward) => reward.claimed).length}/${VILLAGE_SEND_TYPES.length} earned this level · ${own.sentKilled}/${own.sent} sent defeated · ${own.pendingRewards} pending rewards`
    : 'Cards: one draft per type per monster level after 20 of that type are defeated. Each boss species grants spoils once per monster level.';
  document.getElementById('village-boss-cooldown')!.textContent = own?.bossCooldownTicks
    ? `Bosses ready in ${(own.bossCooldownTicks * SIMULATION_STEP).toFixed(1)}s`
    : 'Next boss cooldown: ' +
      (getVillageBossCooldownTicks(own?.bossSendsAtLevel ?? 0) * SIMULATION_STEP).toFixed(1) +
      's';
  const monsterLevel = own?.monsterLevel ?? 1;
  document.getElementById('village-monster-level')!.textContent = 'Monster level ' + monsterLevel;
  const upgrade = document.getElementById('upgrade-monsters')! as HTMLButtonElement;
  upgrade.textContent =
    own?.monsterUpgradeCost != null
      ? 'Upgrade monsters - ' + own.monsterUpgradeCost + ' gold'
      : 'Monster upgrade unavailable';
  upgrade.disabled =
    !playable ||
    snapshot.phase !== 'wave' ||
    snapshot.paused ||
    !own ||
    own.monsterUpgradeCost === null ||
    (seat?.gold ?? 0) < own.monsterUpgradeCost;
  document.getElementById('village-monster-upgrade-help')!.textContent =
    'No income on upgrade. Future sends: 2x health, +50% price/income, stronger speed/traits. Resets boss cooldown and spoils for the new level.';
  for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-send-monster]')) {
    const type = button.dataset.sendMonster as VillageSendType;
    const definition = getVillageSendDefinition(type, monsterLevel);
    const traits = getVillageEnemyTraits(definition.species, monsterLevel);
    button.querySelector('span')!.textContent =
      definition.cost + ' gold - +' + definition.income + ' income';
    const stats =
      Math.round(definition.health * traits.healthMultiplier) +
      ' HP - ' +
      (definition.speed * traits.speedMultiplier).toFixed(2) +
      ' cells/s';
    const effects = [
      traits.armorPercent ? Math.round(traits.armorPercent * 100) + '% armor' : '',
      traits.regenerationPercent ? (traits.regenerationPercent * 100).toFixed(1) + '% regen/s' : '',
      traits.slowResistance ? Math.round(traits.slowResistance * 100) + '% slow resist' : '',
    ]
      .filter(Boolean)
      .join(', ');
    const spoils = definition.boss
      ? own?.bossRewardsClaimed.includes(type)
        ? ' - Spoils earned at this level'
        : ' - First kill: boss spoils'
      : '';
    const reward = own?.cardRewards.find((reward) => reward.monsterType === type);
    const card = reward?.claimed
      ? ' - Card earned'
      : ' - Card ' + (reward?.kills ?? 0) + '/' + VILLAGE_CARD_KILLS;
    button.querySelector('small')!.textContent = stats + card + spoils;
    button.title = stats + (effects ? ' - ' + effects : '') + card + spoils;
    button.disabled =
      !playable ||
      snapshot.phase !== 'wave' ||
      snapshot.paused ||
      !own ||
      own.nextSeatId === null ||
      (seat?.gold ?? 0) < definition.cost ||
      (definition.boss && own.bossCooldownTicks > 0);
  }
}

export function modeRewardDescription(description: string, snapshot: Snapshot | null) {
  if (!snapshot || snapshot.mode === 'team') return description;
  const ownLives = description.replace(
    /shared village lives|shared lives|village lives/gi,
    'your lane lives',
  );
  return snapshot.mode === 'village-wars'
    ? ownLives.replace(/per completed wave|per wave|each wave/gi, 'per 15-second income payment')
    : ownLives;
}
