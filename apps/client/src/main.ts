import { initializeTowerTypeUpgrades, updateTowerTypeUpgrades } from './tower-type-upgrades.ts';
import { Client, type Room } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  DEFAULT_KILL_BOUNTY,
  ROOM_TYPE,
  TOWER_TYPES,
  TOWER_DEFINITIONS,
  CARD_DEFINITIONS,
  ENEMY_DEFINITIONS,
  ITEM_DEFINITIONS,
  VARIANT_DEFINITIONS,
  SIMULATION_STEP,
  RARITY_DEFINITIONS,
  REWARD_REROLLS_PER_RUN,
  SnapshotReceiver,
  getTowerUpgradeCost,
  getTowerBuildCost,
  getTowerUpgradePreview,
  getTowerRefund,
  type Tower,
  type StateMessage,
  type RewardChoice,
  type VariantId,
  type TowerType,
  type Action,
  type CommandResult,
  type Snapshot,
  type Welcome,
  type MapCatalog,
  type MapSummary,
  type RoomNotice,
  type ServerHealth,
} from '@woodland/contracts';
import { Board } from './board.ts';
import { GameAudio } from './game-audio.ts';
import { buildStats } from './build-stats.ts';
import { cardTowerPreviews } from './reward-preview.ts';
import { enemyStatusEffects } from './status-effects.ts';
import { seatColor } from './seat-colors.ts';
import { gameMarkup, initializeGameMenus, closeGameMenus } from './game-ui.ts';
import {
  initializeVillageSends,
  updateVillageSends,
  modeRewardDescription,
} from './village-wars-ui.ts';
import { connectionFailure } from './connection-errors.ts';
import './style.css';
import './game.css';

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
<div class="app">
  <header class="topbar">
    <div class="brand"><svg aria-hidden="true" viewBox="0 0 40 40" fill="none"><rect width="40" height="40" rx="12" fill="#416c56"/><path d="M20 6 8 25h8v9h8v-9h8L20 6Z" fill="#f7edce"/></svg><span>Woodland Maul<span class="eyebrow">A gathering in the glade</span></span></div>
    <span id="connection" class="connection">Not connected</span>
  </header>
  <main>
    <section id="welcome-screen" class="hero">
      <span class="eyebrow">Multiplayer maze tower defense</span>
      <h1>A little woodland.<br>A shared defense.</h1>
      <p>Gather your friends, take a place in the glade, and build something together.</p>
      <form id="join-form" class="join-form">
        <label>Your name<input id="player-name" name="name" maxlength="24" required autocomplete="nickname" placeholder="A woodland wanderer"></label>
        <label>Active seats<select id="capacity"><option value="2">Two friends</option><option value="1">Solo · village glade</option></select></label>
        <label>Game mode<select id="game-mode"><option value="team">Team · shared village</option><option value="competitive">Competitive · last lane standing</option><option value="village-wars">Village Wars · send monsters</option></select></label>
        <p id="mode-summary" class="muted"></p>
        <label>Map for new camp<select id="map-select" disabled><option>Loading maps…</option></select></label>
        <p id="map-summary" class="muted" aria-live="polite"></p><button id="retry-maps" type="button" hidden>Reload maps</button>
        <button id="create-room" class="primary" type="button" disabled>Create a camp</button>
        <p class="muted">Or join a friend’s camp:</p>
        <label>Room code<input id="room-input" name="room" maxlength="2048" placeholder="Paste a room code or invitation link" spellcheck="false"></label>
        <button id="join-room" type="button">Join camp</button>
      </form>
      <p id="welcome-mode-notice" class="notice">Fifteen waves. One shared village. Face bosses at waves 5, 10 and 15, with items or evolutions after the first two. Build winding paths — blocked creatures break through defenses.</p>
    </section>
    ${gameMarkup}
    <div id="status" class="status" role="status" aria-live="polite"></div>
    <section id="recovery" aria-labelledby="recovery-heading" hidden><h2 id="recovery-heading">Back to camp</h2><p id="recovery-message" role="status" aria-live="polite"></p><div class="toolbar"><button id="retry">Retry connection</button><button id="fresh-join">Join as a new spectator</button><button id="new-camp">Choose a new camp</button><button id="refresh-game" hidden>Refresh game</button></div></section>
  </main>
  <footer>Small beginnings, winding paths.<span>Multiplayer maze defense · v0.2</span></footer>
</div>`;

initializeGameMenus();
initializeVillageSends(send);
initializeTowerTypeUpgrades(send);

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
// Original sources are retained privately; runtime WAVs are decoded/level checked.
const soundAssetsReady = true;
let soundSettings = { muted: false, volume: 0.35 };
try {
  const saved: unknown = JSON.parse(localStorage.getItem('woodland:sound') ?? 'null');
  if (
    saved &&
    typeof saved === 'object' &&
    'muted' in saved &&
    'volume' in saved &&
    typeof saved.muted === 'boolean' &&
    typeof saved.volume === 'number' &&
    Number.isFinite(saved.volume)
  )
    soundSettings = { muted: saved.muted, volume: Math.max(0, Math.min(1, saved.volume)) };
} catch {
  /* Storage is optional. */
}
const gameAudio = new GameAudio(soundSettings);
const soundMuted = el<HTMLInputElement>('sound-muted');
const soundVolume = el<HTMLInputElement>('sound-volume');
soundMuted.checked = soundSettings.muted;
soundVolume.value = String(soundSettings.volume);
el('sound-volume-value').textContent = `${Math.round(soundSettings.volume * 100)}%`;
if (soundAssetsReady)
  el('sound-status').textContent =
    'Soft woodland effects. Sounds begin after your first interaction; preferences stay on this browser.';
function saveSoundSettings() {
  soundSettings = { muted: soundMuted.checked, volume: Number(soundVolume.value) };
  gameAudio.setMuted(soundSettings.muted);
  gameAudio.setVolume(soundSettings.volume);
  el('sound-volume-value').textContent = `${Math.round(soundSettings.volume * 100)}%`;
  try {
    localStorage.setItem('woodland:sound', JSON.stringify(soundSettings));
  } catch {
    /* Optional. */
  }
}
soundMuted.addEventListener('change', saveSoundSettings);
soundVolume.addEventListener('input', saveSoundSettings);
const unlockAudio = (event: Event) => {
  if (soundAssetsReady && event.isTrusted) void gameAudio.unlock();
};
document.addEventListener('pointerdown', unlockAudio, { capture: true });
document.addEventListener('keydown', unlockAudio, { capture: true });
window.addEventListener('pagehide', () => gameAudio.resetBaseline());
const nameInput = el<HTMLInputElement>('player-name'),
  roomInput = el<HTMLInputElement>('room-input');
const roomFromURL = new URL(location.href).searchParams.get('room') ?? '';
roomInput.value = roomFromURL;
nameInput.value = readStorage('woodland:name') ?? '';
let room: Room | null = null,
  snapshot: Snapshot | null = null,
  welcome: Welcome | null = null;
let connected = false,
  connecting = false,
  stopped = false,
  attempt = 0,
  generation = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let recoveryMessage = '';
let recoveryKind: 'network' | 'credential' | 'camp-gone' | 'shutdown' | 'version' = 'network';
const MAX_RECONNECT_ATTEMPTS = 30;
let mode: 'build' | 'sell' | 'inspect' = 'build';
let selectedTower: TowerType = 'watchtower';
let inspectedCell: [number, number] | null = null;
let inspectionPinned = false;
let dismissedRewardKey = '';
let pendingReroll: { offerKey: string; commandId: string } | null = null;
let statusTimer: ReturnType<typeof setTimeout> | undefined;
let renderKey = '';
let rewardKey = '';
let rewardPreviewKey = '';
let encounterKey = '';
let progressionKey = '';
let storageKey = '';
let evolutionKey = '';
let selectedItem: { id: string; seatId: number; match: string } | null = null;
const pending = new Map<string, ReturnType<typeof setTimeout>>();
const endpoint = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}${import.meta.env.DEV ? '/multiplayer' : ''}`;
const sdk = new Client(endpoint);
let availableMaps: MapSummary[] = [];
let legendKey = '';

function updateCapacityOptions(picker: HTMLSelectElement, counts: number[], selected?: number) {
  const desired = selected ?? Number(picker.value);
  const key = counts.join(',');
  if (picker.dataset.counts !== key) {
    picker.dataset.counts = key;
    picker.replaceChildren();
    for (const count of counts) {
      const option = document.createElement('option');
      option.value = String(count);
      option.textContent = count === 1 ? 'Solo · downstream only' : `${count} players`;
      picker.append(option);
    }
  }
  picker.value = String(counts.includes(desired) ? desired : counts.includes(2) ? 2 : counts[0]);
}

function updateMapLegend() {
  if (!snapshot) return;
  const zones = [...new Set(snapshot.map.buildZones.map((zone) => zone.seatId))].sort(
    (a, b) => a - b,
  );
  const key = JSON.stringify([
    snapshot.map.id,
    zones,
    snapshot.activeSeatCount,
    snapshot.seats.map((s) => s.label),
  ]);
  if (key === legendKey) return;
  legendKey = key;
  const legend = el('map-legend');
  legend.replaceChildren();
  for (const seatId of zones) {
    const entry = document.createElement('span');
    entry.dataset.zoneSeat = String(seatId);
    if (seatId === 1) entry.id = 'legend-high-meadow';
    const inactive = seatId >= snapshot.activeSeatCount;
    entry.classList.toggle('inactive-zone', inactive);
    const swatch = document.createElement('i');
    swatch.className = 'swatch';
    swatch.style.setProperty('--seat-color', seatColor(seatId));
    const label =
      snapshot.seats.find((seat) => seat.id === seatId)?.label ??
      (seatId === 0 ? 'Village glade' : seatId === 1 ? 'High meadow' : `Build zone ${seatId + 1}`);
    entry.append(
      swatch,
      `${label === `Player ${seatId + 1}` ? label : `Player ${seatId + 1} · ${label}`}${inactive ? ' · Inactive (no building)' : ''}`,
    );
    legend.append(entry);
  }
  for (const [kind, label] of [
    ['no-build', 'Striped grey · No building'],
    ['wall', 'Raised stone · Permanent wall'],
  ]) {
    const entry = document.createElement('span');
    const swatch = document.createElement('i');
    swatch.className = `swatch ${kind}`;
    entry.append(swatch, label);
    legend.append(entry);
  }
}

function updateMapChoice() {
  const map = availableMaps.find((entry) => entry.id === el<HTMLSelectElement>('map-select').value);
  if (!map) return;
  el('welcome-mode-notice').textContent =
    map.mode === 'village-wars'
      ? 'No automatic waves. Invest in defenses or send monsters to grow income and pressure your next neighbour. Defeated sends earn cards and boss spoils; leaked monsters continue around the surviving villages.'
      : map.mode === 'competitive'
        ? 'Separate lanes, equal waves, individual lives. The last starting competitor standing wins; solo continues until elimination.'
        : 'Fifteen waves. One shared village. Face bosses at waves 5, 10 and 15, with items or evolutions after the first two. Build winding paths — blocked creatures break through defenses.';
  el('mode-summary').textContent =
    map.mode === 'village-wars'
      ? 'Send monsters to the next surviving player and grow your income, paid every 15 seconds. Defend your own lives; the last survivor wins. Solo sends loop back to you. Cards: one draft per type per monster level after 20 defeated sends; each boss species grants spoils once per monster level.'
      : map.mode === 'competitive'
        ? 'Each occupied lane defends its own lives against equal waves and one boss per lane. Survive longer than your rivals; solo continues until elimination. Empty lanes at match start stay inactive.'
        : 'The selected player count scales monster numbers and boss health, even with empty seats. Choose more players for a harder solo run.';
  el('map-summary').textContent =
    `${map.width} × ${map.height} grid · ${map.supportedPlayerCounts.join(' or ')} active players`;
  updateCapacityOptions(el<HTMLSelectElement>('capacity'), map.supportedPlayerCounts);
}

function updateModeChoice(preferredMapId?: string) {
  const picker = el<HTMLSelectElement>('map-select');
  const selectedMode = el<HTMLSelectElement>('game-mode').value;
  const previous = preferredMapId ?? picker.value;
  picker.replaceChildren();
  for (const map of availableMaps.filter((entry) => entry.mode === selectedMode)) {
    const option = document.createElement('option');
    option.value = map.id;
    option.textContent = map.name;
    picker.append(option);
  }
  picker.value = previous;
  if (!picker.value) picker.selectedIndex = 0;
  updateMapChoice();
}

async function loadMaps() {
  const picker = el<HTMLSelectElement>('map-select');
  picker.disabled = true;
  el<HTMLButtonElement>('create-room').disabled = true;
  el('retry-maps').hidden = true;
  try {
    const response = await fetch(`${import.meta.env.DEV ? '/multiplayer' : ''}/maps`);
    if (!response.ok) throw new Error('Maps unavailable.');
    const catalog: MapCatalog = await response.json();
    if (catalog.protocolVersion !== PROTOCOL_VERSION)
      throw new Error('The game was updated. Refresh to load available maps.');
    if (!Array.isArray(catalog.maps) || !catalog.maps.length)
      throw new Error('No maps are available.');
    availableMaps = catalog.maps;
    const defaultMap = availableMaps.find((entry) => entry.id === catalog.defaultMapId);
    el<HTMLSelectElement>('game-mode').value = defaultMap?.mode ?? 'team';
    updateModeChoice(catalog.defaultMapId);
    picker.disabled = false;
    updateMapChoice();
    el<HTMLButtonElement>('create-room').disabled = connected || connecting;
  } catch (error) {
    availableMaps = [];
    el('map-summary').textContent =
      error instanceof Error ? error.message : 'Maps unavailable. Try reloading.';
    el('retry-maps').hidden = false;
  }
}

function readStorage(key: string) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    /* Room play still works if browser storage is disabled. */
  }
}
function tokenKey(id: string) {
  return `woodland:resume:${id}`;
}
function bootKey(id: string) {
  return `woodland:server:${id}`;
}
async function serverBoot(): Promise<string | null> {
  try {
    const response = await fetch(`${import.meta.env.DEV ? '/multiplayer' : ''}/health`, {
      signal: AbortSignal.timeout(2500),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const health: Partial<ServerHealth> = await response.json();
    return typeof health.instanceId === 'string' ? health.instanceId : null;
  } catch {
    return null;
  }
}
function showRecovery(message: string, kind: typeof recoveryKind = 'network') {
  recoveryMessage = message;
  recoveryKind = kind;
  closeGameMenus();
  el('recovery-message').textContent = message;
  el('recovery').hidden = connected || !message;
  el('retry').hidden = !['network', 'shutdown'].includes(kind);
  el('fresh-join').hidden = kind !== 'credential';
  el('refresh-game').hidden = kind !== 'version';
  el<HTMLButtonElement>('retry').disabled = connecting;
}
function campGone(message: string, kind: 'camp-gone' | 'shutdown' = 'camp-gone') {
  gameAudio.resetBaseline();
  stopped = true;
  setStatus('');
  clearTimeout(retryTimer);
  writeStorage(tokenKey(roomInput.value), null);
  writeStorage(bootKey(roomInput.value), null);
  showRecovery(message, kind);
}
function setStatus(message: string, error = false) {
  clearTimeout(statusTimer);
  el('status').hidden = !message;
  el('status').textContent = message;
  el('status').classList.toggle('error', error);
  for (const feedback of document.querySelectorAll<HTMLElement>('.dialog-feedback')) {
    feedback.hidden = !message;
    feedback.textContent = message;
    feedback.classList.toggle('error', error);
  }
  if (message)
    statusTimer = setTimeout(
      () => {
        el('status').hidden = true;
      },
      error ? 8000 : 3500,
    );
}
function connectionLabel(text: string) {
  el('connection').textContent = text;
  el('connection').className = `connection ${connected ? 'connected' : 'disconnected'}`;
  el('game-connection').textContent = text;
  el('game-connection').className = el('connection').className;
}
function ownSeat() {
  return snapshot?.seats.find((s) => s.controllerId === welcome?.participantId) ?? null;
}
function laneCanPlay() {
  if (!snapshot || snapshot.mode === 'team' || snapshot.phase === 'lobby') return true;
  return snapshot.seatLives.find((entry) => entry.seatId === ownSeat()?.id)?.status === 'alive';
}

function clearPending() {
  for (const timer of pending.values()) clearTimeout(timer);
  pending.clear();
  pendingReroll = null;
}

const board = new Board(
  el('board'),
  (x, y) => {
    el<HTMLInputElement>('cell-x').value = String(x);
    el<HTMLInputElement>('cell-y').value = String(y);
    inspectedCell = [x, y];
    inspectionPinned = true;
    cellAction(x, y);
  },
  (x, y) => {
    if (inspectionPinned) return;
    inspectedCell = [x, y];
    refreshInspection();
  },
);

function cellAction(x: number, y: number) {
  inspectedCell = [x, y];
  inspectionPinned = true;
  if (
    !selectedItem &&
    (mode === 'inspect' ||
      !ownSeat() ||
      !laneCanPlay() ||
      snapshot?.phase === 'victory' ||
      snapshot?.phase === 'defeat')
  ) {
    refreshInspection();
    return;
  }
  if (selectedItem) {
    const stored = snapshot?.progression
      .find((p) => p.seatId === ownSeat()?.id)
      ?.storage.find((item) => item.id === selectedItem!.id);
    const tower = snapshot?.towers.find((t) => t.x === x && t.y === y);
    if (
      !stored ||
      !tower ||
      tower.seatId !== ownSeat()?.id ||
      tower.item ||
      !itemCompatible(stored.itemId, tower.type)
    ) {
      setStatus(
        'Choose one of your compatible towers with an empty item slot. Your item stays selected.',
        true,
      );
      return;
    }
    send({ type: 'equipItem', itemId: stored.id, towerId: tower.id });
    return;
  }
  if (mode === 'build') {
    if (snapshot?.towers.some((tower) => tower.x === x && tower.y === y)) refreshInspection();
    else send({ type: 'placeTower', x, y, towerType: selectedTower });
  } else {
    const tower = snapshot?.towers.find((t) => t.x === x && t.y === y);
    if (tower) send({ type: 'sellTower', towerId: tower.id });
    else setStatus('Choose one of your towers to sell.', true);
  }
}

function cellAreaDescription(x: number, y: number) {
  if (!snapshot) return 'Waiting for the map.';
  const map = snapshot.map;
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    y < 0 ||
    x >= map.width ||
    y >= map.height
  )
    return 'Outside the map · No building.';
  if (map.terrainRows[y][x] === '#') return 'Permanent wall · No building.';
  const zone = map.buildZones.find((z) => z.tiles.some(([cx, cy]) => cx === x && cy === y));
  if (!zone) return 'Shared path · No building for any player.';
  const label =
    snapshot.seats.find((seat) => seat.id === zone.seatId)?.label ??
    `Player ${zone.seatId + 1} zone`;
  if (zone.seatId >= snapshot.activeSeatCount)
    return 'Inactive zone · No building for any player in this match.';
  return `Player ${zone.seatId + 1} · ${label} build zone${ownSeat()?.id === zone.seatId ? ' · Your zone' : ' · Only this seat may build here'}.`;
}

function refreshInspection() {
  updateEvolutionPaths();
  const tower =
    inspectedCell &&
    snapshot?.towers.find((t) => t.x === inspectedCell![0] && t.y === inspectedCell![1]);
  const panel = el('tower-inspection');
  el('inspection-panel').hidden = !snapshot || (!tower && !inspectionPinned);
  refreshTowerUpgrade(tower || null);
  el('sell-selected').hidden = !tower || tower.seatId !== ownSeat()?.id;
  el<HTMLButtonElement>('sell-selected').disabled =
    !connected ||
    !laneCanPlay() ||
    snapshot?.phase === 'victory' ||
    snapshot?.phase === 'defeat' ||
    !!snapshot?.simulationError;
  if (!tower) {
    panel.textContent = inspectedCell
      ? `Cell ${inspectedCell.join(', ')} · ${cellAreaDescription(...inspectedCell)}`
      : 'Hover a tower or inspect a grid cell to see its current effects.';
    el('sell-mode').textContent = 'Sell tower';
    el('grid-inspection').textContent = panel.textContent;
    return;
  }
  const definition = TOWER_DEFINITIONS[tower.type],
    stats = tower.stats;
  const owner =
    snapshot!.seats.find((seat) => seat.id === tower.seatId)?.label ?? `Seat ${tower.seatId + 1}`;
  const source = stats.auraSourceId && snapshot!.towers.find((t) => t.id === stats.auraSourceId);
  const effects =
    definition.role === 'blocker'
      ? 'Blocks paths only · no attacks, upgrades or item slots'
      : definition.role === 'attack'
        ? `${stats.damage} damage (base ${definition.damage})${stats.splashRadius ? ` · splash radius ${stats.splashRadius}, up to ${definition.maxTargets} targets` : ''} · fires every ${stats.attackInterval.toFixed(2)}s (base ${stats.baseAttackInterval.toFixed(2)}s) · attack speed +${Math.round(stats.attackRateBonus * 100)}% total${source ? ` · aura from ${TOWER_DEFINITIONS[source.type].name} at ${source.x}, ${source.y}` : ' · no aura source'}`
        : tower.type === 'dew-bell'
          ? `Slows creatures by ${Math.round(stats.slowPercent * 100)}% while in range · strongest slow only${tower.variant === 'wide-dew' ? ` · ${Number((6 * stats.abilityPower).toFixed(2))} fire damage per second` : ' · no direct damage'}`
          : `Nearby attack towers in ${owner} attack ${Math.round(stats.auraPercent * 100)}% faster${stats.auraDamagePercent ? ` · +${Math.round(stats.auraDamagePercent * 100)}% damage aura` : ''}${stats.auraIncomePercent ? ` · +${Number((stats.auraIncomePercent * 100).toFixed(1))}% kill bounty aura` : ''} · strongest of each aura only`;
  const refund = getTowerRefund(tower);
  const variantDescription = tower.variant
    ? VARIANT_DEFINITIONS[tower.variant].description.replace(
        /([456]) damage\/second/,
        (_, damage: string) =>
          `${Number((Number(damage) * stats.abilityPower).toFixed(2))} damage/second`,
      )
    : '';
  panel.textContent = `${tower.variant ? VARIANT_DEFINITIONS[tower.variant].name : definition.name} · Level ${tower.level} · ${owner} · cell ${tower.x}, ${tower.y} · ${Math.round(tower.health)} / ${Math.round(stats.maxHealth)} health (base ${definition.health}) · range ${stats.range.toFixed(2)} (base ${definition.range}) · ${effects}${variantDescription ? ` · ${variantDescription}` : ''} · ${tower.type === 'wall' ? 'No item slots' : tower.item ? `Item: ${ITEM_DEFINITIONS[tower.item].name} · ${ITEM_DEFINITIONS[tower.item].description} · returned to storage on sale; lost on destruction` : 'No item equipped'} · sell refund ${refund} gold`;
  el('sell-mode').textContent = `Sell · ${refund} gold`;
  el('sell-selected').textContent = `Sell tower · ${refund} gold`;
  el('grid-inspection').textContent = panel.textContent;
}

function refreshTowerUpgrade(tower: Tower | null) {
  const section = el('tower-upgrade');
  const button = el<HTMLButtonElement>('upgrade-selected');
  // Only an explicitly selected tower can be purchased; hovering never retargets a purchase.
  section.hidden =
    !tower || !inspectionPinned || tower.seatId !== ownSeat()?.id || tower.type === 'wall';
  button.dataset.towerId = section.hidden ? '' : tower!.id;
  if (section.hidden || !tower) return;
  const cost = getTowerUpgradeCost(tower.type, tower.level);
  const next = getTowerUpgradePreview(tower);
  const changes: string[] = [];
  const number = (value: number) => String(Number(value.toFixed(2)));
  if (next) {
    if (tower.stats.damage !== next.damage)
      changes.push(`Dmg: ${number(tower.stats.damage)} → ${number(next.damage)}`);
    if (tower.stats.slowPercent !== next.slowPercent)
      changes.push(
        `Slow: ${number(tower.stats.slowPercent * 100)}% → ${number(next.slowPercent * 100)}%`,
      );
    if (tower.stats.auraPercent !== next.auraPercent)
      changes.push(
        `Speed aura: ${number(tower.stats.auraPercent * 100)}% → ${number(next.auraPercent * 100)}%`,
      );
    if (tower.stats.range !== next.range)
      changes.push(`Range: ${number(tower.stats.range)} → ${number(next.range)}`);
    const abilityDamage =
      tower.variant === 'long-watch'
        ? 4
        : tower.variant === 'scatter-stone'
          ? 5
          : tower.variant === 'wide-dew'
            ? 6
            : 0;
    if (abilityDamage)
      changes.push(
        `Fire Dmg/s: ${number(abilityDamage * tower.stats.abilityPower)} → ${number(abilityDamage * next.abilityPower)}`,
      );
  }
  el('tower-upgrade-preview').textContent = next
    ? `Level ${tower.level} → ${tower.level + 1} · ${changes.join(' · ')}. This tower only.`
    : `Level ${tower.level} · ${cost === null ? 'Maximum level reached.' : 'All upgrade effects are capped.'}`;
  const reason =
    cost === null
      ? 'Maximum level reached.'
      : !next
        ? 'All upgrade effects are capped.'
        : !laneCanPlay()
          ? 'This lane is eliminated or inactive.'
          : !connected
            ? 'Reconnect to upgrade.'
            : snapshot?.simulationError
              ? 'Upgrades unavailable while the simulation has an error.'
              : snapshot?.phase === 'victory' || snapshot?.phase === 'defeat'
                ? 'This run has ended.'
                : (ownSeat()?.gold ?? 0) < cost
                  ? `Need ${cost - (ownSeat()?.gold ?? 0)} more gold.`
                  : '';
  button.disabled = !!reason;
  button.textContent =
    cost === null
      ? 'Maximum level'
      : !next
        ? 'Upgrade effects capped'
        : `Upgrade to level ${tower.level + 1} · ${cost} gold`;
  el('tower-upgrade-reason').textContent = reason;
  el('tower-upgrade-reason').hidden = !reason;
}

function updateEvolutionPaths() {
  if (!snapshot) return;
  const inspected =
    inspectedCell &&
    snapshot.towers.find((t) => t.x === inspectedCell![0] && t.y === inspectedCell![1]);
  const seatId = ownSeat()?.id ?? (inspected ? inspected.seatId : 0);
  const progression = snapshot.progression.find((p) => p.seatId === seatId);
  const built = new Set(snapshot.towers.filter((t) => t.seatId === seatId).map((t) => t.type));
  const key = JSON.stringify([
    snapshot.roomId,
    snapshot.matchId,
    seatId,
    progression?.paths,
    progression?.builtTypes,
    [...built],
  ]);
  if (key === evolutionKey) return;
  evolutionKey = key;
  el('evolution-seat').textContent =
    `${snapshot.seats.find((s) => s.id === seatId)?.label ?? `Seat ${seatId + 1}`} · ${ownSeat() ? 'Your paths' : 'Spectating paths; inspect a tower to view its seat'}`;
  const tree = el('evolution-tree');
  tree.replaceChildren();
  for (const type of TOWER_TYPES) {
    if (type === 'wall') continue;
    const group = document.createElement('section');
    group.className = 'evolution-group';
    const heading = document.createElement('h3');
    heading.className = 'evolution-root';
    heading.id = `evolution-base-${type}`;
    heading.tabIndex = -1;
    const icon = document.createElement('span');
    icon.className = `tower-icon ${type}`;
    icon.setAttribute('aria-hidden', 'true');
    const title = document.createElement('span');
    title.textContent = TOWER_DEFINITIONS[type].name;
    const baseStatus = document.createElement('small');
    baseStatus.textContent = built.has(type) ? 'Built in your zone' : 'Build to unlock';
    heading.append(icon, title, baseStatus);
    group.append(heading);
    const branches = document.createElement('div');
    branches.className = 'evolution-branches';
    group.append(branches);
    for (const [id, definition] of Object.entries(VARIANT_DEFINITIONS) as [
      VariantId,
      (typeof VARIANT_DEFINITIONS)[VariantId],
    ][]) {
      if (definition.scope !== type) continue;
      const selected = progression?.paths[type];
      const missing = [
        ...(!built.has(type) ? [`Build a ${TOWER_DEFINITIONS[type].name}`] : []),
        ...(definition.requiresBuilt ?? [])
          .filter((required) => !progression?.builtTypes.includes(required))
          .map((required) => `Build a ${TOWER_DEFINITIONS[required].name} at least once`),
        ...(definition.requires ?? [])
          .filter((required) => !Object.values(progression?.paths ?? {}).includes(required))
          .map((required) => `Choose ${VARIANT_DEFINITIONS[required].name}`),
      ];
      const state =
        selected === id
          ? 'selected'
          : selected
            ? 'locked'
            : missing.length
              ? 'missing'
              : 'available';
      const node = document.createElement('article');
      node.className = 'evolution-path';
      node.id = `evolution-${id}`;
      node.tabIndex = -1;
      node.dataset.variantId = id;
      node.dataset.pathState = state;
      const name = document.createElement('strong');
      name.textContent = definition.name;
      const status = document.createElement('small');
      status.className = 'path-status';
      status.textContent =
        state === 'selected'
          ? 'Selected for this run'
          : state === 'locked'
            ? `Locked · chose ${VARIANT_DEFINITIONS[selected!].name}`
            : state === 'missing'
              ? `Requires: ${missing.join('; ')}`
              : 'Available in boss reward pool';
      const effect = document.createElement('p');
      effect.textContent = definition.description;
      const prerequisites = document.createElement('p');
      prerequisites.className = 'path-prerequisites';
      prerequisites.append('Requires: own base tower');
      for (const required of definition.requiresBuilt ?? []) {
        const link = document.createElement('a');
        link.href = `#evolution-base-${required}`;
        link.textContent = `↗ ${TOWER_DEFINITIONS[required].name} built once`;
        prerequisites.append(link);
      }
      for (const required of definition.requires ?? []) {
        const link = document.createElement('a');
        link.href = `#evolution-${required}`;
        link.textContent = `↗ ${VARIANT_DEFINITIONS[required].name}`;
        prerequisites.append(link);
      }
      const unlocks = Object.values(VARIANT_DEFINITIONS)
        .filter((other) => other.requires?.includes(id))
        .map((other) => other.name);
      node.append(name, status, effect, prerequisites);
      if (unlocks.length) {
        const next = document.createElement('p');
        next.textContent = `Unlocks: ${unlocks.join(', ')} (with their base towers built).`;
        node.append(next);
      }
      branches.append(node);
    }
    tree.append(group);
  }
}

function rewardDefinition(choice: RewardChoice) {
  return choice.kind === 'card'
    ? CARD_DEFINITIONS[choice.cardId]
    : choice.kind === 'item'
      ? ITEM_DEFINITIONS[choice.itemId]
      : VARIANT_DEFINITIONS[choice.variantId];
}

function itemCompatible(itemId: keyof typeof ITEM_DEFINITIONS, type: TowerType) {
  if (type === 'wall') return false;
  const scope = ITEM_DEFINITIONS[itemId].scope;
  return scope === 'all' || (scope === 'attack' && TOWER_DEFINITIONS[type].role === 'attack');
}

function updateItemStorage() {
  if (!snapshot) return;
  const seat = ownSeat();
  const stored = snapshot.progression.find((p) => p.seatId === seat?.id)?.storage;
  if (
    selectedItem &&
    (selectedItem.match !== `${snapshot.roomId}:${snapshot.matchId}` ||
      selectedItem.seatId !== seat?.id ||
      !stored?.some((item) => item.id === selectedItem!.id) ||
      !laneCanPlay())
  )
    selectedItem = null;
  const key = JSON.stringify([
    snapshot.roomId,
    snapshot.matchId,
    seat?.id,
    snapshot.progression.map((p) => [p.seatId, p.storage]),
  ]);
  if (key !== storageKey) {
    storageKey = key;
    const panel = el('item-storage');
    panel.replaceChildren();
    for (const progression of snapshot.progression) {
      for (const item of progression.storage) {
        const definition = ITEM_DEFINITIONS[item.itemId];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'stored-item';
        button.dataset.storageId = item.id;
        button.dataset.seatId = String(progression.seatId);
        button.dataset.equipItem = item.id;
        button.dataset.selectItem = item.id;
        const name = document.createElement('strong');
        name.textContent = `${definition.name} · ${snapshot.seats.find((s) => s.id === progression.seatId)?.label ?? `Seat ${progression.seatId + 1}`}`;
        const description = document.createElement('span');
        description.textContent = modeRewardDescription(definition.description, snapshot);
        const hint = document.createElement('small');
        hint.textContent = 'Select, then click a compatible tower';
        button.append(name, description, hint);
        button.addEventListener('click', () => {
          selectedItem =
            selectedItem?.id === item.id
              ? null
              : {
                  id: item.id,
                  seatId: progression.seatId,
                  match: `${snapshot!.roomId}:${snapshot!.matchId}`,
                };
          updateUI();
        });
        panel.append(button);
      }
    }
    if (!panel.childElementCount) panel.textContent = 'No stored items.';
  }
  for (const button of el('item-storage').querySelectorAll<HTMLButtonElement>(
    '[data-storage-id]',
  )) {
    button.disabled =
      !connected ||
      !laneCanPlay() ||
      Number(button.dataset.seatId) !== seat?.id ||
      snapshot.phase === 'victory' ||
      snapshot.phase === 'defeat' ||
      !!snapshot.simulationError;
    button.setAttribute('aria-pressed', String(selectedItem?.id === button.dataset.storageId));
  }
  el('item-selection').hidden = !selectedItem;
  const item = stored?.find((entry) => entry.id === selectedItem?.id);
  el('item-selection-hint').textContent = item
    ? `${ITEM_DEFINITIONS[item.itemId].name} selected. Click one of your ${ITEM_DEFINITIONS[item.itemId].scope === 'attack' ? 'attack ' : ''}towers with an empty slot, or enter its grid cell and choose Equip at cell. Escape cancels.`
    : '';
}

function updateProgression() {
  if (!snapshot) return;
  const statuses = snapshot.enemies.map((enemy) => enemyStatusEffects(enemy, snapshot!));
  const frozen = statuses.filter((effects) => effects.includes('frozen')).length;
  const burning = statuses.filter((effects) => effects.includes('burning')).length;
  const slowed = statuses.filter((effects) => effects.includes('slowed')).length;
  const chilled = snapshot.enemies.filter((enemy) => enemy.chillTicks > 0).length;
  const fire = snapshot.groundEffects.length;
  el('effect-status').hidden = !(frozen || burning || slowed || chilled || fire);
  el('effect-status').textContent =
    `Slowed: ${slowed} · Burning: ${burning} · Frozen: ${frozen} · Chilled: ${chilled} · Fire patches: ${fire}. Overhead icons: blue hourglass = slowed · orange flame = burning · snowflake = frozen.`;
  const seat = ownSeat();
  const progression = snapshot.progression.find((p) => p.seatId === (seat?.id ?? 0));
  const offer = progression?.offer;
  el('reward-panel').dataset.offerId = offer?.id ?? '';
  el('reward-panel').dataset.expiresAtTick = String(offer?.expiresAtTick ?? '');
  el('reward-panel').dataset.expiresAfterWave = String(offer?.expiresAfterWave ?? '');
  const intermission = snapshot.phase === 'betweenWaves' && snapshot.wave > 0;
  const offerKey = `${snapshot.roomId}:${snapshot.matchId}:${seat?.id ?? 'spectator'}:${offer?.id ?? 'none'}`;
  if (pendingReroll && pendingReroll.offerKey !== offerKey) pendingReroll = null;
  const rerollButton = el<HTMLButtonElement>('reroll-reward');
  rerollButton.dataset.offerId = offer?.id ?? '';
  rerollButton.textContent = `Reroll · ${progression?.rerollsRemaining ?? 0} left`;
  rerollButton.disabled =
    !connected ||
    !seat ||
    !offer ||
    !laneCanPlay() ||
    !!pendingReroll ||
    !progression?.rerollsRemaining ||
    !!snapshot.simulationError ||
    snapshot.phase === 'victory' ||
    snapshot.phase === 'defeat';
  rerollButton.setAttribute('aria-describedby', 'reroll-help');
  el('reward-panel').dataset.displayKey = offerKey;
  el('reward-panel').hidden = !offer || dismissedRewardKey === offerKey;
  el('open-rewards').hidden = !offer;
  el('open-rewards').textContent = offer
    ? snapshot.mode === 'village-wars'
      ? `Choose reward · ${snapshot.villageWars?.seats.find((s) => s.seatId === (seat?.id ?? 0))?.pendingRewards ?? 1} pending`
      : `Choose reward · wave ${offer.wave}`
    : 'Choose reward';
  el('open-rewards').setAttribute('aria-expanded', String(!el('reward-panel').hidden));
  el('wave-timer').hidden = !intermission;
  el('wave-timer').textContent =
    `${snapshot.paused ? 'Paused · ' : ''}${(snapshot.intermissionTicks * SIMULATION_STEP).toFixed(1)}s`;
  el('reward-heading').textContent =
    offer?.kind === 'boss' ? 'Boss spoils · choose one' : 'Choose a run upgrade';
  el('reward-countdown').textContent =
    `${snapshot.paused ? 'Paused · ' : ''}${intermission ? `Next wave in ${(snapshot.intermissionTicks * SIMULATION_STEP).toFixed(1)}s` : offer ? `Choose by end of wave ${offer.expiresAfterWave}` : ''}`;
  el('reward-notice').textContent = !seat
    ? 'Spectating Village glade’s rewards. Each seat chooses its own upgrade.'
    : offer
      ? `Reward from wave ${offer.wave} · choose by the end of wave ${offer.expiresAfterWave}. You can choose during combat. An unchosen reward is selected randomly at that deadline. Items go to storage; select an item there, then click its tower. Evolutions lock the other path for that tower type this run.`
      : progression?.lastReward
        ? `${progression.lastReward.automatic ? 'Randomly selected at deadline' : 'Selected'}: ${progression.lastReward.name}. The next wave begins when the countdown ends.`
        : 'Prepare your defenses for the next wave.';
  if (snapshot.mode === 'village-wars') {
    el('reward-countdown').textContent = offer
      ? `${snapshot.paused ? 'Paused · ' : ''}${(Math.max(0, (offer.expiresAtTick ?? snapshot.tick) - snapshot.tick) * SIMULATION_STEP).toFixed(1)}s to choose`
      : '';
    el('reward-notice').textContent = !seat
      ? 'Spectating the first lane rewards. Each seat chooses its own rewards.'
      : offer
        ? `${offer.kind === 'boss' ? 'Your sent boss was defeated: choose spoils.' : '20 of one sent monster type were defeated at the same level: choose a card.'} Choose within 30 seconds; missed choices are random. Queued rewards follow in order. Items go to storage; evolutions lock the other branch. Income bonuses pay every 15 seconds.`
        : 'Send monsters and defend your lane to earn rewards.';
  }
  const key = `${snapshot.roomId}:${snapshot.matchId}:${seat?.id ?? 'spectator'}:${offer?.id ?? 'none'}:${offer?.choices.map((choice) => choice.id).join(',')}`;
  if (key !== rewardKey) {
    rewardKey = key;
    rewardPreviewKey = '';
    el('reward-choices').replaceChildren();
    for (const choice of offer?.choices ?? []) {
      const definition = rewardDefinition(choice);
      const button = document.createElement('button');
      button.className = `reward-card ${choice.kind}`;
      button.dataset.choiceId = choice.id;
      button.dataset.choiceKind = choice.kind;
      if (choice.kind === 'card') button.dataset.rarity = CARD_DEFINITIONS[choice.cardId].rarity;
      const category = document.createElement('small');
      category.textContent =
        choice.kind === 'variant'
          ? 'Tower evolution · entire type'
          : choice.kind === 'item'
            ? 'Item · store or equip'
            : 'Run upgrade · your seat';
      if (choice.kind === 'card')
        category.textContent = `${RARITY_DEFINITIONS[CARD_DEFINITIONS[choice.cardId].rarity].label} · Run upgrade`;
      const name = document.createElement('strong');
      name.textContent = definition.name;
      const description = document.createElement('span');
      description.textContent = modeRewardDescription(definition.description, snapshot);
      const targetHint = document.createElement('small');
      targetHint.className = 'reward-target-hint';
      targetHint.textContent =
        choice.kind === 'item'
          ? 'Select this reward, then choose its storage button and a tower.'
          : '';
      button.append(category, name, description, targetHint);
      button.addEventListener('click', () => {
        if (button.disabled) return;
        send({ type: 'chooseReward', offerId: offer!.id, choiceId: choice.id });
      });
      el('reward-choices').append(button);
    }
  }
  const previewKey = JSON.stringify([
    key,
    progression?.cards,
    progression?.paths,
    [
      ...new Set(
        snapshot.towers
          .filter((tower) => tower.seatId === (seat?.id ?? 0))
          .map((tower) => tower.type),
      ),
    ].sort(),
  ]);
  if (previewKey !== rewardPreviewKey) {
    rewardPreviewKey = previewKey;
    for (const choice of offer?.choices ?? []) {
      if (choice.kind !== 'card') continue;
      const button = Array.from(el('reward-choices').children).find(
        (node) => (node as HTMLElement).dataset.choiceId === choice.id,
      );
      if (!button) continue;
      button.querySelector('.reward-tower-preview')?.remove();
      const rows = cardTowerPreviews(choice.cardId, progression, snapshot.towers, seat?.id ?? 0);
      if (!rows.length) continue;
      const footer = document.createElement('span');
      footer.className = 'reward-tower-preview';
      footer.setAttribute('aria-label', 'Affected towers and value changes');
      for (const row of rows) {
        const line = document.createElement('span');
        line.dataset.previewTowerType = row.type;
        const name = document.createElement('b');
        name.textContent = row.name;
        const change = document.createElement('span');
        change.textContent = row.changes.join(' · ');
        line.append(name, change);
        footer.append(line);
      }
      const note = document.createElement('small');
      note.textContent = 'Level 1 values before items & nearby auras';
      footer.append(note);
      button.append(footer);
    }
  }
  for (const button of el('reward-choices').querySelectorAll<HTMLButtonElement>('button'))
    button.disabled =
      !connected ||
      !seat ||
      !!pendingReroll ||
      !laneCanPlay() ||
      !!snapshot.simulationError ||
      snapshot.phase === 'victory' ||
      snapshot.phase === 'defeat';
  const summaryKey = JSON.stringify([snapshot.progression, snapshot.matchId]);
  if (summaryKey !== progressionKey) {
    progressionKey = summaryKey;
    el('progression-summary').replaceChildren();
    for (const p of snapshot.progression) {
      const section = document.createElement('div');
      section.className = 'seat-progression';
      const heading = document.createElement('strong');
      heading.textContent =
        snapshot.seats.find((s) => s.id === p.seatId)?.label ?? `Seat ${p.seatId + 1}`;
      const cards = document.createElement('p');
      cards.textContent =
        Object.entries(p.cards)
          .map(
            ([id, rank]) =>
              `${RARITY_DEFINITIONS[CARD_DEFINITIONS[id as keyof typeof CARD_DEFINITIONS].rarity].label} ${CARD_DEFINITIONS[id as keyof typeof CARD_DEFINITIONS].name} ×${rank}`,
          )
          .join(' · ') || 'No cards yet';
      const paths = document.createElement('p');
      paths.textContent =
        Object.values(p.paths)
          .map((id) => VARIANT_DEFINITIONS[id!].name)
          .join(' · ') || 'No evolution chosen';
      const last = document.createElement('p');
      last.textContent = p.lastReward
        ? `${p.lastReward.automatic ? 'Auto' : 'Chosen'}: ${p.lastReward.name}`
        : '';
      const rerolls = document.createElement('p');
      rerolls.textContent = `Rerolls: ${p.rerollsRemaining}/${REWARD_REROLLS_PER_RUN} remaining · shared between cards and boss rewards`;
      section.append(heading, cards, paths, rerolls, last);
      el('progression-summary').append(section);
    }
  }
  updateItemStorage();
  updateEvolutionPaths();
  const ownProgression = snapshot.progression.find((p) => p.seatId === seat?.id);
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tower-type]')) {
    const type = button.dataset.towerType as TowerType;
    const variant = ownProgression?.paths[type];
    button.querySelector('.tower-name')!.textContent = variant
      ? VARIANT_DEFINITIONS[variant].name
      : TOWER_DEFINITIONS[type].name;
    button.title = variant
      ? `${VARIANT_DEFINITIONS[variant].description} Applies to existing and future towers of this type.`
      : TOWER_DEFINITIONS[type].description;
    const minimum = ownProgression?.minimumTowerLevels[type] ?? 1;
    button.querySelector('.tower-price')!.textContent = getTowerBuildCost(type, minimum) + ' gold';
    button.querySelector('.tower-role')!.textContent =
      TOWER_DEFINITIONS[type].role + ' - Level ' + minimum;
    const stats = buildStats(type, ownProgression, minimum);
    const definition = TOWER_DEFINITIONS[type];
    const effect =
      type === 'dew-bell'
        ? `Slow ${Math.round(stats.slowPercent * 100)}%`
        : type === 'wind-chime'
          ? `Own attack speed +${Math.round(stats.auraPercent * 100)}%`
          : stats.splashRadius
            ? `Splash ${Number(stats.splashRadius.toFixed(2))} · up to ${definition.maxTargets} targets`
            : 'Single target';
    button.querySelector('.tower-attributes')!.textContent =
      type === 'wall'
        ? 'Blocks paths · No attacks or upgrades'
        : `Damage ${Number(stats.damage.toFixed(2))} · ${stats.attackInterval ? `${(1 / stats.attackInterval).toFixed(2)} attacks/s` : 'Continuous effect'} · Range ${Number(stats.range.toFixed(2))} · ${effect}${variant ? ` · ${VARIANT_DEFINITIONS[variant].description}` : ''}`;
  }
}

function send(action: Action) {
  if (!room || !connected) {
    setStatus('Reconnect before changing the board.', true);
    return;
  }
  if (
    [
      'placeTower',
      'sellTower',
      'upgradeTower',
      'upgradeTowerType',
      'convertWalls',
      'upgradeMonsters',
      'equipItem',
      'chooseReward',
      'rerollReward',
      'sendMonster',
    ].includes(action.type) &&
    !laneCanPlay()
  ) {
    setStatus(
      'This lane is eliminated or inactive. You can spectate the remaining competitors.',
      true,
    );
    return;
  }
  // getRandomValues is available on LAN HTTP as well as secure localhost.
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
    n.toString(16).padStart(8, '0'),
  ).join('');
  room.send('command', { protocolVersion: PROTOCOL_VERSION, id, action });
  setStatus('Waiting for the camp…');
  pending.set(
    id,
    setTimeout(() => {
      pending.delete(id);
      if (pendingReroll?.commandId === id) {
        pendingReroll = null;
        updateUI();
      }
      setStatus('No response yet. Check your connection before trying again.', true);
    }, 5000),
  );
  return id;
}

function competitiveOutcome() {
  if (!snapshot) return '';
  const names = snapshot.winnerSeatIds.map(
    (id) => snapshot!.seats.find((seat) => seat.id === id)?.label ?? `Lane ${id + 1}`,
  );
  return names.length > 1
    ? `Draw · ${names.join(' & ')} lasted equally long.`
    : names.length === 1
      ? `${names[0]} wins!`
      : 'All lanes have fallen.';
}

function updateLaneScoreboard() {
  if (!snapshot) return;
  const panel = el('lane-scoreboard');
  panel.hidden = snapshot.mode === 'team';
  panel.querySelector('strong')!.textContent =
    snapshot.mode === 'village-wars'
      ? 'Village Wars · last village standing'
      : 'Competitive · last lane standing';
  if (panel.hidden) return;
  const standings = el('lane-standings');
  const key = JSON.stringify([
    snapshot.seatLives,
    snapshot.winnerSeatIds,
    ownSeat()?.id,
    snapshot.phase,
  ]);
  if (standings.dataset.state === key) return;
  standings.dataset.state = key;
  standings.replaceChildren();
  for (const lane of snapshot.seatLives) {
    const line = document.createElement('span');
    line.dataset.laneSeat = String(lane.seatId);
    line.dataset.laneStatus = lane.status;
    line.className = `lane-standing${ownSeat()?.id === lane.seatId ? ' mine' : ''}`;
    line.style.setProperty('--seat-color', seatColor(lane.seatId));
    const label =
      snapshot.seats.find((seat) => seat.id === lane.seatId)?.label ?? `Lane ${lane.seatId + 1}`;
    line.textContent = `${label}${ownSeat()?.id === lane.seatId ? ' · You' : ''} · ${lane.status === 'inactive' ? 'Inactive' : lane.status === 'eliminated' ? (snapshot.mode === 'village-wars' ? 'Out' : `Out · wave ${lane.eliminatedWave}`) : `${lane.lives} lives${lane.status === 'waiting' ? ' · Preparing' : ''}`}${snapshot.winnerSeatIds.includes(lane.seatId) ? (snapshot.winnerSeatIds.length > 1 ? ' · Draw' : ' · Winner') : ''}`;
    standings.append(line);
  }
}

function updateUI() {
  const seat = ownSeat();
  const usable = connected && seat !== null;
  const terminal = snapshot?.phase === 'victory' || snapshot?.phase === 'defeat';
  const playable = usable && laneCanPlay() && !terminal && !snapshot?.simulationError;
  for (const id of ['build-mode', 'sell-mode', 'cell-action'])
    (el(id) as HTMLButtonElement | HTMLInputElement).disabled = !playable;
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tower-type]')) {
    button.disabled = !playable;
    button.setAttribute(
      'aria-pressed',
      String(!selectedItem && mode === 'build' && button.dataset.towerType === selectedTower),
    );
  }
  el<HTMLButtonElement>('spectate').disabled = !usable;
  el('your-role').textContent = seat ? `You · ${seat.label}` : 'You · Spectating';
  el('gold-value').textContent = seat ? `${seat.gold} gold` : 'Take a seat to build';
  el('build-mode').setAttribute('aria-pressed', String(!selectedItem && mode === 'build'));
  el('sell-mode').setAttribute('aria-pressed', String(!selectedItem && mode === 'sell'));
  el('inspect-mode').setAttribute('aria-pressed', String(!selectedItem && mode === 'inspect'));
  el('cell-action').textContent = selectedItem
    ? 'Equip at cell'
    : mode === 'build'
      ? 'Place at cell'
      : mode === 'inspect'
        ? 'Inspect at cell'
        : 'Sell at cell';
  el('build-mode').textContent =
    `Build · ${getTowerBuildCost(selectedTower, snapshot?.progression.find((p) => p.seatId === seat?.id)?.minimumTowerLevels[selectedTower] ?? 1)} gold`;
  el('tower-description').textContent =
    `${TOWER_DEFINITIONS[selectedTower].role.toUpperCase()} · ${TOWER_DEFINITIONS[selectedTower].description} New towers start at your chosen minimum level; use the small upgrade button below a tower type to raise its minimum by one level. Button stats include your cards and evolution, before items or nearby auras.`;
  refreshInspection();
  el('recovery').hidden = connected || !recoveryMessage;
  el<HTMLButtonElement>('retry').disabled = connecting;
  if (!snapshot) return;
  el('welcome-screen').hidden = true;
  el('room-screen').hidden = false;
  el('room-screen').classList.toggle('competitive-mode', snapshot.mode !== 'team');
  document.body.classList.add('in-game');
  el('map-name').textContent =
    `${snapshot.map.name}${snapshot.mode === 'village-wars' ? ' · Village Wars' : snapshot.mode === 'competitive' ? ' · Competitive' : ''}`;
  updateLaneScoreboard();
  el('camp-mode-help').textContent =
    snapshot.mode !== 'team' && snapshot.phase === 'lobby'
      ? 'Invite friends and have everyone take a lane before starting. Only claimed or reserved lanes enter the match; empty lanes become inactive until the next match.'
      : snapshot.mode === 'village-wars'
        ? 'The starting roster is locked. To play with new competitors, create a new camp and have everyone claim a lane before Start match. Send monsters to the next surviving starting player. Each lane has its own lives. Income is paid every 15 seconds; sending increases future income. Empty starting lanes stay inactive. A replacement inherits the same seat and progression.'
        : snapshot.mode !== 'team'
          ? 'Each occupied lane at match start becomes a competitor with its own lives and equal waves. Empty lanes stay inactive. New arrivals can take over an existing competitor’s seat.'
          : 'New arrivals spectate until they choose an available seat. The selected player count scales monster numbers and boss health, including empty seats, and locks when the match starts.';
  el('guide-waves').textContent =
    snapshot.mode === 'village-wars'
      ? 'No automatic waves: send monsters to the next surviving player to grow your income, paid every 15 seconds. In multiplayer, each leak transfers one life from the defender to the original living sender, even for bosses. Your own returning sends have no net life cost. Solo sends loop back to you and each leak still costs one life. Leaks relay the creature with its remaining health; eliminated senders cannot gain lives. Defending final hits earn gold. Each monster type grants one card draft per monster level after 20 of your sends of that type are defeated anywhere; the first death of each boss species you sent at each monster level also grants items or evolutions. Boss cooldowns halve after each successful boss send from 60 seconds down to 1 second. Upgrade monsters to raise future send health, speed, traits, price and income; this costs four times your highest current send price and grants no income itself. Upgrading resets boss cooldowns and lets each boss species earn spoils at the new monster level. Rewards queue in order and each has a 30-second choice deadline; missed choices are random. Cards and equipped items that grant wave income instead add to each 15-second payment. Kill-bounty items still reward their equipped towers on final hits. Elimination removes your towers and disables gameplay. Last survivor wins.'
      : snapshot.mode !== 'team'
        ? 'Defend your lane for as long as possible. Each escape damages only that lane. Waves repeat with increasing difficulty after wave 15; every fifth wave includes one boss per surviving lane. The final surviving competitor wins; solo continues until elimination. Building, rewards and items stop when your lane is eliminated. Later waves begin after ten seconds. Seat takeover preserves the same lane, lives and defenses.'
        : 'Survive fifteen waves with bosses at 5, 10 and 15. Each escape costs shared village lives. Later waves begin after ten seconds. Choose a card through the end of the following wave; missed choices are random. Blocked creatures quickly destroy towers.';
  updateMapLegend();
  el<HTMLInputElement>('cell-x').max = String(snapshot.map.width - 1);
  el<HTMLInputElement>('cell-y').max = String(snapshot.map.height - 1);
  updateProgression();
  const item = snapshot.progression
    .find((p) => p.seatId === seat?.id)
    ?.storage.find((entry) => entry.id === selectedItem?.id);
  board.update(
    snapshot,
    seat?.id ?? null,
    selectedItem ? 'equip' : !playable ? 'inspect' : mode,
    selectedTower,
    item?.itemId,
  );
  const overviewButton = el<HTMLButtonElement>('toggle-overview');
  overviewButton.disabled = !seat;
  overviewButton.textContent = board.isOverview && seat ? 'Focus my zone' : 'Show full map';
  overviewButton.setAttribute('aria-pressed', String(board.isOverview && !!seat));
  if (connected) gameAudio.update(snapshot, seat?.id ?? null);
  el('cell-action').textContent = selectedItem
    ? 'Equip at cell'
    : mode === 'build'
      ? 'Place at cell'
      : mode === 'inspect'
        ? 'Inspect at cell'
        : 'Sell at cell';
  el('build-mode').setAttribute('aria-pressed', String(!selectedItem && mode === 'build'));
  el('sell-mode').setAttribute('aria-pressed', String(!selectedItem && mode === 'sell'));
  el('inspect-mode').setAttribute('aria-pressed', String(!selectedItem && mode === 'inspect'));
  const host = welcome?.participantId === snapshot.hostId;
  const phaseNames = {
    lobby: 'Preparing',
    betweenWaves: 'Between waves',
    wave: 'Wave in progress',
    victory: 'Victory',
    defeat: 'Defeat',
  };
  el('phase').textContent =
    snapshot.mode === 'village-wars' && snapshot.phase === 'wave'
      ? 'Village Wars · live'
      : phaseNames[snapshot.phase];
  el('phase').dataset.phase = snapshot.phase;
  const ownLives = snapshot.seatLives.find((entry) => entry.seatId === seat?.id);
  const laneView = snapshot.mode !== 'team';
  el('lives-label').textContent = laneView
    ? seat
      ? 'Your lane lives'
      : 'Surviving lanes'
    : 'Village lives';
  el('lives').textContent = laneView
    ? ownLives
      ? `${ownLives.lives} lives${ownLives.status === 'eliminated' ? ' · Eliminated' : ownLives.status === 'inactive' ? ' · Inactive' : ''}`
      : `${snapshot.seatLives.filter((entry) => entry.status === 'alive' || entry.status === 'waiting').length} lanes`
    : `${snapshot.lives} lives`;
  el<HTMLProgressElement>('life-bar').hidden = laneView && !ownLives;
  el<HTMLProgressElement>('life-bar').max = ownLives?.maxLives ?? snapshot.maxLives;
  el<HTMLProgressElement>('life-bar').value = ownLives?.lives ?? snapshot.lives;
  el('life-bar').setAttribute('aria-label', laneView ? 'Your lane lives' : 'Village lives');
  el('life-bar').setAttribute('aria-valuetext', `${ownLives?.lives ?? snapshot.lives} lives`);
  el('wave-label').textContent = snapshot.mode === 'village-wars' ? 'Income in' : 'Wave';
  el('wave-number').textContent =
    snapshot.mode === 'village-wars'
      ? `${snapshot.paused ? 'Paused · ' : ''}${((snapshot.villageWars?.incomeTicks ?? 0) * SIMULATION_STEP).toFixed(1)}s`
      : snapshot.totalWaves === 0
        ? `${snapshot.wave} · Endless`
        : `${snapshot.wave} / ${snapshot.totalWaves}`;
  el('open-encounter').hidden = snapshot.mode === 'village-wars';
  updateVillageSends(snapshot, seat?.id ?? null, !!playable);
  updateTowerTypeUpgrades(snapshot, seat?.id ?? null, !!playable);
  const info = snapshot.waveInfo;
  el('open-encounter').textContent = info ? `${info.theme} · Wave briefing` : 'Wave briefing';
  el('open-encounter').title = info
    ? `${info.name}: ${info.description}`
    : 'No wave briefing available';
  const nextEncounterKey = JSON.stringify([info, snapshot.wave, snapshot.phase]);
  if (nextEncounterKey !== encounterKey) {
    encounterKey = nextEncounterKey;
    const number =
      snapshot.phase === 'lobby' || snapshot.phase === 'betweenWaves'
        ? snapshot.totalWaves
          ? Math.min(snapshot.wave + 1, snapshot.totalWaves)
          : snapshot.wave + 1
        : snapshot.wave;
    el('encounter-heading').textContent = info ? `Wave ${number} · ${info.name}` : 'Wave briefing';
    el('encounter-theme').textContent = info?.theme ?? '';
    el('encounter-description').textContent = info?.description ?? 'No wave briefing available.';
    const roster = el('encounter-roster');
    roster.replaceChildren();
    for (const group of info?.creatures ?? []) {
      const line = document.createElement('li');
      line.textContent = `${group.count} × ${ENEMY_DEFINITIONS[group.species].name}`;
      roster.append(line);
    }
    if (info?.boss) {
      const line = document.createElement('li');
      line.textContent = `Boss: ${ENEMY_DEFINITIONS[info.boss].name}`;
      roster.append(line);
    }
  }
  el('enemy-count').textContent = String(snapshot.enemies.length);
  const breaching = snapshot.enemies.filter((e) => e.state === 'attacking').length;
  el('incoming').textContent =
    `${snapshot.mode === 'village-wars' ? 'Player sends' : `${snapshot.remainingToSpawn} incoming`}${breaching ? ` · ${breaching} breaching` : ''}`;
  el('score').textContent = `${snapshot.kills} / ${snapshot.leaks}`;
  const startingPlayers = snapshot.seats.filter((seat) => seat.status !== 'available').length;
  const emptyStartingLanes = snapshot.mode !== 'team' && startingPlayers < snapshot.activeSeatCount;
  el('start-match').textContent = emptyStartingLanes
    ? startingPlayers === 1
      ? 'Start solo'
      : 'Start with ' + startingPlayers + ' players'
    : 'Start match';
  el('start-match').title = emptyStartingLanes
    ? 'Only claimed or reserved lanes enter this match. Have your friends take their lanes before starting.'
    : 'Start with the current players.';
  el('start-match').hidden = snapshot.phase !== 'lobby';
  el<HTMLButtonElement>('start-match').disabled = !usable || !host;
  el('start-wave').hidden =
    snapshot.mode === 'village-wars' || snapshot.phase !== 'betweenWaves' || snapshot.wave > 0;
  el<HTMLButtonElement>('start-wave').disabled = !usable || !!snapshot.simulationError;
  el('start-wave').textContent = `Start wave ${snapshot.wave + 1}`;
  el('rematch').hidden = !terminal;
  el<HTMLButtonElement>('rematch').disabled = !usable || !host;
  const notice =
    snapshot.simulationError ??
    (!connected
      ? stopped && ['camp-gone', 'shutdown'].includes(recoveryKind)
        ? 'This camp has ended. Choose a new camp to play again.'
        : 'Disconnected. Reconnect to continue controlling your seat.'
      : snapshot.mode !== 'team' && terminal
        ? competitiveOutcome() + ' The seated host can start a rematch.'
        : snapshot.mode !== 'team' && seat && !laneCanPlay() && snapshot.phase !== 'lobby'
          ? 'Your lane is eliminated or inactive. Watch the remaining competitors or release your seat.'
          : snapshot.phase === 'victory'
            ? 'The village is safe. All waves defeated. The seated host can start a rematch.'
            : snapshot.phase === 'defeat'
              ? 'The village has fallen. The seated host can start a rematch.'
              : snapshot.paused && (snapshot.phase === 'wave' || snapshot.intermissionTicks > 0)
                ? 'Run paused — a player must take a seat to continue. Combat and reward countdown are frozen.'
                : snapshot.phase === 'lobby'
                  ? emptyStartingLanes
                    ? startingPlayers +
                      '/' +
                      snapshot.activeSeatCount +
                      ' lanes claimed. Join before starting; empty lanes stay inactive.'
                    : 'Build your defenses. The seated host starts the match.'
                  : snapshot.phase === 'betweenWaves'
                    ? snapshot.wave === 0
                      ? 'Wave 1 is ready. Any seated player can send it.'
                      : `Wave ${snapshot.wave + 1} starts automatically after the reward countdown.`
                    : snapshot.mode === 'village-wars'
                      ? 'Send monsters to grow income. Cards: one draft per type per monster level after 20 kills; each boss species grants spoils once per monster level. Keep defending your lane.'
                      : snapshot.wave % 5 === 0
                        ? 'Boss wave! Defeat the woodland guardian for an item or a permanent tower evolution.'
                        : 'Creatures are on the path. Keep a route open, or prepare for a breach.');
  if (el('match-notice').textContent !== notice) el('match-notice').textContent = notice;
  el('match-notice').classList.toggle(
    'error',
    !!snapshot.simulationError || snapshot.phase === 'defeat',
  );
  el('host-controls').hidden = !host;
  updateCapacityOptions(
    el<HTMLSelectElement>('room-capacity'),
    snapshot.map.supportedPlayerCounts,
    snapshot.activeSeatCount,
  );
  el<HTMLSelectElement>('room-capacity').disabled = !connected || snapshot.phase !== 'lobby';
  const spectators = snapshot.participants.filter(
    (p) => p.connected && !snapshot!.seats.some((s) => s.controllerId === p.id),
  );
  el('viewer-count').textContent = `${spectators.length} watching`;
  const key = JSON.stringify([
    snapshot.seats,
    snapshot.seatLives,
    snapshot.phase,
    snapshot.towers.map((t) => [t.id, t.seatId]),
    connected,
    welcome?.participantId,
  ]);
  if (key !== renderKey) {
    renderKey = key;
    el('seats').replaceChildren();
    for (const s of snapshot.seats) {
      const card = document.createElement('div');
      card.className = `seat${s.controllerId === welcome?.participantId ? ' mine' : ''}`;
      card.dataset.seat = String(s.id);
      const title = document.createElement('div');
      title.className = 'seat-title';
      title.textContent = `${String(s.id + 1).padStart(2, '0')} · ${s.label}`;
      card.style.setProperty('--seat-color', seatColor(s.id));
      const inactive =
        snapshot.mode !== 'team' &&
        snapshot.phase !== 'lobby' &&
        snapshot.seatLives.find((lane) => lane.seatId === s.id)?.status === 'inactive';
      const occupant = document.createElement('p');
      occupant.className = 'seat-status';
      const remaining = s.reservedUntil
        ? Math.max(0, Math.ceil((s.reservedUntil - snapshot.serverTime) / 1000))
        : 0;
      occupant.textContent =
        s.status === 'available'
          ? inactive
            ? 'Inactive this match - empty when it started'
            : 'Available · inherit this seat'
          : s.status === 'reserved'
            ? `${s.occupant} · reserved ${remaining}s`
            : `${s.occupant}${s.controllerId === welcome?.participantId ? ' · you' : ''}`;
      const stats = document.createElement('div');
      stats.className = 'stats';
      stats.textContent = `${s.gold} gold · ${snapshot.towers.filter((t) => t.seatId === s.id).length} towers`;
      card.append(title, occupant, stats);
      if (s.status === 'available') {
        const button = document.createElement('button');
        button.textContent = inactive ? 'Inactive this match' : `Take ${s.label}`;
        button.title = inactive
          ? 'This lane was empty when the match started. Create a new camp and claim lanes before starting, or join the next rematch.'
          : seat !== null
            ? 'Release your current seat before taking another.'
            : 'Take control of this seat.';
        button.disabled = !connected || seat !== null || inactive;
        button.addEventListener('click', () => send({ type: 'claimSeat', seatId: s.id }));
        card.append(button);
      }
      el('seats').append(card);
    }
  } else {
    // Keep countdowns fresh without rebuilding focused seat buttons.
    for (const s of snapshot.seats)
      if (s.status === 'reserved') {
        const text = el('seats').querySelector(`[data-seat="${s.id}"] .seat-status`);
        if (text)
          text.textContent = `${s.occupant} · reserved ${Math.max(0, Math.ceil(((s.reservedUntil ?? 0) - snapshot.serverTime) / 1000))}s`;
      }
  }
  const invitation = new URL(location.href);
  invitation.search = '';
  invitation.searchParams.set('room', snapshot.roomId);
  el<HTMLInputElement>('invite-link').value = invitation.href;
  el('room-code').textContent = `Room ${snapshot.roomId}`;
}

async function connect(create = false, fresh = false, automatic = false) {
  if (connecting || connected) return;
  if (
    create &&
    !availableMaps.some((map) => map.id === el<HTMLSelectElement>('map-select').value)
  ) {
    setStatus('Load and select a map before creating a camp.', true);
    return;
  }
  let roomId = roomInput.value.trim();
  if (roomId.includes('://')) {
    try {
      roomId = new URL(roomId).searchParams.get('room') ?? '';
    } catch {
      setStatus('Enter a room code or invitation link.', true);
      return;
    }
  }
  const name = nameInput.value.trim();
  if (!name || name.length > 24) {
    setStatus('Choose a name with 1–24 characters.', true);
    nameInput.focus();
    return;
  }
  if (!create && !/^[A-Za-z0-9_-]{1,64}$/.test(roomId)) {
    setStatus('Enter a valid room code.', true);
    return;
  }
  if (fresh) writeStorage(tokenKey(roomId), null);
  const resumeToken = create ? null : readStorage(tokenKey(roomId));
  stopped = false;
  connecting = true;
  clearTimeout(retryTimer);
  const current = ++generation;
  connectionLabel(
    automatic ? `Reconnecting · ${attempt || 1}/${MAX_RECONNECT_ATTEMPTS}` : 'Connecting…',
  );
  if (automatic)
    showRecovery(
      `Reconnecting to camp · attempt ${attempt || 1} of ${MAX_RECONNECT_ATTEMPTS}. Your seat is reserved for 60 seconds after connection loss.`,
    );
  else el('recovery').hidden = true;
  el<HTMLButtonElement>('create-room').disabled = true;
  el<HTMLButtonElement>('join-room').disabled = true;
  setStatus(automatic ? 'Finding your way back to camp…' : 'Opening the camp…');
  let joined: Room | null = null;
  try {
    const boot = await serverBoot();
    if (current !== generation || stopped) return;
    const previousBoot = create ? null : readStorage(bootKey(roomId));
    if (boot && previousBoot && boot !== previousBoot) {
      campGone(
        'The server restarted. Camps are held in memory, so this run cannot be restored. Choose a new camp when the server is ready.',
        'shutdown',
      );
      return;
    }
    const options = {
      protocolVersion: PROTOCOL_VERSION,
      name,
      ...(resumeToken ? { resumeToken } : {}),
      activeSeatCount: Number(el<HTMLSelectElement>('capacity').value),
      ...(create ? { mapId: el<HTMLSelectElement>('map-select').value } : {}),
    };
    joined = create ? await sdk.create(ROOM_TYPE, options) : await sdk.joinById(roomId, options);
    if (current !== generation || stopped) {
      await joined.leave();
      return;
    }
    joined.reconnection.enabled = false;
    room = joined;
    connected = true;
    attempt = 0;
    roomId = joined.roomId;
    roomInput.value = roomId;
    if (boot) writeStorage(bootKey(roomId), boot);
    recoveryMessage = '';
    el('recovery').hidden = true;
    writeStorage('woodland:name', name);
    const url = new URL(location.href);
    url.searchParams.set('room', roomId);
    history.replaceState(null, '', url);
    const active = joined;
    joined.onMessage<RoomNotice>('roomNotice', (notice) => {
      if (room !== active) return;
      // Stop before onLeave so an intentional expiry never starts a retry loop.
      campGone(
        notice.reason === 'idle'
          ? 'This camp expired after having no connected players controlling a seat. Its run has ended. Choose a new camp to play again.'
          : 'The server is restarting. Camps are held in memory, so this run has ended. Choose a new camp when the server is ready.',
        notice.reason === 'idle' ? 'camp-gone' : 'shutdown',
      );
    });
    joined.onMessage<Welcome>('welcome', (value) => {
      if (room !== active) return;
      welcome = value;
      writeStorage(tokenKey(roomId), value.resumeToken);
      updateUI();
    });
    const stateStream = new SnapshotReceiver();
    let awaitingFullState = true;
    joined.onMessage<StateMessage>('state', (message) => {
      if (room !== active) return;
      if (message.protocolVersion !== PROTOCOL_VERSION) {
        stopped = true;
        showRecovery('The game was updated. Refresh to load the current version.', 'version');
        void active.leave();
        return;
      }
      const value = stateStream.receive(message);
      if (!value) {
        // Never render a patch against an unknown base. One request is enough
        // while ordered WebSocket delivery brings the replacement full state.
        if (!awaitingFullState) {
          awaitingFullState = true;
          active.send('sync');
        }
        return;
      }
      awaitingFullState = false;
      snapshot = value;
      updateUI();
    });
    joined.onMessage<CommandResult>('result', (value) => {
      if (room !== active) return;
      const timer = pending.get(value.id);
      if (timer) clearTimeout(timer);
      pending.delete(value.id);
      if (!value.ok && pendingReroll?.commandId === value.id) {
        pendingReroll = null;
        updateUI();
      }
      setStatus(value.message, !value.ok);
    });
    joined.onError((_code, message) => {
      if (room === active) setStatus(message ?? 'Connection error.', true);
    });
    joined.onLeave(() => {
      if (room !== active) return;
      gameAudio.resetBaseline();
      room = null;
      connected = false;
      clearPending();
      connectionLabel(stopped ? 'Not connected' : 'Connection lost');
      updateUI();
      if (!stopped) scheduleReconnect();
      else if (recoveryMessage) showRecovery(recoveryMessage, recoveryKind);
    });
    joined.send('sync');
    connectionLabel('Connected to camp');
    setStatus('Welcome to camp. Choose a seat or watch your friends build.');
  } catch (error) {
    if (current !== generation) return;
    connected = false;
    connectionLabel('Unable to connect');
    const failure = connectionFailure(error);
    if (failure === 'camp-gone') {
      campGone(
        'This camp no longer exists. It may have expired or the server may have restarted. Choose a new camp to play again.',
      );
    } else if (failure === 'credential') {
      stopped = true;
      showRecovery(
        'Your previous player could not be resumed. It may already be connected in another tab, or its reservation has expired. Join as a new spectator, then take an available seat.',
        'credential',
      );
    } else if (failure === 'version') {
      stopped = true;
      showRecovery('The game was updated. Refresh to load the current version.', 'version');
    } else {
      showRecovery(
        'Cannot reach the camp. Check your connection, then retry. Existing seats are reserved for 60 seconds after connection loss.',
      );
      if (automatic) scheduleReconnect();
    }
  } finally {
    if (current === generation) {
      connecting = false;
      el<HTMLButtonElement>('create-room').disabled = !availableMaps.length;
      el<HTMLButtonElement>('join-room').disabled = false;
      updateUI();
    }
  }
}

function scheduleReconnect() {
  if (stopped) return;
  if (attempt >= MAX_RECONNECT_ATTEMPTS) {
    stopped = true;
    showRecovery(
      'Automatic reconnect stopped after 30 attempts. Retry when your connection returns. If your seat reservation expired, join as a new spectator.',
    );
    el('fresh-join').hidden = false;
    return;
  }
  attempt++;
  showRecovery(
    `Connection lost. Reconnect attempt ${attempt} of ${MAX_RECONNECT_ATTEMPTS} starts shortly. Your seat is reserved for 60 seconds after connection loss.`,
  );
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    void connect(false, false, true);
  }, 2000);
}

el('create-room').addEventListener('click', () => {
  void connect(true);
});
el('game-mode').addEventListener('change', () => updateModeChoice());
el('map-select').addEventListener('change', updateMapChoice);
el('retry-maps').addEventListener('click', () => void loadMaps());
el('join-room').addEventListener('click', () => {
  void connect();
});
el('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  void connect(!roomInput.value.trim());
});
el('build-mode').addEventListener('click', () => {
  selectedItem = null;
  mode = 'build';
  updateUI();
});
el('inspect-mode').addEventListener('click', () => {
  selectedItem = null;
  mode = 'inspect';
  updateUI();
});
el('clear-inspection').addEventListener('click', () => {
  inspectionPinned = false;
  inspectedCell = null;
  refreshInspection();
});
el('sell-selected').addEventListener('click', () => {
  const tower =
    inspectedCell &&
    snapshot?.towers.find(
      (tower) => tower.x === inspectedCell![0] && tower.y === inspectedCell![1],
    );
  if (tower && tower.seatId === ownSeat()?.id) send({ type: 'sellTower', towerId: tower.id });
});
el('upgrade-selected').addEventListener('click', () => {
  const button = el<HTMLButtonElement>('upgrade-selected');
  const tower = snapshot?.towers.find((value) => value.id === button.dataset.towerId);
  if (!button.disabled && inspectionPinned && tower && tower.seatId === ownSeat()?.id)
    send({ type: 'upgradeTower', towerId: tower.id });
});
el('hide-rewards').addEventListener('click', () => {
  dismissedRewardKey = el('reward-panel').dataset.displayKey ?? '';
  updateUI();
  el('open-rewards').focus();
});
el('reroll-reward').addEventListener('click', () => {
  const button = el<HTMLButtonElement>('reroll-reward');
  const seat = ownSeat();
  const offer = snapshot?.progression.find((p) => p.seatId === seat?.id)?.offer;
  if (button.disabled || !seat || !offer || button.dataset.offerId !== offer.id) return;
  const commandId = send({ type: 'rerollReward', offerId: offer.id });
  if (commandId) {
    pendingReroll = { offerKey: el('reward-panel').dataset.displayKey ?? '', commandId };
    updateUI();
  }
});
el('open-rewards').addEventListener('click', () => {
  dismissedRewardKey = '';
  updateUI();
});
el('sell-mode').addEventListener('click', () => {
  selectedItem = null;
  mode = 'sell';
  updateUI();
});
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tower-type]'))
  button.addEventListener('click', () => {
    selectedTower = button.dataset.towerType as TowerType;
    selectedItem = null;
    mode = 'build';
    updateUI();
  });
el('inspect-cell').addEventListener('click', () => {
  inspectionPinned = true;
  inspectedCell = [
    Number(el<HTMLInputElement>('cell-x').value),
    Number(el<HTMLInputElement>('cell-y').value),
  ];
  if (selectedItem) cellAction(...inspectedCell);
  refreshInspection();
});
el('reset-view').addEventListener('click', () => board.resetView());
el('toggle-overview').addEventListener('click', () => {
  board.setOverview(!board.isOverview);
  updateUI();
});
el('start-match').addEventListener('click', () => send({ type: 'startMatch' }));
el('start-wave').addEventListener('click', () => send({ type: 'startWave' }));
el('rematch').addEventListener('click', () => send({ type: 'resetMatch' }));
el('spectate').addEventListener('click', () => send({ type: 'releaseSeat' }));
el('room-capacity').addEventListener('change', () =>
  send({
    type: 'setCapacity',
    count: Number(el<HTMLSelectElement>('room-capacity').value),
  }),
);
el('cell-form').addEventListener('submit', (e) => {
  e.preventDefault();
  cellAction(
    Number(el<HTMLInputElement>('cell-x').value),
    Number(el<HTMLInputElement>('cell-y').value),
  );
});
el('copy-link').addEventListener('click', async () => {
  const input = el<HTMLInputElement>('invite-link');
  try {
    await navigator.clipboard.writeText(input.value);
    setStatus('Invitation copied.');
  } catch {
    input.focus();
    input.select();
    setStatus('Select and copy the invitation link.');
  }
});
el('retry').addEventListener('click', () => {
  attempt = 0;
  void connect(false, false, true);
});
el('fresh-join').addEventListener('click', () => {
  attempt = 0;
  void connect(false, true);
});
el('refresh-game').addEventListener('click', () => location.reload());
async function returnToWelcome() {
  gameAudio.resetBaseline();
  stopped = true;
  generation++;
  clearTimeout(retryTimer);
  clearPending();
  const active = room;
  room = null;
  connected = false;
  connecting = false;
  el<HTMLButtonElement>('create-room').disabled = false;
  el<HTMLButtonElement>('join-room').disabled = false;
  const previousRoom = snapshot?.roomId ?? roomInput.value;
  writeStorage(tokenKey(previousRoom), null);
  writeStorage(bootKey(previousRoom), null);
  roomInput.value = '';
  snapshot = null;
  welcome = null;
  closeGameMenus();
  document.body.classList.remove('in-game');
  inspectedCell = null;
  inspectionPinned = false;
  dismissedRewardKey = '';
  renderKey = '';
  selectedItem = null;
  recoveryMessage = '';
  el('room-screen').hidden = true;
  el('welcome-screen').hidden = false;
  connectionLabel('Not connected');
  el('recovery').hidden = true;
  history.replaceState(null, '', location.pathname);
  setStatus('You left the camp. Its defenses remain for the next player.');
  if (active) await active.leave();
  await loadMaps();
  el('create-room').focus();
}
el('leave-room').addEventListener('click', () => void returnToWelcome());
el('new-camp').addEventListener('click', () => {
  void returnToWelcome().then(() =>
    setStatus('Choose a map and create a camp, or join a new invitation.'),
  );
});
if (roomFromURL && readStorage(tokenKey(roomFromURL)) && nameInput.value)
  void connect(false, false, true);
void loadMaps();
window.addEventListener('online', () => {
  if (!stopped && !connected && !connecting && roomInput.value) void connect(false, false, true);
});

el('cancel-item').addEventListener('click', () => {
  selectedItem = null;
  updateUI();
});
window.addEventListener('keydown', (event) => {
  if (document.querySelector('.game-dialog[open]')) return;
  if (event.key === 'Escape' && selectedItem) {
    selectedItem = null;
    updateUI();
  }
});
