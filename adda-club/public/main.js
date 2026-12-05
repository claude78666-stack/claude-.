/* Router and pages. */
const view = $('#view');
const needLogin = () => `<div class="card" style="text-align:center;padding:40px"><h2>Join the club</h2><p class="muted">Sign up with your email to post, chat, play and join tournaments. It's free.</p><button class="btn primary" data-action="connect">Sign up / Log in</button></div>`;
const disclaimer = () => `<p class="footer-note">Chips are free and have no cash value: they can't be bought or cashed out. Token tournaments are skill-only and only where allowed. 18+.</p>`;

const routes = {
  '': () => (App.me ? feed() : home()), feed, games: gamesPage, game: gamePage, tournaments, play: tournamentPlay, tplay: chanceTournament, cup: (id, code) => cupInvite(id, code), join: (id, code) => tInvite(id, code), practice, fun: funGame, rooms, leaderboard, rewards, admin, wallet: () => WalletPage.page(),
  me: () => profile(App.me?.id), u: (id) => profile(Number(id)), terms, tag: (t) => FeedX.tagPage(t), explore: () => FeedX.explore(),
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
  // A page that takes a moment shows a loading note; one that fails shows the reason and a Retry button.
  const seq = ++routeSeq;
  const slow = setTimeout(() => { if (seq === routeSeq) view.innerHTML = '<div class="page-loading"><span class="spin"></span> Loading…</div>'; }, 500);
  try { await (routes[name] || home)(...args); }
  catch (e) { if (seq === routeSeq) { view.innerHTML = `<div class="card load-err"><p>${esc(e.message)}</p><button class="btn primary" id="route-retry">Try again</button></div>`; $('#route-retry').onclick = () => route(); } }
  finally { clearTimeout(slow); }
  Party.status(window.currentGameName);
}
window.route = route;
let routeSeq = 0;
window.addEventListener('hashchange', route);

// ---------- Home ----------
async function home() {
  if (!App.me) return landing();
  const meta = App.gameMeta;
  const hot = ['crash', 'blackjack', 'craps', 'roulette', 'threecard', 'plinko'];
  let bonus = '';
  if (App.me) {
    const ready = Date.now() >= App.me.nextBonusAt;
    bonus = `<button class="btn ${ready ? 'primary' : ''}" id="bonus" ${ready ? '' : 'disabled'}>${ready ? '🎁 Claim 5,000 free chips' : '🎁 Next bonus ' + new Date(App.me.nextBonusAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</button>`;
  }
  view.innerHTML = `<div><div id="stories-bar"></div>
    <section class="hero">
      <span class="eyebrow">❤️ Games are better together</span>
      <h1>Play with your people.</h1>
      <p>Jump on video with friends, play ${App.gameMeta.games.length + 5} games together (Ludo, Spades and Gin Rummy too), chat with everyone and race in $${esc(App.cfg.tokenSymbol)} skill tournaments.</p>
      <div class="row">${App.me ? `<a class="btn primary" href="#/discover">💘 Find a playmate</a><a class="btn" href="#/rooms">📹 Start a room</a>${bonus}` : `<button class="btn primary" data-action="connect">Sign up free</button><a class="btn" href="#/games">Browse games</a>`}</div>
    </section>
    <div class="section-title"><h2>🔥 Popular games</h2><a class="muted" href="#/games">All games →</a></div>
    <div class="grid">${meta.games.filter((g) => hot.includes(g.id)).map(gameCard).join('')}</div>
    <div class="section-title"><h2>🏆 Skill tournaments</h2><a class="muted" href="#/tournaments">See all →</a></div>
    <div class="grid">
      <a class="card game-card" style="${gameColors('g2048')}" href="#/tournaments"><span class="badge skill">skill</span><div class="icon">🔢</div><h3>2048 Speed Run</h3><p>5, 10 or 20 players. Same tiles for everyone. Best score takes the pool.</p></a>
      <a class="card game-card" style="${gameColors('math')}" href="#/tournaments"><span class="badge skill">skill</span><div class="icon">🧮</div><h3>Math Sprint</h3><p>60 seconds of mental math. Fastest brain wins.</p></a>
      <a class="card game-card" style="${gameColors('rooms')}" href="#/rooms"><span class="badge hot">new</span><div class="icon">📹</div><h3>Party rooms</h3><p>Up to 6 friends on video. Your call stays open while you move between games.</p></a>
    </div>
    ${disclaimer()}</div>`;
  Stories.bar($('#stories-bar'));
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
    <h3>Solo games</h3><p>Every game on the Games page is solo play with free chips. No money goes in and nothing can be cashed out.</p>
    <h3>Tournaments</h3><p>There are no free tournaments. Every tournament has a fixed ${sym} entry fee and is for skill games only (Math Sprint and 2048): everyone gets the same puzzle and the best score wins. The platform keeps ${App.cfg.platformFeePct ?? 10}% of the entries as a fee; the prize pool shown on every lobby is already after this fee and is shared by the top finishers. If a lobby doesn't fill, entries are refunded. Tournaments are only offered where the law allows paid skill contests. Games of chance never take ${sym}.</p>
    <h3>Accounts</h3><p>You sign up with an email, a phone number, a password and a username. Each email and phone number gets one account and one username, and the username can never be changed. Connecting a Solana wallet is optional.</p>
    <h3>Gifts</h3><p>You can send ${sym} from your balance to another player as a gift. The platform keeps ${App.cfg.giftFeePct ?? 5}% of each gift as a transaction fee, shown before you send; the receiver gets the rest. Gifts can't be undone.</p>
    <h3>Deposits and withdrawals</h3><p>Optional, and only for accounts with a linked wallet. Tournament entries are paid from your ${sym} balance. You add to it by sending ${sym} from the wallet you signed in with; only that token and that wallet count, and your balance gets what actually arrives. You can withdraw your balance at any time, only to that same wallet. Small withdrawals go out automatically, larger ones are checked by a moderator first, and we pay the network fee. Dollar values are estimates from the current ${sym} price and change with it.</p>
    <h3>The token</h3><p>${sym} is a community token on Solana. Only the official contract (${App.cfg.tokenMint ? `<code>${esc(App.cfg.tokenMint)}</code>` : 'announced at launch'}) is used here. It is not an investment and can lose all value.</p>
    <h3>Safety</h3><p>Meet in public, never send money or seed phrases to anyone, and use Block and Report. We remove accounts that harass, scam or post explicit content.</p>
    ${siteFooter()}</div>`;
}
const NEW_GAMES = new Set(['war', 'reddog', 'moneywheel', 'hotdice', 'pick3', 'bingo', 'shell', 'fieldgoal', 'hoops', 'bowling']);
function gameCard(g) {
  return `<a class="card game-card" style="${gameColors(g.id)}" href="#/game/${g.id}">${g.type === 'live' ? '<span class="badge hot live">live</span>' : `<span class="badge">${g.rtp}% RTP</span>`}${NEW_GAMES.has(g.id) ? '<span class="badge hot new-g">new</span>' : ''}
    <div class="icon">${GAME_ICONS[g.id]}</div><h3>${esc(g.name)}</h3><p>${esc(g.desc)}</p></a>`;
}

// ---------- Games ----------
const GAME_GROUPS = [
  ['Live rounds', ['crash', 'colors']],
  ['Cards', ['blackjack', 'threecard', 'war', 'reddog', 'holdem', 'videopoker', 'baccarat', 'hilo', 'bullbull', 'dragontiger', 'lucky7card', 'cards32']],
  ['Wheels', ['roulette', 'moneywheel', 'wheel', 'carroulette', 'zoo']],
  ['Dice & numbers', ['craps', 'hotdice', 'pick3', 'chuckaluck', 'sevenup', 'sicbo', 'fantan', 'dice', 'keno', 'limbo', 'coinflip']],
  ['Arcade & slots', ['bingo', 'shell', 'balloon', 'roadcross', 'mines', 'tower', 'plinko', 'fishing', 'scratch', 'gems', 'slots', 'lucky777', 'racers']],
  ['Sports', ['homerun', 'hoops', 'fieldgoal', 'bowling', 'penalty']],
];
function gamesPage() {
  const by = (ids) => ids.map((id) => App.gameMeta.games.find((g) => g.id === id)).filter(Boolean).map(gameCard).join('');
  view.innerHTML = `<div><h1>Games</h1>
    <div class="hub">
      <a class="hub-card" href="#/tournaments"><span>🏆</span><b>Tournaments</b><small>$${esc(App.cfg.tokenSymbol)} skill contests</small></a>
      <a class="hub-card" href="#/practice/math"><span>🧮</span><b>Practice</b><small>Math Sprint, free</small></a>
      <button class="hub-card" data-hub="call"><span>📹</span><b>Video call</b><small>Play together, up to ${App.cfg.partyMax || 20}</small></button>
      <a class="hub-card" href="#/leaderboard"><span>📊</span><b>Leaders</b><small>Top players</small></a>
    </div>
    <p class="note">Every game here is solo play with <b>free chips</b>. <a href="#/tournaments"><b>Tournaments</b></a> are separate: skill games only, with a $${esc(App.cfg.tokenSymbol)} entry. RTP = how much of every bet comes back on average. Every result is provably fair.</p>
    <div class="section-title"><h2>Skill games</h2><span class="muted" style="font-size:13px">no luck: your brain vs everyone</span></div><div class="grid">
      <a class="card game-card" style="${gameColors('math')}" href="#/practice/math"><span class="badge skill">skill</span><div class="icon">🧮</div><h3>Math Sprint</h3><p>60 seconds of mental math. Streaks score extra. Practice free, then race others in a paid tournament.</p></a>
      <a class="card game-card" style="${gameColors('g2048')}" href="#/practice/g2048"><span class="badge skill">skill</span><div class="icon">🔢</div><h3>2048 Speed Run</h3><p>Same tiles for everyone. Practice free, then enter a paid tournament.</p></a></div>
    ${GAME_GROUPS.map(([title, ids]) => `<div class="section-title"><h2>${title}</h2></div><div class="grid">${by(ids)}</div>`).join('')}
    <div class="section-title"><h2>Board &amp; table games</h2><span class="muted" style="font-size:13px">vs the computer · just for fun, no chips</span></div><div class="grid">
      <a class="card game-card" style="${gameColors('ludo')}" href="#/fun/ludo"><span class="badge">free play</span><div class="icon">🎲</div><h3>Ludo</h3><p>Race your 4 tokens home against 3 computer players.</p></a>
      <a class="card game-card" style="${gameColors('spades')}" href="#/fun/spades"><span class="badge">free play</span><span class="badge hot new-g">new</span><div class="icon">♠️</div><h3>Spades</h3><p>Cutthroat Spades: bid your tricks, watch your bags. vs 3 bots.</p></a>
      <a class="card game-card" style="${gameColors('gin')}" href="#/fun/gin"><span class="badge">free play</span><span class="badge hot new-g">new</span><div class="icon">♥️</div><h3>Gin Rummy</h3><p>10 cards. Make sets and runs, knock or go gin. First to 100.</p></a></div>
    <p class="note" style="margin-top:20px">Coming next: Checkers, and Spades and Gin Rummy tables with your friends.</p>
    ${disclaimer()}</div>`;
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
  window.currentGameName = { ludo: 'Ludo', spades: 'Spades', gin: 'Gin Rummy' }[game];
  view.innerHTML = `<div><div class="spread"><h1>${GAME_ICONS[game]} ${window.currentGameName}</h1><span class="row"><span class="badge">vs computer · free play</span><button class="btn small primary" data-call>${callLabel()}</button></span></div><div id="fun"></div></div>`;
  App.cleanup = FunGames[game]($('#fun')) || null;
}

// ---------- Feed (Instagram-style) ----------
const ICON = {
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.3 4.5 6.9 4.5c2 0 3.5 1.1 5.1 3 1.6-1.9 3.1-3 5.1-3 3.6 0 5.5 3.5 4.2 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>',
  comment: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.7 16.6A9 9 0 1 0 17 20.3L21.5 21.5z"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 3 9.2 10.1M22 3l-6.6 18-4.2-8.1L2.5 8.6z"/></svg>',
  save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21l-7-5.2L5 21V4.5A1.5 1.5 0 0 1 6.5 3h11A1.5 1.5 0 0 1 19 4.5z"/></svg>',
};
// Save / unsave a post or reel (bookmark). Saved items are private.
async function toggleSave(id, btn) {
  const r = await api(`/posts/${id}/save`, { method: 'POST' });
  if (btn) btn.classList.toggle('saved', r.saved);
  toast(r.saved ? 'Saved' : 'Removed from saved', 'ok');
  return r.saved;
}
// One square in a profile / saved grid.
function pgTile(p) {
  return `<button class="pg-tile" data-open-post="${p.id}">${p.video ? `<video src="${esc(p.video)}#t=0.5" muted playsinline preload="metadata"></video><span class="pg-badge">▶</span>`
    : p.image ? `<img src="${esc(p.image)}" loading="lazy" alt="">` : `<span class="pg-text ${p.kind === 'win' ? 'win' : ''}">${p.challenge ? `🏆 ${p.challenge.mult}x on ${esc(p.challenge.gameName)}` : (p.poll ? '📊 ' : '') + esc(p.text.slice(0, 90))}</span>`}
    <span class="pg-hover">♥ ${fmt(p.likes)} · 💬 ${fmt(p.comments)}</span></button>`;
}
async function feed() {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  let scope = sessionStorage.getItem('feed_scope') || 'all';
  view.innerHTML = `<div class="ig-feed"><div id="stories-bar"></div>
    <div class="ig-tabs"><button class="${scope === 'all' ? 'sel' : ''}" data-s="all">For you</button><button class="${scope === 'following' ? 'sel' : ''}" data-s="following">Following</button><a class="ig-explore" href="#/explore">🔍 Explore</a><span id="new-posts"></span></div>
    <div id="posts" class="ig-posts"></div><div style="text-align:center;margin:16px"><button class="btn hidden" id="more">Load more</button></div></div>`;
  Stories.bar($('#stories-bar'));
  $$('[data-s]').forEach((b) => b.onclick = () => { sessionStorage.setItem('feed_scope', b.dataset.s); feed(); });
  let last = null;
  async function load(reset) {
    if (reset) { last = null; $('#posts').innerHTML = ''; $('#new-posts').innerHTML = ''; }
    const posts = await api(`/feed?scope=${scope}${last ? '&before=' + last : ''}`);
    $('#posts').insertAdjacentHTML('beforeend', posts.map(postHtml).join('') || (reset ? '<p class="muted" style="text-align:center;padding:30px 0">Nothing here yet. Tap ＋ to share the first post!</p>' : ''));
    wirePosts($('#posts'));
    if (posts.length) last = posts[posts.length - 1].id;
    $('#more').classList.toggle('hidden', posts.length < 20);
    if (reset) FeedX.extras($('#posts'));
  }
  $('#more').onclick = () => load();
  window.onFeedNew = () => { $('#new-posts').innerHTML = '<button class="btn small primary" id="np">New posts ↑</button>'; $('#np').onclick = () => load(true); };
  await load(true);
}
function postHtml(p) {
  const textCard = !p.image && !p.poll && !p.challenge && p.text && p.text.length <= 220;
  const media = p.video ? `<div class="ig-media video" data-dbl><video src="${esc(p.video)}" loop muted playsinline preload="metadata"></video><button class="ig-sound" data-sound aria-label="Sound">🔇</button><span class="ig-pop">${ICON.heart}</span></div>`
    : p.image ? `<div class="ig-media" data-dbl><img src="${esc(p.image)}" loading="lazy" alt=""><span class="ig-pop">${ICON.heart}</span></div>`
    : p.poll ? FeedX.pollHtml(p) : p.challenge ? FeedX.challengeHtml(p)
    : textCard ? `<div class="ig-media text-card ${p.kind === 'win' ? 'win' : ''}" data-dbl><p>${FeedX.caption(p.text)}</p><span class="ig-pop">${ICON.heart}</span></div>` : '';
  const caption = p.text && !textCard && !p.poll ? `<div class="ig-cap"><a href="#/u/${p.user.id}"><b>${esc(p.user.username)}</b></a> ${FeedX.caption(p.text)}</div>` : '';
  return `<article class="ig-post post ${p.kind === 'win' ? 'win' : ''}" data-id="${p.id}" data-user="${p.user.id}">
    <header class="ig-head"><a class="ig-av" href="#/u/${p.user.id}">${p.user.photo ? `<img src="${esc(p.user.photo)}" alt="">` : `<span>${esc(p.user.avatar)}</span>`}</a>
      <div class="who"><a href="#/u/${p.user.id}"><b>${esc(p.user.username)}</b></a>${p.user.holder ? ' <span class="badge holder" title="Holds the token">holder</span>' : ''}
        <small class="muted">${p.kind === 'win' ? '🏆 Big win · ' : p.kind === 'poll' ? '📊 Poll · ' : ''}${ago(p.createdAt)}</small></div>
      <button class="ig-more" data-more aria-label="More">⋯</button></header>
    ${media}
    <div class="ig-actions"><button data-like class="${p.liked ? 'liked' : ''}" aria-label="Like">${ICON.heart}</button><button data-comments aria-label="Comments">${ICON.comment}</button><button data-share aria-label="Share">${ICON.share}</button><button data-save class="ig-save ${p.saved ? 'saved' : ''}" aria-label="Save">${ICON.save}</button></div>
    <div class="ig-likes"><b><span data-n>${fmt(p.likes)}</span> ${p.likes === 1 ? 'like' : 'likes'}</b></div>
    ${caption}
    ${p.comments ? `<button class="ig-view" data-comments>View ${p.comments === 1 ? '1 comment' : `all ${fmt(p.comments)} comments`}</button>` : ''}
    <div class="comments hidden"></div></article>`;
}
function wirePosts(root) {
  FeedX.wire(root);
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
    const saveBtn = $('[data-save]', el);
    if (saveBtn) saveBtn.onclick = guard(() => toggleSave(id, saveBtn));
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
  const data = await api('/tournaments');
  TINFO = data.freeroll;
  App.tokenUsd = data.price ? data.price.usd : null;
  const sym = '$' + App.cfg.tokenSymbol;
  const rate = App.tokenUsd ? `<div class="rate-bar"><span><b>1 ${sym} = ${usdFmt(App.tokenUsd, true)}</b>${data.price.source === 'demo' ? ' <small>demo price</small>' : data.price.source === 'live' ? ' <small>live price</small>' : ''}</span>
      <span>You have <b>${fmt(App.me.tokenBalance)} ${sym}</b> ≈ ${usdOf(App.me.tokenBalance)}</span></div>`
    : `<p class="note">The ${sym} price isn't available right now, so entries can't be converted. Try again in a minute.</p>`;
  const order = { live: 0, open: 1, settled: 2 };
  const shown = data.list.filter((t) => t.kind === 'skill' && t.currency === 'token')
    .sort((a, b) => (b.joined - a.joined) || order[a.status] - order[b.status] || (b.playerCount > 0) - (a.playerCount > 0) || a.entryFee - b.entryFee);
  const note = App.cfg.testTokens ? `<p class="note"><b>Demo mode.</b> You have ${fmt(App.me.tokenBalance)} test ${sym} to try tournaments with. It isn't real money and can't be withdrawn.</p>`
    : !App.cfg.paidMode ? `<p class="note"><b>Opening soon.</b> Tournaments are paid ${sym} skill contests. Entries open once the legal setup is done. Until then, practice for free.</p>`
    : !App.cfg.paidAvailableHere ? `<p class="note">Paid tournaments aren't available in your region. Solo games and practice are free everywhere.</p>` : '';
  view.innerHTML = `<div><div class="spread"><h1>🏆 Tournaments</h1><div class="row"><a class="btn small primary" href="#/wallet">💰 Deposit</a><a class="btn small" href="#/practice/math">Practice Math</a><a class="btn small" href="#/practice/g2048">Practice 2048</a></div></div>
    <p class="note"><b>Entries are priced in dollars and paid in ${sym}.</b> The number of ${sym} is worked out from the current price and locks for a lobby when its first player joins, so everyone in it pays the same. There are no free tournaments. Skill only: everyone gets the same puzzle, the best score wins. The platform keeps ${App.cfg.platformFeePct ?? 10}% of entries; the rest goes to the winners. Solo games on the <a href="#/games">Games</a> page stay free.</p>
    ${note}${rate}
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">${shown.map(tCard).join('') || '<p class="muted">No tournaments right now.</p>'}</div>${disclaimer()}</div>`;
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
// Dollar value of a token amount at the current price.
const usdFmt = (v, fine) => '$' + (fine && v < 1 ? Number(v.toPrecision(4)).toString() : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const usdOf = (tokens) => { const p = App.tokenUsd ?? App.me?.tokenUsd; return p ? usdFmt(tokens * p) : ''; };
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
  } else if (t.status === 'open') action = t.joined ? `<button class="btn small" data-leave="${t.id}">Leave (refund)</button><span class="muted">Waiting for players…</span>` : `<button class="btn primary" data-join="${t.id}"${inviteCode ? ` data-code="${esc(inviteCode)}"` : ''} ${tokenLocked || (t.entryUsd && !t.entryFee) ? 'disabled' : ''}>Join · ${t.entryUsd ? usdFmt(t.entryUsd).replace('.00', '') : fmt(t.entryFee) + ' ' + (t.currency === 'chips' ? 'chips' : sym)}</button>`;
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
    ${t.entryUsd ? `<div class="entry-box"><div><small>Entry</small><b>${usdFmt(t.entryUsd).replace('.00', '')}</b></div><span class="entry-eq">=</span><div><small>${t.locked ? 'Locked for this lobby' : 'At the current price'}</small><b>${t.entryFee ? fmt(t.entryFee) + ' ' + sym : 'price unavailable'}</b></div></div>` : ''}
    <div class="spread" style="font-size:13px"><span>${count}</span><span>Pool ${fmt(t.prizePool)} ${unit}${t.entryUsd && t.prizePool ? ` <small class="muted">≈ ${usdOf(t.prizePool)}</small>` : ''}</span></div>
    ${t.kind === 'freeroll' ? '' : `<div class="progress"><div style="width:${(t.playerCount / t.maxPlayers) * 100}%"></div></div>`}
    <div class="players">${t.players.slice(0, 12).map((p) => `<span title="${esc(p.username)}">${esc(p.avatar)}</span>`).join('')}</div>
    ${t.kind === 'skill' ? '' : `<div class="how">🏆 Everyone starts with ${fmt(t.rules.startStack)} chips and gets ${t.rules.rounds} rounds. <b>Biggest stack at the end wins</b>; a tie goes to whoever finished first.</div>`}
    <div class="muted" style="font-size:12px;margin-bottom:8px">${cup ? 'Prizes' : mineChip && t.status === 'open' ? 'If it fills up' : 'Full lobby pays'}: ${prizes} ${unit}${t.entryUsd && usdOf(1) ? ` (≈ ${usdOf(Math.floor(t.fullPool * t.split[0]))} for 1st)` : ''}${t.feePct && t.kind !== 'freeroll' ? ` <a class="fee-note" href="#/terms" title="The pool shown is after the platform fee">· after ${t.feePct}% fee</a>` : ''}</div>${results}<div class="row">${action}</div></div>`;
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
    <p class="muted">Start a video room with up to ${(App.cfg.partyMax || 20) - 1} friends. The call stays open in the side panel while each of you plays any game, and everyone can see what the others are playing.</p>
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
const PF_ICON = {
  grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17"/></svg>',
  reels: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4.5"/><path d="M3 8.2h18M8.6 3l3 5.2M14.4 3l3 5.2M10.4 11.6v5.2l4.5-2.6z"/></svg>',
  games: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 7h9a5 5 0 0 1 4.9 6l-.7 3.6a2.6 2.6 0 0 1-4.4 1.3L14.6 16H9.4l-1.7 1.9a2.6 2.6 0 0 1-4.4-1.3L2.6 13A5 5 0 0 1 7.5 7z"/><path d="M7.6 10.2v3.4M5.9 11.9h3.4"/><circle cx="15.6" cy="11" r=".6"/><circle cx="17.4" cy="12.9" r=".6"/></svg>',
  cup: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 6H4.2v1.3a3.3 3.3 0 0 0 3.5 3.3M16.5 6h3.3v1.3a3.3 3.3 0 0 1-3.5 3.3M12 14v3.5M8.5 20.5h7l-.8-3h-5.4z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6h17M3.5 12h17M3.5 18h17"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4.5 7.5 12l7.5 7.5"/></svg>',
  more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>',
  addPerson: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="8" r="4"/><path d="M2.8 20.5a7.2 7.2 0 0 1 14.4 0M19 7.5v6M16 10.5h6"/></svg>',
};
const medal = (r) => ({ 1: '🥇', 2: '🥈', 3: '🥉' }[r] || (r ? '#' + r : ''));
const unitName = (u) => (u === 'token' ? '$' + App.cfg.tokenSymbol : 'chips');

// ---------- Profile (laid out like Instagram, with 🔥 streaks and game history) ----------
async function profile(id) {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  const u = await api('/users/' + id);
  const mine = u.id === App.me.id;
  const tab = sessionStorage.getItem('pf_tab') || 'posts';
  const story = (Stories.people || []).find((p) => p.user.id === u.id);
  const reels = u.posts.filter((p) => p.video);
  const tile = pgTile;
  const empty = (icon, title, text, btn) => `<div class="pf-empty"><div class="pf-empty-ic">${icon}</div><h2>${title}</h2><p>${text}</p>${btn || ''}</div>`;

  // 🔥 streaks: your play streak, plus Snapchat-style streaks with friends.
  const ps = u.playStreak;
  const playPill = ps.days ? `<span class="pf-pill fire ${!ps.playedToday && mine ? 'risk' : ''}">🔥 <b>${ps.days}</b>-day play streak${!ps.playedToday && mine ? ' · play today to keep it' : ''}</span>`
    : mine ? '<a class="pf-pill" href="#/games">🎮 Play today to start a 🔥 streak</a>' : '';
  let streakHtml = '';
  if (mine) {
    const list = (u.streaks || []).filter((s) => s.count > 0).sort((x, y) => y.atRisk - x.atRisk || y.count - x.count);
    streakHtml = `<div class="pf-streaks"><div class="pf-streaks-head"><b>🔥 Streaks</b>${playPill}</div>
      ${list.length ? `<div class="pf-streak-row">${list.map((s) => `<button class="pf-streak ${s.atRisk ? 'risk' : ''}" data-streak="${s.user.id}">
          <span class="pf-streak-av">${avHtml(s.user, 'md')}<i>🔥${s.count}${s.atRisk ? '⏳' : ''}</i></span><small>${esc(s.user.username)}</small>
          <em>${s.doneToday ? '✓ today' : s.youSentToday ? 'their turn' : 'your turn'}</em></button>`).join('')}</div>`
        : '<p class="muted pf-streak-tip">Message a friend every day, both of you, and a 🔥 streak starts. Miss a day and it resets.</p>'}</div>`;
  } else {
    const st = u.streakWithMe;
    const withMe = st && st.count ? `<span class="pf-pill fire ${st.atRisk ? 'risk' : ''}">🔥 <b>${st.count}</b>-day streak with you${st.atRisk ? ' ⏳ ends tonight' : st.doneToday ? ' ✓' : ''}</span>` : '';
    streakHtml = withMe || playPill ? `<div class="pf-streaks inline">${withMe}${playPill}</div>` : '';
  }

  // "Complete your profile" cards, like Instagram's.
  const steps = [
    { done: !!u.photo, icon: '📷', title: 'Add profile picture', text: 'Pick a photo so friends know it’s you.', btn: 'Add picture', go: () => editProfileModal() },
    { done: !!u.bio, icon: '💬', title: 'Add bio', text: 'Tell people what you like to play.', btn: 'Add bio', go: () => editProfileModal() },
    { done: u.following > 0, icon: '👥', title: 'Follow people', text: 'Follow friends to fill your feed.', btn: 'Find people', go: () => Create.people() },
    { done: u.stats.plays > 0 || u.stats.tournaments > 0, icon: '🎮', title: 'Play a game', text: 'Win chips and start your 🔥 play streak.', btn: 'Play now', go: () => { location.hash = '#/games'; } },
  ];
  const doneN = steps.filter((x) => x.done).length;
  const complete = mine && doneN < steps.length ? `<div class="pf-complete"><b>Complete your profile</b><div class="muted"><b class="ok">${doneN} of ${steps.length}</b> complete</div>
    <div class="pf-cards">${steps.map((x, i) => `<div class="pf-card ${x.done ? 'done' : ''}"><span class="pf-card-ic">${x.done ? '✓' : x.icon}</span><b>${x.title}</b><small>${x.text}</small>
      <button class="btn small ${x.done ? '' : 'primary'}" data-step="${i}" ${x.done ? 'disabled' : ''}>${x.done ? 'Done' : x.btn}</button></div>`).join('')}</div></div>` : '';

  const body = tab === 'reels' ? (reels.length ? `<div class="pf-grid">${reels.map(tile).join('')}</div>` : empty(PF_ICON.reels, mine ? 'Share your first reel' : 'No reels yet', mine ? 'Short videos up to 60 seconds.' : '', mine ? '<button class="btn primary" data-new-reel>Create</button>' : ''))
    : tab === 'games' || tab === 'cups' ? '<div id="pf-hist" class="pf-hist"><div class="muted" style="text-align:center;padding:30px">Loading…</div></div>'
    : u.posts.length ? `<div class="pf-grid">${u.posts.map(tile).join('')}</div>` : empty(PF_ICON.grid, mine ? 'Create your first post' : 'No posts yet', mine ? 'Give this space some love.' : '', mine ? '<button class="btn primary" data-create>Create</button>' : '');

  const noteTxt = u.note || (mine ? 'Your thoughts go here…' : '');
  view.innerHTML = `<div class="ig-profile">
    <div class="pf-bar">${mine
      ? `<button class="pf-bar-btn" data-create aria-label="Create">${PF_ICON.plus}</button><b class="pf-handle">${esc(u.username)}${u.holder ? ' <span class="badge holder">holder</span>' : ''}</b><button class="pf-bar-btn" id="pf-menu" aria-label="Menu">${PF_ICON.menu}</button>`
      : `<button class="pf-bar-btn" id="pf-back" aria-label="Back">${PF_ICON.back}</button><b class="pf-handle">${esc(u.username)}${u.holder ? ' <span class="badge holder">holder</span>' : ''}</b><button class="pf-bar-btn" id="pf-more" aria-label="More">${PF_ICON.more}</button>`}</div>
    <div class="pf-head">
      <div class="pf-avwrap">
        ${noteTxt ? `<button class="pf-note ${u.note ? '' : 'empty'}" ${mine ? 'data-note' : ''}>${esc(noteTxt)}</button>` : ''}
        <button class="pf-ring ${story ? (story.unseen ? 'unseen' : 'seen') : ''}" data-pf-story>${avHtml(u, 'xl')}</button>
        ${mine && !story ? '<span class="pf-add-story" aria-hidden="true">＋</span>' : ''}
      </div>
      <div class="pf-main">
        <div class="pf-name">${esc(u.username)}</div>
        <div class="pf-stats"><span><b>${fmt(u.posts.length)}</b>posts</span><span><b>${fmt(u.followers)}</b>followers</span><span><b>${fmt(u.following)}</b>following</span></div>
      </div>
    </div>
    ${u.bio ? `<div class="pf-bio">${esc(u.bio)}</div>` : ''}
    ${streakHtml}
    <div class="pf-actions">${mine
      ? `<button class="btn" id="edit">Edit profile</button><button class="btn" id="share">Share profile</button><button class="btn icon" id="pf-people" aria-label="Add people">${PF_ICON.addPerson}</button>`
      : `<button class="btn ${u.isFollowing ? '' : 'primary'}" id="follow">${u.isFollowing ? 'Following' : 'Follow'}</button><button class="btn" id="dm">Message</button><button class="btn" id="gift">🎁 Gift</button><button class="btn icon" id="call" aria-label="Video call">📹</button>`}</div>
    ${mine ? '<div id="pf-vibe" class="pf-vibe"></div>' : ''}
    <div class="pf-tabs" role="tablist">${[['posts', 'grid', 'Posts'], ['reels', 'reels', 'Reels'], ['games', 'games', 'Games'], ['cups', 'cup', 'Tournaments']]
      .map(([k, ic, label]) => `<button class="${tab === k ? 'sel' : ''}" data-pf="${k}" role="tab" aria-label="${label}" title="${label}">${PF_ICON[ic]}</button>`).join('')}</div>
    ${body}
    ${complete}
  </div>`;

  $$('[data-pf]').forEach((b) => b.onclick = () => { sessionStorage.setItem('pf_tab', b.dataset.pf); profile(id); });
  $$('[data-open-post]').forEach((b) => b.onclick = () => openPost(u.posts.find((p) => p.id === Number(b.dataset.openPost))));
  $$('[data-new-reel]').forEach((b) => b.onclick = () => Create.reel());
  $('[data-pf-story]').onclick = () => { if (story) Stories.view([story], 0, () => profile(id)); else if (mine) Stories.pick(); };
  $$('[data-step]').forEach((b) => b.onclick = () => steps[Number(b.dataset.step)].go());
  $$('[data-streak]').forEach((b) => b.onclick = () => openDM((u.streaks || []).find((s) => s.user.id === Number(b.dataset.streak)).user));
  if (tab === 'games' || tab === 'cups') profileHistory(u, tab, mine);
  if (mine) {
    $('[data-note]') && ($('[data-note]').onclick = () => noteModal(u.note, () => profile(id)));
    $('#edit').onclick = () => editProfileModal();
    $('#pf-people').onclick = () => Create.people();
    vibeSwitches($('#pf-vibe'));
    $('#share').onclick = async () => { const url = `${location.origin}/#/u/${u.id}`; try { if (navigator.share) await navigator.share({ title: u.username, url }); else { await navigator.clipboard.writeText(url); toast('Profile link copied', 'ok'); } } catch {} };
    $('#pf-menu').onclick = () => menuSheet([
      ['✏️', 'Edit profile', () => editProfileModal()], ['🔖', 'Saved', () => { location.hash = '#/saved'; }], ['💭', u.note ? 'Change note' : 'Add a note', () => noteModal(u.note, () => profile(id))],
      ['🏆', 'Tournaments', () => { location.hash = '#/tournaments'; }], ['💸', 'My rewards', () => { location.hash = '#/rewards'; }],
      ['💘', 'Discover profile', () => { location.hash = '#/discover/edit'; }], ['📊', 'Leaderboard', () => { location.hash = '#/leaderboard'; }],
      ...(App.me.admin ? [['🛠️', 'Admin', () => { location.hash = '#/admin'; }]] : []), ['📜', 'Rules & terms', () => { location.hash = '#/terms'; }],
      ['↩️', 'Log out', () => logout(), 'danger']]);
  } else {
    $('#pf-back').onclick = () => (history.length > 1 ? history.back() : (location.hash = '#/'));
    $('#follow').onclick = guard(async () => { await api(`/users/${u.id}/follow`, { method: 'POST' }); profile(id); });
    $('#dm').onclick = () => openDM(u);
    $('#gift').onclick = guard(() => Gifts.open(u));
    $('#call').onclick = () => { const [x, y] = [App.me.id, u.id].sort((m, n) => m - n); Chat.open(`dm:${x}-${y}`, '💬 ' + u.username); startCall(`dm:${x}-${y}`); };
    $('#pf-more').onclick = () => menuSheet([
      ['⚑', 'Report', () => reportModal('user', u.id), 'danger'],
      ['🚫', 'Block', guard(async () => { if (!confirm(`Block ${u.username}? You won't see or message each other.`)) return; await api('/block/' + u.id, { method: 'POST' }); toast('Blocked', 'ok'); location.hash = '#/'; }), 'danger'],
      ['🔗', 'Copy profile link', () => { navigator.clipboard?.writeText(`${location.origin}/#/u/${u.id}`); toast('Copied', 'ok'); }]]);
  }
}

// The Games and Tournaments tabs: stats, per-game totals and the full history.
async function profileHistory(u, tab, mine) {
  const box = $('#pf-hist');
  let h;
  try { h = await api(`/users/${u.id}/games`); }
  catch (e) {
    if (!box.isConnected) return;
    box.innerHTML = `<div class="pf-empty"><p>${esc(e.message)}</p><button class="btn small" id="pf-hist-retry">Try again</button></div>`;
    $('#pf-hist-retry').onclick = () => { box.innerHTML = '<div class="muted" style="text-align:center;padding:30px">Loading…</div>'; profileHistory(u, tab, mine); };
    return;
  }
  if (!box.isConnected) return;
  const when = (t) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' · ' + new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (tab === 'games') {
    const winRate = u.stats.plays ? Math.round((u.stats.wins / u.stats.plays) * 100) : 0;
    box.innerHTML = `<div class="pf-tiles">
        <div><b>${fmt(u.stats.plays)}</b><small>games played</small></div><div><b>${winRate}%</b><small>rounds won</small></div>
        <div><b>${fmt(u.stats.bestWin)}</b><small>best win</small></div><div><b>🔥 ${h.streak.days}</b><small>day streak</small></div></div>
      ${h.perGame.length ? `<h3>Favorite games</h3><div class="pf-fav">${h.perGame.map((g) => `<a class="pf-fav-g" href="#/game/${esc(g.game)}"><span>${GAME_ICONS[g.game] || '🎮'}</span><b>${esc(gameName(g.game))}</b>
          <small>${fmt(g.plays)} played · ${fmt(g.wins)} won</small><em class="${g.net >= 0 ? 'win' : 'lose'}">${g.net >= 0 ? '+' : ''}${fmt(g.net)}</em></a>`).join('')}</div>` : ''}
      <h3>History</h3>
      ${h.recent.length ? `<div class="pf-list">${h.recent.map((r) => { const net = r.payout - r.bet; return `<a class="pf-row" href="#/game/${esc(r.game)}"><span class="pf-row-ic">${GAME_ICONS[r.game] || '🎮'}</span>
          <span class="pf-row-main"><b>${esc(gameName(r.game))}</b><small>${when(r.at)} · bet ${fmt(r.bet)}</small></span>
          <span class="pf-row-end ${net > 0 ? 'win' : net < 0 ? 'lose' : ''}">${net > 0 ? '+' : ''}${fmt(net)}</span></a>`; }).join('')}</div>`
        : `<div class="pf-empty">${mine ? '<p>No games yet. Your rounds show up here.</p><a class="btn primary" href="#/games">Play a game</a>' : '<p>No games yet.</p>'}</div>`}`;
  } else {
    const won = h.tournaments.filter((t) => t.rank === 1).length, podium = h.tournaments.filter((t) => t.rank && t.rank <= 3).length;
    const state = (t) => (t.status === 'open' ? 'Waiting for players' : t.status === 'live' ? 'Playing now' : t.rank ? `${medal(t.rank)} of ${t.players}` : 'Finished');
    box.innerHTML = `<div class="pf-tiles three"><div><b>${fmt(h.tournaments.length)}</b><small>joined</small></div><div><b>🏆 ${fmt(won)}</b><small>won</small></div><div><b>${fmt(podium)}</b><small>top 3</small></div></div>
      ${mine ? '<div class="pf-cup-actions"><a class="btn primary" href="#/tournaments">Find tournaments</a></div>' : ''}
      ${h.tournaments.length ? `<div class="pf-list">${h.tournaments.map((t) => `<${t.open ? 'a href="#/tournaments"' : 'div'} class="pf-row"><span class="pf-row-ic">${t.rank === 1 ? '🏆' : GAME_ICONS[t.game] || '🎮'}</span>
          <span class="pf-row-main"><b>${esc(t.title || gameName(t.game) + ' cup')}</b><small>${esc(gameName(t.game))} · ${t.players} players${t.hosted ? ' · made by ' + (mine ? 'you' : esc(u.username)) : ''} · ${when(t.at)}</small></span>
          <span class="pf-row-end ${t.prize > 0 ? 'win' : ''}">${t.prize > 0 ? `+${fmt(t.prize)} <small>${unitName(t.unit)}</small>` : `<small>${state(t)}</small>`}</span></${t.open ? 'a' : 'div'}>`).join('')}</div>`
        : `<div class="pf-empty"><p>${mine ? 'No tournaments yet. Practice Math Sprint or 2048 for free, then enter one.' : 'No tournaments yet.'}</p></div>`}`;
  }
}

// Notes: a short line above your picture for 24 hours.
function noteModal(current, done) {
  modal(`<h2>💭 Your note</h2><p class="muted" style="margin-top:-6px">Shows above your profile picture for 24 hours.</p>
    <input id="note-in" maxlength="60" placeholder="What's on your mind?" value="${esc(current || '')}" style="width:100%">
    <div class="row" style="margin-top:12px;justify-content:flex-end">${current ? '<button class="btn ghost" id="note-del">Delete note</button>' : ''}<button class="btn primary" id="note-save">Share</button></div>`, (el) => {
    const save = guard(async (note) => { await api('/me', { method: 'PATCH', body: { note } }); closeModal(); toast(note ? 'Note shared' : 'Note deleted', 'ok'); done(); });
    $('#note-save', el).onclick = () => save($('#note-in', el).value.trim());
    $('#note-del', el) && ($('#note-del', el).onclick = () => save(''));
    $('#note-in', el).focus();
  });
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
  try { [App.cfg, App.gameMeta] = await Promise.all([api('/config'), api('/games'), scriptsReady]); }
  catch (e) {
    view.innerHTML = `<div class="card load-err"><h2>Playmate couldn't load</h2><p>${esc(e.message)}</p><button class="btn primary" id="boot-retry">Try again</button></div>`;
    $('#boot-retry').onclick = () => location.reload();
    return;
  }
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
