import { Client, type Room } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  ROOM_TYPE,
  type Action,
  type CommandResult,
  type Snapshot,
  type Welcome,
} from '@woodland/contracts';
import { Board } from './board.ts';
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
        <button id="create-room" class="primary" type="button">Create a camp</button>
        <p class="muted">Or join a friend’s camp:</p>
        <label>Room code<input id="room-input" name="room" maxlength="2048" placeholder="Paste a room code or invitation link" spellcheck="false"></label>
        <button id="join-room" type="button">Join camp</button>
      </form>
      <p class="notice">First playable foundation: shared rooms, seats, and tower placement. Enemies and waves are coming next.</p>
    </section>
    <section id="room-screen" hidden>
      <div class="room-heading"><div><span class="eyebrow">Your shared woodland</span><h1 id="map-name">The Long Glade</h1></div><span class="badge">Camp · building test</span></div>
      <div class="layout">
        <section aria-label="Map and building controls">
          <div class="toolbar"><button id="build-mode" aria-pressed="true">Build · 20 gold</button><button id="sell-mode" aria-pressed="false">Sell · 15 gold</button><button id="reset-view">Reset view</button><span class="muted" id="your-role">Spectating</span></div>
          <div class="board-wrap"><div id="board"></div><div class="board-caption"><span><i class="swatch green"></i>Village glade · <i class="swatch clay"></i>High meadow</span><span>Golden ring: spawn · cottage: goal · scroll to zoom</span></div></div>
          <form id="cell-form" class="cell-form" aria-label="Keyboard grid placement"><span class="muted">Grid cell</span><label>X<input id="cell-x" type="number" min="0" max="11" value="2" required></label><label>Y<input id="cell-y" type="number" min="0" max="19" value="12" required></label><button id="cell-action" type="submit">Place at cell</button><span class="muted">Click the map or enter coordinates.</span></form>
        </section>
        <aside class="sidebar">
          <section class="panel"><div class="panel-heading"><h2>A place for everyone</h2><span id="viewer-count" class="badge"></span></div><p class="muted">A seat keeps its towers and gold when its player leaves. Take over and carry on.</p><div id="seats"></div><button id="spectate" class="wide">Release seat & spectate</button><div id="host-controls" hidden><label>Active seats<select id="room-capacity"><option value="1">Solo · downstream only</option><option value="2">Two friends</option></select></label></div></section>
          <section class="panel"><span class="eyebrow">Better together</span><h2>Invite a friend</h2><p class="muted">New arrivals spectate until they choose an available seat.</p><label>Invitation link<div class="invite"><input id="invite-link" readonly><button id="copy-link" type="button">Copy</button></div></label><p id="room-code" class="room-code"></p><button id="leave-room" class="danger wide">Leave camp</button></section>
          <p class="notice">This camp has no combat yet. Build in your zone, refresh to reconnect, or release a seat for a friend to inherit. Matches are kept in server memory.</p>
        </aside>
      </div>
    </section>
    <div id="status" class="status" role="status" aria-live="polite"></div>
    <div id="recovery" class="toolbar" hidden><button id="retry">Retry connection</button><button id="fresh-join">Join as a new spectator</button></div>
  </main>
  <footer>Small beginnings, winding paths.<span>Multiplayer foundation · v0.1</span></footer>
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
let renderKey = '';
const pending = new Map<string, ReturnType<typeof setTimeout>>();
const endpoint = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}${import.meta.env.DEV ? '/multiplayer' : ''}`;
const sdk = new Client(endpoint);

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

const board = new Board(el('board'), (x, y) => {
  el<HTMLInputElement>('cell-x').value = String(x);
  el<HTMLInputElement>('cell-y').value = String(y);
  cellAction(x, y);
});

function cellAction(x: number, y: number) {
  if (mode === 'build') send({ type: 'placeTower', x, y });
  else {
    const tower = snapshot?.towers.find((t) => t.x === x && t.y === y);
    if (tower) send({ type: 'sellTower', towerId: tower.id });
    else setStatus('Choose one of your towers to sell.', true);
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
  for (const id of ['build-mode', 'sell-mode', 'cell-action', 'cell-x', 'cell-y', 'spectate'])
    (el(id) as HTMLButtonElement | HTMLInputElement).disabled = !usable;
  el('your-role').textContent = seat
    ? `You · ${seat.label} · ${seat.gold} gold`
    : 'You · Spectating';
  el('build-mode').setAttribute('aria-pressed', String(mode === 'build'));
  el('sell-mode').setAttribute('aria-pressed', String(mode === 'sell'));
  el('cell-action').textContent = mode === 'build' ? 'Place at cell' : 'Sell at cell';
  el('recovery').hidden = connected || connecting;
  if (!snapshot) return;
  el('welcome-screen').hidden = true;
  el('room-screen').hidden = false;
  el('map-name').textContent = snapshot.map.name;
  el<HTMLInputElement>('cell-x').max = String(snapshot.map.width - 1);
  el<HTMLInputElement>('cell-y').max = String(snapshot.map.height - 1);
  board.update(snapshot, usable ? seat!.id : null, mode);
  const host = welcome?.participantId === snapshot.hostId;
  el('host-controls').hidden = !host;
  el<HTMLSelectElement>('room-capacity').value = String(snapshot.activeSeatCount);
  el<HTMLSelectElement>('room-capacity').disabled = !connected;
  const spectators = snapshot.participants.filter(
    (p) => p.connected && !snapshot!.seats.some((s) => s.controllerId === p.id),
  );
  el('viewer-count').textContent = `${spectators.length} watching`;
  const key = JSON.stringify([snapshot.seats, snapshot.towers, connected, welcome?.participantId]);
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
el('join-room').addEventListener('click', () => {
  void connect();
});
el('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  void connect(!roomInput.value.trim());
});
el('build-mode').addEventListener('click', () => {
  mode = 'build';
  updateUI();
});
el('sell-mode').addEventListener('click', () => {
  mode = 'sell';
  updateUI();
});
el('reset-view').addEventListener('click', () => board.resetView());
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
window.addEventListener('online', () => {
  if (!stopped && !connected && !connecting && roomInput.value) void connect(false, false, true);
});
