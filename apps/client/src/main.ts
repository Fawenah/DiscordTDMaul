import { Client, type Room } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  DEFAULT_KILL_BOUNTY,
  ROOM_TYPE,
  TOWER_TYPES,
  TOWER_DEFINITIONS,
  CARD_DEFINITIONS,
  ITEM_DEFINITIONS,
  VARIANT_DEFINITIONS,
  SIMULATION_STEP,
  RARITY_DEFINITIONS,
  type RewardChoice,
  type VariantId,
  type TowerType,
  type Action,
  type CommandResult,
  type Snapshot,
  type Welcome,
  type MapCatalog,
  type MapSummary,
} from '@woodland/contracts';
import { Board } from './board.ts';
import { buildStats } from './build-stats.ts';
import { enemyStatusEffects } from './status-effects.ts';
import './style.css';

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
<div class="app">
  <header class="topbar">
    <div class="brand"><svg aria-hidden="true" viewBox="0 0 40 40" fill="none"><rect width="40" height="40" rx="12" fill="#416c56"/><path d="M20 6 8 25h8v9h8v-9h8L20 6Z" fill="#f7edce"/></svg><span>Woodland Maul<span class="eyebrow">A gathering in the glade</span></span></div>
    <span id="connection" class="connection">Not connected</span>
  </header>
  <main>
    <section id="welcome-screen" class="hero">
      <span class="eyebrow">Cooperative maze tower defense</span>
      <h1>A little woodland.<br>A shared defense.</h1>
      <p>Gather your friends, take a place in the glade, and build something together.</p>
      <form id="join-form" class="join-form">
        <label>Your name<input id="player-name" name="name" maxlength="24" required autocomplete="nickname" placeholder="A woodland wanderer"></label>
        <label>Active seats<select id="capacity"><option value="2">Two friends</option><option value="1">Solo · village glade</option></select></label>
        <label>Map for new camp<select id="map-select" disabled><option>Loading maps…</option></select></label>
        <p id="map-summary" class="muted" aria-live="polite"></p><button id="retry-maps" type="button" hidden>Reload maps</button>
        <button id="create-room" class="primary" type="button" disabled>Create a camp</button>
        <p class="muted">Or join a friend’s camp:</p>
        <label>Room code<input id="room-input" name="room" maxlength="2048" placeholder="Paste a room code or invitation link" spellcheck="false"></label>
        <button id="join-room" type="button">Join camp</button>
      </form>
      <p class="notice">Eleven waves. One shared village. Plan your evolution paths and earn items or tower evolutions after bosses at waves 5 and 10. Build winding paths — blocked creatures break through defenses.</p>
    </section>
    <section id="room-screen" hidden>
      <div class="room-heading"><div><span class="eyebrow">Your shared woodland</span><h1 id="map-name">The Long Glade</h1></div><span id="phase" class="badge">Preparing</span></div>
      <div class="layout">
        <section aria-label="Map and building controls">
          <div class="battle-hud" aria-label="Match status"><div><span>Village lives</span><strong id="lives">12 / 12</strong><progress id="life-bar" max="12" value="12" aria-label="Village lives"></progress></div><div><span>Wave</span><strong id="wave-number">0 / 11</strong></div><div><span>On the path</span><strong id="enemy-count">0</strong><small id="incoming">0 incoming</small></div><div><span>Defeated / escaped</span><strong id="score">0 / 0</strong></div></div>
          <div class="wave-controls"><button id="start-match" class="primary">Start match</button><button id="start-wave" class="primary" hidden>Start wave 1</button><button id="rematch" class="primary" hidden>Start rematch</button><p id="match-notice" role="status" aria-live="polite">Build your defenses, then start the match.</p></div>
          <section id="reward-panel" class="reward-panel" aria-label="Wave rewards" hidden><div class="panel-heading"><h2 id="reward-heading">Choose a run upgrade</h2><strong id="reward-countdown"></strong></div><p id="reward-notice"></p><div id="reward-choices" class="reward-choices"></div></section>
          <div class="toolbar"><button id="build-mode" aria-pressed="true">Build · 20 gold</button><button id="sell-mode" aria-pressed="false">Sell · 15 gold</button><button id="reset-view">Reset view</button><span class="muted" id="your-role">Spectating</span></div>
          <div class="tower-picker"><div class="tower-buttons" role="group" aria-label="Tower types">${TOWER_TYPES.map((type) => `<button type="button" class="tower-button" data-tower-type="${type}" aria-pressed="${type === 'watchtower'}" aria-describedby="tower-description"><span class="tower-icon ${type}" aria-hidden="true"></span><span class="tower-name">${TOWER_DEFINITIONS[type].name}</span><span class="tower-price">${TOWER_DEFINITIONS[type].cost} gold</span><span class="tower-role">${TOWER_DEFINITIONS[type].role}</span><span class="tower-attributes"></span></button>`).join('')}</div><p id="tower-description" class="muted"></p></div>
          <div class="board-wrap"><div id="board"></div><div class="board-caption"><div class="map-legend" aria-label="Map build zones"><span><i class="swatch green"></i>Player 1 · Village glade</span><span id="legend-high-meadow"><i class="swatch clay"></i>Player 2 · High meadow</span><span><i class="swatch no-build"></i>Striped grey · No building</span><span><i class="swatch wall"></i>Raised stone · Permanent wall</span></div><span>Golden ring: spawn · cottage: goal · scroll to zoom</span></div></div>
          <form id="cell-form" class="cell-form" aria-label="Keyboard grid placement"><span class="muted">Grid cell</span><label>X<input id="cell-x" type="number" min="0" max="11" value="2" required></label><label>Y<input id="cell-y" type="number" min="0" max="19" value="12" required></label><button id="cell-action" type="submit">Place at cell</button><button id="inspect-cell" type="button">Inspect at cell</button><span class="muted">Click the map or enter coordinates.</span></form>
          <p id="effect-status" class="effect-status" hidden></p>
          <div id="tower-inspection" class="tower-inspection" aria-label="Tower inspection">Hover a tower or inspect a grid cell to see its current effects.</div>
        </section>
        <aside class="sidebar">
          <section class="panel"><h2>Item storage</h2><p class="muted">Select an item, then click one of your compatible towers. Sell its tower to move an equipped item; destruction loses it.</p><div id="item-storage"></div><div id="item-selection" role="status" aria-live="polite" hidden><p id="item-selection-hint"></p><button id="cancel-item" type="button">Cancel item selection · Esc</button></div><h2>Run upgrades</h2><p class="muted">Upgrades belong to the seat for this run. Replacements inherit them; rematch clears them.</p><div id="progression-summary"></div></section>
          <section class="panel"><div class="panel-heading"><h2>A place for everyone</h2><span id="viewer-count" class="badge"></span></div><p class="muted">A seat keeps its towers and gold when its player leaves. Take over and carry on.</p><div id="seats"></div><button id="spectate" class="wide">Release seat & spectate</button><div id="host-controls" hidden><label>Active seats<select id="room-capacity"><option value="1">Solo · downstream only</option><option value="2">Two friends</option></select></label></div></section>
          <section class="panel"><span class="eyebrow">Better together</span><h2>Invite a friend</h2><p class="muted">New arrivals spectate until they choose an available seat.</p><label>Invitation link<div class="invite"><input id="invite-link" readonly><button id="copy-link" type="button">Copy</button></div></label><p id="room-code" class="room-code"></p><button id="leave-room" class="danger wide">Leave camp</button></section>
          <p class="notice">Each escape costs one shared life. Survive all waves to win. After wave 1, the next wave starts automatically after ten seconds. Choose a reward through the end of the following wave; missed choices are random. Boss rewards offer an item or tower evolution. Evolutions lock the other path for that tower type in your seat this run. Store items, then select an item and click its tower. Final hits earn ${DEFAULT_KILL_BOUNTY} gold for the killing tower's seat. Completing a wave gives every active seat 20 bonus gold. Refresh to reconnect; release a seat for a friend to inherit.</p>
        </aside>
      </div>
      <section class="panel evolution-panel"><details id="evolution-paths"><summary>Evolution paths</summary><p id="evolution-seat" class="muted"></p><p class="muted">Follow a base tower to one of its two branches. Linked prerequisites lead to the required tower or evolution. Choose evolutions through boss rewards; each tower type keeps one branch for this run.</p><div class="path-legend" aria-label="Evolution states"><span data-path-state="selected">Selected</span><span data-path-state="available">Available in boss rewards</span><span data-path-state="missing">Requires a prerequisite</span><span data-path-state="locked">Other branch locked</span></div><div class="evolution-scroll" tabindex="0" role="region" aria-label="Evolution tree"><div id="evolution-tree"></div></div></details></section>
    </section>
    <div id="status" class="status" role="status" aria-live="polite"></div>
    <div id="recovery" class="toolbar" hidden><button id="retry">Retry connection</button><button id="fresh-join">Join as a new spectator</button></div>
  </main>
  <footer>Small beginnings, winding paths.<span>Cooperative defense · v0.2</span></footer>
</div>`;

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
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
let mode: 'build' | 'sell' = 'build';
let selectedTower: TowerType = 'watchtower';
let inspectedCell: [number, number] | null = null;
let renderKey = '';
let rewardKey = '';
let progressionKey = '';
let storageKey = '';
let evolutionKey = '';
let selectedItem: { id: string; seatId: number; match: string } | null = null;
const pending = new Map<string, ReturnType<typeof setTimeout>>();
const endpoint = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}${import.meta.env.DEV ? '/multiplayer' : ''}`;
const sdk = new Client(endpoint);
let availableMaps: MapSummary[] = [];

function updateMapChoice() {
  const map = availableMaps.find((entry) => entry.id === el<HTMLSelectElement>('map-select').value);
  if (!map) return;
  el('map-summary').textContent =
    `${map.width} × ${map.height} grid · ${map.supportedPlayerCounts.join(' or ')} active players`;
  const capacity = el<HTMLSelectElement>('capacity');
  for (const option of capacity.options)
    option.disabled = !map.supportedPlayerCounts.includes(Number(option.value));
  if (!map.supportedPlayerCounts.includes(Number(capacity.value)))
    capacity.value = String(map.supportedPlayerCounts[0]);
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
    picker.replaceChildren();
    for (const map of availableMaps) {
      const option = document.createElement('option');
      option.value = map.id;
      option.textContent = map.name;
      picker.append(option);
    }
    picker.value = catalog.defaultMapId;
    if (!picker.value) picker.selectedIndex = 0;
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
function setStatus(message: string, error = false) {
  el('status').textContent = message;
  el('status').classList.toggle('error', error);
}
function connectionLabel(text: string) {
  el('connection').textContent = text;
  el('connection').className = `connection ${connected ? 'connected' : 'disconnected'}`;
}
function ownSeat() {
  return snapshot?.seats.find((s) => s.controllerId === welcome?.participantId) ?? null;
}
function clearPending() {
  for (const timer of pending.values()) clearTimeout(timer);
  pending.clear();
}

const board = new Board(
  el('board'),
  (x, y) => {
    el<HTMLInputElement>('cell-x').value = String(x);
    el<HTMLInputElement>('cell-y').value = String(y);
    inspectedCell = [x, y];
    cellAction(x, y);
  },
  (x, y) => {
    inspectedCell = [x, y];
    refreshInspection();
  },
);

function cellAction(x: number, y: number) {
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
  if (mode === 'build') send({ type: 'placeTower', x, y, towerType: selectedTower });
  else {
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
  if (!tower) {
    panel.textContent = inspectedCell
      ? `Cell ${inspectedCell.join(', ')} · ${cellAreaDescription(...inspectedCell)}`
      : 'Hover a tower or inspect a grid cell to see its current effects.';
    el('sell-mode').textContent = 'Sell · 15 gold';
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
          ? `Slows creatures by ${Math.round(stats.slowPercent * 100)}% while in range · strongest slow only${tower.variant === 'wide-dew' ? ' · 6 fire damage per second' : ' · no direct damage'}`
          : `Nearby attack towers in ${owner} attack ${Math.round(stats.auraPercent * 100)}% faster${stats.auraDamagePercent ? ` · +${Math.round(stats.auraDamagePercent * 100)}% damage aura` : ''}${stats.auraIncomePercent ? ` · +${Number((stats.auraIncomePercent * 100).toFixed(1))}% kill bounty aura` : ''} · strongest of each aura only`;
  const refund = Math.floor(definition.cost * 0.75);
  panel.textContent = `${tower.variant ? VARIANT_DEFINITIONS[tower.variant].name : definition.name} · ${owner} · cell ${tower.x}, ${tower.y} · ${Math.round(tower.health)} / ${Math.round(stats.maxHealth)} health (base ${definition.health}) · range ${stats.range.toFixed(2)} (base ${definition.range}) · ${effects}${tower.variant ? ` · ${VARIANT_DEFINITIONS[tower.variant].description}` : ''} · ${tower.type === 'wall' ? 'No item slots' : tower.item ? `Item: ${ITEM_DEFINITIONS[tower.item].name} · ${ITEM_DEFINITIONS[tower.item].description} · returned to storage on sale; lost on destruction` : 'No item equipped'} · sell refund ${refund} gold`;
  el('sell-mode').textContent = `Sell · ${refund} gold`;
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
      !stored?.some((item) => item.id === selectedItem!.id))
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
        name.textContent = `${definition.name} ? ${snapshot.seats.find((s) => s.id === progression.seatId)?.label ?? `Seat ${progression.seatId + 1}`}`;
        const description = document.createElement('span');
        description.textContent = definition.description;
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
  el('reward-panel').dataset.expiresAfterWave = String(offer?.expiresAfterWave ?? '');
  const intermission = snapshot.phase === 'betweenWaves' && snapshot.wave > 0;
  el('reward-panel').hidden = !intermission && !offer;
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
  const key = `${snapshot.roomId}:${snapshot.matchId}:${seat?.id ?? 'spectator'}:${offer?.id ?? 'none'}:${offer?.choices.map((choice) => choice.id).join(',')}`;
  if (key !== rewardKey) {
    rewardKey = key;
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
      description.textContent = definition.description;
      const targetHint = document.createElement('small');
      targetHint.className = 'reward-target-hint';
      targetHint.textContent =
        choice.kind === 'item'
          ? 'Select this reward, then choose its storage button and a tower.'
          : '';
      button.append(category, name, description, targetHint);
      button.addEventListener('click', () => {
        send({ type: 'chooseReward', offerId: offer!.id, choiceId: choice.id });
      });
      el('reward-choices').append(button);
    }
  }
  for (const button of el('reward-choices').querySelectorAll<HTMLButtonElement>('button'))
    button.disabled = !connected || !seat || !!snapshot.simulationError;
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
      section.append(heading, cards, paths, last);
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
    const stats = buildStats(type, ownProgression);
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
      setStatus('No response yet. Check your connection before trying again.', true);
    }, 5000),
  );
}

function updateUI() {
  const seat = ownSeat();
  const usable = connected && seat !== null;
  const terminal = snapshot?.phase === 'victory' || snapshot?.phase === 'defeat';
  const playable = usable && !terminal && !snapshot?.simulationError;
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
  el('your-role').textContent = seat
    ? `You · ${seat.label} · ${seat.gold} gold`
    : 'You · Spectating';
  el('build-mode').setAttribute('aria-pressed', String(!selectedItem && mode === 'build'));
  el('sell-mode').setAttribute('aria-pressed', String(!selectedItem && mode === 'sell'));
  el('cell-action').textContent = selectedItem
    ? 'Equip at cell'
    : mode === 'build'
      ? 'Place at cell'
      : 'Sell at cell';
  el('build-mode').textContent = `Build · ${TOWER_DEFINITIONS[selectedTower].cost} gold`;
  el('tower-description').textContent =
    `${TOWER_DEFINITIONS[selectedTower].role.toUpperCase()} · ${TOWER_DEFINITIONS[selectedTower].description} Button stats include your cards and evolution, before items or nearby auras.`;
  refreshInspection();
  el('recovery').hidden = connected || connecting;
  if (!snapshot) return;
  el('welcome-screen').hidden = true;
  el('room-screen').hidden = false;
  el('map-name').textContent = snapshot.map.name;
  const meadowLegend = el('legend-high-meadow');
  meadowLegend.classList.toggle('inactive-zone', snapshot.activeSeatCount === 1);
  meadowLegend.lastChild!.textContent =
    snapshot.activeSeatCount === 1
      ? 'High meadow · Inactive (no building)'
      : 'Player 2 · High meadow';
  el<HTMLInputElement>('cell-x').max = String(snapshot.map.width - 1);
  el<HTMLInputElement>('cell-y').max = String(snapshot.map.height - 1);
  updateProgression();
  const item = snapshot.progression
    .find((p) => p.seatId === seat?.id)
    ?.storage.find((entry) => entry.id === selectedItem?.id);
  board.update(
    snapshot,
    playable ? seat!.id : null,
    selectedItem ? 'equip' : mode,
    selectedTower,
    item?.itemId,
  );
  el('cell-action').textContent = selectedItem
    ? 'Equip at cell'
    : mode === 'build'
      ? 'Place at cell'
      : 'Sell at cell';
  el('build-mode').setAttribute('aria-pressed', String(!selectedItem && mode === 'build'));
  el('sell-mode').setAttribute('aria-pressed', String(!selectedItem && mode === 'sell'));
  const host = welcome?.participantId === snapshot.hostId;
  const phaseNames = {
    lobby: 'Preparing',
    betweenWaves: 'Between waves',
    wave: 'Wave in progress',
    victory: 'Victory',
    defeat: 'Defeat',
  };
  el('phase').textContent = phaseNames[snapshot.phase];
  el('phase').dataset.phase = snapshot.phase;
  el('lives').textContent = `${snapshot.lives} / ${snapshot.maxLives}`;
  el<HTMLProgressElement>('life-bar').max = snapshot.maxLives;
  el<HTMLProgressElement>('life-bar').value = snapshot.lives;
  el('wave-number').textContent = `${snapshot.wave} / ${snapshot.totalWaves}`;
  el('enemy-count').textContent = String(snapshot.enemies.length);
  const breaching = snapshot.enemies.filter((e) => e.state === 'attacking').length;
  el('incoming').textContent =
    `${snapshot.remainingToSpawn} incoming${breaching ? ` · ${breaching} breaching` : ''}`;
  el('score').textContent = `${snapshot.kills} / ${snapshot.leaks}`;
  el('start-match').hidden = snapshot.phase !== 'lobby';
  el<HTMLButtonElement>('start-match').disabled = !usable || !host;
  el('start-wave').hidden = snapshot.phase !== 'betweenWaves' || snapshot.wave > 0;
  el<HTMLButtonElement>('start-wave').disabled = !usable || !!snapshot.simulationError;
  el('start-wave').textContent = `Start wave ${snapshot.wave + 1}`;
  el('rematch').hidden = !terminal;
  el<HTMLButtonElement>('rematch').disabled = !usable || !host;
  const notice =
    snapshot.simulationError ??
    (!connected
      ? 'Disconnected. Reconnect to continue controlling your seat.'
      : snapshot.phase === 'victory'
        ? 'The village is safe. All waves defeated. The seated host can start a rematch.'
        : snapshot.phase === 'defeat'
          ? 'The village has fallen. The seated host can start a rematch.'
          : snapshot.paused && (snapshot.phase === 'wave' || snapshot.intermissionTicks > 0)
            ? 'Run paused — a player must take a seat to continue. Combat and reward countdown are frozen.'
            : snapshot.phase === 'lobby'
              ? 'Build your defenses. The seated host starts the match.'
              : snapshot.phase === 'betweenWaves'
                ? snapshot.wave === 0
                  ? 'Wave 1 is ready. Any seated player can send it.'
                  : `Wave ${snapshot.wave + 1} starts automatically after the reward countdown.`
                : snapshot.wave % 5 === 0
                  ? 'Boss wave! Defeat the woodland guardian for an item or a permanent tower evolution.'
                  : 'Creatures are on the path. Keep a route open, or prepare for a breach.');
  if (el('match-notice').textContent !== notice) el('match-notice').textContent = notice;
  el('match-notice').classList.toggle(
    'error',
    !!snapshot.simulationError || snapshot.phase === 'defeat',
  );
  el('host-controls').hidden = !host;
  el<HTMLSelectElement>('room-capacity').value = String(snapshot.activeSeatCount);
  el<HTMLSelectElement>('room-capacity').disabled = !connected || snapshot.phase !== 'lobby';
  const spectators = snapshot.participants.filter(
    (p) => p.connected && !snapshot!.seats.some((s) => s.controllerId === p.id),
  );
  el('viewer-count').textContent = `${spectators.length} watching`;
  const key = JSON.stringify([
    snapshot.seats,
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
      title.textContent = `${s.id === 0 ? '01' : '02'} · ${s.label}`;
      const occupant = document.createElement('p');
      occupant.className = 'seat-status';
      const remaining = s.reservedUntil
        ? Math.max(0, Math.ceil((s.reservedUntil - snapshot.serverTime) / 1000))
        : 0;
      occupant.textContent =
        s.status === 'available'
          ? 'Available · inherit this seat'
          : s.status === 'reserved'
            ? `${s.occupant} · reserved ${remaining}s`
            : `${s.occupant}${s.controllerId === welcome?.participantId ? ' · you' : ''}`;
      const stats = document.createElement('div');
      stats.className = 'stats';
      stats.textContent = `${s.gold} gold · ${snapshot.towers.filter((t) => t.seatId === s.id).length} towers`;
      card.append(title, occupant, stats);
      if (s.status === 'available') {
        const button = document.createElement('button');
        button.textContent = `Take ${s.label}`;
        button.disabled = !connected || seat !== null;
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
  connectionLabel(automatic ? 'Reconnecting…' : 'Connecting…');
  el('recovery').hidden = true;
  el<HTMLButtonElement>('create-room').disabled = true;
  el<HTMLButtonElement>('join-room').disabled = true;
  setStatus(automatic ? 'Finding your way back to camp…' : 'Opening the camp…');
  let joined: Room | null = null;
  try {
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
    writeStorage('woodland:name', name);
    const url = new URL(location.href);
    url.searchParams.set('room', roomId);
    history.replaceState(null, '', url);
    const active = joined;
    joined.onMessage<Welcome>('welcome', (value) => {
      if (room !== active) return;
      welcome = value;
      writeStorage(tokenKey(roomId), value.resumeToken);
      updateUI();
    });
    joined.onMessage<Snapshot>('snapshot', (value) => {
      if (room !== active) return;
      if (value.protocolVersion !== PROTOCOL_VERSION) {
        setStatus('Refresh to use the current game version.', true);
        return;
      }
      snapshot = value;
      updateUI();
    });
    joined.onMessage<CommandResult>('result', (value) => {
      if (room !== active) return;
      const timer = pending.get(value.id);
      if (timer) clearTimeout(timer);
      pending.delete(value.id);
      setStatus(value.message, !value.ok);
    });
    joined.onError((_code, message) => {
      if (room === active) setStatus(message ?? 'Connection error.', true);
    });
    joined.onLeave(() => {
      if (room !== active) return;
      room = null;
      connected = false;
      clearPending();
      connectionLabel(stopped ? 'Not connected' : 'Connection lost');
      updateUI();
      if (!stopped) scheduleReconnect();
    });
    joined.send('sync');
    connectionLabel('Connected to camp');
    setStatus('Welcome to camp. Choose a seat or watch your friends build.');
  } catch (error) {
    if (current !== generation) return;
    connected = false;
    connectionLabel('Unable to connect');
    setStatus(
      error instanceof Error ? error.message : 'Unable to join. The room may have expired.',
      true,
    );
    if (resumeToken && automatic) scheduleReconnect();
  } finally {
    if (current === generation) {
      connecting = false;
      el<HTMLButtonElement>('create-room').disabled = false;
      el<HTMLButtonElement>('join-room').disabled = false;
      updateUI();
    }
  }
}

function scheduleReconnect() {
  if (stopped || attempt >= 30) {
    setStatus(
      'Could not reconnect. Retry, or join as a new spectator if your reservation expired.',
      true,
    );
    el('recovery').hidden = false;
    return;
  }
  attempt++;
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    void connect(false, false, true);
  }, 2000);
}

el('create-room').addEventListener('click', () => {
  void connect(true);
});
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
  inspectedCell = [
    Number(el<HTMLInputElement>('cell-x').value),
    Number(el<HTMLInputElement>('cell-y').value),
  ];
  if (selectedItem) cellAction(...inspectedCell);
  refreshInspection();
});
el('reset-view').addEventListener('click', () => board.resetView());
el('start-match').addEventListener('click', () => send({ type: 'startMatch' }));
el('start-wave').addEventListener('click', () => send({ type: 'startWave' }));
el('rematch').addEventListener('click', () => send({ type: 'resetMatch' }));
el('spectate').addEventListener('click', () => send({ type: 'releaseSeat' }));
el('room-capacity').addEventListener('change', () =>
  send({
    type: 'setCapacity',
    count: Number(el<HTMLSelectElement>('room-capacity').value) as 1 | 2,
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
el('leave-room').addEventListener('click', async () => {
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
  if (snapshot) writeStorage(tokenKey(snapshot.roomId), null);
  snapshot = null;
  welcome = null;
  renderKey = '';
  el('room-screen').hidden = true;
  el('welcome-screen').hidden = false;
  connectionLabel('Not connected');
  el('recovery').hidden = true;
  history.replaceState(null, '', location.pathname);
  setStatus('You left the camp. Its defenses remain for the next player.');
  if (active) await active.leave();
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
  if (event.key === 'Escape' && selectedItem) {
    selectedItem = null;
    updateUI();
  }
});
