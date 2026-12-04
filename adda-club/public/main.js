/* Router and pages. */
const view = $('#view');
const needLogin = () => `<div class="card" style="text-align:center;padding:40px"><h2>Join the club</h2><p class="muted">Connect your Solana wallet to post, chat, play and join tournaments. It's free.</p><button class="btn primary" data-action="connect">Connect wallet</button></div>`;
const disclaimer = () => `<p class="footer-note">Chips are free and have no cash value: they can't be bought or cashed out. Token tournaments are skill-only and only where allowed. 18+.</p>`;

const routes = {
  '': home, feed, games: gamesPage, game: gamePage, tournaments, play: tournamentPlay, practice, rooms, leaderboard, me: () => profile(App.me?.id), u: (id) => profile(Number(id)),
};

async function route() {
  if (App.cleanup) { try { App.cleanup(); } catch {} App.cleanup = null; }
  window.onFeedNew = window.onTournamentsUpdate = null;
  window.currentGameName = '';
  for (const room of [...Chat.rooms.keys()]) if (room.startsWith('game:') || room.startsWith('tourn:')) Chat.close(room);
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === (name || 'home') || (name === 'game' && a.dataset.nav === 'games') || (name === 'u' && a.dataset.nav === 'me')));
  view.scrollTop = 0;
  try { await (routes[name] || home)(...args); } catch (e) { view.innerHTML = `<div class="card">${esc(e.message)}</div>`; }
  Party.status(window.currentGameName);
}
window.route = route;
window.addEventListener('hashchange', route);

// ---------- Home ----------
async function home() {
  const meta = App.gameMeta;
  const hot = ['crash', 'teenpatti', 'andarbahar', 'mines', 'dragontiger', 'blackjack'];
  let bonus = '';
  if (App.me) {
    const ready = Date.now() >= App.me.nextBonusAt;
    bonus = `<button class="btn ${ready ? 'primary' : ''}" id="bonus" ${ready ? '' : 'disabled'}>${ready ? '🎁 Claim 5,000 free chips' : '🎁 Next bonus ' + new Date(App.me.nextBonusAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</button>`;
  }
  view.innerHTML = `<div>
    <section class="hero">
      <h1>Hang out. Play. Win bragging rights.</h1>
      <p>Video-call your friends while you play, chat with everyone, post your best moments, and climb skill tournaments.</p>
      <div class="row">${App.me ? `<a class="btn primary" href="#/rooms">📹 Start a room</a>${bonus}` : `<button class="btn primary" data-action="connect">Connect wallet</button><a class="btn" href="#/games">Browse games</a>`}</div>
    </section>
    <div class="section-title"><h2>🔥 Popular games</h2><a class="muted" href="#/games">All games →</a></div>
    <div class="grid">${meta.games.filter((g) => hot.includes(g.id)).map(gameCard).join('')}</div>
    <div class="section-title"><h2>🏆 Skill tournaments</h2><a class="muted" href="#/tournaments">See all →</a></div>
    <div class="grid">
      <a class="card game-card" href="#/tournaments"><span class="badge skill">skill</span><div class="icon">🔢</div><h3>2048 Speed Run</h3><p>5, 10 or 20 players. Same tiles for everyone. Best score takes the pool.</p></a>
      <a class="card game-card" href="#/tournaments"><span class="badge skill">skill</span><div class="icon">🧮</div><h3>Math Sprint</h3><p>60 seconds of mental maths. Fastest brain wins.</p></a>
      <a class="card game-card" href="#/rooms"><span class="badge hot">new</span><div class="icon">📹</div><h3>Party rooms</h3><p>Up to 6 friends on video. Your call stays open while you move between games.</p></a>
    </div>
    ${disclaimer()}</div>`;
  const b = $('#bonus'); if (b) b.onclick = guard(async () => { setMe(await api('/bonus', { method: 'POST' })); toast('+5,000 chips 🎁', 'ok'); home(); });
}
function gameCard(g) {
  return `<a class="card game-card" href="#/game/${g.id}">${g.type === 'live' ? '<span class="badge hot">live</span>' : `<span class="badge">${g.rtp}% RTP</span>`}
    <div class="icon">${GAME_ICONS[g.id]}</div><h3>${esc(g.name)}</h3><p>${esc(g.desc)}</p></a>`;
}

// ---------- Games ----------
function gamesPage() {
  view.innerHTML = `<div><h1>Games</h1>
    <p class="note">All house games use <b>free chips</b>. RTP = how much of every bet comes back to players on average (higher is better for you). Every result is provably fair.</p>
    <div class="section-title"><h2>Live</h2></div><div class="grid">${App.gameMeta.games.filter((g) => g.type === 'live').map(gameCard).join('')}</div>
    <div class="section-title"><h2>Cards</h2></div><div class="grid">${App.gameMeta.games.filter((g) => ['teenpatti', 'andarbahar', 'dragontiger', 'blackjack'].includes(g.id)).map(gameCard).join('')}</div>
    <div class="section-title"><h2>Quick games</h2></div><div class="grid">${App.gameMeta.games.filter((g) => !['crash', 'teenpatti', 'andarbahar', 'dragontiger', 'blackjack'].includes(g.id)).map(gameCard).join('')}</div>
    <div class="section-title"><h2>Skill games (tournaments)</h2></div><div class="grid">
      <a class="card game-card" href="#/practice/g2048"><span class="badge skill">skill</span><div class="icon">🔢</div><h3>2048 Speed Run</h3><p>Practise free, then enter a tournament.</p></a>
      <a class="card game-card" href="#/practice/math"><span class="badge skill">skill</span><div class="icon">🧮</div><h3>Math Sprint</h3><p>Practise free, then enter a tournament.</p></a></div>
    ${disclaimer()}</div>`;
}
async function gamePage(id) {
  const g = App.gameMeta.games.find((x) => x.id === id);
  if (!g) return gamesPage();
  if (!App.me) { view.innerHTML = needLogin(); return; }
  window.currentGameName = g.name;
  view.innerHTML = `<div><div class="spread"><h1>${GAME_ICONS[id]} ${esc(g.name)}</h1><span class="row"><span class="badge">${g.rtp}% RTP</span><button class="btn small" id="fair-btn">⚖️ Fairness</button></span></div><div id="game"></div>${disclaimer()}</div>`;
  App.cleanup = GameUIs[id]($('#game')) || null;
  Chat.open('game:' + id, GAME_ICONS[id] + ' ' + g.name, false);
  $('#fair-btn').onclick = fairnessModal;
}
async function fairnessModal() {
  const s = await api('/fair');
  modal(`<h2>⚖️ Provably fair</h2>
    <p class="muted" style="font-size:13px">Before you play, we lock in a secret server seed and show you its hash. Each result = HMAC-SHA256(server seed, "client seed:nonce:round"). When you rotate, the old server seed is revealed so you can check every past result.</p>
    <div class="stack"><div><label>Server seed hash (current)</label><div class="fairbox">${esc(s.serverSeedHash)}</div></div>
    <div><label>Client seed</label><input id="cs" value="${esc(s.clientSeed)}" style="width:100%"></div><div class="muted">Nonce: ${s.nonce}</div>
    <button class="btn primary" id="rot">Rotate & reveal server seed</button><div id="rev" class="fairbox"></div></div>`, (el) => {
    $('#rot', el).onclick = guard(async () => { const r = await api('/fair/rotate', { method: 'POST', body: { clientSeed: $('#cs').value } }); $('#rev', el).innerHTML = `Revealed seed: ${esc(r.revealedServerSeed)}<br>(hash ${esc(r.revealedHash)})<br>New hash: ${esc(r.serverSeedHash)}`; });
  });
}
function practice(game) {
  if (!['g2048', 'math'].includes(game)) return gamesPage();
  window.currentGameName = game === 'g2048' ? '2048 practice' : 'Math practice';
  view.innerHTML = '<div id="sk"></div>';
  App.cleanup = mountSkill($('#sk'), { game });
}

// ---------- Feed ----------
async function feed() {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  let scope = sessionStorage.getItem('feed_scope') || 'all', image = null;
  view.innerHTML = `<div style="max-width:620px">
    <div class="card composer"><div class="row" style="align-items:flex-start"><span style="font-size:30px">${esc(App.me.avatar)}</span>
      <div style="flex:1"><textarea id="post-text" maxlength="1000" placeholder="What's happening, ${esc(App.me.username)}?"></textarea><img id="post-prev" class="preview-img hidden">
      <div class="spread" style="margin-top:8px"><label class="btn small" style="margin:0;color:var(--text)">📷 Photo<input type="file" id="post-file" accept="image/*" hidden></label><button class="btn primary" id="post-go">Post</button></div></div></div></div>
    <div class="row" style="margin:16px 0"><button class="btn small ${scope === 'all' ? 'sel' : ''}" data-s="all">For you</button><button class="btn small ${scope === 'following' ? 'sel' : ''}" data-s="following">Following</button><span id="new-posts"></span></div>
    <div id="posts" class="stack"></div><div style="text-align:center;margin:16px"><button class="btn hidden" id="more">Load more</button></div></div>`;
  $('#post-file').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; image = await shrinkImage(f); $('#post-prev').src = image; $('#post-prev').classList.remove('hidden'); };
  $('#post-go').onclick = guard(async () => {
    await api('/posts', { method: 'POST', body: { text: $('#post-text').value, image } });
    $('#post-text').value = ''; image = null; $('#post-prev').classList.add('hidden'); load(true);
  });
  $$('[data-s]').forEach((b) => b.onclick = () => { sessionStorage.setItem('feed_scope', b.dataset.s); feed(); });
  let last = null;
  async function load(reset) {
    if (reset) { last = null; $('#posts').innerHTML = ''; $('#new-posts').innerHTML = ''; }
    const posts = await api(`/feed?scope=${scope}${last ? '&before=' + last : ''}`);
    $('#posts').insertAdjacentHTML('beforeend', posts.map(postHtml).join('') || (reset ? '<p class="muted" style="text-align:center">Nothing here yet. Follow people or write the first post!</p>' : ''));
    wirePosts($('#posts'));
    if (posts.length) last = posts[posts.length - 1].id;
    $('#more').classList.toggle('hidden', posts.length < 20);
  }
  $('#more').onclick = () => load();
  window.onFeedNew = () => { $('#new-posts').innerHTML = '<button class="btn small primary" id="np">New posts ↑</button>'; $('#np').onclick = () => load(true); };
  await load(true);
}
function postHtml(p) {
  return `<article class="card post ${p.kind === 'win' ? 'win' : ''}" data-id="${p.id}">
    <div class="post-head"><a class="av" href="#/u/${p.user.id}">${esc(p.user.avatar)}</a><div class="who">${userLink(p.user, false)}<div class="muted" style="font-size:12px">${ago(p.createdAt)}${p.kind === 'win' ? ' · 🏆 big win' : ''}</div></div></div>
    ${p.text ? `<div class="post-text">${esc(p.text)}</div>` : ''}${p.image ? `<img class="photo" src="${esc(p.image)}" loading="lazy" alt="">` : ''}
    <div class="post-actions"><button data-like class="${p.liked ? 'liked' : ''}">${p.liked ? '❤️' : '🤍'} <span>${p.likes}</span></button>
      <button data-comments>💬 ${p.comments}</button><button data-share>🔗 Share</button>
      ${p.user.id === App.me.id || App.me.admin ? '<button data-del>🗑️</button>' : '<button data-report>⚑</button>'}</div>
    <div class="comments hidden"></div></article>`;
}
function wirePosts(root) {
  $$('.post', root).forEach((el) => {
    if (el.dataset.wired) return; el.dataset.wired = 1;
    const id = el.dataset.id;
    $('[data-like]', el).onclick = guard(async (e) => { const r = await api(`/posts/${id}/like`, { method: 'POST' }); const b = e.target.closest('button'); b.classList.toggle('liked', r.liked); b.innerHTML = `${r.liked ? '❤️' : '🤍'} <span>${r.likes}</span>`; });
    $('[data-share]', el).onclick = () => { navigator.clipboard?.writeText(`${location.origin}/#/u/${el.querySelector('.av').getAttribute('href').split('/')[2]}`); toast('Profile link copied', 'ok'); };
    $('[data-del]', el) && ($('[data-del]', el).onclick = guard(async () => { await api(`/posts/${id}`, { method: 'DELETE' }); el.remove(); }));
    $('[data-report]', el) && ($('[data-report]', el).onclick = () => reportModal('post', id));
    $('[data-comments]', el).onclick = guard(async () => {
      const box = $('.comments', el);
      if (!box.classList.contains('hidden')) return box.classList.add('hidden');
      const list = await api(`/posts/${id}/comments`);
      box.innerHTML = list.map((c) => `<div>${userLink(c.user)} ${esc(c.text)} <span class="muted" style="font-size:11px">${ago(c.createdAt)}</span></div>`).join('') +
        `<form class="row"><input placeholder="Add a comment…" maxlength="500" style="flex:1"><button class="btn small">Reply</button></form>`;
      box.classList.remove('hidden');
      $('form', box).onsubmit = guard(async (e) => { e.preventDefault(); const i = $('input', box); if (!i.value.trim()) return; await api(`/posts/${id}/comments`, { method: 'POST', body: { text: i.value } }); box.classList.add('hidden'); $('[data-comments]', el).click(); });
    });
  });
}
function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, 1080 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error('Could not read that image'));
    img.src = url;
  });
}

// ---------- Tournaments ----------
async function tournaments() {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  let tab = sessionStorage.getItem('t_tab') || 'chips';
  const { list } = await api('/tournaments');
  const cfg = App.cfg;
  const tokenNote = !cfg.paidMode
    ? `<p class="note">Token tournaments are <b>coming soon</b>. They'll open once deposits and withdrawals are audited and the legal setup is done. Practise and play chip tournaments meanwhile.</p>`
    : !cfg.paidAvailableHere ? `<p class="note">Token tournaments aren't available in your region.</p>` : `<p class="note">Skill only. You pay a fixed entry fee; the platform keeps ${list[0]?.feePct ?? 10}% and the rest goes to the winners.</p>`;
  const shown = list.filter((t) => t.currency === tab);
  view.innerHTML = `<div><div class="spread"><h1>🏆 Skill tournaments</h1><div class="row"><a class="btn small" href="#/practice/g2048">Practise 2048</a><a class="btn small" href="#/practice/math">Practise Math</a></div></div>
    <p class="muted">Join a lobby of 5, 10 or 20 players. When it's full you get 15 minutes to play your one attempt. Highest verified scores split the prize pool.</p>
    <div class="row" style="margin:12px 0"><button class="btn small ${tab === 'chips' ? 'sel' : ''}" data-t="chips">🪙 Chip cups</button><button class="btn small ${tab === 'token' ? 'sel' : ''}" data-t="token">💠 $${esc(cfg.tokenSymbol)} cups</button></div>
    ${tab === 'token' ? tokenNote : ''}
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">${shown.map(tCard).join('') || '<p class="muted">No tournaments right now.</p>'}</div>${disclaimer()}</div>`;
  $$('[data-t]').forEach((b) => b.onclick = () => { sessionStorage.setItem('t_tab', b.dataset.t); tournaments(); });
  $$('[data-join]').forEach((b) => b.onclick = guard(async () => { await api(`/tournaments/${b.dataset.join}/join`, { method: 'POST' }); await refreshMe(); toast('You\'re in! 🎉', 'ok'); tournaments(); }));
  $$('[data-leave]').forEach((b) => b.onclick = guard(async () => { await api(`/tournaments/${b.dataset.leave}/leave`, { method: 'POST' }); await refreshMe(); tournaments(); }));
  window.onTournamentsUpdate = () => { clearTimeout(window._tt); window._tt = setTimeout(() => location.hash.startsWith('#/tournaments') && tournaments(), 400); };
}
function tCard(t) {
  const cur = t.currency === 'chips' ? 'chips' : '$' + App.cfg.tokenSymbol;
  const tokenLocked = t.currency === 'token' && !App.cfg.paidAvailableHere;
  let action = '';
  if (t.status === 'open') action = t.joined ? `<button class="btn small" data-leave="${t.id}">Leave (refund)</button><span class="muted">Waiting for players…</span>` : `<button class="btn primary" data-join="${t.id}" ${tokenLocked ? 'disabled' : ''}>Join · ${fmt(t.entryFee)} ${cur}</button>`;
  else if (t.status === 'live') action = t.joined && !t.myEntry.submitted ? `<a class="btn primary" href="#/play/${t.id}">▶ Play your run</a><span class="muted">ends ${new Date(t.endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>` : t.joined ? `<span class="muted">Your score: <b>${fmt(t.myEntry.score)}</b>. Waiting for others…</span>` : '<span class="muted">In progress</span>';
  const results = t.status === 'settled' ? `<table>${t.players.slice(0, 5).map((p) => `<tr><td>#${p.rank}</td><td>${esc(p.avatar)} ${esc(p.username)}</td><td>${fmt(p.score)}</td><td class="${p.prize ? 'win' : 'muted'}">${p.prize ? '+' + fmt(p.prize) : ''}</td></tr>`).join('')}</table>` : '';
  const prizes = t.split.map((s, i) => `${['🥇', '🥈', '🥉', '4th', '5th'][i]} ${fmt(Math.floor(t.entryFee * t.maxPlayers * (1 - t.feePct / 100) * s))}`).join(' · ');
  return `<div class="card t-card"><div class="spread"><h3 style="margin:0">${GAME_ICONS[t.game]} ${esc(t.gameName)}</h3><span class="badge ${t.status === 'live' ? 'hot' : ''}">${t.status}</span></div>
    <div class="muted" style="font-size:13px;margin:4px 0">${esc(t.desc)}</div>
    <div class="spread" style="font-size:13px"><span>${t.players.length}/${t.maxPlayers} players</span><span>Pool ${fmt(t.prizePool)} ${cur}</span></div>
    <div class="progress"><div style="width:${(t.players.length / t.maxPlayers) * 100}%"></div></div>
    <div class="players">${t.players.map((p) => `<span title="${esc(p.username)}">${esc(p.avatar)}</span>`).join('')}</div>
    <div class="muted" style="font-size:12px;margin-bottom:8px">Full lobby pays: ${prizes}</div>${results}<div class="row">${action}</div></div>`;
}
async function tournamentPlay(id) {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  const t = await api('/tournaments/' + id);
  window.currentGameName = t.gameName + ' cup';
  view.innerHTML = '<div id="sk"></div>';
  App.cleanup = mountSkill($('#sk'), { game: t.game, tournamentId: t.id });
  Chat.open('tourn:' + t.id, '🏆 Cup #' + t.id, false);
}

// ---------- Rooms ----------
function rooms(code) {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  if (code && Party.code !== code.toUpperCase()) { Party.join(code); }
  view.innerHTML = `<div style="max-width:640px">
    <h1>📹 Party rooms</h1>
    <p class="muted">Start a video room with up to 6 friends. The call stays open in the side panel while each of you plays any game, and everyone can see what the others are playing.</p>
    ${Party.code ? `<div class="card"><h3>You're in room <b>${esc(Party.code)}</b></h3><p class="muted">Share this link with friends:</p>
      <div class="row"><input readonly value="${esc(location.origin + '/#/rooms/' + Party.code)}" style="flex:1"><button class="btn" id="cp">Copy</button></div>
      <div class="row" style="margin-top:12px"><a class="btn primary" href="#/games">Pick a game →</a><button class="btn" data-action="leave-party">Leave room</button></div></div>`
    : `<div class="card stack"><button class="btn primary big" id="create">Start a new room</button>
      <div class="row"><input id="code" placeholder="Room code" maxlength="6" style="flex:1;text-transform:uppercase"><button class="btn" id="join">Join</button></div></div>`}
    <p class="note" style="margin-top:16px">Video goes directly between you and your friends (WebRTC). Only people in the room can join the call. Be kind: use ⚑ to report anyone breaking the rules.</p></div>`;
  $('#create') && ($('#create').onclick = () => Party.create());
  $('#join') && ($('#join').onclick = () => Party.join($('#code').value.trim().toUpperCase()));
  $('#cp') && ($('#cp').onclick = () => { navigator.clipboard?.writeText(location.origin + '/#/rooms/' + Party.code); toast('Copied', 'ok'); });
}

// ---------- Leaderboard ----------
async function leaderboard() {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  const lb = await api('/leaderboard');
  const col = (title, rows, unit) => `<div class="card"><h2>${title}</h2>${rows.map((u, i) => `<div class="lb-row"><span class="n">${i + 1}</span><span style="flex:1">${userLink(u)}</span><b>${fmt(u.value)}</b> <span class="muted">${unit}</span></div>`).join('') || '<p class="muted">Nobody yet</p>'}</div>`;
  view.innerHTML = `<div><h1>📊 Leaderboards</h1><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">${col('🏆 Tournament wins', lb.tournaments, 'wins')}${col('🪙 Chip stacks', lb.chips, 'chips')}</div></div>`;
}

// ---------- Profile ----------
async function profile(id) {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  const u = await api('/users/' + id);
  const mine = u.id === App.me.id;
  view.innerHTML = `<div style="max-width:620px">
    <div class="card"><div class="row" style="align-items:flex-start"><span style="font-size:64px;line-height:1">${esc(u.avatar)}</span>
      <div style="flex:1"><h1 style="margin-bottom:2px">${esc(u.username)} ${u.holder ? '<span class="badge holder">holder</span>' : ''}</h1><div class="muted" style="font-size:13px">${esc(u.wallet)}</div>
      <p>${esc(u.bio) || '<span class="muted">No bio yet</span>'}</p>
      <div class="row" style="font-size:14px"><span><b>${u.followers}</b> followers</span><span><b>${u.following}</b> following</span><span><b>${u.stats.tournamentWins}</b> cup wins</span><span><b>${fmt(u.stats.plays)}</b> games</span></div></div></div>
      <div class="row" style="margin-top:12px">${mine ? `<button class="btn" id="edit">Edit profile</button>${App.me.admin ? '<span class="badge hot">admin</span>' : ''}` : `<button class="btn ${u.isFollowing ? '' : 'primary'}" id="follow">${u.isFollowing ? 'Following ✓' : 'Follow'}</button><button class="btn" id="dm">💬 Message</button><button class="btn ghost" id="rep">⚑ Report</button>`}</div></div>
    <h2 style="margin-top:20px">Posts</h2><div id="posts" class="stack">${u.posts.map(postHtml).join('') || '<p class="muted">No posts yet.</p>'}</div></div>`;
  wirePosts($('#posts'));
  if (mine) $('#edit').onclick = () => editProfileModal();
  else {
    $('#follow').onclick = guard(async () => { await api(`/users/${u.id}/follow`, { method: 'POST' }); profile(id); });
    $('#dm').onclick = () => openDM(u);
    $('#rep').onclick = () => reportModal('user', u.id);
  }
}

// ---------- boot ----------
(async function boot() {
  [App.cfg, App.gameMeta] = await Promise.all([api('/config'), api('/games')]);
  document.title = App.cfg.appName; $('#app-name').textContent = App.cfg.appName;
  setDock(localStorage.getItem('adda_dock') !== '0' && innerWidth > 760);
  if (App.token) { try { setMe(await api('/me')); connectSocket(); } catch { /* token expired */ } }
  Chat.render();
  route();
})();
