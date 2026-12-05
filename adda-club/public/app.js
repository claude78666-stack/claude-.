/* Core client: API, wallet login, chat dock, party rooms with video. */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
function ago(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'now'; if (s < 3600) return Math.floor(s / 60) + 'm'; if (s < 86400) return Math.floor(s / 3600) + 'h';
  return new Date(ts).toLocaleDateString();
}
const RANKS = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const SUITS = { S: '♠', H: '♥', D: '♦', C: '♣' };
function cardHtml(c, mini) {
  if (!c) return `<span class="pcard back ${mini ? 'mini' : ''}"></span>`;
  return `<span class="pcard ${'HD'.includes(c.s) ? 'red' : ''} ${mini ? 'mini' : ''}">${RANKS[c.r] || c.r}<small>${SUITS[c.s]}</small></span>`;
}

const App = {
  cfg: null, me: null, socket: null, gameMeta: null,
  token: localStorage.getItem('pm_token'),
  cleanup: null,
};

// Every request gives up after 20 seconds (90 for uploads) with a clear message, so no screen waits forever.
async function api(path, { method = 'GET', body, timeout } = {}) {
  const json = body ? JSON.stringify(body) : undefined;
  let res;
  try {
    res = await fetch('/api' + path, {
      method, headers: { 'content-type': 'application/json', ...(App.token ? { authorization: 'Bearer ' + App.token } : {}) },
      body: json, signal: AbortSignal.timeout(timeout || (json && json.length > 200000 ? 90000 : 20000)),
    });
  } catch (e) {
    throw new Error(e.name === 'TimeoutError' ? 'The server is taking too long. Check your connection and try again.' : "Can't reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && App.token) { logout(true); }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function toast(text, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = text;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 3500);
}
function modal(html, onMount) {
  $('#modal-card').innerHTML = html;
  $('#modal').classList.remove('hidden');
  onMount && onMount($('#modal-card'));
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modal-card').innerHTML = ''; }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

function userLink(u, withAvatar = true) {
  return `<a href="#/u/${u.id}">${withAvatar ? esc(u.avatar) + ' ' : ''}<b>${esc(u.username)}</b>${u.holder ? ' <span class="badge holder" title="Holds the token">holder</span>' : ''}</a>`;
}

// ---------- balances ----------
function setMe(me) {
  App.me = me;
  document.body.classList.toggle('guest', !me);
  $('#wallet-info').classList.toggle('hidden', !me);
  $('#connect-btn').textContent = me ? 'Log out' : 'Sign up / Log in';
  $('#connect-btn').classList.toggle('primary', !me);
  $('#connect-btn').classList.toggle('logged', !!me);
  if (!me) return;
  $('#chip-balance').textContent = '🪙 ' + fmt(me.chips);
  $('#me-avatar').textContent = me.avatar;
  const pic = me.photo ? `<img src="${esc(me.photo)}" alt="">` : esc(me.avatar);
  for (const id of ['#bn-av', '#side-av']) { const e = $(id); if (e) e.innerHTML = pic; }
  $('#me-name').textContent = me.username;
  const tb = $('#token-balance');
  tb.classList.toggle('hidden', !App.cfg.paidMode && !App.cfg.testTokens);
  const usdVal = me.tokenUsd ? '$' + (me.tokenBalance * me.tokenUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : null;
  tb.innerHTML = `${fmt(me.tokenBalance)} $${esc(App.cfg.tokenSymbol)}${usdVal ? ` <small>≈ ${usdVal}</small>` : ''} <span class="tb-caret">▾</span>`;
  tb.onclick = (e) => {
    e.stopPropagation();
    const old = $('#tb-pop'); if (old) { old.remove(); return; }
    const pop = document.createElement('div'); pop.id = 'tb-pop'; pop.className = 'tb-pop';
    pop.innerHTML = `<div class="tb-row"><span>Your tokens</span><b>${fmt(me.tokenBalance)} $${esc(App.cfg.tokenSymbol)}</b></div>
      <div class="tb-row"><span>Worth now</span><b>${usdVal || 'price unavailable'}</b></div>
      <div class="tb-row"><span>Price</span><b>${me.tokenUsd ? '1 $' + esc(App.cfg.tokenSymbol) + ' = $' + Number(me.tokenUsd.toPrecision(4)) : 'unavailable'}</b></div>
      ${App.cfg.testTokens ? '<p>Demo test tokens. Not real money.</p>' : ''}<div class="row"><a class="btn small primary" href="#/wallet">⬇️ Deposit</a><a class="btn small" href="#/wallet">⬆️ Withdraw</a></div>`;
    const r = tb.getBoundingClientRect();
    pop.style.top = r.bottom + 8 + 'px'; pop.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
    document.body.appendChild(pop);
    const close = () => { pop.remove(); document.removeEventListener('click', close); };
    setTimeout(() => document.addEventListener('click', close), 0);
  };
}
function setChips(n) { if (App.me && n != null) { App.me.chips = n; $('#chip-balance').textContent = '🪙 ' + fmt(n); } }
async function refreshMe() { if (App.token) setMe(await api('/me')); }

// ---------- wallet login ----------
function walletProviders() {
  const out = [];
  const phantom = window.phantom?.solana || (window.solana?.isPhantom ? window.solana : null);
  if (phantom) out.push({ name: 'Phantom', icon: '👻', p: phantom });
  if (window.solflare?.isSolflare) out.push({ name: 'Solflare', icon: '🔆', p: window.solflare });
  if (window.backpack?.isBackpack) out.push({ name: 'Backpack', icon: '🎒', p: window.backpack });
  return out;
}
const b64 = (u8) => btoa(String.fromCharCode(...u8));

async function loginWith(provider) {
  const r = await provider.connect();
  const pk = (r?.publicKey || provider.publicKey).toString();
  const { nonce, message } = await api('/auth/nonce?wallet=' + encodeURIComponent(pk));
  const signed = await provider.signMessage(new TextEncoder().encode(message), 'utf8');
  const sig = signed?.signature || signed;
  const out = await api('/auth/verify', { method: 'POST', body: { wallet: pk, nonce, signature: b64(new Uint8Array(sig)) } });
  afterLogin(out);
}
function afterLogin({ token, me }) {
  App.token = token; localStorage.setItem('pm_token', token);
  setMe(me); closeModal(); connectSocket(); toast(`Welcome, ${me.username}!`, 'ok');
  if (!me.hasUsername) editProfileModal(true);
  window.route && window.route();
}
function connectModal() {
  const ws = walletProviders();
  // Deep links open this site inside the wallet app's own browser, where the wallet is built in.
  const here = encodeURIComponent(`${location.origin}${location.pathname}?connect=1${location.hash}`), ref = encodeURIComponent(location.origin);
  const phantomLink = `https://phantom.app/ul/browse/${here}?ref=${ref}`;
  const solflareLink = `https://solflare.com/ul/v1/browse/${here}?ref=${ref}`;
  const phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const walletHtml = `<p class="muted" style="margin:0">Sign a free message to prove the wallet is yours. No transaction, no fees, and we never see your keys.</p>
      ${ws.map((w, i) => `<button class="btn big" data-w="${i}">${w.icon} ${w.name}</button>`).join('')}
      ${ws.length ? '' : phone
        ? `<p class="muted" style="margin:0">On a phone, ${esc(App.cfg.appName)} opens inside your wallet app and connects in one tap:</p>
           <a class="btn big wallet-link phantom" href="${esc(phantomLink)}">👻 Open in Phantom</a><a class="btn big wallet-link solflare" href="${esc(solflareLink)}">🔆 Open in Solflare</a>
           <button class="btn ghost" data-action="copy-link">🔗 Using another wallet? Copy the link and paste it in its browser</button>`
        : `<p class="note">No Solana wallet found in this browser. Install <a href="https://phantom.com/download" target="_blank" rel="noopener"><b>Phantom</b></a> or <a href="https://solflare.com/download" target="_blank" rel="noopener"><b>Solflare</b></a>, then reload this page.</p>`}`;
  modal(`
    <div class="auth-tabs"><button class="sel" data-auth="signup">Sign up</button><button data-auth="login">Log in</button></div>
    <form class="stack auth-pane" id="auth-signup" autocomplete="on">
      <label>Email<input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label>
      <label>Phone number<input name="phone" type="tel" required autocomplete="tel" placeholder="+1 555 123 4567"></label>
      <label>Username<input name="username" required minlength="3" maxlength="20" pattern="[a-zA-Z0-9_]{3,20}" autocomplete="username" placeholder="3–20 letters, numbers or _">
        <small class="auth-warn">⚠️ Choose carefully: your username is <b>permanent</b>. It can never be changed, and each email gets only one.</small></label>
      <label>Password<input name="password" type="password" required minlength="8" autocomplete="new-password" placeholder="At least 8 characters"></label>
      <label class="auth-check"><input name="adult" type="checkbox" required> I am 18 or older and agree to the <a href="#/terms" target="_blank">terms</a></label>
      <button class="btn primary big">Create account</button>
    </form>
    <form class="stack auth-pane hidden" id="auth-login" autocomplete="on">
      <label>Email<input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label>
      <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
      <button class="btn primary big">Log in</button>
    </form>
    <details class="auth-more"${inWalletApp() ? ' open' : ''}><summary>Have a Solana wallet? Connect it instead</summary><div class="stack" style="margin-top:10px">${walletHtml}</div></details>
    ${App.cfg.demoLogin ? `<details class="auth-more"><summary>Demo login (testing only)</summary><div class="row" style="margin-top:10px"><input id="demo-name" placeholder="demo name" maxlength="20" style="flex:1"><button class="btn" id="demo-go">Demo login</button></div><p class="muted" style="font-size:12px">Switched off in production.</p></details>` : ''}`, (el) => {
    $$('[data-auth]', el).forEach((t) => t.onclick = () => {
      $$('[data-auth]', el).forEach((x) => x.classList.toggle('sel', x === t));
      $('#auth-signup', el).classList.toggle('hidden', t.dataset.auth !== 'signup'); $('#auth-login', el).classList.toggle('hidden', t.dataset.auth !== 'login');
    });
    const submit = (form, path, body) => { form.onsubmit = async (e) => {
      e.preventDefault(); const btn = $('button', form); btn.disabled = true;
      try { afterLogin(await api(path, { method: 'POST', body: body(form) })); } catch (err) { toast(err.message, 'err'); btn.disabled = false; }
    }; };
    submit($('#auth-signup', el), '/auth/signup', (f) => {
      if (!confirm(`Make "${f.username.value.trim()}" your username forever? It can't be changed later.`)) throw new Error('Pick the username you want to keep');
      return { email: f.email.value, phone: f.phone.value, username: f.username.value.trim(), password: f.password.value, adult: f.adult.checked };
    });
    submit($('#auth-login', el), '/auth/login', (f) => ({ email: f.email.value, password: f.password.value }));
    $$('[data-w]', el).forEach((b) => b.onclick = async () => {
      b.disabled = true;
      try { await loginWith(ws[b.dataset.w].p); } catch (e) { toast(e.message || 'Wallet login cancelled', 'err'); b.disabled = false; }
    });
    const demo = $('#demo-go', el);
    if (demo) demo.onclick = async () => { try { afterLogin(await api('/auth/demo', { method: 'POST', body: { name: $('#demo-name').value } })); } catch (e) { toast(e.message, 'err'); } };
  });
}
const inWalletApp = () => walletProviders().length > 0 && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
// Adds a wallet to an email account: same free signature as a wallet login.
async function linkWallet() {
  const ws = walletProviders();
  if (!ws.length) return toast('No Solana wallet found here. Open this site in Phantom or Solflare, log in, and link from there.', 'err');
  const provider = ws[0].p;
  const r = await provider.connect();
  const pk = (r?.publicKey || provider.publicKey).toString();
  const { nonce, message } = await api('/auth/nonce?wallet=' + encodeURIComponent(pk));
  const signed = await provider.signMessage(new TextEncoder().encode(message), 'utf8');
  setMe(await api('/auth/link-wallet', { method: 'POST', body: { wallet: pk, nonce, signature: b64(new Uint8Array(signed?.signature || signed)) } }));
  toast('Wallet linked ✓', 'ok');
}
async function logout(silent) {
  if (!silent) await api('/auth/logout', { method: 'POST' }).catch(() => {});
  Party.leave();
  App.token = null; localStorage.removeItem('pm_token');
  App.socket?.disconnect(); App.socket = null;
  setMe(null); Chat.reset();
  window.route && window.route();
}
$('#connect-btn').onclick = () => (App.me ? logout() : connectModal());

const AVATARS = ['😎', '🦁', '🐯', '🦊', '🐼', '🐸', '🐵', '🦄', '🐲', '👑', '🔥', '⚡', '🎯', '🎲', '🚀', '💎', '🌶️', '🍀', '🌙', '⭐', '🎧', '🏏', '⚽', '🎮'];
function editProfileModal(first) {
  const me = App.me;
  modal(`
    <h2>${first ? 'Pick your name' : 'Edit profile'}</h2>
    <div class="stack">
      ${me.hasUsername ? `<div><label>Username</label><div class="name-locked">🔒 <b>${esc(me.username)}</b><span class="muted">Yours forever. Usernames can't be changed.</span></div></div>`
        : `<div><label>Username</label><input id="pf-name" placeholder="3–20 letters, numbers or _" maxlength="20" style="width:100%" autocomplete="off">
          <div class="muted" style="font-size:12px;margin-top:4px">⚠️ Choose carefully: your username is <b>permanent</b>. It stays with this account and no one else can ever take it.</div></div>`}
      <div><label>Profile photo <span class="muted">(optional)</span></label><div class="pf-pic-row"><span class="pf-av lg" id="pf-pic"></span>
        <label class="btn small">📷 <span id="pf-add">Add a photo</span><input type="file" accept="image/*" hidden id="pf-file"></label>
        <button class="btn small ghost" id="pf-rm" type="button">Remove</button></div></div>
      <div><label>Emoji <span class="muted">(shown when you have no photo)</span></label><div class="emoji-pick">${AVATARS.map((a) => `<button data-a="${a}" class="${a === me.avatar ? 'sel' : ''}">${a}</button>`).join('')}</div></div>
      <div><label>Bio</label><textarea id="pf-bio" maxlength="160">${esc(me.bio)}</textarea></div>
      ${first ? '' : `<div class="acct-box"><label>Account</label>
        ${me.email ? `<div class="spread"><span class="muted">Email</span><b>${esc(me.email)}</b></div><div class="spread"><span class="muted">Phone</span><b>${esc(me.phone || '')}</b></div>` : ''}
        <div class="spread"><span class="muted">Wallet</span>${me.hasWallet ? `<b>${esc(me.wallet)}</b>` : `<button class="btn small" id="pf-link" type="button">🔗 Link a Solana wallet</button>`}</div>
        ${me.hasWallet ? '' : '<small class="muted">Optional. Only needed to deposit or withdraw $' + esc(App.cfg.tokenSymbol) + '.</small>'}
        ${me.hasPassword ? '<button class="btn small ghost" id="pf-pw" type="button">Change password</button>' : ''}</div>`}
      <button class="btn primary big" id="pf-save">Save</button>
    </div>`, (el) => {
    let avatar = me.avatar;
    let photo = me.photo;
    const showPic = () => {
      $('#pf-pic', el).innerHTML = photo ? `<img src="${esc(photo)}" alt="">` : `<span>${esc(avatar)}</span>`;
      $('#pf-add', el).textContent = photo ? 'Change photo' : 'Add a photo';
      $('#pf-rm', el).hidden = !photo;
    };
    const refresh = async () => { const fresh = await api('/me'); photo = fresh.photo; setMe(fresh); showPic(); };
    showPic();
    $('#pf-file', el).onchange = guard(async (e) => {
      const f = e.target.files[0]; if (!f) return; e.target.value = '';
      $('#pf-add', el).textContent = 'Uploading…';
      try { await api('/dating/photos', { method: 'POST', body: { image: await shrinkImage(f) } }); } finally { await refresh(); }
      toast('Photo added', 'ok');
    });
    $('#pf-rm', el).onclick = guard(async () => { if (!photo) return; await api('/dating/photos/' + photo.split('/').pop(), { method: 'DELETE' }); await refresh(); });
    $('#pf-link', el) && ($('#pf-link', el).onclick = guard(async () => { await linkWallet(); closeModal(); editProfileModal(first); }));
    $('#pf-pw', el) && ($('#pf-pw', el).onclick = guard(async () => {
      const current = prompt('Your current password'); if (!current) return;
      const next = prompt('New password (at least 8 characters)'); if (!next) return;
      await api('/auth/password', { method: 'POST', body: { current, next } }); toast('Password changed', 'ok');
    }));
    $$('[data-a]', el).forEach((b) => b.onclick = () => { avatar = b.dataset.a; $$('[data-a]', el).forEach((x) => x.classList.toggle('sel', x === b)); showPic(); });
    $('#pf-save', el).onclick = async () => {
      const nameIn = $('#pf-name', el);
      if (nameIn && !confirm(`Make "${nameIn.value.trim()}" your username forever? It can't be changed later.`)) return;
      try { setMe(await api('/me', { method: 'PATCH', body: { ...(nameIn ? { username: nameIn.value } : {}), avatar, bio: $('#pf-bio').value } })); closeModal(); toast('Saved', 'ok'); window.route(); }
      catch (e) { toast(e.message, 'err'); }
    };
  });
}

// ---------- realtime ----------
function connectSocket() {
  if (App.socket || !App.token) return;
  const s = io({ auth: { token: App.token } });
  App.socket = s;
  s.on('connect', () => Chat.rejoinAll());
  s.on('connect_error', (e) => { if (e.message === 'unauthorized') logout(true); });
  s.on('presence', ({ online }) => { $('#online').textContent = `● ${online} online`; });
  s.on('chat:message', (m) => Chat.add(m.room, m));
  s.on('chat:system', (m) => Chat.add(m.room, { system: true, ...m }));
  s.on('dm:notify', ({ room, from }) => { if (!Chat.rooms.has(room)) Chat.open(room, '💬 ' + from.username, false); });
  s.on('feed:new', () => window.onFeedNew && window.onFeedNew());
  s.on('tournaments:update', () => window.onTournamentsUpdate && window.onTournamentsUpdate());
  s.on('crash:state', (st) => window.onCrashState && window.onCrashState(st));
  s.on('crash:cashed', ({ mult, payout, tournamentId }) => { toast(`Cashed out at ${mult}x: +${fmt(payout)}`, 'ok'); window.FX && FX.maybeBigWin({ bet: payout / mult, payout, playId: 'crash:' + payout + ':' + mult }); tournamentId ? window.TCTX?.refresh() : refreshMe(); });
  s.on('colors:state', (st) => window.onColorsState && window.onColorsState(st));
  s.on('colors:settled', ({ pick, payout, tournamentId }) => { if (payout) toast(`Color Rush: ${pick} won +${fmt(payout)}`, 'ok'); tournamentId ? window.TCTX?.refresh() : refreshMe(); });
  s.on('tournament:result', (r) => {
    const msg = r.prize ? `🏆 You finished #${r.rank} and won ${fmt(r.prize)} ${r.unit}!` : `Cup #${r.id} finished: you placed #${r.rank}`;
    toast(msg, r.prize ? 'ok' : ''); refreshMe(); window.onTournamentsUpdate && window.onTournamentsUpdate();
  });
  s.on('cup:ended', (c) => { toast(`Your cup “${c.title}” has ended: ${c.players} played, ${c.paid} won prizes`, 'ok'); window.onTournamentsUpdate && window.onTournamentsUpdate(); });
  s.on('match:new', (m) => window.matchOverlay && window.matchOverlay(m));
  s.on('dating:superlike', () => toast('★ Someone super liked you! Open Discover to find them', 'ok'));
  s.on('streak:update', ({ userId, ...st }) => {
    Streaks.set(userId, st);
    if (st.count > 1 && st.doneToday) toast(`🔥 ${st.count}-day streak! Keep it going tomorrow`, 'ok');
    else if (st.count === 1) toast('🔥 New streak started! Talk again tomorrow to grow it', 'ok');
  });
  s.on('stories:new', () => { clearTimeout(window._st); window._st = setTimeout(() => Stories.refreshBar && Stories.refreshBar(), 800); });
  Streaks.load();
  s.on('gift:received', (g) => toast(`🎁 ${g.from} sent you ${g.item ? g.item.emoji + ' a ' + g.item.name : 'a gift'}: +${fmt(g.amount)} $${App.cfg.tokenSymbol}${g.note ? ' · “' + g.note + '”' : ''}`, 'ok'));
  s.on('balance:update', async () => { await refreshMe(); window.onBalanceUpdate && window.onBalanceUpdate(); });
  s.on('payout:sent', ({ amount }) => toast(`💸 ${fmt(amount)} $${App.cfg.tokenSymbol} sent to your wallet`, 'ok'));
  Party.bind(s);
}

// ---------- chat dock ----------
const Chat = {
  rooms: new Map(), active: 'lobby',
  reset() { this.rooms.clear(); this.active = 'lobby'; this.render(); },
  open(room, title, activate = true, closable = true) {
    if (!App.socket) return;
    if (!this.rooms.has(room)) {
      this.rooms.set(room, { title, messages: [], unread: false, closable });
      App.socket.emit('chat:join', room, (r) => {
        if (r?.error) { this.rooms.delete(room); this.render(); return toast(r.error, 'err'); }
        const c = this.rooms.get(room); if (c) { c.messages = r.messages; this.render(); }
      });
    }
    if (activate) this.active = room;
    this.render();
  },
  close(room) {
    if (room === 'lobby') return;
    App.socket?.emit('chat:leave', room);
    this.rooms.delete(room);
    if (this.active === room) this.active = 'lobby';
    this.render();
  },
  rejoinAll() {
    if (!this.rooms.has('lobby')) this.rooms.set('lobby', { title: '🌍 Lobby', messages: [], closable: false });
    for (const room of this.rooms.keys()) App.socket.emit('chat:join', room, (r) => { const c = this.rooms.get(room); if (c && r?.messages) { c.messages = r.messages; this.render(); } });
    this.render();
  },
  add(room, m) {
    const c = this.rooms.get(room); if (!c) return;
    c.messages.push(m); if (c.messages.length > 200) c.messages.shift();
    if (room !== this.active) c.unread = true;
    this.render();
  },
  render() {
    const tabs = $('#chat-tabs');
    if (!App.me) { tabs.innerHTML = '<span class="tab active">💬 Chat</span>'; $('#chat-log').innerHTML = '<p class="muted" style="text-align:center;margin-top:40px">Connect your wallet to chat with everyone.</p>'; return; }
    tabs.innerHTML = [...this.rooms.entries()].map(([room, c]) =>
      `<button class="tab ${room === this.active ? 'active' : ''}" data-room="${esc(room)}">${esc(c.title)}${window.Streaks && Streaks.roomUser(room) ? Streaks.badge(Streaks.roomUser(room)) : ''}${c.unread ? '<i class="dot"></i>' : ''}</button>`).join('');
    $$('.tab', tabs).forEach((b) => {
      b.onclick = () => { this.active = b.dataset.room; this.rooms.get(this.active).unread = false; this.render(); };
      b.ondblclick = () => this.rooms.get(b.dataset.room)?.closable && this.close(b.dataset.room);
    });
    const c = this.rooms.get(this.active);
    const log = $('#chat-log');
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    log.innerHTML = !c ? '' : c.messages.map((m) => m.system ? `<div class="sys">${esc(m.text)}</div>` : `
      <div class="msg"><a class="av" href="#/u/${m.user.id}">${esc(m.user.avatar)}</a>
        <div class="body"><a class="name" href="#/u/${m.user.id}">${esc(m.user.username)}</a>${m.user.holder ? '<span class="badge holder">holder</span> ' : ''}<span class="time">${ago(m.createdAt)}</span>
        <span class="flag" data-report="${m.id}" title="Report">⚑</span><div>${callLinks(esc(m.text))}</div></div></div>`).join('') || '<p class="muted" style="text-align:center">No messages yet. Say hi 👋</p>';
    // In a direct chat: the 🔥 streak you share, and whose turn it is today.
    const other = window.Streaks && Streaks.roomUser(this.active), st = other && Streaks.map.get(other);
    if (other) log.insertAdjacentHTML('afterbegin', !st || !st.count
      ? '<div class="chat-streak">🔥 Message each other every day, both of you, to start a streak</div>'
      : `<div class="chat-streak on ${st.atRisk ? 'risk' : ''}"><b>🔥 ${st.count}-day streak</b>${st.best > st.count ? ` · best ${st.best}` : ''}<span>${st.doneToday ? '✓ done for today'
        : st.atRisk ? `⏳ ends in ${Math.max(1, Math.ceil(st.hoursLeft))}h · ${st.youSentToday ? 'waiting on them' : 'send something!'}` : st.youSentToday ? 'waiting on them today' : 'your turn today'}</span></div>`);
    $$('[data-report]', log).forEach((f) => f.onclick = () => reportModal('message', f.dataset.report));
    $$('[data-join-call]', log).forEach((b) => b.onclick = () => joinCall(b.dataset.joinCall));
    if (atBottom || c?.justOpened !== false) { log.scrollTop = log.scrollHeight; if (c) c.justOpened = false; }
  },
};
$('#chat-form').onsubmit = (e) => {
  e.preventDefault();
  const input = $('#chat-input');
  if (!App.socket || !input.value.trim()) return;
  App.socket.emit('chat:send', { room: Chat.active, text: input.value }, (r) => { if (r?.error) toast(r.error, 'err'); });
  input.value = '';
};
function setDock(open) {
  $('.layout').classList.toggle('dock-closed', !open);
  $('#chat-fab').classList.toggle('hidden', open);
  localStorage.setItem('pm_dock', open ? '1' : '0');
}
$('#dock-toggle').onclick = () => setDock(false);
$('#chat-fab').onclick = () => setDock(true);
function openDM(user) {
  const [a, b] = [App.me.id, user.id].sort((x, y) => x - y);
  Chat.open(`dm:${a}-${b}`, '💬 ' + user.username);
  setDock(true);
}

function reportModal(type, id) {
  modal(`<h2>Report</h2><p class="muted">Tell the moderators what's wrong.</p><textarea id="rp-reason" maxlength="300" placeholder="Spam, abuse, scam…"></textarea>
    <div class="row" style="margin-top:12px"><button class="btn primary" id="rp-go">Send report</button><button class="btn ghost" data-action="close-modal">Cancel</button></div>`, (el) => {
    $('#rp-go', el).onclick = async () => { try { await api('/report', { method: 'POST', body: { type, id, reason: $('#rp-reason').value } }); closeModal(); toast('Thanks, we\'ll take a look', 'ok'); } catch (e) { toast(e.message, 'err'); } };
  });
}

// ---------- party rooms: video + chat that follow you between games ----------
const Party = {
  code: null, stream: null, peers: new Map(), members: [], pendingIce: new Map(), retries: new Map(),
  bind(s) {
    s.on('party:members', ({ code, members }) => { if (code === this.code) { this.members = members; this.renderMembers(); } });
    s.on('rtc:left', ({ socketId }) => this.dropPeer(socketId));
    s.on('party:open', ({ code, open }) => { if (code === this.code) this.setOpen(open); });
    s.on('rtc:signal', async ({ from, data }) => {
      let pc = this.peers.get(from);
      // A fresh offer replaces a link that already broke (the other side is reconnecting).
      if (pc && data.sdp?.type === 'offer' && ['failed', 'closed'].includes(pc.connectionState)) { pc.close(); this.peers.delete(from); pc = null; }
      if (!pc) pc = this.makePeer(from, false);
      try {
        if (data.sdp) {
          await pc.setRemoteDescription(data.sdp);
          for (const c of this.pendingIce.get(from) || []) await pc.addIceCandidate(c).catch(() => {});
          this.pendingIce.delete(from);
          if (data.sdp.type === 'offer') {
            await pc.setLocalDescription(await pc.createAnswer());
            s.emit('rtc:signal', { to: from, data: { sdp: pc.localDescription } });
          }
        } else if (data.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(data.candidate).catch(() => {});
          else this.pendingIce.set(from, [...(this.pendingIce.get(from) || []), data.candidate]);
        }
      } catch (e) { console.warn('rtc', e); }
    });
  },
  // "Friends can join": off by default (the room code is the invite). When on, people you follow who follow you back see a Join card in their feed.
  setOpen(open) { this.open = open; const b = $('#party-open'); b.classList.toggle('on', open); b.setAttribute('aria-pressed', open); b.title = open ? 'Friends can join from their feed: tap to make the room private' : 'Let friends join from their feed'; },
  toggleOpen() { App.socket?.emit('party:open', !this.open, (r) => { if (r?.error) return toast(r.error, 'err'); toast(r.open ? 'Friends can now join from their feed 👥' : 'Room is private again: invite link only', 'ok'); }); },
  async create(done) { this.emitJoin('party:create', undefined, done); },
  async join(code) { this.emitJoin('party:join', code); },
  async emitJoin(ev, code, done) {
    if (!App.socket) return toast('Log in first', 'err');
    if (!App.ice) App.ice = (await api('/ice').catch(() => null))?.iceServers || [{ urls: 'stun:stun.l.google.com:19302' }];
    if (!this.stream) {
      try { this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: 'user' }, audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch { toast('Camera/mic not allowed: you can still chat and watch', ''); this.stream = null; }
    }
    // If the server doesn't answer within 10 seconds, give up with a message instead of waiting forever.
    App.socket.timeout(10000).emit(ev, code, (timedOut, r) => {
      if (timedOut) { this.stopStream(); return toast("Couldn't reach the call. Check your connection and try again.", 'err'); }
      if (r?.error) { this.stopStream(); return toast(r.error, 'err'); }
      for (const pc of this.peers.values()) pc.close();
      this.peers.clear();
      this.code = r.code;
      $('#party').classList.remove('hidden');
      $('.layout').classList.add('on-call');
      $('#party-code').textContent = r.code;
      this.setOpen(!!r.open);
      $('#videos').innerHTML = '';
      this.tile('me', App.me.username + ' (you)', this.stream, true);
      const room = 'party:' + r.code;
      Chat.rooms.set(room, { title: '📹 ' + r.code, messages: r.messages || [], closable: false });
      Chat.active = room; Chat.render(); setDock(true);
      for (const p of r.peers) this.makePeer(p.socketId, true);
      this.status(window.currentGameName || '');
      window.route && window.route();
      done && done(r.code);
    });
  },
  makePeer(id, initiator) {
    const pc = new RTCPeerConnection({ iceServers: App.ice });
    this.peers.set(id, pc);
    if (this.stream) this.stream.getTracks().forEach((t) => pc.addTrack(t, this.stream));
    else if (initiator) { pc.addTransceiver('audio', { direction: 'recvonly' }); pc.addTransceiver('video', { direction: 'recvonly' }); }
    pc.onicecandidate = (e) => e.candidate && App.socket.emit('rtc:signal', { to: id, data: { candidate: e.candidate } });
    pc.ontrack = (e) => this.tile(id, this.nameOf(id), e.streams[0] || new MediaStream([e.track]));
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') { this.retries.delete(id); this.quality(); }
      if (pc.connectionState === 'failed') this.reconnect(id, pc);
      if (pc.connectionState === 'closed' && this.peers.get(id) === pc) this.dropPeer(id);
    };
    if (initiator) (async () => {
      await pc.setLocalDescription(await pc.createOffer());
      App.socket.emit('rtc:signal', { to: id, data: { sdp: pc.localDescription } });
    })().catch((e) => console.warn(e));
    return pc;
  },
  // A link that fails (bad network, busy phone) is rebuilt up to 3 times, then given up on.
  // Only one side (the lower id) dials again so the two don't both make offers at once.
  reconnect(id, pc) {
    if (this.peers.get(id) !== pc) return;
    const n = (this.retries.get(id) || 0) + 1;
    pc.close(); this.peers.delete(id);
    if (n > 3 || !this.code || !this.members.some((m) => m.socketId === id)) { this.retries.delete(id); return this.dropPeer(id); }
    this.retries.set(id, n);
    if (App.socket.id < id) setTimeout(() => { if (this.code && !this.peers.has(id) && this.members.some((m) => m.socketId === id)) this.makePeer(id, true); }, 1500 * n);
  },
  nameOf(id) { const m = this.members.find((x) => x.socketId === id); return m ? `${m.avatar} ${m.username}` : '…'; },
  tile(id, label, stream, muted) {
    let t = $(`#vt-${CSS.escape(id)}`);
    if (!t) {
      t = document.createElement('div'); t.className = 'vtile'; t.id = 'vt-' + id;
      t.innerHTML = `<video autoplay playsinline ${muted ? 'muted' : ''}></video><div class="noface hidden">🙂</div><span class="label"></span>`;
      $('#videos').appendChild(t); this.layout();
    }
    $('.label', t).textContent = label;
    const v = $('video', t);
    if (stream && v.srcObject !== stream) v.srcObject = stream;
    $('.noface', t).classList.toggle('hidden', !!(stream && stream.getVideoTracks().length));
  },
  dropPeer(id) { this.peers.get(id)?.close(); this.peers.delete(id); $(`#vt-${CSS.escape(id)}`)?.remove(); this.layout(); this.quality(); },
  // Calls are peer-to-peer: everyone sends their video to everyone else. In a big room, send smaller,
  // lighter video to each person so phones and home internet keep up (20 people = 19 uploads each).
  quality() {
    const n = this.peers.size;
    const kbps = n <= 2 ? 400 : n <= 5 ? 250 : n <= 9 ? 150 : n <= 14 ? 100 : 70;
    for (const pc of this.peers.values()) for (const s of pc.getSenders()) {
      if (s.track?.kind !== 'video') continue;
      const p = s.getParameters(); if (!p.encodings || !p.encodings.length) p.encodings = [{}];
      p.encodings[0].maxBitrate = kbps * 1000;
      p.encodings[0].maxFramerate = n > 9 ? 12 : n > 5 ? 18 : 24;
      p.encodings[0].scaleResolutionDownBy = n > 9 ? 2 : 1;
      s.setParameters(p).catch(() => {});
    }
  },
  layout() { const n = $('#videos').children.length; $('#videos').dataset.size = n > 9 ? 'l' : n > 4 ? 'm' : 's'; },
  renderMembers() {
    $('#party-members').innerHTML = this.members.map((m) => `<span class="chip">${esc(m.avatar)} ${esc(m.username)}${m.playing ? ' · 🎮 ' + esc(m.playing) : ''}</span>`).join('');
    for (const m of this.members) { const t = $(`#vt-${CSS.escape(m.socketId)}`); if (t) $('.label', t).textContent = `${m.avatar} ${m.username}`; }
  },
  status(playing) { if (this.code) App.socket?.emit('party:status', playing); },
  stopStream() { this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; },
  leave() {
    if (!this.code) return;
    App.socket?.emit('party:leave');
    for (const pc of this.peers.values()) pc.close();
    this.peers.clear(); this.retries.clear(); this.stopStream(); this.layout();
    Chat.rooms.delete('party:' + this.code);
    if (Chat.active.startsWith('party:')) Chat.active = 'lobby';
    this.code = null; this.members = [];
    $('#party').classList.add('hidden'); $('#videos').innerHTML = '';
    $('.layout').classList.remove('on-call');
    Chat.render();
    window.route && window.route();
  },
};
$('#party-leave').onclick = () => Party.leave();
// On a phone the call panel fills the screen. While you're on a call and it is closed, your friends'
// videos stay as a small strip above the game: tap it to open the full panel again.
const phoneCall = () => !!Party.code && matchMedia('(max-width: 760px)').matches;
$('#videos').addEventListener('click', () => { if (phoneCall() && $('.layout').classList.contains('dock-closed')) setDock(true); });
// Opening a game (or any other page) on a phone tucks the panel away so the page can be used.
window.addEventListener('hashchange', () => { if (phoneCall() && !location.hash.startsWith('#/rooms')) setDock(false); });

// ---------- video calls from chats and games ----------
// A call is a party room: it stays open while you move between games and chats.
function callLinks(html) {
  return html.replace(/(?:https?:\/\/[^\s<]*)?\/#\/rooms\/([A-Z0-9]{6,12})\b/g,
    (_, code) => `<button class="btn small primary join-call" data-join-call="${code}">📹 Join video call</button>`);
}
function joinCall(code) {
  if (Party.code === code) { setDock(true); return toast("You're already on this call", 'ok'); }
  Party.join(code);
}
// inviteRoom: a chat to post the invite in (a DM). Without one, the call starts and you share the 🔗 link.
function startCall(inviteRoom) {
  if (!App.me) return toast('Log in first', 'err');
  const invite = (code) => {
    if (inviteRoom) App.socket.emit('chat:send', { room: inviteRoom, text: `📹 Video call: join me ${location.origin}/#/rooms/${code}` }, () => {});
    toast(inviteRoom ? 'Calling… invite sent ✓' : 'Call started. Tap 🔗 to invite friends', 'ok');
  };
  if (Party.code) { setDock(true); if (inviteRoom) invite(Party.code); else toast("You're on a call. Tap 🔗 to invite friends", 'ok'); return; }
  Party.create(invite);
}
$('#call-btn').onclick = () => {
  const room = Chat.active || '';
  if (room.startsWith('party:')) return toast("You're on this call", 'ok');
  // Only DMs get an automatic invite; public chats (lobby, game chats) never get a call link posted to everyone.
  startCall(room.startsWith('dm:') ? room : null);
};
document.addEventListener('click', (e) => { if (e.target.closest('[data-call]')) { e.preventDefault(); startCall(null); } });
const callLabel = () => (Party.code ? '📹 On call' : '📹 Video call');
$('#party-open').onclick = () => Party.toggleOpen();
$('#party-copy').onclick = () => { navigator.clipboard?.writeText(`${location.origin}/#/rooms/${Party.code}`); toast('Invite link copied', 'ok'); };
$('#mic-btn').onclick = (e) => { const t = Party.stream?.getAudioTracks()[0]; if (!t) return toast('Mic not available'); t.enabled = !t.enabled; e.currentTarget.classList.toggle('off', !t.enabled); };
$('#cam-btn').onclick = (e) => { const t = Party.stream?.getVideoTracks()[0]; if (!t) return toast('Camera not available'); t.enabled = !t.enabled; e.currentTarget.classList.toggle('off', !t.enabled); };

// Share a win to the feed.
async function shareWin(playId) {
  try { await api('/posts', { method: 'POST', body: { playId } }); toast('Shared to the feed 🎉', 'ok'); }
  catch (e) { toast(e.message, 'err'); }
}

// Delegated click actions (the page's security policy forbids inline onclick handlers).
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const a = b.dataset.action;
  if (a === 'connect') connectModal();
  else if (a === 'close-modal') closeModal();
  else if (a === 'leave-party') Party.leave();
  else if (a === 'logout') logout();
  else if (a === 'share') { b.disabled = true; shareWin(b.dataset.play); }
  else if (a === 'copy-link') { navigator.clipboard?.writeText(location.origin); toast('Link copied: paste it in your wallet app\'s browser', 'ok'); }
  else if (a === 'copy-ca') { navigator.clipboard?.writeText(App.cfg.tokenMint); toast('Contract address copied', 'ok'); }
});
