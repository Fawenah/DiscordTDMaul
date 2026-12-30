import { towerTypeUpgradeMarkup } from './tower-type-upgrades.ts';
import { villageWarsMarkup } from './village-wars-ui.ts';
import {
  DEFAULT_KILL_BOUNTY,
  ENEMY_DEFINITIONS,
  TOWER_DEFINITIONS,
  TOWER_TYPES,
  REWARD_REROLLS_PER_RUN,
} from '@woodland/contracts';

const closeButton =
  '<button type="button" data-close-dialog aria-label="Close menu">Close · Esc</button>';

export const gameMarkup = `
<section id="room-screen" class="game-shell" hidden>
  <header class="game-heading">
    <div><span class="eyebrow">Woodland Maul</span><h1 id="map-name">The Long Glade</h1></div>
    <span id="phase" class="badge">Preparing</span>
    <nav class="game-nav" aria-label="Game menus">
      <button id="open-camp" aria-haspopup="dialog" aria-controls="camp-dialog">Camp & friends</button>
      <button id="open-paths" aria-haspopup="dialog" aria-controls="paths-dialog">Evolutions</button>
      <button id="open-upgrades" aria-haspopup="dialog" aria-controls="upgrades-dialog">Run upgrades</button>
      <button id="open-guide" aria-haspopup="dialog" aria-controls="guide-dialog">Guide</button>
      <button id="open-sound" aria-haspopup="dialog" aria-controls="sound-dialog">Sound</button>
    </nav>
    <span id="game-connection" class="connection">Not connected</span>
  </header>
  <div class="game-hud">
    <div class="battle-hud" aria-label="Match status">
      <div><span id="lives-label">Village lives</span><strong id="lives">12 lives</strong><progress id="life-bar" max="12" value="12" aria-label="Village lives"></progress></div>
      <div><span id="wave-label">Wave</span><strong id="wave-number">0 / 15</strong></div>
      <div><span>On the path</span><strong id="enemy-count">0</strong><small id="incoming">0 incoming</small></div>
      <div><span>Defeated / escaped</span><strong id="score">0 / 0</strong></div>
    </div>
    <div class="player-hud"><span id="your-role">Spectating</span><strong id="gold-value">—</strong></div>
  </div>
  <section id="lane-scoreboard" class="lane-scoreboard" aria-label="Competitive lanes" hidden><strong>Competitive · last lane standing</strong><div id="lane-standings"></div></section>
  <div class="wave-controls">
    <button id="start-match" class="primary">Start match</button><button id="start-wave" class="primary" hidden>Start wave 1</button><button id="rematch" class="primary" hidden>Start rematch</button>
    <p id="match-notice" role="status" aria-live="polite">Build your defenses, then start the match.</p>
    <button id="open-encounter" aria-haspopup="dialog" aria-controls="encounter-dialog">Wave briefing</button><strong id="wave-timer" hidden></strong><button id="open-rewards" aria-controls="reward-panel" aria-expanded="false" hidden>Choose reward</button>
  </div>
  <div class="game-stage">
    <div class="board-wrap"><div id="board"></div><span class="board-hint">Click to build · scroll to zoom</span></div>
    <section id="inspection-panel" class="inspection-panel" aria-label="Selected tower" hidden>
      <div class="panel-heading"><h2>On the grid</h2><button id="clear-inspection" aria-label="Close tower details">×</button></div>
      <div id="tower-inspection" class="tower-inspection" aria-label="Tower inspection"></div>
      <section id="tower-upgrade" class="tower-upgrade" aria-label="Individual tower upgrade" hidden><p id="tower-upgrade-preview"></p><button id="upgrade-selected">Upgrade tower</button><p id="tower-upgrade-reason" class="muted"></p></section>
      <button id="sell-selected" hidden>Sell tower</button>
    </section>
    <section id="reward-panel" class="reward-panel" aria-label="Wave rewards" hidden>
      <div class="panel-heading"><h2 id="reward-heading">Choose a run upgrade</h2><strong id="reward-countdown"></strong><button id="hide-rewards" aria-label="Hide reward cards">Later</button></div>
      <div class="reward-actions"><button id="reroll-reward" type="button" disabled>Reroll</button><small id="reroll-help">${REWARD_REROLLS_PER_RUN} rerolls per run, shared between cards and boss rewards. Rerolling keeps the same deadline.</small></div>
      <p id="reward-notice"></p><div id="reward-choices" class="reward-choices"></div>
    </section>
  </div>
  <section class="game-dock" aria-label="Build and inventory">
    <div class="dock-toolbar toolbar" role="group" aria-label="Map tools">
      <button id="build-mode" aria-pressed="true">Build · 20 gold</button><button id="inspect-mode" aria-pressed="false">Inspect</button><button id="sell-mode" aria-pressed="false">Sell tower</button><button id="reset-view">Reset view</button><button id="toggle-overview" type="button" aria-pressed="false" disabled>Show full map</button>
      <button id="open-grid" aria-haspopup="dialog" aria-controls="grid-dialog">Grid tools</button><span class="dock-tip">Select a tower, then a tile in your zone.</span>
    </div>
    ${villageWarsMarkup}
    <div class="dock-content">
      <div class="tower-picker"><div class="tower-buttons" role="group" aria-label="Tower types">${TOWER_TYPES.map((type) => `<div class="tower-choice"><button type="button" class="tower-button" data-tower-type="${type}" aria-pressed="${type === 'watchtower'}" aria-describedby="tower-description"><span class="tower-icon ${type}" aria-hidden="true"></span><span class="tower-name">${TOWER_DEFINITIONS[type].name}</span><span class="tower-price">${TOWER_DEFINITIONS[type].cost} gold</span><span class="tower-role">${TOWER_DEFINITIONS[type].role}</span><span class="tower-attributes"></span></button>${towerTypeUpgradeMarkup(type)}</div>`).join('')}</div><p id="tower-description" class="muted"></p></div>
      <section class="inventory" aria-label="Item storage"><h2>Item storage</h2><div id="item-storage"></div><div id="item-selection" role="status" aria-live="polite" hidden><p id="item-selection-hint"></p><button id="cancel-item" type="button">Cancel · Esc</button></div></section>
    </div>
  </section>
  <dialog id="camp-dialog" class="game-dialog" aria-labelledby="camp-heading">
    <header class="dialog-heading"><h2 id="camp-heading">Camp & friends</h2>${closeButton}</header>
    <p class="dialog-feedback" role="status" hidden></p><div class="camp-columns"><section><div class="panel-heading"><h3>A place for everyone</h3><span id="viewer-count" class="badge"></span></div><p class="muted">A seat keeps its towers, gold and upgrades. Take over and carry on.</p><div id="seats"></div><button id="spectate" class="wide">Release seat & spectate</button><div id="host-controls" hidden><label>Active seats<select id="room-capacity"></select></label></div></section>
    <section><h3>Invite a friend</h3><p id="camp-mode-help" class="muted">New arrivals spectate until they choose an available seat. The selected player count scales monster numbers and boss health, including empty seats, and locks when the match starts.</p><label>Invitation link<div class="invite"><input id="invite-link" readonly><button id="copy-link" type="button">Copy</button></div></label><p id="room-code" class="room-code"></p><button id="leave-room" class="danger wide">Leave camp</button></section></div>
  </dialog>
  <dialog id="paths-dialog" class="game-dialog" aria-labelledby="paths-heading">
    <header class="dialog-heading"><h2 id="paths-heading">Evolution tree</h2>${closeButton}</header>
    <details id="evolution-paths" open><summary>Evolution paths</summary><p id="evolution-seat" class="muted"></p><p class="muted">Follow a base tower to one of its two branches. Linked prerequisites lead to the required tower or evolution. Choose through boss rewards; each tower type keeps one branch for this run.</p><div class="path-legend" aria-label="Evolution states"><span data-path-state="selected">Selected</span><span data-path-state="available">Available in boss rewards</span><span data-path-state="missing">Requires a prerequisite</span><span data-path-state="locked">Other branch locked</span></div><div class="evolution-scroll" tabindex="0" role="region" aria-label="Evolution tree"><div id="evolution-tree"></div></div></details>
  </dialog>
  <dialog id="upgrades-dialog" class="game-dialog" aria-labelledby="upgrades-heading"><header class="dialog-heading"><h2 id="upgrades-heading">Run upgrades</h2>${closeButton}</header><p class="muted">Upgrades belong to the seat for this run. Replacements inherit them; rematch clears them.</p><div id="progression-summary"></div></dialog>
  <dialog id="encounter-dialog" class="game-dialog" aria-labelledby="encounter-heading"><header class="dialog-heading"><h2 id="encounter-heading">Wave briefing</h2>${closeButton}</header><p id="encounter-theme" class="eyebrow"></p><p id="encounter-description"></p><ul id="encounter-roster"></ul><h3>Know your visitors</h3><div class="creature-guide">${Object.entries(
    ENEMY_DEFINITIONS,
  )
    .map(
      ([species, definition]) =>
        `<p data-species="${species}"><strong>${definition.name}</strong> · ${definition.description}</p>`,
    )
    .join(
      '',
    )}</div><p class="muted">Stone shells mark armour, moss buds mark regeneration, and ember crests mark slow resistance. The hourglass, flame and snowflake above a creature show active slow, burning and freeze effects.</p></dialog>
  <dialog id="guide-dialog" class="game-dialog" aria-labelledby="guide-heading"><header class="dialog-heading"><h2 id="guide-heading">Defend the glade</h2>${closeButton}</header><h3>Your build zones</h3><div id="map-legend" class="map-legend" aria-label="Map build zones"></div><p>Golden rings mark entrances. The cottage is the village goal. Choose a tower and click your coloured tiles to build. Click a built tower to inspect it, or use Inspect to examine any tile. Sell mode removes your towers.</p><h3>Waves & rewards</h3><p id="guide-waves">Survive 15 waves through Meadow, Mosswood and Emberfall. Bosses guard waves 5, 10 and 15; defeating the final boss and its pack wins the run. Open Wave briefing to see incoming creatures and traits. Each escape costs shared lives. Blocked creatures quickly destroy towers. Final hits earn ${DEFAULT_KILL_BOUNTY} gold for the killing seat; completing a wave gives each active seat 20 bonus gold. Later waves begin automatically after ten seconds. Choose a card through the end of the following wave; missed choices are random. The first two bosses offer items or evolutions.</p><h3>Items & friends</h3><p>Select an item from storage, then click a compatible own tower. Sell its tower to move an item; destruction loses it. Use Camp & friends to invite, take or release a seat. Refresh reconnects; the run pauses when nobody controls a seat.</p><p id="effect-status" class="effect-status" hidden></p></dialog>
  <dialog id="sound-dialog" class="game-dialog" aria-labelledby="sound-heading"><header class="dialog-heading"><h2 id="sound-heading">Sounds of the glade</h2>${closeButton}</header><p id="sound-status" class="muted">Soft woodland effects. Sounds begin after your first interaction; preferences stay on this browser.</p><label class="sound-toggle"><input id="sound-muted" type="checkbox">Mute sound effects</label><label>Sound effects volume <output id="sound-volume-value">35%</output><input id="sound-volume" type="range" min="0" max="1" step="0.05" value="0.35"></label></dialog>
  <dialog id="grid-dialog" class="game-dialog" aria-labelledby="grid-heading"><header class="dialog-heading"><h2 id="grid-heading">Grid tools</h2>${closeButton}</header><p class="muted">Keyboard placement and development coordinates. Uses the currently selected tower, tool or item.</p><p class="dialog-feedback" role="status" hidden></p><form id="cell-form" class="cell-form" aria-label="Keyboard grid placement"><label>X<input id="cell-x" type="number" min="0" max="11" value="2" required></label><label>Y<input id="cell-y" type="number" min="0" max="19" value="12" required></label><button id="cell-action" type="submit">Place at cell</button><button id="inspect-cell" type="button">Inspect at cell</button></form><p id="grid-inspection" class="muted" aria-live="polite"></p></dialog>
</section>`;

/** Native dialogs provide focus containment and Escape handling without blocking the match. */
export function initializeGameMenus() {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[aria-haspopup="dialog"]')) {
    button.addEventListener('click', () => {
      const dialog = document.getElementById(
        button.getAttribute('aria-controls')!,
      ) as HTMLDialogElement;
      if (dialog.id === 'paths-dialog')
        document.querySelector<HTMLDetailsElement>('#evolution-paths')!.open = true;
      dialog.showModal();
    });
  }
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('.game-dialog')) {
    dialog.querySelector('[data-close-dialog]')!.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => {
      const bounds = dialog.getBoundingClientRect();
      if (
        event.target === dialog &&
        (event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom)
      )
        dialog.close();
    });
  }
}

export function closeGameMenus() {
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('.game-dialog[open]'))
    dialog.close();
}
