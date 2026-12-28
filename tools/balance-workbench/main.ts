import { Board } from '../../apps/client/src/board.ts';
import { seatColor } from '../../apps/client/src/seat-colors.ts';
import {
  TOWER_DEFINITIONS,
  CARD_DEFINITIONS,
  ITEM_DEFINITIONS,
  VARIANT_DEFINITIONS,
  getTowerUpgradeCost,
  getTowerUpgradePreview,
  getTowerRefund,
  type Action,
  type TowerType,
} from '@woodland/contracts';
import type { WorkbenchConfig, WorkbenchState } from '../../scripts/balance-workbench.ts';
import './style.css';

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
<header><h1>Balance workbench</h1><p>Local testing · control every active seat · 1000 test gold per seat before example defenses.</p></header>
<section class="controls" aria-label="Checkpoint controls">
<label>Checkpoint <select id="checkpoint"><option value="opening">Opening · wave 1</option><option value="boss">First boss · wave 5</option><option value="late">Late run · wave 11</option></select></label>
<label>Map <select id="map"></select></label><label>Active seats <select id="capacity"></select></label>
<label>Seed <input id="seed" type="number" value="42" min="0" max="4294967295" /></label>
<button id="load">Load checkpoint</button><button id="reset">Reset preset</button>
<button id="pause">Resume</button><label>Speed <select id="speed"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label>
<a href="/api/export" download="balance-diagnostic.json">Export diagnostic JSON</a>
</section>
<p class="note">Presets start with fresh cards/items and eight example towers per seat, not a reconstruction of earlier waves. Reset preset discards your changes and restores the loaded setup and seed. Intermissions remain ten simulated seconds. Support value cannot be judged by damage alone.</p>
<p id="status" role="status">Connecting…</p><p id="error" role="alert"></p>
<main><div id="board" aria-label="Game board"></div><aside>
<label>Control test seat <select id="seat"></select></label><p id="gold"></p>
<div id="towers" class="buttons" aria-label="Tower types"></div><button id="inspect">Inspect mode</button>
<form id="cell"><label>X <input id="x" type="number" value="1" /></label><label>Y <input id="y" type="number" value="12" /></label><button>Use cell</button></form>
<section aria-label="Tower inspection"><h2>Selected tower</h2><div id="inspection">Click a tower to inspect it.</div><button id="upgrade" disabled>Upgrade tower</button><button id="sell" disabled>Sell tower</button></section>
<section><h2>Rewards</h2><p>Choose through the end of the following wave; missed choices resolve automatically. Three rerolls per seat per run, shared by cards and boss rewards.</p><button id="reroll-reward" disabled>Reroll</button><div id="rewards"></div><h2>Item storage</h2><p>Select an item, then click a compatible empty-slot own tower.</p><div id="storage"></div><button id="cancel-item" hidden>Cancel item</button></section>
</aside></main>
<section id="results" aria-label="Balance results"><h2>Wave results</h2><div id="summary"></div><h2>Income by seat</h2><div id="seat-results"></div><h2>Damage and income by tower</h2><div id="tower-results"></div></section>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const select = (id: string) => el<HTMLSelectElement>(id);
const input = (id: string) => el<HTMLInputElement>(id);
const fmt = (n: number) => Number(n.toFixed(2)).toString();
let state: WorkbenchState | null = null;
let seat = 0;
let towerType: TowerType = 'watchtower';
let mode: 'build' | 'inspect' = 'inspect';
let selectedTower: string | null = null;
let itemInstance: string | null = null;
let busy = false;
let polling = false;
let keys = { maps: '', seats: '', rewards: '', storage: '' };
const board = new Board(el('board'), (x, y) => {
  void cell(x, y);
});
const error = (text: string) => {
  el('error').textContent = text;
};
const button = (label: string, handler: () => void) => {
  const node = document.createElement('button');
  node.textContent = label;
  node.onclick = handler;
  return node;
};
const options = (target: HTMLSelectElement, values: { value: string; label: string }[]) => {
  target.replaceChildren(
    ...values.map(({ value, label }) => {
      const option = new Option(label, value);
      return option;
    }),
  );
};
const table = (target: HTMLElement, headers: string[], rows: string[][]) => {
  const node = document.createElement('table');
  const head = node.createTHead().insertRow();
  for (const name of headers) {
    const th = document.createElement('th');
    th.textContent = name;
    head.append(th);
  }
  const body = node.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  target.replaceChildren(node);
};
function capacities() {
  const map = state?.maps.find((map) => map.id === select('map').value);
  options(
    select('capacity'),
    (map?.supportedPlayerCounts ?? [1]).map((n) => ({ value: `${n}`, label: `${n}` })),
  );
}
function inspection() {
  const tower = state?.snapshot.towers.find((tower) => tower.id === selectedTower);
  const upgrade = el<HTMLButtonElement>('upgrade');
  const sell = el<HTMLButtonElement>('sell');
  upgrade.disabled = sell.disabled = true;
  if (!tower || !state) {
    el('inspection').textContent = 'Click a tower to inspect it.';
    return;
  }
  const next = getTowerUpgradePreview(tower);
  const cost = getTowerUpgradeCost(tower.type, tower.level);
  const own = tower.seatId === seat;
  const stats = tower.stats;
  const lines = [
    `${TOWER_DEFINITIONS[tower.type].name} · seat ${tower.seatId + 1} · (${tower.x}, ${tower.y}) · level ${tower.level}`,
    `Damage ${fmt(stats.damage)}${next ? ` → ${fmt(next.damage)}` : ''} · range ${fmt(stats.range)}${next ? ` → ${fmt(next.range)}` : ''}`,
    `Slow ${fmt(stats.slowPercent * 100)}%${next ? ` → ${fmt(next.slowPercent * 100)}%` : ''} · speed aura ${fmt(stats.auraPercent * 100)}%${next ? ` → ${fmt(next.auraPercent * 100)}%` : ''}`,
    `Ability power ${fmt(stats.abilityPower)}${next ? ` → ${fmt(next.abilityPower)}` : ''} · item ${tower.item ? ITEM_DEFINITIONS[tower.item].name : 'none'}`,
  ];
  el('inspection').replaceChildren(
    ...lines.map((text) => {
      const p = document.createElement('p');
      p.textContent = text;
      return p;
    }),
  );
  upgrade.textContent =
    cost === null ? 'No further upgrade' : `Upgrade to level ${tower.level + 1} · ${cost} gold`;
  sell.textContent = `Sell tower · ${getTowerRefund(tower)} gold`;
  upgrade.disabled =
    !own ||
    next === null ||
    cost === null ||
    state.snapshot.seats[seat].gold < cost ||
    ['victory', 'defeat'].includes(state.snapshot.phase) ||
    state.snapshot.simulationError !== null;
  sell.disabled = !own || ['victory', 'defeat'].includes(state.snapshot.phase);
}
function render(next: WorkbenchState) {
  state = next;
  if (seat >= next.config.activeSeatCount) seat = 0;
  const mapsKey = JSON.stringify(next.maps);
  if (mapsKey !== keys.maps) {
    keys.maps = mapsKey;
    options(
      select('map'),
      next.maps.map((map) => ({ value: map.id, label: map.name })),
    );
    select('map').value = next.config.mapId;
    capacities();
    select('capacity').value = `${next.config.activeSeatCount}`;
  }
  const seatsKey = `${next.generation}:${next.config.activeSeatCount}`;
  if (seatsKey !== keys.seats) {
    keys.seats = seatsKey;
    options(
      select('seat'),
      next.snapshot.seats.map((s) => ({ value: `${s.id}`, label: s.label })),
    );
    select('seat').value = `${seat}`;
    select('checkpoint').value = next.config.checkpoint;
    select('map').value = next.config.mapId;
    capacities();
    select('capacity').value = `${next.config.activeSeatCount}`;
    input('seed').value = `${next.config.seed}`;
  }
  const s = next.snapshot;
  const life = s.seatLives.find((entry) => entry.seatId === seat);
  const lifeLabel =
    s.mode === 'competitive'
      ? `Lane ${seat + 1}: ${life?.lives ?? 0}/${life?.maxLives ?? 0} lives (${life?.status ?? 'inactive'})`
      : `${s.lives} shared lives`;
  el('status').textContent =
    `${next.paused ? 'Paused' : 'Running'} · ${next.speed}× · wave ${s.wave + next.waveOffset}/${s.mode === 'competitive' ? '∞' : 15} · ${s.waveInfo?.name ?? ''} · ${s.phase} · tick ${s.tick} · ${s.enemies.length} creatures · ${lifeLabel}`;
  el('status').dataset.tick = `${s.tick}`;
  el('pause').textContent = next.paused ? 'Resume' : 'Pause';
  select('speed').value = `${next.speed}`;
  el('gold').textContent = `Seat ${seat + 1}: ${s.seats[seat].gold} gold`;
  el('gold').style.borderColor = seatColor(seat);
  const progression = s.progression.find((p) => p.seatId === seat);
  const offer = progression?.offer;
  const reroll = el<HTMLButtonElement>('reroll-reward');
  reroll.textContent = `Reroll · ${progression?.rerollsRemaining ?? 0} left`;
  reroll.disabled =
    !offer ||
    !progression?.rerollsRemaining ||
    ['victory', 'defeat'].includes(s.phase) ||
    (s.mode === 'competitive' && life?.status !== 'alive');
  reroll.onclick = () => {
    if (offer && !reroll.disabled) void action({ type: 'rerollReward', offerId: offer.id });
  };
  const rewardKey = JSON.stringify([seat, offer]);
  if (rewardKey !== keys.rewards) {
    keys.rewards = rewardKey;
    el('rewards').replaceChildren(
      ...(offer?.choices.map((choice) => {
        const def =
          choice.kind === 'card'
            ? CARD_DEFINITIONS[choice.cardId]
            : choice.kind === 'item'
              ? ITEM_DEFINITIONS[choice.itemId]
              : VARIANT_DEFINITIONS[choice.variantId];
        return button(`${def.name} — ${def.description}`, () => {
          void action({ type: 'chooseReward', offerId: offer.id, choiceId: choice.id });
        });
      }) ?? [document.createTextNode('No pending reward.')]),
    );
  }
  const storageKey = JSON.stringify([seat, progression?.storage, itemInstance]);
  if (storageKey !== keys.storage) {
    keys.storage = storageKey;
    el('storage').replaceChildren(
      ...(progression?.storage.map((item) => {
        const b = button(ITEM_DEFINITIONS[item.itemId].name, () => {
          itemInstance = item.id;
          render(state!);
        });
        b.setAttribute('aria-pressed', `${item.id === itemInstance}`);
        b.title = ITEM_DEFINITIONS[item.itemId].description;
        return b;
      }) ?? []),
    );
  }
  el('cancel-item').hidden = itemInstance === null;
  const selectedItem = progression?.storage.find((item) => item.id === itemInstance)?.itemId;
  board.update(s, seat, selectedItem ? 'equip' : mode, towerType, selectedItem);
  inspection();
  const report = next.report;
  const waves = report?.waves ?? [];
  table(
    el('summary'),
    [
      'Wave',
      'State',
      'Seconds',
      'Damage',
      'Kills',
      'Leaks',
      'Lost lives',
      'Kill gold',
      'Wave gold',
    ],
    waves.map((wave) => [
      `${wave.wave + next.waveOffset}`,
      wave.completed
        ? 'Complete'
        : s.phase === 'defeat' && wave.wave === s.wave
          ? 'Defeat'
          : 'In progress',
      fmt(wave.ticks * 0.05),
      fmt(wave.damage),
      `${wave.kills}`,
      `${wave.leaks}`,
      `${wave.lifeDamage}`,
      `${wave.killGold}`,
      `${wave.waveGold}`,
    ]),
  );
  if (report?.truncated) {
    const warning = document.createElement('p');
    warning.textContent =
      'Diagnostic tower-record limit reached. Some tower detail is omitted; wave totals remain available.';
    el('summary').prepend(warning);
  }
  table(
    el('seat-results'),
    ['Wave', 'Seat', 'Kill gold', 'Wave gold'],
    waves.flatMap((wave) =>
      wave.seats.map((s) => [
        `${wave.wave + next.waveOffset}`,
        `${s.seatId + 1}`,
        `${s.killGold}`,
        `${s.waveGold}`,
      ]),
    ),
  );
  table(
    el('tower-results'),
    ['Wave', 'Tower', 'Seat', 'Type', 'Damage', 'Kills', 'Kill gold'],
    waves.flatMap((wave) =>
      wave.towers.map((tower) => [
        `${wave.wave + next.waveOffset}`,
        tower.towerId,
        `${tower.seatId + 1}`,
        TOWER_DEFINITIONS[tower.type].name,
        fmt(tower.damage),
        `${tower.kills}`,
        `${tower.killGold}`,
      ]),
    ),
  );
}
async function post(path: string, payload: Record<string, unknown>) {
  if (!state || busy) return;
  busy = true;
  error('');
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ generation: state.generation, ...payload }),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error ?? data.result?.message ?? 'Action rejected.');
    render(data.state ?? data);
  } catch (e) {
    error(e instanceof Error ? e.message : 'Request failed.');
  } finally {
    busy = false;
  }
}
const action = (action: Action) => post('/api/action', { seatId: seat, action });
async function cell(x: number, y: number) {
  input('x').value = `${x}`;
  input('y').value = `${y}`;
  const tower = state?.snapshot.towers.find((tower) => tower.x === x && tower.y === y);
  if (itemInstance) {
    if (!tower) {
      error('Select an own tower for this item.');
      return;
    }
    const item = itemInstance;
    await action({ type: 'equipItem', itemId: item, towerId: tower.id });
    if (!state?.snapshot.progression[seat].storage.some((stored) => stored.id === item))
      itemInstance = null;
  } else if (tower) selectedTower = tower.id;
  else if (mode === 'build') await action({ type: 'placeTower', towerType, x, y });
  else {
    selectedTower = null;
    error(
      `Cell (${x}, ${y}): ${state?.snapshot.map.buildZones.find((zone) => zone.tiles.some(([a, b]) => a === x && b === y))?.seatId === seat ? 'Your build zone' : 'Other zone or restricted terrain'}.`,
    );
  }
  if (state) render(state);
}
for (const [type, def] of Object.entries(TOWER_DEFINITIONS))
  el('towers').append(
    button(`${def.name} · ${def.cost}g`, () => {
      towerType = type as TowerType;
      mode = 'build';
      itemInstance = null;
      if (state) render(state);
    }),
  );
el('inspect').onclick = () => {
  mode = 'inspect';
  itemInstance = null;
  if (state) render(state);
};
el('cancel-item').onclick = () => {
  itemInstance = null;
  if (state) render(state);
};
el('cell').onsubmit = (event) => {
  event.preventDefault();
  void cell(Number(input('x').value), Number(input('y').value));
};
select('map').onchange = capacities;
select('seat').onchange = () => {
  seat = Number(select('seat').value);
  itemInstance = null;
  if (state) render(state);
};
el('pause').onclick = () => {
  void post('/api/control', { type: 'pause', paused: !state?.paused });
};
select('speed').onchange = () => {
  void post('/api/control', { type: 'speed', speed: Number(select('speed').value) });
};
el('upgrade').onclick = () => {
  if (selectedTower) void action({ type: 'upgradeTower', towerId: selectedTower });
};
el('sell').onclick = () => {
  if (selectedTower) void action({ type: 'sellTower', towerId: selectedTower });
};
function reset(config: WorkbenchConfig) {
  selectedTower = itemInstance = null;
  return post('/api/control', { type: 'reset', config });
}
el('reset').onclick = () => {
  if (state) void reset(state.config);
};
el('load').onclick = () => {
  void reset({
    checkpoint: select('checkpoint').value as WorkbenchConfig['checkpoint'],
    mapId: select('map').value,
    activeSeatCount: Number(select('capacity').value),
    seed: Number(input('seed').value),
  });
};
async function poll() {
  if (busy || polling) return;
  polling = true;
  const generation = state?.generation;
  try {
    const response = await fetch('/api/state');
    if (!response.ok) throw Error('Workbench unavailable.');
    const next = (await response.json()) as WorkbenchState;
    if (busy || (generation !== undefined && state?.generation !== generation)) return;
    if (state?.generation === next.generation && next.snapshot.tick < state.snapshot.tick) return;
    render(next);
  } catch (e) {
    error(e instanceof Error ? e.message : 'Connection failed.');
  } finally {
    polling = false;
  }
}
void poll();
setInterval(() => {
  void poll();
}, 100);
window.addEventListener('beforeunload', () => board.dispose());
