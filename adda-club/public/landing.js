// Guest landing page: hero with a live phone preview, games marquee, bento grid,
// "play on your phone" (open in wallet / QR), token, FAQ.
// Photos are licensed stock (Pexels) used to illustrate the app. They are not member profiles.
const LP = '/img/lp/';
const lpImg = (f, alt = '', cls = '') => `<img src="${LP}${f}.webp" alt="${alt}" ${cls ? `class="${cls}"` : ''} loading="lazy" decoding="async">`;

function phoneMock() {
  return `<div class="phone" aria-label="Preview of ${esc(App.cfg.appName)} on a phone">
    <div class="ph-btn b1"></div><div class="ph-btn b2"></div><div class="ph-btn b3"></div>
    <div class="ph-screen">
      <div class="ph-island"></div>
      <div class="ph-status"><b>9:41</b><span>▂▄▆ 5G ▮</span></div>

      <div class="scr scr-discover on" data-name="Discover">
        <div class="sh"><b>Discover</b><span class="sh-seg"><i class="on">Friends</i><i>Dating</i></span></div>
        <div class="dc-stack">
          <div class="dc dc-back">${lpImg('m-sun')}</div>
          <div class="dc dc-front">${lpImg('w-happy')}<span class="stamp">LIKE</span>
            <div class="dc-info"><b>Ashley, 24</b><small>📍 3 km · online now</small><div class="dc-tags"><span>♠️ Blackjack</span><span>🚀 Crash</span><span>📹 Video</span></div></div></div>
        </div>
        <div class="dc-btns"><i>✕</i><i class="st">⭐</i><i class="lk">💘</i></div>
        <div class="match-pop"><div class="mp-avs">${lpImg('m-denim')}${lpImg('w-happy')}</div><b>It's a match!</b><small>You both love Blackjack</small><span class="mp-btn">📹 Start a video room</span></div>
      </div>

      <div class="scr scr-video" data-name="Video rooms">
        <div class="sh"><b>Friday night 🎉</b><span class="live">● LIVE</span></div>
        <div class="vr-grid">
          <div class="vt talk">${lpImg('m-denim')}<span>Jake</span></div>
          <div class="vt">${lpImg('w-orange')}<span>Zoe</span></div>
          <div class="vt">${lpImg('m-green')}<span>Tyler</span></div>
          <div class="vt">${lpImg('w-happy2')}<span>Mia</span></div>
        </div>
        <div class="vr-game"><div class="vr-top"><b>🚀 Crash · together</b><span class="mult" data-mult>1.00×</span></div>
          <svg viewBox="0 0 200 60" preserveAspectRatio="none"><defs><linearGradient id="lpc" x1="0" x2="1"><stop offset="0" stop-color="#ff3d8b"/><stop offset="1" stop-color="#ffb43d"/></linearGradient></defs><path class="curve" d="M0 58 C60 56 110 46 150 28 S190 6 200 2" fill="none" stroke="url(#lpc)" stroke-width="3" stroke-linecap="round"/></svg></div>
        <div class="vr-ctrl"><i>🎙️</i><i>📷</i><i>🎮</i><i class="end">📞</i></div>
      </div>

      <div class="scr scr-story" data-name="Stories">
        ${lpImg('w-walk', '', 'st-img')}
        <div class="st-bars"><i class="done"></i><i class="run"></i><i></i></div>
        <div class="st-head">${lpImg('w-walk', '', 'av')}<b>maya</b><small>2h</small></div>
        <div class="st-cap">game night at ours 🎲✨</div>
        <div class="st-foot"><span class="st-reply">Reply to maya…</span><span class="st-kiss">😘</span></div>
        <div class="kisses"><i>😘</i><i>💋</i><i>❤️</i><i>😘</i><i>💖</i></div>
      </div>

      <div class="scr scr-chat" data-name="Streaks">
        <div class="sh ch-head">${lpImg('m-floor', '', 'av')}<div><b>Ryan</b><small>playing Craps</small></div><span class="streak">🔥 12</span></div>
        <div class="ch-body">
          <div class="bub them">rematch? 😤</div>
          <div class="bub me">you're on. loser buys coffee ☕</div>
          <div class="bub sys">🔥 12-day streak! You both kept it going</div>
          <div class="bub them">joining the room 📹</div>
          <div class="bub me">😘 see you there</div>
        </div>
        <div class="ch-input"><span>Message…</span><i>➤</i></div>
      </div>

      <div class="ph-tab"><i>🏠</i><i>🎮</i><i class="on">💘</i><i>📹</i><i>💬</i></div>
    </div>
  </div>`;
}

function landing() {
  const sym = '$' + esc(App.cfg.tokenSymbol), name = esc(App.cfg.appName);
  const nGames = App.gameMeta.games.length + 5; // + 2048, Math Sprint, Ludo, Spades, Gin Rummy
  const phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const inWallet = walletProviders().length > 0; // already inside Phantom/Solflare's browser, or a desktop extension
  const games = [...App.gameMeta.games.map((g) => [GAME_ICONS[g.id], g.name, g.id]), ['🔢', '2048 Speed Run', 'g2048'], ['🧮', 'Math Sprint', 'math']];
  const half = Math.ceil(games.length / 2);
  const chip = ([i, n, id]) => `<a class="mq-chip" href="#/${id === 'g2048' || id === 'math' ? 'practice' : 'game'}/${id}" style="${gameColors(id)}"><span>${i}</span>${esc(n)}</a>`;
  const row = (list, rev) => `<div class="mq ${rev ? 'rev' : ''}"><div class="mq-track">${list.map(chip).join('')}${list.map(chip).join('')}</div></div>`;
  const here = `${location.origin}/?connect=1`;
  const phantomLink = `https://phantom.app/ul/browse/${encodeURIComponent(here)}?ref=${encodeURIComponent(location.origin)}`;
  const solflareLink = `https://solflare.com/ul/v1/browse/${encodeURIComponent(here)}?ref=${encodeURIComponent(location.origin)}`;
  const faq = [
    ['Is it free?', `Yes. Logging in, playing with chips, video rooms, stories, and Discover cost nothing, and every solo game is free to play with chips. Chips can't be bought and have no cash value. Tournaments are the one paid part: each has a ${sym} entry.`],
    ['Do I need crypto or a wallet?', `No. Sign up with your email, a phone number and a password. A Solana wallet is optional: you only need one if you want to move ${sym} in or out of the app.`],
    ['Can I change my username?', 'No. You pick it once when you sign up and it is yours forever. Each email gets one account and one username.'],
    ['How do gifts work?', `Send another player ${sym} from your balance as a gift. A ${App.cfg.giftFeePct ?? 5}% transaction fee is taken and they receive the rest.`],
    ['Which wallets work?', 'Phantom, Solflare and Backpack, if you want to connect one. On a phone, open the site inside the wallet app to connect.'],
    [`How do I know it's the real ${sym}?`, `Check the contract above. ${name} only ever sends and reads that one contract. Ignore any DM offering "${sym}" from another address.`],
    ['Is it gambling?', `Chance games use free chips only: no money goes in and nothing comes out. ${sym} entries are only for skill tournaments (Math Sprint and 2048), where the best score wins, and only where the law allows paid skill contests.`],
    ['How do streaks work?', 'Message a friend or match every day, both of you, and your 🔥 grows. Miss a day and it resets. ⏳ means it ends in a few hours.'],
    ['Who can use Discover?', 'Adults 18+ only. You choose friends, dating or both, who you want to see, and you can block or report anyone in one tap.'],
    ['Is my wallet safe?', `We never ask for your seed phrase and never ask you to approve a transaction to log in. You only sign a readable "Sign in to ${name}" message for this exact website.`],
  ];

  view.innerHTML = `<div class="landing lx">
    <section class="lx-hero">
      <div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div><div class="lx-grid" aria-hidden="true"></div>
      <div class="lx-copy">
        <a class="lx-badge" href="#/feed"><span class="dot"></span> New: Stories &amp; 🔥 streaks <b>→</b></a>
        <h1>Play. Match.<br><span class="shine">Win together.</span></h1>
        <p>Jump on video with friends, play ${nGames} games together, swipe for new playmates and race in ${sym} skill tournaments. No crypto needed: sign up with your email.</p>
        <div class="lx-cta"><button class="btn primary big glow-btn" data-action="connect">Sign up free</button><a class="btn big ghost-btn" href="#/games">Browse games</a></div>
        <div class="lx-trust"><span>👻 Phantom</span><span>🔆 Solflare</span><span>🎒 Backpack</span><span class="sep"></span><span>0 SOL to join</span></div>
        <div class="lx-stats">
          <div><b data-count="${nGames}">${nGames}</b><small>games</small></div>
          <div><b data-count="2">2</b><small>skill tournaments</small></div>
          <div><b data-count="6">6</b><small>friends per video room</small></div>
          <div><b>0</b><small>SOL needed</small></div>
        </div>
      </div>
      <div class="lx-phone">
        <div class="halo" aria-hidden="true"></div>
        ${phoneMock()}
        <div class="fchip c1">🔥 <b>12-day streak</b></div>
        <div class="fchip c2">💘 <b>It's a match!</b></div>
        <div class="fchip c3">🏆 <b>+3,000 ${sym}</b><small>tournament win</small></div>
        <div class="fchip c4">📹 <b>4 friends live</b></div>
        <div class="ph-dots" role="tablist">${['💘 Discover', '📹 Video rooms', '😘 Stories', '🔥 Streaks'].map((t, i) => `<button role="tab" data-scr="${i}" class="${i ? '' : 'on'}">${t}</button>`).join('')}</div>
        <p class="ph-note">App preview. Photos are illustrative.</p>
      </div>
    </section>

    <section class="lx-marquee" data-r>${row(games.slice(0, half))}${row(games.slice(half), true)}</section>

    <section class="l-section">
      <div class="lx-head" data-r><span class="kicker">Everything for game night</span><h2>Your friends, your games, <span class="shine">one room.</span></h2></div>
      <div class="bento">
        <a class="bx bx-video" href="#/rooms" data-r>${lpImg('g-group', 'Friends playing games together on a couch')}<div class="bx-shade"></div>
          <div class="bx-txt"><span class="bx-ico">📹</span><h3>Party rooms on video</h3><p>Up to 6 friends face to face. The call stays open while you hop from Crash to Blackjack.</p></div>
          <div class="bx-tiles">${['v-wave', 'v-call', 'v-people'].map((f) => `<span>${lpImg(f)}</span>`).join('')}<span class="more">+3</span></div></a>
        <a class="bx bx-discover" href="#/discover" data-r><div class="fan">${lpImg('w-pink')}${lpImg('m-denim2')}${lpImg('w-table')}</div>
          <div class="bx-txt"><span class="bx-ico">💘</span><h3>Discover</h3><p>Swipe on people who play what you play. Friends, dates or both. 18+.</p></div></a>
        <a class="bx bx-cups" href="#/tournaments" data-r><div class="bx-txt"><span class="bx-ico">🏆</span><h3>${sym} tournaments</h3><p>Math Sprint and 2048. Pay the entry, beat the lobby, take the pool.</p></div>
          <div class="podium"><div><span>🥈</span><i style="height:46px"></i></div><div><span>🥇</span><i style="height:66px"></i></div><div><span>🥉</span><i style="height:32px"></i></div></div></a>
        <a class="bx bx-stories" href="#/feed" data-r><div class="bx-txt"><span class="bx-ico">😘</span><h3>Stories &amp; streaks</h3><p>24-hour stories, replies, and a 🔥 that grows every day you both chat.</p></div>
          <div class="rings">${['w-happy2', 'm-denim2', 'w-phone-smile', 'm-green'].map((f, i) => `<span class="rg ${i < 3 ? 'unseen' : ''}">${lpImg(f)}</span>`).join('')}<span class="flame">🔥<b>12</b></span></div></a>
        <a class="bx bx-fair" href="#/games" data-r><div class="bx-txt"><span class="bx-ico">⚖️</span><h3>Provably fair</h3><p>Every result comes from a seed you can check yourself. No hidden tricks.</p></div>
          <code class="hash">sha256 · 9f2c…e81a ✓</code></a>
        <a class="bx bx-chat" href="#/matches" data-r><div class="bx-txt"><span class="bx-ico">💬</span><h3>Chat everywhere</h3><p>Lobby, game tables, rooms and private messages with your matches.</p></div>
          <div class="mini-chat"><span class="b them">gg 😂</span><span class="b me">again?</span><span class="b them">always 🔥</span></div></a>
      </div>
    </section>

    <section class="l-section lx-mobile card" data-r>
      <div class="lx-mobile-txt">
        <span class="kicker">No app store needed</span>
        <h2>Best on your phone.<br><span class="shine">Sign up in a minute.</span></h2>
        <ol class="lx-steps">
          <li><b>${phone ? 'Tap Sign up below' : 'Scan the code with your phone'}</b><span>${phone ? '' : 'or open this site in your phone browser'}</span></li>
          <li><b>Enter your email, phone and a password</b><span>No app to install, no crypto needed</span></li>
          <li><b>Pick your username</b><span>Choose carefully: it can never be changed</span></li>
        </ol>
        <div class="lx-cta"><button class="btn primary big glow-btn" data-action="connect">Sign up free</button></div>
        <p class="muted" style="font-size:13px">Have a Solana wallet? ${inWallet ? 'You can connect it from the sign-up screen.' : `Open in <a href="${esc(phantomLink)}">Phantom</a> or <a href="${esc(solflareLink)}">Solflare</a> to connect it.`}</p>
      </div>
      <div class="lx-qr ${phone ? 'hidden' : ''}"><div class="qr-card"><img src="/qr.svg" alt="QR code to open ${name} on your phone" width="190" height="190"><b>Scan with your camera</b><small>${esc(location.host)}</small></div></div>
    </section>

    <section class="l-section">
      <div class="lx-head" data-r><span class="kicker">Start in a minute</span><h2>Three taps to game night</h2></div>
      <div class="lx-how">
        <div class="card" data-r><span class="l-num">1</span><h3>Create your account</h3><p class="muted">Email, phone number and a password. Pick a username: it's yours forever. A wallet is optional.</p></div>
        <div class="card" data-r><span class="l-num">2</span><h3>Make it yours</h3><p class="muted">Pick an avatar, add favorite games, post a story, turn on Discover if you like.</p></div>
        <div class="card" data-r><span class="l-num">3</span><h3>Play &amp; win</h3><p class="muted">Open a video room, swipe for a playmate, play solo for free or enter a ${sym} tournament.</p></div>
      </div>
    </section>

    <section class="l-section l-token card" data-r><div><span class="kicker">The token</span><h2 class="l-h" style="text-align:left">${sym}: the only token here</h2>
      <p class="muted">Prizes are paid in ${sym} and the holder badge reads ${sym}. No other token can be used, sent or received on ${name}.</p>
      <ul class="l-list"><li>✅ Free to log in: a signature, not a transaction</li><li>✅ We pay the network fee on every prize</li><li>✅ Need SOL only to buy or trade ${sym}</li></ul></div>${tokenBlock()}</section>

    <section class="l-section"><div class="lx-head" data-r><span class="kicker">FAQ</span><h2>Questions</h2></div>
      <div class="l-faq">${faq.map(([q, a]) => `<details class="card" data-r><summary>${q}</summary><p class="muted">${a}</p></details>`).join('')}</div></section>

    <section class="l-section lx-final" data-r>${lpImg('g-group-red', '', 'bg')}<div class="lx-final-in">
      <h2>Your crew is waiting.</h2><p>Free to join. Free to play. Bring your friends.</p>
      <button class="btn primary big glow-btn" data-action="connect">Sign up free</button></div></section>
    ${siteFooter()}</div>`;

  App.cleanup = landingMotion(view.querySelector('.lx'));
}

// Motion: phone carousel, scroll reveal, number tickers, card spotlight. Returns a cleanup function.
function landingMotion(root) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scr = $$('.scr', root), dots = $$('[data-scr]', root), mult = $('[data-mult]', root);
  let i = 0, multTimer = null;
  const show = (n) => {
    i = (n + scr.length) % scr.length;
    scr.forEach((s, k) => s.classList.toggle('on', k === i));
    dots.forEach((d, k) => d.classList.toggle('on', k === i));
    clearInterval(multTimer);
    if (scr[i].classList.contains('scr-video') && mult) {
      let m = 1; mult.textContent = '1.00×';
      multTimer = setInterval(() => { m *= 1.035; mult.textContent = m.toFixed(2) + '×'; if (m > 3.4) clearInterval(multTimer); }, 110);
    }
  };
  let timer = setInterval(() => show(i + 1), 5200);
  dots.forEach((d, k) => d.onclick = () => { show(k); clearInterval(timer); timer = setInterval(() => show(i + 1), 6500); });

  // reveal on scroll + count up
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in'); io.unobserve(e.target);
  }), { threshold: 0.12 });
  $$('[data-r]', root).forEach((el, k) => { el.style.setProperty('--d', (k % 3) * 80 + 'ms'); io.observe(el); });
  if (!reduce) $$('[data-count]', root).forEach((b) => {
    const to = Number(b.dataset.count), t0 = performance.now();
    const step = (t) => { const p = Math.min(1, (t - t0) / 1400); b.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });

  // spotlight that follows the pointer on bento cards
  const onMove = (e) => { const c = e.target.closest?.('.bx'); if (!c) return; const r = c.getBoundingClientRect(); c.style.setProperty('--mx', e.clientX - r.left + 'px'); c.style.setProperty('--my', e.clientY - r.top + 'px'); };
  root.addEventListener('pointermove', onMove);
  return () => { clearInterval(timer); clearInterval(multTimer); io.disconnect(); root.removeEventListener('pointermove', onMove); };
}
