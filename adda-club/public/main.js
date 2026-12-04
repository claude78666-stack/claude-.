/* Router and pages. */
const view = $('#view');
const needLogin = () => `<div class="card" style="text-align:center;padding:40px"><h2>Join the club</h2><p class="muted">Connect your Solana wallet to post, chat, play and join tournaments. It's free.</p><button class="btn primary" data-action="connect">Connect wallet</button></div>`;
const disclaimer = () => `<p class="footer-note">Chips are free and have no cash value: they can't be bought or cashed out. Token tournaments are skill-only and only where allowed. 18+.</p>`;

const routes = {
  '': () => (App.me ? feed() : home()), feed, games: gamesPage, game: gamePage, tournaments, play: tournamentPlay, tplay: chanceTournament, cup: (id, code) => cupInvite(id, code), join: (id, code) => tInvite(id, code), practice, fun: funGame, rooms, leaderboard, rewards, admin,
  me: () => profile(App.me?.id), u: (id) => profile(Number(id)), terms,
};

async function route() {
  if (App.cleanup) { try { App.cleanup(); } catch {} App.cleanup = null; }
  window.TCTX = null;
  document.querySelectorAll('.match-overlay, .story-viewer').forEach((o) => o.remove()); // overlays don't follow you to another page
  window.onFeedNew = window.onTournamentsUpdate = null;
  window.currentGameName = '';
  for (const room of [...Chat.rooms.keys()]) if (room.startsWith('game:') || room.startsWith('tourn:')) Chat.close(room);
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  document.body.dataset.route = name || 'home';
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === (name || (App.me ? 'feed' : 'home')) || (a.dataset.nav === 'games' && a.closest('.bottomnav') && ['game', 'fun', 'practice', 'tournaments', 'tplay', 'play', 'cup', 'join', 'rooms', 'leaderboard'].includes(name))
    || (name === 'game' && a.dataset.nav === 'games') || (name === 'u' && Number(args[0]) === App.me?.id && a.dataset.nav === 'me')));
  view.scrollTop = 0;
  try { await (routes[name] || home)(...args); } catch (e) { view.innerHTML = `<div class="card">${esc(e.message)}</div>`; }
  Party.status(window.currentGameName);
}
window.route = route;
window.addEventListener('hashchange', route);

// ---------- Home ----------
async function home() {
  if (!App.me) return landing();
  const meta = App.gameMeta;
  const hot = ['crash', 'colors', 'teenpatti', 'andarbahar', 'jhandimunda', 'dragontiger'];
  let bonus = '';
  if (App.me) {
    const ready = Date.now() >= App.me.nextBonusAt;
    bonus = `<button class="btn ${ready ? 'primary' : ''}" id="bonus" ${ready ? '' : 'disabled'}>${ready ? '🎁 Claim 5,000 free chips' : '🎁 Next bonus ' + new Date(App.me.nextBonusAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</button>`;
  }
  view.innerHTML = `<div><div id="stories-bar"></div>
    <section class="hero">
      <span class="eyebrow">❤️ Games are better together</span>
      <h1>Play with your people.</h1>
      <p>Jump on video with friends, play ${App.gameMeta.games.length + 4} games together (Ludo and Rummy too), chat with everyone and win free $${esc(App.cfg.tokenSymbol)} tournaments.</p>
      <div class="row">${App.me ? `<a class="btn primary" href="#/discover">💘 Find a playmate</a><a class="btn" href="#/rooms">📹 Start a room</a>${bonus}` : `<button class="btn primary" data-action="connect">Connect wallet</button><a class="btn" href="#/games">Browse games</a>`}</div>
    </section>
    <div id="free-cups"></div>
    <div class="section-title"><h2>🔥 Popular games</h2><a class="muted" href="#/games">All games →</a></div>
    <div class="grid">${meta.games.filter((g) => hot.includes(g.id)).map(gameCard).join('')}</div>
    <div class="section-title"><h2>🏆 Skill tournaments</h2><a class="muted" href="#/tournaments">See all →</a></div>
    <div class="grid">
      <a class="card game-card" style="${gameColors('g2048')}" href="#/tournaments"><span class="badge skill">skill</span><div class="icon">🔢</div><h3>2048 Speed Run</h3><p>5, 10 or 20 players. Same tiles for everyone. Best score takes the pool.</p></a>
      <a class="card game-card" style="${gameColors('math')}" href="#/tournaments"><span class="badge skill">skill</span><div class="icon">🧮</div><h3>Math Sprint</h3><p>60 seconds of mental maths. Fastest brain wins.</p></a>
      <a class="card game-card" style="${gameColors('rooms')}" href="#/rooms"><span class="badge hot">new</span><div class="icon">📹</div><h3>Party rooms</h3><p>Up to 6 friends on video. Your call stays open while you move between games.</p></a>
    </div>
    ${disclaimer()}</div>`;
  Stories.bar($('#stories-bar'));
  if (App.me) api('/tournaments').then(({ list }) => {
    const free = list.filter((t) => t.kind === 'freeroll' && t.status === 'live');
    if (!free.length || !$('#free-cups')) return;
    $('#free-cups').innerHTML = `<div class="section-title"><h2>🎁 Free $${esc(App.cfg.tokenSymbol)} cups: live now</h2><a class="muted" href="#/tournaments">All cups →</a></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">${free.map(tCard).join('')}</div>`;
    wireTCards($('#free-cups'));
  }).catch(() => {});
  const b = $('#bonus'); if (b) b.onclick = guard(async () => { setMe(await api('/bonus', { method: 'POST' })); toast('+5,000 chips 🎁', 'ok'); home(); });
}
// ---------- Landing (logged out): a proper website front page ----------
function tokenBlock() {
  const sym = '$' + esc(App.cfg.tokenSymbol), mint = App.cfg.tokenMint;
  return `<div class="ca-box">${mint ? `<span class="muted">Official ${sym} contract</span><code id="ca">${esc(mint)}</code>
      <div class="row"><button class="btn small" data-action="copy-ca">📋 Copy</button><a class="btn small" href="https://pump.fun/coin/${encodeURIComponent(mint)}" target="_blank" rel="noopener">Buy on pump.fun ↗</a><a class="btn small ghost" href="https://solscan.io/token/${encodeURIComponent(mint)}" target="_blank" rel="noopener">Solscan ↗</a></div>`
    : `<span class="muted">Contract address</span><code>Announced at launch</code>`}
    <p class="muted" style="font-size:12px;margin:8px 0 0">Only this exact contract is used anywhere on ${esc(App.cfg.appName)}. Any other token with the same name is fake.</p></div>`;
}
// landing() lives in landing.js
function siteFooter() {
  return `<footer class="l-footer"><div class="l-foot-brand"><img src="/logo.svg" alt="" width="28" height="28"><b>${esc(App.cfg.appName)}</b><span class="muted">Play with your people.</span></div>
    <nav><a href="#/games">Games</a><a href="#/tournaments">Tournaments</a><a href="#/discover">Discover</a><a href="#/terms">Terms & fees</a></nav>
    <p class="muted">18+ only. Chips are free and have no cash value. ${'$' + esc(App.cfg.tokenSymbol)} is a community token, not an investment, and its price can go to zero. Nothing here is financial advice.</p></footer>`;
}
function terms() {
  const sym = '$' + esc(App.cfg.tokenSymbol);
  view.innerHTML = `<div class="card prose"><h1>Terms, fees & safety</h1>
    <h3>Age</h3><p>You must be 18 or older. Discover (matching) is 18+ and your birth date can't be changed after you set it.</p>
    <h3>Chips</h3><p>Chips are free play money. They can't be bought, sold, transferred out or exchanged for anything of value.</p>
    <h3>Free ${sym} cups</h3><p>Free to enter. Prizes come from the ${esc(App.cfg.appName)} treasury and are sent to the wallet you logged in with. There is no fee on free cups. We pay the Solana network fee. Accounts must be at least ${TINFO?.minAccountAgeH ?? 24} hours old to receive prizes, and one person may use one account.</p>
    <h3>Player cups</h3><p>Anyone can host a cup. Players enter free. The host pays the prize pool up front in ${sym} only. The platform keeps ${App.cfg.hostFeePct ?? 10}% of the pool as a fee, shown before paying and on every player cup; the winners share the rest. Winners are paid from the treasury when the cup ends; any part of the prize nobody won goes back to the host. A paid cup nobody has joined can be cancelled for a full refund.</p>
    <h3>Tournament fees</h3><p>Chip Sit &amp; Go and chip skill cups keep a platform fee of ${App.cfg.platformFeePct ?? 10}% of entries. The prize pool shown on every lobby is already after this fee. Paid ${sym} entries, if ever offered, are skill-only, where permitted by law, and show the same fee.</p>
    <h3>The token</h3><p>${sym} is a community token on Solana. Only the official contract (${App.cfg.tokenMint ? `<code>${esc(App.cfg.tokenMint)}</code>` : 'announced at launch'}) is used here. It is not an investment and can lose all value.</p>
    <h3>Safety</h3><p>Meet in public, never send money or seed phrases to anyone, and use Block and Report. We remove accounts that harass, scam or post explicit content.</p>
    ${siteFooter()}</div>`;
}
function gameCard(g) {
  return `<a class="card game-card" style="${gameColors(g.id)}" href="#/game/${g.id}">${g.type === 'live' ? '<span class="badge hot live">live</span>' : `<span class="badge">${g.rtp}% RTP</span>`}
    <div class="icon">${GAME_ICONS[g.id]}</div><h3>${esc(g.name)}</h3><p>${esc(g.desc)}</p></a>`;
}

// ---------- Games ----------
const GAME_GROUPS = [
  ['Live rounds', ['crash', 'colors']],
  ['Cards', ['teenpatti', 'andarbahar', 'dragontiger', 'baccarat', 'blackjack', 'holdem', 'videopoker', 'hilo']],
  ['Wheels', ['carroulette', 'zoo', 'roulette', 'wheel']],
  ['Dice & numbers', ['jhandimunda', 'sevenup', 'sicbo', 'dice', 'keno', 'limbo', 'coinflip']],
  ['Arcade & slots', ['mines', 'tower', 'plinko', 'fishing', 'scratch', 'gems', 'slots', 'lucky777', 'racers']],
  ['Sports', ['penalty', 'cricket']],
];
function gamesPage() {
  const by = (ids) => ids.map((id) => App.gameMeta.games.find((g) => g.id === id)).filter(Boolean).map(gameCard).join('');
  view.innerHTML = `<div><h1>Games</h1>
    <div class="hub">
      <a class="hub-card" href="#/tournaments"><span>🏆</span><b>Tournaments</b><small>Free cups &amp; chip cups</small></a>
      <button class="hub-card" data-hub="make"><span>➕</span><b>Create tournament</b><small>Same entry for everyone</small></button>
      <button class="hub-card" data-hub="call"><span>📹</span><b>Video call</b><small>Play together, up to 6</small></button>
      <a class="hub-card" href="#/leaderboard"><span>📊</span><b>Leaders</b><small>Top players</small></a>
    </div>
    <p class="note">Play any game solo with <b>free chips</b>, or enter it as a <a href="#/tournaments"><b>tournament</b></a>: free $${esc(App.cfg.tokenSymbol)} cups and chip Sit &amp; Go lobbies run for every game. RTP = how much of every bet comes back on average. Every result is provably fair.</p>
    ${GAME_GROUPS.map(([title, ids]) => `<div class="section-title"><h2>${title}</h2></div><div class="grid">${by(ids)}</div>`).join('')}
    <div class="section-title"><h2>Skill games</h2></div><div class="grid">
      <a class="card game-card" style="${gameColors('g2048')}" href="#/practice/g2048"><span class="badge skill">skill</span><div class="icon">🔢</div><h3>2048 Speed Run</h3><p>Practise free, then enter a tournament.</p></a>
      <a class="card game-card" style="${gameColors('math')}" href="#/practice/math"><span class="badge skill">skill</span><div class="icon">🧮</div><h3>Math Sprint</h3><p>Practise free, then enter a tournament.</p></a></div>
    <div class="section-title"><h2>Board &amp; table games</h2><span class="muted" style="font-size:13px">vs the computer · just for fun, no chips</span></div><div class="grid">
      <a class="card game-card" style="${gameColors('ludo')}" href="#/fun/ludo"><span class="badge">free play</span><div class="icon">🎲</div><h3>Ludo</h3><p>Race your 4 tokens home against 3 computer players.</p></a>
      <a class="card game-card" style="${gameColors('rummy')}" href="#/fun/rummy"><span class="badge">free play</span><div class="icon">🃏</div><h3>Rummy</h3><p>13 cards. Make sequences and sets, then declare.</p></a></div>
    <p class="note" style="margin-top:20px">Coming next: Ludo and Rummy tables with your friends, and Carrom.</p>
    ${disclaimer()}</div>`;
  $('[data-hub="make"]').onclick = guard(() => Cups.create());
  $('[data-hub="call"]').onclick = guard(() => Create.call());
}
async function gamePage(id) {
  const g = App.gameMeta.games.find((x) => x.id === id);
  if (!g) return gamesPage();
  if (!App.me) { view.innerHTML = needLogin(); return; }
  window.currentGameName = g.name;
  view.innerHTML = `<div><div class="spread"><h1>${GAME_ICONS[id]} ${esc(g.name)}</h1><span class="row"><span class="badge">${g.rtp}% RTP</span><button class="btn small primary" data-call>${callLabel()}</button><button class="btn small" id="fair-btn">⚖️ Fairness</button></span></div><div id="game"></div>${disclaimer()}</div>`;
  App.cleanup = GameUIs[id]($('#game')) || null;
  Chat.open('game:' + id, GAME_ICONS[id] + ' ' + g.name, false);
  api('/tournaments').then(({ list }) => {
    const mine = list.filter((t) => t.game === id && t.status !== 'settled');
    if (!mine.length || !$('#game')) return;
    $('#game').insertAdjacentHTML('afterend', `<div class="section-title"><h2>🏆 ${esc(g.name)} tournaments</h2></div><div class="grid" id="gtc" style="grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">${mine.slice(0, 3).map(tCard).join('')}</div>`);
    wireTCards($('#gtc'));
  }).catch(() => {});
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

function funGame(game) {
  if (!FunGames[game]) return gamesPage();
  window.currentGameName = { ludo: 'Ludo', rummy: 'Rummy' }[game];
  view.innerHTML = `<div><div class="spread"><h1>${GAME_ICONS[game]} ${window.currentGameName}</h1><span class="row"><span class="badge">vs computer · free play</span><button class="btn small primary" data-call>${callLabel()}</button></span></div><div id="fun"></div></div>`;
  App.cleanup = FunGames[game]($('#fun')) || null;
}

// ---------- Feed (Instagram-style) ----------
const ICON = {
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.3 4.5 6.9 4.5c2 0 3.5 1.1 5.1 3 1.6-1.9 3.1-3 5.1-3 3.6 0 5.5 3.5 4.2 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>',
  comment: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.7 16.6A9 9 0 1 0 17 20.3L21.5 21.5z"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 3 9.2 10.1M22 3l-6.6 18-4.2-8.1L2.5 8.6z"/></svg>',
};
async function feed() {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  let scope = sessionStorage.getItem('feed_scope') || 'all';
  view.innerHTML = `<div class="ig-feed"><div id="stories-bar"></div>
    <button class="ig-compose" data-new-post>${avHtml(App.me, 'sm')}<span class="muted">What's new, ${esc(App.me.username)}?</span><span class="ig-plus">＋</span></button>
    <div class="ig-tabs"><button class="${scope === 'all' ? 'sel' : ''}" data-s="all">For you</button><button class="${scope === 'following' ? 'sel' : ''}" data-s="following">Following</button><span id="new-posts"></span></div>
    <div id="posts" class="ig-posts"></div><div style="text-align:center;margin:16px"><button class="btn hidden" id="more">Load more</button></div></div>`;
  Stories.bar($('#stories-bar'));
  $('[data-new-post]').onclick = () => Create.post();
  $$('[data-s]').forEach((b) => b.onclick = () => { sessionStorage.setItem('feed_scope', b.dataset.s); feed(); });
  let last = null;
  async function load(reset) {
    if (reset) { last = null; $('#posts').innerHTML = ''; $('#new-posts').innerHTML = ''; }
    const posts = await api(`/feed?scope=${scope}${last ? '&before=' + last : ''}`);
    $('#posts').insertAdjacentHTML('beforeend', posts.map(postHtml).join('') || (reset ? '<p class="muted" style="text-align:center;padding:30px 0">Nothing here yet. Tap ＋ to share the first post!</p>' : ''));
    wirePosts($('#posts'));
    if (posts.length) last = posts[posts.length - 1].id;
    $('#more').classList.toggle('hidden', posts.length < 20);
  }
  $('#more').onclick = () => load();
  window.onFeedNew = () => { $('#new-posts').innerHTML = '<button class="btn small primary" id="np">New posts ↑</button>'; $('#np').onclick = () => load(true); };
  await load(true);
}
function postHtml(p) {
  const textCard = !p.image && p.text && p.text.length <= 220;
  const media = p.video ? `<div class="ig-media video" data-dbl><video src="${esc(p.video)}" loop muted playsinline preload="metadata"></video><button class="ig-sound" data-sound aria-label="Sound">🔇</button><span class="ig-pop">${ICON.heart}</span></div>`
    : p.image ? `<div class="ig-media" data-dbl><img src="${esc(p.image)}" loading="lazy" alt=""><span class="ig-pop">${ICON.heart}</span></div>`
    : textCard ? `<div class="ig-media text-card ${p.kind === 'win' ? 'win' : ''}" data-dbl><p>${esc(p.text)}</p><span class="ig-pop">${ICON.heart}</span></div>` : '';
  const caption = p.text && !textCard ? `<div class="ig-cap"><a href="#/u/${p.user.id}"><b>${esc(p.user.username)}</b></a> ${esc(p.text)}</div>` : '';
  return `<article class="ig-post post ${p.kind === 'win' ? 'win' : ''}" data-id="${p.id}" data-user="${p.user.id}">
    <header class="ig-head"><a class="ig-av" href="#/u/${p.user.id}">${p.user.photo ? `<img src="${esc(p.user.photo)}" alt="">` : `<span>${esc(p.user.avatar)}</span>`}</a>
      <div class="who"><a href="#/u/${p.user.id}"><b>${esc(p.user.username)}</b></a>${p.user.holder ? ' <span class="badge holder" title="Holds the token">holder</span>' : ''}
        <small class="muted">${p.kind === 'win' ? '🏆 Big win · ' : ''}${ago(p.createdAt)}</small></div>
      <button class="ig-more" data-more aria-label="More">⋯</button></header>
    ${media}
    <div class="ig-actions"><button data-like class="${p.liked ? 'liked' : ''}" aria-label="Like">${ICON.heart}</button><button data-comments aria-label="Comments">${ICON.comment}</button><button data-share aria-label="Share">${ICON.share}</button></div>
    <div class="ig-likes"><b><span data-n>${fmt(p.likes)}</span> ${p.likes === 1 ? 'like' : 'likes'}</b></div>
    ${caption}
    ${p.comments ? `<button class="ig-view" data-comments>View ${p.comments === 1 ? '1 comment' : `all ${fmt(p.comments)} comments`}</button>` : ''}
    <div class="comments hidden"></div></article>`;
}
function wirePosts(root) {
  $$('.post', root).forEach((el) => {
    if (el.dataset.wired) return; el.dataset.wired = 1;
    const id = el.dataset.id, likeBtn = $('[data-like]', el);
    const setLike = (r) => { likeBtn.classList.toggle('liked', r.liked); $('[data-n]', el).textContent = fmt(r.likes); $('.ig-likes b', el).lastChild.textContent = r.likes === 1 ? ' like' : ' likes'; };
    const toggleLike = guard(async () => { setLike(await api(`/posts/${id}/like`, { method: 'POST' })); });
    likeBtn.onclick = () => { likeBtn.classList.add('bump'); setTimeout(() => likeBtn.classList.remove('bump'), 300); toggleLike(); };
    // Double-tap the photo to like it, like Instagram.
    const media = $('[data-dbl]', el);
    const vid = $('video', el);
    if (vid) {
      // Videos in the feed play while on screen, muted until you tap 🔇.
      const io = new IntersectionObserver(([it]) => (it.isIntersecting && it.intersectionRatio > 0.6 ? vid.play().catch(() => {}) : vid.pause()), { threshold: [0, 0.6] });
      io.observe(vid);
      $('[data-sound]', el).onclick = (e) => { e.stopPropagation(); vid.muted = !vid.muted; e.currentTarget.textContent = vid.muted ? '🔇' : '🔊'; };
    }
    if (media) media.ondblclick = () => {
      media.classList.remove('pop'); void media.offsetWidth; media.classList.add('pop');
      if (!likeBtn.classList.contains('liked')) toggleLike();
    };
    $('[data-share]', el).onclick = async () => {
      const url = `${location.origin}/#/u/${el.dataset.user}`;
      try { if (navigator.share) await navigator.share({ title: 'Playmate', url }); else { await navigator.clipboard.writeText(url); toast('Link copied', 'ok'); } } catch {}
    };
    $('[data-more]', el).onclick = () => {
      const mine = Number(el.dataset.user) === App.me.id || App.me.admin;
      closeSheet();
      const sh = document.createElement('div');
      sh.className = 'sheet-wrap';
      sh.innerHTML = `<div class="sheet"><div class="sheet-grab"></div>
        ${mine ? '<button class="sheet-item danger" data-a="del"><span class="si-ic">🗑️</span><span><b>Delete post</b></span></button>' : '<button class="sheet-item danger" data-a="report"><span class="si-ic">⚑</span><span><b>Report</b></span></button>'}
        <button class="sheet-item" data-a="profile"><span class="si-ic">👤</span><span><b>View profile</b></span></button>
        <button class="sheet-item" data-a="cancel"><span class="si-ic">✕</span><span><b>Cancel</b></span></button></div>`;
      document.body.appendChild(sh); requestAnimationFrame(() => sh.classList.add('in'));
      sh.onclick = guard(async (e) => {
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (e.target === sh || a) closeSheet();
        if (a === 'del') { if (!confirm('Delete this post?')) return; await api(`/posts/${id}`, { method: 'DELETE' }); el.remove(); toast('Deleted', 'ok'); }
        if (a === 'report') reportModal('post', id);
        if (a === 'profile') location.hash = '#/u/' + el.dataset.user;
      });
    };
    $$('[data-comments]', el).forEach((b) => b.onclick = guard(async () => {
      const box = $('.comments', el);
      if (!box.classList.contains('hidden')) return box.classList.add('hidden');
      const list = await api(`/posts/${id}/comments`);
      box.innerHTML = list.map((c) => `<div class="ig-comment"><a href="#/u/${c.user.id}"><b>${esc(c.user.username)}</b></a> ${esc(c.text)} <span class="muted">${ago(c.createdAt)}</span></div>`).join('') +
        `<form class="ig-reply"><span class="np-av">${esc(App.me.avatar)}</span><input placeholder="Add a comment…" maxlength="500"><button class="linkish">Post</button></form>`;
      box.classList.remove('hidden');
      $('input', box).focus();
      $('form', box).onsubmit = guard(async (e) => {
        e.preventDefault(); const i = $('input', box); if (!i.value.trim()) return;
        await api(`/posts/${id}/comments`, { method: 'POST', body: { text: i.value } });
        box.classList.add('hidden'); $('[data-comments]', el).click();
      });
    }));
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
let TINFO = null;
async function tournaments() {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  let tab = sessionStorage.getItem('t_tab') || 'free';
  const data = await api('/tournaments');
  TINFO = data.freeroll;
  const list = data.list, sym = '$' + App.cfg.tokenSymbol;
  const tabs = [['free', `🎁 Free ${sym} cups`], ['hosted', '🎉 Made by players'], ['chips', '🪙 Chip cups'], ['token', `💠 ${sym} skill cups`]];
  const isChipCup = (t) => t.kind === 'sitgo' || (t.kind === 'skill' && t.currency === 'chips');
  const shown = list.filter((t) => (tab === 'free' ? t.kind === 'freeroll' : tab === 'hosted' ? !!t.host : tab === 'chips' ? isChipCup(t) && !t.host : t.kind === 'skill' && t.currency === 'token'))
    .sort((a, b) => (tab === 'hosted' ? (b.mine - a.mine) || (b.status === 'live') - (a.status === 'live') : 0));
  const notes = {
    free: `<p class="note"><b>Free to enter, real ${sym} prizes.</b> Everyone gets ${fmt(10000)} cup chips and the same number of rounds. Biggest stack when the cup ends wins: top 10 share ${fmt(TINFO.prize)} ${sym}, sent straight to their wallet.
      ${TINFO.eligible ? `<br><span class="lose">You can play, but to receive ${sym} prizes you need ${TINFO.eligible === 'demo account' ? 'to log in with a real wallet' : `an account at least ${TINFO.minAccountAgeH}h old`}.</span>` : ''}
      ${TINFO.payoutsLive ? '' : '<br><i>Prize sending is switched off on this server, so wins are queued until the treasury is connected.</i>'}</p>`,
    hosted: `<div class="note host-note"><div><b>Tournaments made by players.</b> <b>🪙 Chip tournaments:</b> everyone pays the same chip entry and the biggest stack wins the pot.
      <b>🎉 ${sym} cups:</b> free to enter, the host puts up a ${sym} prize (after a ${App.cfg.hostFeePct ?? 10}% platform fee).</div>
      <div class="row"><button class="btn primary" id="make-t">＋ Create tournament</button><button class="btn" id="host-cup">🎉 Host a ${sym} cup</button></div></div>`,
    chips: `<p class="note">Sit &amp; Go lobbies for every game, plus skill cups. Pay a chip entry, everyone gets the same stack and rounds, best finish takes the chip pool. Chips are free and have no cash value.</p>`,
    token: !App.cfg.paidMode ? `<p class="note">${sym} entry fees are only for <b>skill</b> games and only where allowed. Coming soon, once deposits are audited and the legal setup is done.</p>`
      : !App.cfg.paidAvailableHere ? `<p class="note">Token skill cups aren't available in your region.</p>` : `<p class="note">Skill only. Fixed entry fee; the platform keeps a fixed cut and the rest goes to winners.</p>`,
  };
  view.innerHTML = `<div><div class="spread"><h1>🏆 Tournaments</h1><div class="row"><a class="btn small" href="#/rewards">💸 My rewards</a><a class="btn small" href="#/practice/g2048">Practise 2048</a></div></div>
    <div class="row kind-tabs" style="margin:12px 0;overflow-x:auto;flex-wrap:nowrap">${tabs.map(([k, l]) => `<button class="btn small ${tab === k ? 'sel' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    ${notes[tab]}
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">${shown.map(tCard).join('') || '<p class="muted">No tournaments right now.</p>'}</div>${disclaimer()}</div>`;
  $$('[data-t]').forEach((b) => b.onclick = () => { sessionStorage.setItem('t_tab', b.dataset.t); tournaments(); });
  if ($('#host-cup')) $('#host-cup').onclick = guard(() => Cups.host());
  if ($('#make-t')) $('#make-t').onclick = guard(() => Cups.create());
  wireTCards(view);
  window.onTournamentsUpdate = () => { clearTimeout(window._tt); window._tt = setTimeout(() => location.hash.startsWith('#/tournaments') && tournaments(), 400); };
}
function wireTCards(root) {
  $$('[data-join]', root).forEach((b) => b.onclick = guard(async () => {
    const t = await api(`/tournaments/${b.dataset.join}/join`, { method: 'POST', body: b.dataset.code ? { code: b.dataset.code } : undefined }); await refreshMe(); toast('You\'re in! 🎉', 'ok');
    if (t.status === 'live' && t.kind !== 'skill') location.hash = '#/tplay/' + t.id; else route();
  }));
  $$('[data-leave]', root).forEach((b) => b.onclick = guard(async () => { await api(`/tournaments/${b.dataset.leave}/leave`, { method: 'POST' }); await refreshMe(); route(); }));
  $$('[data-pay]', root).forEach((b) => b.onclick = guard(() => Cups.pay(b.dataset.pay)));
  $$('[data-begin]', root).forEach((b) => b.onclick = guard(async () => { const t = await api(`/my-tournaments/${b.dataset.begin}/begin`, { method: 'POST' }); toast("It's on! 🏁", 'ok'); location.hash = '#/tplay/' + t.id; }));
  $$('[data-cancel-mine]', root).forEach((b) => b.onclick = guard(async () => {
    if (!confirm('Cancel this tournament? Everyone gets their entry back.')) return;
    await api(`/my-tournaments/${b.dataset.cancelMine}/cancel`, { method: 'POST' }); await refreshMe(); toast('Cancelled. Entries refunded.', 'ok'); route();
  }));
  $$('[data-cancel-cup]', root).forEach((b) => b.onclick = guard(() => Cups.cancelLive(b.dataset.cancelCup)));
  $$('[data-invite]', root).forEach((b) => b.onclick = guard(async () => {
    const link = b.dataset.invite;
    try { await navigator.clipboard.writeText(link); toast('Invite link copied', 'ok'); } catch { prompt('Copy your invite link', link); }
  }));
}
function timeLeft(ts) { const s = Math.max(0, Math.floor((ts - Date.now()) / 1000)); return s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`; }
function tCard(t, inviteCode) {
  const sym = '$' + App.cfg.tokenSymbol;
  const cup = t.kind === 'freeroll' || t.kind === 'hosted';
  const unit = t.prizeCurrency === 'chips' ? 'chips' : sym;
  const tokenLocked = t.kind === 'skill' && t.currency === 'token' && !App.cfg.paidAvailableHere;
  const playHref = t.kind === 'skill' ? `#/play/${t.id}` : `#/tplay/${t.id}`;
  let action = '';
  const mineChip = t.kind === 'sitgo' && t.host;
  if (mineChip && t.mine && t.status === 'open') {
    action = `${t.playerCount >= 2 ? `<button class="btn primary" data-begin="${t.id}">🏁 Start now (${t.playerCount} players)</button>` : '<span class="muted">Waiting for players… share the link</span>'}
      <button class="btn small" data-invite="${esc(Cups.tLink(t))}">🔗 Copy invite link</button><button class="btn small ghost" data-cancel-mine="${t.id}">Cancel</button>`;
  } else if (t.kind === 'hosted' && t.mine) {
    action = t.status === 'funding' ? `<button class="btn primary" data-pay="${t.id}">💳 Pay ${fmt(t.prizePool + t.hostFee)} ${sym} pool to start</button>`
      : t.status === 'live' ? `<span class="muted">You're hosting · ends in ${timeLeft(t.endsAt)}</span>${t.inviteOnly ? `<button class="btn small" data-invite="${esc(Cups.inviteLink(t))}">🔗 Copy invite link</button>` : ''}${t.playerCount ? '' : `<button class="btn small" data-cancel-cup="${t.id}">Cancel (full refund)</button>`}`
      : t.status === 'settled' ? '<span class="muted">Finished</span>' : `<span class="muted">${esc(t.status)}</span>`;
  } else if (cup && t.status === 'live') {
    action = !t.joined ? `<button class="btn primary" data-join="${t.id}"${inviteCode ? ` data-code="${esc(inviteCode)}"` : ''}>Join free</button>`
      : !t.myEntry.submitted ? `<a class="btn primary" href="${playHref}">▶ Play · ${t.myEntry.roundsLeft} rounds left</a>`
      : `<span class="muted">Finished with <b>${fmt(t.myEntry.stack)}</b> · place #${t.myPlace}</span>`;
  } else if (t.status === 'open') action = t.joined ? `<button class="btn small" data-leave="${t.id}">Leave (refund)</button><span class="muted">Waiting for players…</span>` : `<button class="btn primary" data-join="${t.id}"${inviteCode ? ` data-code="${esc(inviteCode)}"` : ''} ${tokenLocked ? 'disabled' : ''}>Join · ${fmt(t.entryFee)} ${t.currency === 'chips' ? 'chips' : sym}</button>`;
  else if (t.status === 'live') action = t.joined && !t.myEntry.submitted ? `<a class="btn primary" href="${playHref}">▶ Play your ${t.kind === 'skill' ? 'run' : 'rounds'}</a>` : t.joined ? `<span class="muted">Your score: <b>${fmt(t.kind === 'skill' ? t.myEntry.score : t.myEntry.stack)}</b>. Waiting for others…</span>` : '<span class="muted">In progress</span>';
  const results = t.status === 'settled' ? `<table>${t.players.slice(0, 5).map((p) => `<tr><td>#${p.rank}</td><td>${esc(p.avatar)} ${esc(p.username)}</td><td>${fmt(p.score)}</td><td class="${p.prize ? 'win' : 'muted'}">${p.prize ? '+' + fmt(p.prize) : ''}</td></tr>`).join('')}</table>` : '';
  const medals = ['🥇', '🥈', '🥉'];
  const prizes = t.split.slice(0, 3).map((x, i) => `${medals[i]} ${fmt(Math.floor(t.fullPool * x))}`).join(' · ') + (t.split.length > 3 ? ` · +${t.split.length - 3} more` : '');
  const sub = t.kind === 'skill' ? esc(t.desc) : `${fmt(t.rules.startStack)} cup chips · ${t.rules.rounds} rounds · bets ${t.rules.minBet}–${t.rules.maxBet}`;
  const label = t.kind === 'hosted' ? `<span class="badge hot">${t.inviteOnly ? '🔒 ' : ''}FREE · ${fmt(t.prizePool)} ${sym}</span>`
    : t.kind === 'freeroll' ? `<span class="badge hot">FREE · ${fmt(t.prizePool)} ${sym}</span>` : t.kind === 'skill' ? '<span class="badge skill">skill</span>' : mineChip ? `<span class="badge">${t.inviteOnly ? '🔒 ' : ''}🪙 ${fmt(t.entryFee)} each</span>` : '<span class="badge">sit &amp; go</span>';
  const count = t.kind === 'hosted' && t.status === 'funding' ? 'Waiting for the host to pay the prize'
    : t.kind === 'hosted' && t.status === 'live' ? `${t.playerCount}/${t.maxPlayers} playing · ends in ${timeLeft(t.endsAt)}`
    : cup && t.status === 'live' ? `${t.playerCount} playing · ends in ${timeLeft(t.endsAt)}` : `${t.playerCount}/${t.maxPlayers} players`;
  const head = t.host ? `<div><h3 style="margin:0">${GAME_ICONS[t.game] || '🎮'} ${esc(t.title)}</h3><div class="muted host-by">${esc(t.gameName)} · ${mineChip ? 'made' : 'hosted'} by <a href="#/u/${t.host.id}">${esc(t.host.avatar || '')} ${esc(t.host.username)}</a></div></div>`
    : `<h3 style="margin:0">${GAME_ICONS[t.game] || '🎮'} ${esc(t.gameName)}</h3>`;
  return `<div class="card t-card ${cup ? 'free' : ''} ${t.host ? 'hosted' : ''}"><div class="spread">${head}${label}</div>
    <div class="muted" style="font-size:13px;margin:4px 0">${sub}</div>
    <div class="spread" style="font-size:13px"><span>${count}</span><span>Pool ${fmt(t.prizePool)} ${unit}</span></div>
    ${t.kind === 'freeroll' ? '' : `<div class="progress"><div style="width:${(t.playerCount / t.maxPlayers) * 100}%"></div></div>`}
    <div class="players">${t.players.slice(0, 12).map((p) => `<span title="${esc(p.username)}">${esc(p.avatar)}</span>`).join('')}</div>
    ${t.kind === 'skill' ? '' : `<div class="how">🏆 Everyone starts with ${fmt(t.rules.startStack)} chips and gets ${t.rules.rounds} rounds. <b>Biggest stack at the end wins</b>; a tie goes to whoever finished first.</div>`}
    <div class="muted" style="font-size:12px;margin-bottom:8px">${cup ? 'Prizes' : mineChip && t.status === 'open' ? 'If it fills up' : 'Full lobby pays'}: ${prizes} ${unit}${t.feePct && t.kind !== 'freeroll' ? ` <a class="fee-note" href="#/terms" title="The pool shown is after the platform fee">· after ${t.feePct}% fee</a>` : ''}</div>${results}<div class="row">${action}</div></div>`;
}
async function tournamentPlay(id) {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  const t = await api('/tournaments/' + id);
  if (t.kind !== 'skill') { location.hash = '#/tplay/' + id; return; }
  window.currentGameName = t.gameName + ' cup';
  view.innerHTML = '<div id="sk"></div>';
  App.cleanup = mountSkill($('#sk'), { game: t.game, tournamentId: t.id });
  Chat.open('tourn:' + t.id, '🏆 Cup #' + t.id, false);
}
// A chance-game tournament: same game screen, but bets come from the cup stack.
async function chanceTournament(id) {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  let t = await api('/tournaments/' + id);
  if (t.kind === 'skill') { location.hash = '#/play/' + id; return; }
  if (!t.joined) { view.innerHTML = `<div class="card">You haven't joined this cup. <a href="#/tournaments">Back to tournaments</a></div>`; return; }
  const sym = '$' + App.cfg.tokenSymbol, unit = t.prizeCurrency === 'chips' ? 'chips' : sym;
  window.currentGameName = t.gameName + ' cup';
  view.innerHTML = `<div><div class="thud" id="hud"></div><div class="game-wrap" style="grid-template-columns:1fr 240px"><div id="game"></div>
    <div class="card"><h3>🏆 Leaderboard</h3><div class="mini-lb" id="lb"></div></div></div></div>`;
  const hud = () => {
    const me = t.myEntry, done = me.submitted || t.status === 'settled';
    $('#hud').innerHTML = `<div class="stat"><small>${t.kind === 'freeroll' ? 'FREE CUP' : t.kind === 'hosted' ? 'PLAYER CUP · ' + esc(t.title) : 'SIT & GO'}</small><b>${GAME_ICONS[t.game]} ${esc(t.gameName)}</b></div>
      <div class="stat"><small>Your stack</small><b>${fmt(me.stack)}</b></div><div class="stat"><small>Rounds left</small><b>${me.roundsLeft}</b></div>
      <div class="stat"><small>Your place</small><b>#${t.myPlace}</b></div><div class="stat"><small>Prize pool</small><b>${fmt(t.prizePool)} ${unit}</b></div>
      <div class="stat"><small>${t.status === 'settled' ? 'Status' : 'Ends in'}</small><b>${t.status === 'settled' ? 'Finished' : t.status === 'open' ? 'Waiting' : timeLeft(t.endsAt)}</b></div>
      ${done ? `<a class="btn small" href="#/tournaments">Back to cups</a>` : ''}`;
    $('#lb').innerHTML = t.players.slice(0, 15).map((p) => `<div class="${p.userId === App.me.id ? 'me' : ''}"><span>#${p.place} ${esc(p.avatar)} ${esc(p.username)}</span><b>${fmt(p.score)}</b></div>`).join('');
    if (done && $('#game') && !$('#game').dataset.done) {
      $('#game').dataset.done = 1;
      $('#game').insertAdjacentHTML('afterbegin', `<div class="note" style="margin-bottom:12px">✅ You've played all your rounds. Final stack <b>${fmt(me.stack)}</b>. Results and prizes arrive when the cup ends.</div>`);
    }
  };
  window.TCTX = {
    id: t.id, rules: t.rules,
    update(r) { if (r.tournament) { t.myEntry.stack = r.tournament.stack; t.myEntry.roundsLeft = r.tournament.roundsLeft; if (r.tournament.finished) t.myEntry.submitted = true; } else if (r.balance != null) t.myEntry.stack = r.balance; hud(); clearTimeout(this._r); this._r = setTimeout(() => this.refresh(), 800); },
    async refresh() { try { t = await api('/tournaments/' + id); hud(); } catch {} },
  };
  const tick = setInterval(hud, 1000);
  hud();
  const gameCleanup = GameUIs[t.game]($('#game')) || null;
  Chat.open('tourn:' + t.id, '🏆 Cup #' + t.id, false);
  if (t.game === 'crash' || t.game === 'colors') App.socket?.emit('chat:join', 'game:' + t.game, () => {});
  App.cleanup = () => { clearInterval(tick); gameCleanup && gameCleanup(); if (t.game === 'crash' || t.game === 'colors') App.socket?.emit('chat:leave', 'game:' + t.game); };
}

// ---------- Rewards ----------
async function rewards() {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  const rows = await api('/rewards');
  const sym = '$' + App.cfg.tokenSymbol;
  const total = rows.filter((r) => r.status === 'sent').reduce((a, r) => a + r.amount, 0);
  view.innerHTML = `<div style="max-width:720px"><h1>💸 My ${sym} rewards</h1>
    <p class="muted">Prizes from free cups are sent by the club treasury straight to <b>${esc(App.me.wallet)}</b>. Small prizes go out automatically; bigger ones are checked by a moderator first.</p>
    <div class="card"><div class="spread"><span>Total received</span><b class="win" style="font-size:24px">${fmt(total)} ${sym}</b></div></div>
    <div class="card" style="margin-top:14px"><table class="list"><tr><th>Date</th><th>Prize</th><th>Amount</th><th>Status</th></tr>
    ${rows.map((r) => `<tr><td>${new Date(r.created_at).toLocaleString()}</td><td>${r.reason === 'freeroll_prize' ? 'Free cup #' + esc(r.ref) : r.reason === 'cup_prize' ? 'Player cup #' + esc(r.ref) : r.reason === 'cup_refund' ? 'Refund, your cup #' + esc(r.ref) : esc(r.reason)}</td><td><b>${fmt(r.amount)}</b></td>
      <td><span class="status-pill ${r.status}">${r.status}</span>${r.tx_sig ? ` <a href="${esc(App.cfg.explorer + r.tx_sig)}" target="_blank" rel="noopener">view ↗</a>` : ''}${r.error && r.status !== 'sent' ? `<div class="muted" style="font-size:11px">${esc(r.error)}</div>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No rewards yet. Join a free cup!</td></tr>'}</table></div></div>`;
}

// ---------- Admin ----------
async function admin() {
  if (!App.me?.admin) { view.innerHTML = '<div class="card">Admins only.</div>'; return; }
  const [tre, pays, stats, reports, pre] = await Promise.all([api('/admin/treasury').catch((e) => ({ error: e.message })), api('/admin/payouts'), api('/admin/stats'), api('/admin/reports'), api('/admin/preflight').catch(() => ({ ok: [], warn: [] }))]);
  const sym = '$' + App.cfg.tokenSymbol;
  view.innerHTML = `<div><h1>🛠️ Admin</h1>
    <div class="card" style="margin-bottom:16px"><h3>🚀 Launch checklist</h3>${pre.ok.map((m) => `<p class="win" style="margin:4px 0">✓ ${esc(m)}</p>`).join('')}${pre.warn.map((m) => `<p class="lose" style="margin:4px 0">! ${esc(m)}</p>`).join('') || '<p class="win">Everything is set. Ready for launch.</p>'}</div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr))">
      <div class="card"><h3>Treasury</h3>${tre.error ? `<p class="lose">${esc(tre.error)}</p>` : !tre.configured ? '<p class="muted">Not configured. Set TOKEN_MINT, SOLANA_RPC_URL, TREASURY_SECRET_KEY and PAYOUTS_ENABLED=true.</p>'
        : `<div class="fairbox">${esc(tre.address)}</div><p>${fmt(tre.tokens)} ${sym} · ${tre.sol.toFixed(3)} SOL (${esc(tre.program)})</p><p class="muted">Sent today ${fmt(tre.sentToday)} / cap ${fmt(tre.dailyCap)} · sending ${tre.enabled ? '<b class="win">ON</b>' : '<b class="lose">OFF</b>'}</p>`}</div>
      <div class="card"><h3>Stats</h3><p>${fmt(stats.users)} users · ${fmt(stats.plays24h)} plays in 24h</p><p class="muted">Platform fees: ${stats.platformFees.map((f) => fmt(f.total) + ' ' + f.currency).join(', ') || 'none'}</p></div>
    </div>
    <h2 style="margin-top:20px">Payouts</h2><div class="card"><table class="list"><tr><th>#</th><th>User</th><th>Amount</th><th>Status</th><th></th></tr>
    ${pays.map((p) => `<tr><td>${p.id}</td><td>${esc(p.username || '')}<div class="fairbox">${esc(p.wallet)}</div></td><td>${fmt(p.amount)}</td><td><span class="status-pill ${p.status}">${p.status}</span>${p.error ? `<div class="muted" style="font-size:11px">${esc(p.error)}</div>` : ''}</td>
      <td>${['pending', 'failed'].includes(p.status) ? `<button class="btn small win" data-pay="${p.id}" data-s="approved">Approve</button> <button class="btn small" data-pay="${p.id}" data-s="rejected">Reject</button>` : ''}
      ${p.status === 'sending' || p.status === 'failed' ? `<button class="btn small" data-pay="${p.id}" data-s="sent" title="Only after checking the explorer">Mark sent</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No payouts</td></tr>'}</table></div>
    <h2 style="margin-top:20px">Reports</h2><div class="card"><table class="list">${reports.map((r) => `<tr><td>${esc(r.target_type)} #${r.target_id}</td><td>${esc(r.reason || '')}</td><td>${new Date(r.created_at).toLocaleString()}</td></tr>`).join('') || '<tr><td class="muted">No reports</td></tr>'}</table></div></div>`;
  $$('[data-pay]').forEach((b) => b.onclick = guard(async () => {
    const p = pays.find((x) => String(x.id) === b.dataset.pay);
    let checkedExplorer = false;
    if (p.status === 'failed' && b.dataset.s === 'approved') {
      if (!confirm('This payout failed AFTER it was sent, so it may already have landed. Open the treasury wallet on Solscan and make sure the winner did NOT receive it. Send again?')) return;
      checkedExplorer = true;
    }
    await api('/admin/payouts/' + b.dataset.pay, { method: 'POST', body: { status: b.dataset.s, checkedExplorer } }); admin();
  }));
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
      <div class="row"><input id="code" placeholder="Room code" maxlength="12" style="flex:1;text-transform:uppercase"><button class="btn" id="join">Join</button></div></div>`}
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
  const tab = sessionStorage.getItem('pf_tab') || 'posts';
  const streak = !mine && Streaks.map.get(u.id)?.count ? Streaks.map.get(u.id) : null;
  const story = (Stories.people || []).find((p) => p.user.id === u.id);
  const reels = u.posts.filter((p) => p.video);
  const shown = tab === 'reels' ? reels : u.posts;
  const tile = (p) => `<button class="pg-tile" data-open-post="${p.id}">${p.video ? `<video src="${esc(p.video)}#t=0.5" muted playsinline preload="metadata"></video><span class="pg-badge">▶</span>`
    : p.image ? `<img src="${esc(p.image)}" loading="lazy" alt="">` : `<span class="pg-text ${p.kind === 'win' ? 'win' : ''}">${esc(p.text.slice(0, 90))}</span>`}
    <span class="pg-hover">♥ ${fmt(p.likes)} · 💬 ${fmt(p.comments)}</span></button>`;
  view.innerHTML = `<div class="ig-profile">
    <div class="pf-head">
      <button class="pf-ring ${story ? (story.unseen ? 'unseen' : 'seen') : ''}" data-pf-story>${avHtml(u, 'xl')}</button>
      <div class="pf-main">
        <div class="pf-name"><h1>${esc(u.username)}</h1>${u.holder ? '<span class="badge holder">holder</span>' : ''}${streak ? `<span class="streak ${streak.atRisk ? 'risk' : ''}">🔥${streak.count}</span>` : ''}</div>
        <div class="pf-stats"><span><b>${fmt(u.posts.length)}</b> posts</span><span><b>${fmt(u.followers)}</b> followers</span><span><b>${fmt(u.following)}</b> following</span></div>
      </div>
    </div>
    <div class="pf-bio">${u.bio ? esc(u.bio) : mine ? '<span class="muted">Add a bio so people know you</span>' : ''}</div>
    <div class="pf-game-stats"><span>🎮 <b>${fmt(u.stats.plays)}</b> games</span><span>🏆 <b>${fmt(u.stats.tournamentWins)}</b> cup wins</span><span>💥 best win <b>${fmt(u.stats.bestWin)}</b></span></div>
    <div class="pf-actions">${mine
      ? `<button class="btn" id="edit">Edit profile</button><button class="btn" id="share">Share profile</button><button class="btn icon" id="pf-menu" aria-label="Menu">☰</button>`
      : `<button class="btn ${u.isFollowing ? '' : 'primary'}" id="follow">${u.isFollowing ? 'Following ✓' : 'Follow'}</button><button class="btn" id="dm">Message</button><button class="btn" id="call">📹 Call</button><button class="btn icon" id="pf-more" aria-label="More">⋯</button>`}</div>
    <div class="pf-tabs"><button class="${tab === 'posts' ? 'sel' : ''}" data-pf="posts" aria-label="Posts">▦ Posts</button><button class="${tab === 'reels' ? 'sel' : ''}" data-pf="reels" aria-label="Reels">▶ Reels</button></div>
    <div class="pf-grid">${shown.map(tile).join('') || `<div class="pf-empty"><div style="font-size:40px">${tab === 'reels' ? '🎬' : '📷'}</div><b>${mine ? (tab === 'reels' ? 'Share your first reel' : 'Share your first post') : 'No posts yet'}</b>${mine ? '<button class="btn primary small" data-create>＋ Create</button>' : ''}</div>`}</div>
  </div>`;
  $$('[data-pf]').forEach((b) => b.onclick = () => { sessionStorage.setItem('pf_tab', b.dataset.pf); profile(id); });
  $$('[data-open-post]').forEach((b) => b.onclick = () => openPost(u.posts.find((p) => p.id === Number(b.dataset.openPost))));
  $('[data-pf-story]').onclick = () => { if (story) Stories.view([story], 0, () => profile(id)); else if (mine) Stories.pick(); };
  if (mine) {
    $('#edit').onclick = () => editProfileModal();
    $('#share').onclick = async () => { const url = `${location.origin}/#/u/${u.id}`; try { if (navigator.share) await navigator.share({ title: u.username, url }); else { await navigator.clipboard.writeText(url); toast('Profile link copied', 'ok'); } } catch {} };
    $('#pf-menu').onclick = () => menuSheet([
      ['💸', 'My rewards', () => { location.hash = '#/rewards'; }], ['🏆', 'Tournaments', () => { location.hash = '#/tournaments'; }],
      ['💘', 'Discover profile', () => { location.hash = '#/discover/edit'; }], ['📊', 'Leaderboard', () => { location.hash = '#/leaderboard'; }],
      ...(App.me.admin ? [['🛠️', 'Admin', () => { location.hash = '#/admin'; }]] : []), ['📜', 'Rules & terms', () => { location.hash = '#/terms'; }],
      ['↩️', 'Log out', () => logout(), 'danger']]);
  } else {
    $('#follow').onclick = guard(async () => { await api(`/users/${u.id}/follow`, { method: 'POST' }); profile(id); });
    $('#dm').onclick = () => openDM(u);
    $('#call').onclick = () => { const [x, y] = [App.me.id, u.id].sort((m, n) => m - n); Chat.open(`dm:${x}-${y}`, '💬 ' + u.username); startCall(`dm:${x}-${y}`); };
    $('#pf-more').onclick = () => menuSheet([
      ['⚑', 'Report', () => reportModal('user', u.id), 'danger'],
      ['🚫', 'Block', guard(async () => { if (!confirm(`Block ${u.username}? You won't see or message each other.`)) return; await api('/block/' + u.id, { method: 'POST' }); toast('Blocked', 'ok'); location.hash = '#/'; }), 'danger'],
      ['🔗', 'Copy profile link', () => { navigator.clipboard?.writeText(`${location.origin}/#/u/${u.id}`); toast('Copied', 'ok'); }]]);
  }
}
// A bottom sheet with a list of actions: [[icon, label, fn, cls], …]
function menuSheet(items) {
  closeSheet();
  const sh = document.createElement('div');
  sh.className = 'sheet-wrap';
  sh.innerHTML = `<div class="sheet"><div class="sheet-grab"></div>${items.map(([ic, label, , cls], i) => `<button class="sheet-item ${cls || ''}" data-i="${i}"><span class="si-ic">${ic}</span><span><b>${label}</b></span></button>`).join('')}
    <button class="sheet-item" data-i="-1"><span class="si-ic">✕</span><span><b>Cancel</b></span></button></div>`;
  document.body.appendChild(sh); requestAnimationFrame(() => sh.classList.add('in'));
  sh.onclick = (e) => { const b = e.target.closest('[data-i]'); if (e.target !== sh && !b) return; closeSheet(); if (b && b.dataset.i !== '-1') items[Number(b.dataset.i)][2](); };
}
// Open one post from the profile grid, full size, with likes and comments.
function openPost(p) {
  if (!p) return;
  modal(`<div class="spread" style="margin-bottom:6px"><b>Post</b><button class="icon-btn" data-x>✕</button></div><div class="ig-feed single">${postHtml(p)}</div>`, (el) => {
    $('[data-x]', el).onclick = closeModal;
    wirePosts(el);
    const v = $('video', el); if (v) v.play().catch(() => {});
  });
}

// ---------- boot ----------
// Scripts after this one (discover, stories, landing) may still be downloading when the API answers:
// wait for every <script> to run before drawing the first page.
const scriptsReady = new Promise((ok) => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', ok, { once: true }) : ok()));
(async function boot() {
  [App.cfg, App.gameMeta] = await Promise.all([api('/config'), api('/games'), scriptsReady]);
  document.title = App.cfg.appName; $('#app-name').textContent = App.cfg.appName;
  setDock(localStorage.getItem('pm_dock') !== '0' && innerWidth > 760);
  if (App.token) { try { setMe(await api('/me')); connectSocket(); } catch { /* token expired */ } }
  Chat.render();
  route();
  // Arrived from an "Open in Phantom/Solflare" link: the wallet is built into this browser, so offer it straight away.
  const params = new URLSearchParams(location.search);
  if (params.has('connect')) {
    history.replaceState(null, '', location.pathname + location.hash);
    if (!App.me) setTimeout(connectModal, 300); // in a wallet browser: one tap to connect; elsewhere: open-in-wallet buttons
  }
})();
