import { h, icon, api, toast, avatar, fmt, timeAgo } from './lib.js';
import { RENDERERS } from './games.js';

const root = document.getElementById('app');
const state = {
  me: null,
  socket: null,
  friends: [],
  unread: new Map(),
  games: null,
  table: null, // latest table:state payload for the open table
  openTableId: null,
  chatWith: null
};

/* ---------------- Boot ---------------- */
async function boot() {
  try {
    const { user } = await api('/api/me');
    state.me = user;
    connect();
    await loadFriends();
  } catch {
    state.me = null;
  }
  window.addEventListener('hashchange', route);
  route();
}

function connect() {
  if (state.socket) state.socket.disconnect();
  // eslint-disable-next-line no-undef
  const s = io({ withCredentials: true });
  state.socket = s;
  s.on('connect_error', (err) => { if (err.message === 'unauthorized') { state.me = null; route(); } });
  s.on('connect', () => { if (state.openTableId) s.emit('table:watch', state.openTableId, () => {}); });
  s.on('me:coins', ({ coins }) => { if (state.me) { state.me.coins = coins; updateCoins(); } });
  s.on('presence', ({ userId, online }) => {
    const f = state.friends.find((x) => x.id === userId);
    if (f) { f.online = online; if (currentRoute().name === 'friends') route(); }
  });
  s.on('friends:changed', async () => { await loadFriends(); if (currentRoute().name === 'friends') route(); });
  s.on('lobby:changed', () => { if (currentRoute().name === 'lobby') refreshLobby(); });
  s.on('dm:new', onDm);
  s.on('table:state', (payload) => {
    if (payload.table.id !== state.openTableId) return;
    state.table = payload;
    renderTable();
  });
  s.on('table:chat', ({ tableId, msg }) => {
    if (tableId !== state.openTableId || !state.table) return;
    state.table.chat.push(msg);
    appendTableChat(msg);
  });
  loadFriends();
}

function emit(event, payload) {
  return new Promise((resolve) => state.socket.emit(event, payload, (r) => resolve(r || {})));
}

async function loadFriends() {
  try { state.friends = (await api('/api/friends')).friends; } catch { state.friends = []; }
}

/* ---------------- Routing ---------------- */
function currentRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [name = 'home', arg] = parts;
  return { name, arg };
}

function route() {
  const r = currentRoute();
  if (state.openTableId && !(r.name === 'table' && r.arg === state.openTableId)) {
    emit('table:leave', state.openTableId);
    state.openTableId = null;
    state.table = null;
  }
  state.chatWith = r.name === 'chat' ? Number(r.arg) : null;
  if (!state.me) return mount(authView());
  const views = { home: homeView, lobby: lobbyView, table: tableView, friends: friendsView, chat: chatView, profile: profileView };
  mount((views[r.name] || homeView)(r.arg));
  window.scrollTo(0, 0);
}

function mount(el) {
  root.replaceChildren(el);
  const focusTarget = root.querySelector('[data-autofocus]');
  if (focusTarget) focusTarget.focus();
}

function go(hash) { location.hash = hash; }

/* ---------------- Shared chrome ---------------- */
function topbar(extra) {
  return h('header', { class: 'topbar' },
    h('a', { href: '#/', class: 'brand' }, h('span', { class: 'logo', 'aria-hidden': 'true' }, 'PC'), 'PlayCircle'),
    h('div', { class: 'row', style: { gap: '6px' } }, extra,
      h('span', { class: 'pill', title: 'Play coins have no cash value' }, icon('coin', 18, '#F5B83D'), h('span', { id: 'coin-count' }, fmt(state.me.coins)))));
}

function updateCoins() {
  const el = document.getElementById('coin-count');
  if (el) el.textContent = fmt(state.me.coins);
}

function bottomNav(active) {
  const unread = [...state.unread.values()].reduce((a, b) => a + b, 0);
  const pending = state.friends.filter((f) => f.incoming).length;
  const item = (hash, name, label, ic, count) => h('a', { href: hash, 'aria-current': active === name ? 'page' : null },
    icon(ic), label, count ? h('span', { class: 'dot-count' }, count) : null);
  return h('nav', { class: 'bottom-nav', 'aria-label': 'Main' }, h('div', { class: 'inner' },
    item('#/', 'home', 'Games', 'home'),
    item('#/friends', 'friends', 'Friends', 'users', unread + pending),
    item('#/profile', 'profile', 'Profile', 'user')));
}

/* ---------------- Auth ---------------- */
function authView() {
  let mode = 'login';
  const err = h('p', { class: 'error', role: 'alert' });
  const username = h('input', { class: 'input', id: 'username', name: 'username', autocomplete: 'username', required: true, 'data-autofocus': true, maxlength: 20 });
  const password = h('input', { class: 'input', id: 'password', name: 'password', type: 'password', autocomplete: 'current-password', required: true, maxlength: 200 });
  const submit = h('button', { class: 'btn primary block', type: 'submit' }, 'Log in');
  const hint = h('p', { class: 'faint', hidden: true }, '3–20 letters, numbers or _. Password: 8+ characters with a letter and a number.');
  const switchText = h('span', {}, 'New here? ');
  const switchBtn = h('button', { type: 'button', class: 'btn ghost small', onClick: () => setMode(mode === 'login' ? 'signup' : 'login') }, 'Create an account');
  const ageWrap = h('label', { class: 'row', style: { fontSize: '13px', color: '#C9CEDB' }, hidden: true },
    h('input', { type: 'checkbox', id: 'age', style: { width: '18px', height: '18px', margin: 0 } }),
    'I am 18 or older and agree that coins are for play only and have no cash value.');

  function setMode(m) {
    mode = m;
    submit.textContent = m === 'login' ? 'Log in' : 'Create account';
    switchText.textContent = m === 'login' ? 'New here? ' : 'Have an account? ';
    switchBtn.textContent = m === 'login' ? 'Create an account' : 'Log in';
    password.setAttribute('autocomplete', m === 'login' ? 'current-password' : 'new-password');
    hint.hidden = m === 'login';
    ageWrap.hidden = m === 'login';
    err.textContent = '';
  }

  const form = h('form', { class: 'stack', onSubmit: async (e) => {
    e.preventDefault();
    err.textContent = '';
    if (mode === 'signup' && !document.getElementById('age').checked) { err.textContent = 'Please confirm you are 18 or older.'; return; }
    submit.disabled = true;
    try {
      const { user } = await api(mode === 'login' ? '/api/login' : '/api/signup', { username: username.value.trim(), password: password.value });
      state.me = user;
      connect();
      await loadFriends();
      go('#/');
      route();
    } catch (ex) {
      err.textContent = ex.message;
    } finally {
      submit.disabled = false;
    }
  } },
  h('div', { class: 'field' }, h('label', { for: 'username' }, 'Username'), username),
  h('div', { class: 'field' }, h('label', { for: 'password' }, 'Password'), password),
  hint, ageWrap, err, submit);

  return h('div', { class: 'auth' },
    h('div', { class: 'hero' }, h('div', { class: 'logo', 'aria-hidden': 'true' }, 'PC'), h('h1', {}, 'PlayCircle'),
      h('p', { class: 'muted', style: { margin: 0 } }, 'Play together. Chat with friends.')),
    form,
    h('p', { class: 'muted', style: { textAlign: 'center', margin: 0 } }, switchText, switchBtn),
    h('p', { class: 'faint', style: { textAlign: 'center', marginTop: 'auto' } }, '18+ only · Coins are for play and have no cash value'));
}

/* ---------------- Home ---------------- */
function homeView() {
  const tab = sessionStorage.getItem('homeTab') || 'games';
  const content = h('div');
  const setTab = (t) => { sessionStorage.setItem('homeTab', t); route(); };
  const seg = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Home view' },
    h('button', { type: 'button', 'aria-pressed': String(tab === 'games'), onClick: () => setTab('games') }, 'Games'),
    h('button', { type: 'button', 'aria-pressed': String(tab === 'timeline'), onClick: () => setTab('timeline') }, 'Timeline'));

  if (tab === 'timeline') {
    content.append(h('div', { class: 'card-box empty' },
      h('h2', { style: { fontSize: '18px', marginBottom: '6px' } }, 'Timeline is coming in stage 2'),
      h('p', { style: { margin: 0 } }, 'Posts, stories, likes, comments and video calls are the next build stage.')));
  } else {
    const ready = Date.now() >= state.me.bonusReadyAt;
    content.append(h('div', { class: 'card-box row', style: { marginTop: '8px' } },
      h('div', { class: 'grow' }, h('b', {}, 'Daily free coins'), h('div', { class: 'faint' }, ready ? '1,000 coins are waiting for you' : `Next free coins ${new Date(state.me.bonusReadyAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`)),
      h('button', { class: 'btn primary small', type: 'button', disabled: !ready, onClick: async () => {
        try { const { user } = await api('/api/bonus', {}); state.me = user; toast('+1,000 coins'); route(); } catch (e) { toast(e.message); }
      } }, 'Collect')));
    const games = h('div', {}, h('p', { class: 'faint' }, 'Loading games…'));
    content.append(games);
    loadGames().then((cats) => {
      games.replaceChildren(...cats.map((cat) => h('section', {},
        h('div', { class: 'section-title' }, h('h2', {}, cat.name), h('span', { class: 'faint' }, `${cat.games.length} games`)),
        h('div', { class: 'game-grid' }, cat.games.map((g) => g.playable
          ? h('a', { class: 'game-tile', href: `#/lobby/${g.id}` }, h('span', { class: 'art', style: { background: cat.color } }, g.mono), h('span', { class: 'live-tag' }, 'PLAY'), g.name)
          : h('button', { class: 'game-tile soon', type: 'button', onClick: () => toast(`${g.name} is coming in a later stage.`) },
            h('span', { class: 'art', style: { background: cat.color } }, g.mono), h('span', { class: 'soon-tag' }, 'SOON'), g.name))))));
    }).catch((e) => games.replaceChildren(h('p', { class: 'error' }, e.message)));
  }
  return h('div', {}, topbar(), h('main', {}, seg, content), bottomNav('home'));
}

async function loadGames() {
  if (!state.games) state.games = (await api('/api/games')).categories;
  return state.games;
}

/* ---------------- Lobby ---------------- */
const GAME_NAMES = { teenpatti: 'Teen Patti', ludo: 'Ludo', rummy: 'Rummy' };
let lobbyList = null;
let lobbyGame = null;

function lobbyView(game) {
  lobbyGame = game;
  const name = GAME_NAMES[game] || game;
  lobbyList = h('div', { class: 'list' }, h('p', { class: 'faint' }, 'Loading tables…'));
  const bots = h('select', { class: 'input', id: 'bots' },
    [0, 1, 2, 3, 4].map((n) => h('option', { value: n, selected: n === 2 ? true : null }, n === 0 ? 'No bots (friends only)' : `${n} bot${n > 1 ? 's' : ''}`)));
  const boot = h('select', { class: 'input', id: 'boot' }, [50, 100, 500, 1000].map((n) => h('option', { value: n, selected: n === 100 ? true : null }, `Boot ${n} coins`)));
  const err = h('p', { class: 'error', role: 'alert' });
  const createBtn = h('button', { class: 'btn primary block', type: 'submit' }, 'Create table');
  const form = h('form', { class: 'card-box stack', onSubmit: async (e) => {
    e.preventDefault();
    createBtn.disabled = true;
    const r = await emit('table:create', { game, bots: Number(bots.value), boot: Number(boot.value) });
    createBtn.disabled = false;
    if (r.error) { err.textContent = r.error; return; }
    go(`#/table/${r.id}`);
  } },
  h('h2', { style: { fontSize: '18px' } }, 'New table'),
  h('div', { class: 'field' }, h('label', { for: 'bots' }, 'Fill empty seats with bots'), bots),
  game === 'teenpatti' ? h('div', { class: 'field' }, h('label', { for: 'boot' }, 'Boot amount'), boot) : null,
  err, createBtn);

  refreshLobby();
  return h('div', {}, topbar(),
    h('main', {},
      h('div', { class: 'row', style: { margin: '4px 0 12px' } },
        h('a', { href: '#/', class: 'icon-btn', 'aria-label': 'Back to games' }, icon('back')),
        h('h1', { style: { fontSize: '24px' } }, name)),
      form,
      h('div', { class: 'section-title' }, h('h2', {}, 'Open tables')),
      lobbyList,
      game === 'teenpatti' ? h('p', { class: 'faint' }, 'Teen Patti uses play coins only. Coins cannot be withdrawn or exchanged for money.') : null),
    bottomNav('home'));
}

async function refreshLobby() {
  if (!lobbyList) return;
  try {
    const { tables } = await api(`/api/tables?game=${encodeURIComponent(lobbyGame)}`);
    if (!tables.length) { lobbyList.replaceChildren(h('p', { class: 'empty' }, 'No open tables yet. Create one above.')); return; }
    lobbyList.replaceChildren(...tables.map((t) => h('div', { class: 'list-item' },
      h('div', { class: 'meta' }, h('b', {}, `${t.host}'s table`), h('span', { class: 'faint' }, `${t.seated}/${t.maxSeats} seats · ${t.status === 'playing' ? 'playing' : 'waiting'}${t.game === 'teenpatti' ? ` · boot ${t.boot}` : ''}`)),
      h('a', { class: 'btn small', href: `#/table/${t.id}` }, t.status === 'playing' ? 'Watch' : 'Join'))));
  } catch (e) { lobbyList.replaceChildren(h('p', { class: 'error' }, e.message)); }
}

/* ---------------- Table ---------------- */
let tableEls = null;
let timerInterval = null;

function tableView(id) {
  state.openTableId = id;
  state.table = null;
  const chatMsgs = h('div', { class: 'msgs', 'aria-live': 'polite' });
  const chatInput = h('input', { class: 'input grow', id: 'table-chat', placeholder: 'Say something to the table', maxlength: 300, autocomplete: 'off' });
  tableEls = {
    head: h('div', { class: 'table-head' }),
    seats: h('div'),
    game: h('div', {}, h('p', { class: 'faint' }, 'Joining table…')),
    chatMsgs
  };
  const chat = h('section', { class: 'table-chat card-box', 'aria-label': 'Table chat' },
    h('h2', { style: { fontSize: '16px' } }, 'Table chat'),
    chatMsgs,
    h('form', { class: 'row', onSubmit: async (e) => {
      e.preventDefault();
      const body = chatInput.value.trim();
      if (!body) return;
      chatInput.value = '';
      const r = await emit('table:chat', { id, body });
      if (r.error) toast(r.error);
    } }, h('label', { for: 'table-chat', class: 'sr-only' }, 'Message the table'), chatInput,
    h('button', { class: 'btn primary', type: 'submit', 'aria-label': 'Send' }, icon('send', 18))));

  emit('table:sit', id).then((r) => {
    if (r.error) { emit('table:watch', id).then((w) => { if (w.error) { toast(w.error); go('#/'); } else if (r.error !== 'The table is full.') toast(r.error); }); }
  });
  clearInterval(timerInterval);
  timerInterval = setInterval(updateTimer, 1000);
  return h('div', {}, h('main', { style: { paddingTop: '8px' } }, tableEls.head, tableEls.seats, tableEls.game, chat), bottomNav('home'));
}

function act(action) {
  emit('table:action', { id: state.openTableId, action }).then((r) => { if (r.error) toast(r.error); });
}

function renderTable() {
  if (!tableEls || !state.table) return;
  const { table, game, chat } = state.table;
  const statusText = table.status === 'playing' ? 'Playing' : table.status === 'ended' ? 'Round over' : 'Waiting for players';
  tableEls.head.replaceChildren(
    h('a', { href: `#/lobby/${table.game}`, class: 'icon-btn', 'aria-label': 'Leave table' }, icon('back')),
    h('div', { class: 'title' }, h('b', {}, table.gameName), h('span', { class: 'faint' }, `${statusText}${table.usesCoins ? ` · boot ${table.boot}` : ''}`)),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Invite friends', onClick: inviteDialog }, icon('invite')));

  const seatChips = table.seats.map((s, i) => {
    if (!s) return h('span', { class: 'seat-chip faint' }, `Seat ${i + 1} · empty`);
    const turn = game && (game.turnSeat === i || (game.players && game.players.find((p) => p.seat === i && p.isTurn)));
    return h('span', { class: `seat-chip${turn ? ' turn' : ''}` }, avatar(s.name, s.color),
      i === table.mySeat ? 'You' : s.name, s.away ? h('span', { class: 'badge' }, 'away') : null,
      table.hostId === s.userId ? h('span', { class: 'badge' }, 'host') : null);
  });
  const hostControls = [];
  if (table.status !== 'playing') {
    if (table.isHost) {
      hostControls.push(h('button', { class: 'btn primary', type: 'button', onClick: async () => { const r = await emit('table:start', table.id); if (r.error) toast(r.error); } }, table.status === 'ended' ? 'Play again' : 'Start game'));
      if (table.seats.some((s) => !s)) hostControls.push(h('button', { class: 'btn', type: 'button', onClick: async () => { const r = await emit('table:addBot', table.id); if (r.error) toast(r.error); } }, icon('bot', 18), 'Add bot'));
    } else if (table.mySeat < 0) {
      hostControls.push(h('button', { class: 'btn primary', type: 'button', onClick: async () => { const r = await emit('table:sit', table.id); if (r.error) toast(r.error); } }, 'Take a seat'));
    } else {
      hostControls.push(h('span', { class: 'faint' }, 'Waiting for the host to start…'));
    }
  }
  tableEls.seats.replaceChildren(...[h('div', { class: 'seats-bar' }, seatChips),
    hostControls.length ? h('div', { class: 'row', style: { flexWrap: 'wrap', margin: '6px 0 10px' } }, hostControls) : null,
    h('div', { class: 'timer', id: 'turn-timer', hidden: !table.turnDeadline }, h('div', { style: { width: '100%' } }))].filter(Boolean));

  const render = RENDERERS[table.game];
  tableEls.game.replaceChildren(game && render ? render(game, { table, act, rerender: renderTable }) : h('p', { class: 'empty' }, table.mySeat >= 0 ? 'Add bots or invite friends, then start.' : 'Watching this table.'));
  if (!tableEls.chatMsgs.childElementCount && chat.length) chat.forEach(appendTableChat);
  updateTimer();
}

function appendTableChat(msg) {
  if (!tableEls) return;
  tableEls.chatMsgs.append(h('div', { class: 'msg' }, h('b', { style: { color: '#9FD8CF' } }, msg.name), ' ', msg.body));
  tableEls.chatMsgs.scrollTop = tableEls.chatMsgs.scrollHeight;
}

function updateTimer() {
  const el = document.getElementById('turn-timer');
  if (!el || !state.table) return;
  const dl = state.table.table.turnDeadline;
  if (!dl) { el.hidden = true; return; }
  el.hidden = false;
  const left = Math.max(0, dl - Date.now());
  el.firstChild.style.width = `${(left / 30000) * 100}%`;
}

async function inviteDialog() {
  await loadFriends();
  const friends = state.friends.filter((f) => f.status === 'accepted');
  const dlg = h('dialog', { class: 'card-box', style: { color: 'var(--text)', maxWidth: '360px', width: '90vw' }, 'aria-label': 'Invite friends' });
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.append(h('h2', { style: { fontSize: '18px', marginBottom: '8px' } }, 'Invite friends'),
    friends.length ? h('div', { class: 'list' }, friends.map((f) => h('div', { class: 'list-item' },
      avatar(f.displayName, f.avatarColor, { online: f.online }),
      h('div', { class: 'meta' }, h('b', {}, f.displayName), h('span', { class: 'faint' }, f.online ? 'Online' : 'Offline')),
      h('button', { class: 'btn small primary', type: 'button', onClick: async (e) => {
        e.target.disabled = true;
        const r = await emit('dm:send', { to: f.id, body: `Join my ${state.table.table.gameName} table: #/table/${state.openTableId}` });
        toast(r.error || `Invite sent to ${f.displayName}`);
      } }, 'Invite'))))
      : h('p', { class: 'muted' }, 'Add friends first from the Friends tab.'),
    h('button', { class: 'btn block', type: 'button', style: { marginTop: '12px' }, onClick: close }, 'Close'));
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

/* ---------------- Friends ---------------- */
function friendsView() {
  const results = h('div', { class: 'list' });
  const search = h('input', { class: 'input', id: 'friend-search', type: 'search', placeholder: 'Search by username', autocomplete: 'off', maxlength: 20 });
  let t;
  search.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const qv = search.value.trim();
      if (qv.length < 2) { results.replaceChildren(); return; }
      const { users } = await api(`/api/users/search?q=${encodeURIComponent(qv)}`);
      results.replaceChildren(...users.map((u) => {
        const existing = state.friends.find((f) => f.id === u.id);
        return h('div', { class: 'list-item' }, avatar(u.displayName, u.avatarColor),
          h('div', { class: 'meta' }, h('b', {}, u.displayName), h('span', { class: 'faint' }, `@${u.username}`)),
          existing ? h('span', { class: 'badge' }, existing.status === 'accepted' ? 'Friends' : 'Requested')
            : h('button', { class: 'btn small primary', type: 'button', onClick: async (e) => {
              e.target.disabled = true;
              try { const r = await api('/api/friends/request', { username: u.username }); toast(r.status === 'accepted' ? 'You are now friends' : 'Friend request sent'); await loadFriends(); } catch (ex) { toast(ex.message); }
            } }, 'Add'));
      }));
      if (!users.length) results.replaceChildren(h('p', { class: 'faint' }, 'No users found.'));
    }, 250);
  });

  const incoming = state.friends.filter((f) => f.incoming);
  const accepted = state.friends.filter((f) => f.status === 'accepted').sort((a, b) => Number(b.online) - Number(a.online));
  const outgoing = state.friends.filter((f) => f.status === 'pending' && !f.incoming);

  const list = h('div', {});
  if (incoming.length) {
    list.append(h('div', { class: 'section-title' }, h('h2', {}, 'Friend requests')),
      h('div', { class: 'list' }, incoming.map((f) => h('div', { class: 'list-item' }, avatar(f.displayName, f.avatarColor),
        h('div', { class: 'meta' }, h('b', {}, f.displayName), h('span', { class: 'faint' }, `@${f.username}`)),
        h('button', { class: 'btn small primary', type: 'button', onClick: async () => { await api('/api/friends/accept', { userId: f.id }); await loadFriends(); route(); } }, 'Accept'),
        h('button', { class: 'btn small ghost', type: 'button', onClick: async () => { await api('/api/friends/remove', { userId: f.id }); await loadFriends(); route(); } }, 'Decline')))));
  }
  list.append(h('div', { class: 'section-title' }, h('h2', {}, 'Friends'), h('span', { class: 'faint' }, `${accepted.filter((f) => f.online).length} online`)));
  list.append(accepted.length ? h('div', { class: 'list' }, accepted.map((f) => h('a', { class: 'list-item', href: `#/chat/${f.id}`, style: { color: 'inherit', textDecoration: 'none' } },
    avatar(f.displayName, f.avatarColor, { online: f.online }),
    h('div', { class: 'meta' }, h('b', {}, f.displayName), h('span', { class: 'faint' }, f.online ? 'Online' : `@${f.username}`)),
    state.unread.get(f.id) ? h('span', { class: 'dot-count', style: { position: 'static' } }, state.unread.get(f.id)) : icon('chat', 20))))
    : h('p', { class: 'empty' }, 'No friends yet. Search for someone by username above.'));
  if (outgoing.length) {
    list.append(h('div', { class: 'section-title' }, h('h2', {}, 'Sent requests')),
      h('div', { class: 'list' }, outgoing.map((f) => h('div', { class: 'list-item' }, avatar(f.displayName, f.avatarColor),
        h('div', { class: 'meta' }, h('b', {}, f.displayName), h('span', { class: 'faint' }, 'Pending')),
        h('button', { class: 'btn small ghost', type: 'button', onClick: async () => { await api('/api/friends/remove', { userId: f.id }); await loadFriends(); route(); } }, 'Cancel')))));
  }
  return h('div', {}, topbar(), h('main', {},
    h('h1', { style: { fontSize: '24px', margin: '4px 0 12px' } }, 'Friends'),
    h('div', { class: 'field' }, h('label', { for: 'friend-search' }, 'Find people'), search),
    results, list), bottomNav('friends'));
}

/* ---------------- Chat ---------------- */
let threadEl = null;

function renderMessageBody(body) {
  // Turn our own table invite links into tappable buttons; everything else stays plain text.
  const m = body.match(/#\/table\/([a-f0-9]{10})/);
  if (!m) return [body];
  const before = body.slice(0, m.index);
  return [before, h('a', { href: `#/table/${m[1]}`, class: 'btn small', style: { marginTop: '6px' } }, 'Join table')];
}

function bubble(m) {
  const mine = m.from_id === state.me.id;
  return h('div', { class: `bubble${mine ? ' mine' : ''}` }, renderMessageBody(m.body), h('span', { class: 'time' }, timeAgo(m.created_at)));
}

function chatView(idStr) {
  const id = Number(idStr);
  const friend = state.friends.find((f) => f.id === id);
  state.unread.delete(id);
  threadEl = h('div', { class: 'thread', 'aria-live': 'polite' }, h('p', { class: 'faint' }, 'Loading…'));
  api(`/api/messages/${id}`).then(({ messages }) => {
    threadEl.replaceChildren(...(messages.length ? messages.map(bubble) : [h('p', { class: 'empty' }, 'Say hi!')]));
    window.scrollTo(0, document.body.scrollHeight);
  }).catch((e) => threadEl.replaceChildren(h('p', { class: 'error' }, e.message)));
  const input = h('input', { class: 'input grow', id: 'dm-input', placeholder: 'Message', maxlength: 1000, autocomplete: 'off', 'data-autofocus': true });
  return h('div', {},
    h('header', { class: 'topbar', style: { borderBottom: '1px solid #1E2438' } },
      h('a', { href: '#/friends', class: 'icon-btn', 'aria-label': 'Back to friends' }, icon('back')),
      friend ? avatar(friend.displayName, friend.avatarColor, { online: friend.online }) : null,
      h('div', { class: 'grow' }, h('b', {}, friend ? friend.displayName : 'Chat'), h('div', { class: 'faint' }, friend && friend.online ? 'Online' : 'Offline')),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Video call (coming in stage 2)', title: 'Video calls arrive in stage 2', onClick: () => toast('Video calls are coming in stage 2.') },
        icon('video'))),
    h('main', { style: { paddingBottom: '90px' } }, threadEl),
    h('div', { class: 'composer' }, h('form', { onSubmit: async (e) => {
      e.preventDefault();
      const body = input.value.trim();
      if (!body) return;
      input.value = '';
      const r = await emit('dm:send', { to: id, body });
      if (r.error) toast(r.error);
    } }, h('label', { for: 'dm-input', class: 'sr-only' }, 'Message'), input,
    h('button', { class: 'btn primary', type: 'submit', 'aria-label': 'Send' }, icon('send', 18)))));
}

function onDm(m) {
  const other = m.from_id === state.me.id ? m.to_id : m.from_id;
  if (state.chatWith === other && threadEl) {
    if (threadEl.querySelector('.empty')) threadEl.replaceChildren();
    threadEl.append(bubble(m));
    window.scrollTo(0, document.body.scrollHeight);
    return;
  }
  if (m.from_id !== state.me.id) {
    state.unread.set(other, (state.unread.get(other) || 0) + 1);
    const f = state.friends.find((x) => x.id === other);
    toast(`${f ? f.displayName : 'New message'}: ${m.body.slice(0, 60)}`);
  }
}

/* ---------------- Profile ---------------- */
function profileView() {
  const me = state.me;
  const name = h('input', { class: 'input', id: 'display-name', value: me.displayName, maxlength: 30 });
  const bio = h('input', { class: 'input', id: 'bio', value: me.bio || '', maxlength: 160, placeholder: 'A line about you' });
  const err = h('p', { class: 'error', role: 'alert' });
  return h('div', {}, topbar(), h('main', {},
    h('section', { class: 'stack', style: { alignItems: 'center', textAlign: 'center', marginTop: '12px' } },
      avatar(me.displayName, me.avatarColor, { size: 'lg' }),
      h('h1', { style: { fontSize: '22px' } }, me.displayName),
      h('span', { class: 'faint' }, `@${me.username}`),
      me.bio ? h('p', { class: 'muted', style: { margin: 0 } }, me.bio) : null,
      h('div', { class: 'row', style: { gap: '28px', marginTop: '4px' } },
        h('div', {}, h('b', {}, fmt(me.gamesPlayed)), h('div', { class: 'faint' }, 'Games')),
        h('div', {}, h('b', {}, fmt(me.wins)), h('div', { class: 'faint' }, 'Wins')),
        h('div', {}, h('b', {}, fmt(state.friends.filter((f) => f.status === 'accepted').length)), h('div', { class: 'faint' }, 'Friends')))),
    h('div', { class: 'card-box stack', style: { marginTop: '18px' } },
      h('div', { class: 'row' }, h('b', { class: 'grow' }, 'Play coins'), h('span', { class: 'faint' }, 'For play only')),
      h('span', { class: 'row', style: { fontFamily: 'Space Grotesk, sans-serif', fontSize: '28px', fontWeight: 700 } }, icon('coin', 24, '#F5B83D'), fmt(me.coins)),
      h('span', { class: 'faint' }, 'Coins can’t be withdrawn, sent or sold. Collect free coins every day on the Games tab.')),
    h('form', { class: 'card-box stack', style: { marginTop: '12px' }, onSubmit: async (e) => {
      e.preventDefault();
      try { const { user } = await api('/api/me', { displayName: name.value, bio: bio.value }); state.me = user; toast('Profile saved'); route(); } catch (ex) { err.textContent = ex.message; }
    } },
    h('h2', { style: { fontSize: '18px' } }, 'Edit profile'),
    h('div', { class: 'field' }, h('label', { for: 'display-name' }, 'Display name'), name),
    h('div', { class: 'field' }, h('label', { for: 'bio' }, 'Bio'), bio),
    err, h('button', { class: 'btn primary', type: 'submit' }, 'Save')),
    h('button', { class: 'btn block ghost', type: 'button', style: { marginTop: '16px' }, onClick: async () => {
      await api('/api/logout', {});
      if (state.socket) state.socket.disconnect();
      state.me = null;
      go('#/');
      route();
    } }, icon('logout', 18), 'Log out')), bottomNav('profile'));
}

boot();
