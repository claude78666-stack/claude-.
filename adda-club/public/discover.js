/* Discover: swipe to find playmates (friends to play with) or dates. Matches open a DM and can jump into a video room together. */
const D = { mode: localStorage.getItem('pm_mode') || 'friends', cards: [], profile: null };
const photoUrl = (k) => `/api/photos/${encodeURIComponent(k)}`;
const MODE_LABEL = { friends: '🎮 Playmates', dating: '💘 Dating' };
const GENDER_LABEL = { woman: 'Female', man: 'Male' };
const SHOW_ME_LABEL = { women: 'Female', men: 'Male', everyone: 'Both' };
const gameName = (id) => (App.gameMeta.games.find((g) => g.id === id) || { name: { g2048: '2048', math: 'Math Sprint' }[id] || id }).name;
const hueOf = (id) => [['#ff3d8b', '#8b5cf6'], ['#ff6a4d', '#ffb43d'], ['#8b5cf6', '#38bdf8'], ['#22c55e', '#38bdf8'], ['#ec4899', '#f59e0b']][id % 5];

// ---------- photos: shrink in the browser before upload ----------
async function shrinkImage(file, max = 1080) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  for (const q of [0.86, 0.75, 0.6, 0.45]) { const url = c.toDataURL('image/jpeg', q); if (url.length < 1_300_000) return url; }
  throw new Error('Photo is too large');
}

// ---------- route: #/discover ----------
async function discover(sub) {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  D.profile = await api('/dating/profile');
  if (!D.profile.exists || sub === 'edit') return profileEditor();
  const modes = D.profile.lookingFor === 'both' ? ['friends', 'dating'] : [D.profile.lookingFor];
  if (!modes.includes(D.mode)) D.mode = modes[0];
  view.innerHTML = `<div class="discover">
    <div class="disc-head">
      <div class="seg">${modes.map((m) => `<button class="${m === D.mode ? 'on' : ''}" data-mode="${m}">${MODE_LABEL[m]}</button>`).join('')}</div>
      <div class="row">
        ${D.profile.likedMe ? `<a class="likes-pill" href="#/matches" title="People who liked you">❤️ ${D.profile.likedMe} like${D.profile.likedMe > 1 ? 's' : ''} you</a>` : ''}
        <a class="btn small" href="#/matches">💬 Matches</a><a class="btn small ghost" href="#/discover/edit" title="Edit dating profile">⚙️</a>
      </div>
    </div>
    <div id="disc-vibe" class="pf-vibe compact"></div>
    <div class="deck" id="deck"><div class="radar"><span></span><span></span><span></span><img src="/logo.svg" alt=""></div></div>
    <div class="swipe-actions">
      <button class="sa pass" data-swipe="pass" title="Pass (←)">✕</button>
      <button class="sa super" data-swipe="super" title="Super like (↑)">★</button>
      <button class="sa like" data-swipe="like" title="Like (→)">❤</button>
    </div>
    <p class="disc-tip muted">Swipe right to like, left to pass, up to super like. Keys: ← ↑ →</p>
  </div>`;
  $$('[data-mode]').forEach((b) => b.onclick = () => { D.mode = b.dataset.mode; localStorage.setItem('pm_mode', D.mode); discover(); });
  $$('[data-swipe]').forEach((b) => b.onclick = () => flyTop(b.dataset.swipe));
  const onKey = (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    const dir = { ArrowLeft: 'pass', ArrowRight: 'like', ArrowUp: 'super' }[e.key];
    if (dir) { e.preventDefault(); flyTop(dir); }
  };
  vibeSwitches($('#disc-vibe'), { compact: true });
  addEventListener('keydown', onKey);
  App.cleanup = () => removeEventListener('keydown', onKey);
  await loadDeck();
}

async function loadDeck() {
  const r = await api('/dating/deck?mode=' + D.mode);
  D.cards = r.cards;
  renderDeck();
}

function renderDeck() {
  const deck = $('#deck'); if (!deck) return;
  if (!D.cards.length) {
    deck.innerHTML = `<div class="deck-empty"><div class="radar"><span></span><span></span><span></span><img src="/logo.svg" alt=""></div>
      <h3>You've seen everyone for now</h3><p class="muted">New people join every day. Meanwhile, hop into a game or a tournament.</p>
      <div class="row" style="justify-content:center"><a class="btn primary" href="#/tournaments">🏆 Tournaments</a><a class="btn" href="#/matches">💬 Your matches</a></div></div>`;
    $$('.sa').forEach((b) => b.disabled = true);
    return;
  }
  $$('.sa').forEach((b) => b.disabled = false);
  deck.innerHTML = D.cards.slice(0, 3).reverse().map((c, i, arr) => swipeCard(c, i === arr.length - 1)).join('');
  wireTop();
}

function swipeCard(c, top) {
  const [c1, c2] = hueOf(c.id);
  const photos = c.photos.length ? c.photos.map((k, i) => `<img src="${photoUrl(k)}" alt="" class="${i ? '' : 'on'}" draggable="false">`).join('')
    : `<div class="sc-noface" style="background:linear-gradient(150deg,${c1},${c2})"><span>${esc(c.avatar)}</span></div>`;
  const chips = [...c.sharedGames.map((g) => `<span class="chip shared">🎮 ${esc(gameName(g))}</span>`),
    ...c.favGames.filter((g) => !c.sharedGames.includes(g)).slice(0, 3).map((g) => `<span class="chip">🎮 ${esc(gameName(g))}</span>`),
    ...c.sharedInterests.map((t) => `<span class="chip shared">✨ ${esc(t)}</span>`)].join('');
  return `<div class="swipe-card ${top ? 'top' : ''}" data-id="${c.id}">
    <div class="sc-photos">${photos}</div>
    ${c.photos.length > 1 ? `<div class="sc-bars">${c.photos.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}
    <div class="sc-stamp like">LIKE</div><div class="sc-stamp nope">NOPE</div><div class="sc-stamp super">SUPER</div>
    ${c.superLikedYou ? '<div class="sc-flag">★ Super liked you</div>' : ''}
    <div class="sc-info">
      <div class="sc-name"><b>${esc(c.username)}</b> <span>${c.age}</span>${c.online ? '<i class="online-dot" title="Online now"></i>' : ''}${c.holder ? '<span class="badge holder">holder</span>' : ''}</div>
      <div class="sc-meta">${c.city ? `📍 ${esc(c.city)} · ` : ''}${c.lookingFor === 'dating' ? '💘 Dating' : c.lookingFor === 'both' ? '🎮 Playmates · 💘 Dating' : '🎮 Playmates'}${c.cupWins ? ` · 🏆 ${c.cupWins} cup win${c.cupWins > 1 ? 's' : ''}` : ''}</div>
      ${c.prompt ? `<div class="sc-prompt">“${esc(c.prompt)}”</div>` : ''}
      <div class="sc-chips">${chips}</div>
      <div class="sc-more">${c.about ? `<p>${esc(c.about)}</p>` : ''}${c.interests.length ? `<div class="sc-chips">${c.interests.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
        <div class="row" style="margin-top:8px"><button class="btn small ghost" data-card-report="${c.id}">⚑ Report</button><button class="btn small ghost" data-card-block="${c.id}">🚫 Block</button></div></div>
      <button class="sc-expand" title="More">⌃</button>
    </div>
  </div>`;
}

function wireTop() {
  const el = $('.swipe-card.top'); if (!el) return;
  const imgs = $$('.sc-photos img', el), bars = $$('.sc-bars i', el);
  let idx = 0;
  const show = (i) => { idx = (i + imgs.length) % imgs.length; imgs.forEach((im, j) => im.classList.toggle('on', j === idx)); bars.forEach((b, j) => b.classList.toggle('on', j === idx)); };
  $('.sc-expand', el).onclick = (e) => { e.stopPropagation(); el.classList.toggle('expanded'); };
  $('[data-card-report]', el).onclick = (e) => { e.stopPropagation(); reportModal('user', el.dataset.id); };
  $('[data-card-block]', el).onclick = guard(async (e) => { e.stopPropagation(); await api('/block/' + el.dataset.id, { method: 'POST' }); toast('Blocked. You won\'t see each other again.', 'ok'); D.cards.shift(); renderDeck(); });
  let sx = 0, sy = 0, dx = 0, dy = 0, drag = false;
  el.onpointerdown = (e) => {
    if (e.target.closest('button, .sc-more')) return;
    drag = true; sx = e.clientX; sy = e.clientY; dx = dy = 0;
    el.setPointerCapture(e.pointerId); el.style.transition = 'none';
  };
  el.onpointermove = (e) => {
    if (!drag) return;
    dx = e.clientX - sx; dy = e.clientY - sy;
    el.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 18}deg)`;
    el.style.setProperty('--like', Math.max(0, Math.min(1, dx / 110)));
    el.style.setProperty('--nope', Math.max(0, Math.min(1, -dx / 110)));
    el.style.setProperty('--super', Math.max(0, Math.min(1, -dy / 120)) * (Math.abs(dx) < 80 ? 1 : 0));
  };
  el.onpointerup = el.onpointercancel = (e) => {
    if (!drag) return; drag = false;
    el.style.transition = '';
    if (dx > 110) return fly(el, 'like');
    if (dx < -110) return fly(el, 'pass');
    if (dy < -130 && Math.abs(dx) < 80) return fly(el, 'super');
    el.style.transform = ''; ['--like', '--nope', '--super'].forEach((v) => el.style.setProperty(v, 0));
    // A tap (no drag) on the left/right of the photo flips through photos.
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6 && imgs.length > 1 && !e.target.closest('.sc-info')) {
      const r = el.getBoundingClientRect(); show(idx + (e.clientX - r.left < r.width / 2 ? -1 : 1));
    }
  };
}

function flyTop(dir) { const el = $('.swipe-card.top'); if (el && !el.classList.contains('gone')) fly(el, dir); }

async function fly(el, dir) {
  const id = Number(el.dataset.id);
  const card = D.cards.find((c) => c.id === id);
  el.classList.add('gone');
  el.style.setProperty(dir === 'like' ? '--like' : dir === 'pass' ? '--nope' : '--super', 1);
  el.style.transform = dir === 'like' ? 'translate(140%, 40px) rotate(28deg)' : dir === 'pass' ? 'translate(-140%, 40px) rotate(-28deg)' : 'translate(0, -140%) scale(.9)';
  el.style.opacity = '0';
  try {
    const r = await api('/dating/swipe', { method: 'POST', body: { targetId: id, dir, mode: D.mode } });
    if (r.match) matchOverlay({ ...r.match, user: r.match.user || card });
    else if (dir === 'super') toast(`★ Super like sent to ${card.username}`, 'ok');
  } catch (e) {
    toast(e.message, 'err');
    if (/Out of/.test(e.message)) { el.classList.remove('gone'); el.style.transform = ''; el.style.opacity = ''; ['--like', '--nope', '--super'].forEach((v) => el.style.setProperty(v, 0)); return; }
  }
  D.cards = D.cards.filter((c) => c.id !== id);
  setTimeout(() => { renderDeck(); if (D.cards.length < 3) api('/dating/deck?mode=' + D.mode).then((r) => { const have = new Set(D.cards.map((c) => c.id)); D.cards.push(...r.cards.filter((c) => !have.has(c.id) && c.id !== id)); if (!$('.swipe-card.top')) renderDeck(); }).catch(() => {}); }, 260);
}

// ---------- "It's a match!" ----------
function matchOverlay(m) {
  const u = m.user, me = App.me;
  const pic = (person, keys) => keys?.length ? `<img src="${photoUrl(keys[0])}" alt="">` : `<span style="background:linear-gradient(150deg,${hueOf(person.id)[0]},${hueOf(person.id)[1]})">${esc(person.avatar)}</span>`;
  const el = document.createElement('div');
  el.className = 'match-overlay';
  el.innerHTML = `<div class="hearts">${Array.from({ length: 18 }, (_, i) => `<i style="--x:${(i * 53) % 100}%;--d:${(i % 6) * 0.35}s;--s:${0.6 + (i % 4) * 0.25}">❤</i>`).join('')}</div>
    <div class="match-card">
      <div class="match-title">It's a match!</div>
      <p>You and <b>${esc(u.username)}</b> liked each other${m.mode === 'dating' ? ' 💘' : '. Time to play together 🎮'}</p>
      <div class="match-pics"><div class="mp">${pic(me, D.profile?.photos)}</div><img class="mp-heart" src="/logo.svg" alt=""><div class="mp">${pic(u, u.photos)}</div></div>
      <div class="stack" style="max-width:320px;margin:0 auto">
        <button class="btn primary big" data-m="play">📹 Video call and play</button>
        <button class="btn big" data-m="chat">💬 Say hi</button>
        <button class="btn ghost" data-m="close">Keep swiping</button>
      </div>
    </div>`;
  document.body.appendChild(el);
  const close = () => el.remove();
  el.querySelector('[data-m="close"]').onclick = close;
  el.querySelector('[data-m="chat"]').onclick = () => { close(); openDM(u); };
  el.querySelector('[data-m="play"]').onclick = () => { close(); inviteToPlay(u); };
}

function inviteToPlay(u) {
  const send = (code) => {
    openDM(u);
    const [a, b] = [App.me.id, u.id].sort((x, y) => x - y);
    App.socket.emit('chat:send', { room: `dm:${a}-${b}`, text: `📹 Video call: join me and let's play ${location.origin}/#/rooms/${code}` }, () => {});
    toast('Room created. Invite sent ✓', 'ok');
  };
  if (Party.code) send(Party.code); else Party.create(send);
}

// ---------- route: #/matches ----------
async function matchesPage() {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  const [list, prof, chats] = await Promise.all([api('/dating/matches'), api('/dating/profile'), api('/chats'), Streaks.load()]);
  const streaks = [...Streaks.map.values()].filter((s) => s.count > 0 && s.user).sort((a, b) => b.atRisk - a.atRisk || b.count - a.count);
  D.profile = prof;
  const fresh = list.filter((m) => !m.last);
  const matchBy = new Map(list.map((m) => [m.user.id, m]));
  const avatar = (u) => u.photos.length ? `<img src="${photoUrl(u.photos[0])}" alt="">` : `<span style="background:linear-gradient(150deg,${hueOf(u.id)[0]},${hueOf(u.id)[1]})">${esc(u.avatar)}</span>`;
  view.innerHTML = `<div style="max-width:760px">
    <div class="spread"><h1>💬 Messages</h1><a class="btn primary" href="#/discover">❤️ Discover</a></div>
    ${prof.likedMe ? `<div class="card likes-card"><div class="likes-blur">${'<i></i>'.repeat(Math.min(prof.likedMe, 5))}</div><div><b>${prof.likedMe} ${prof.likedMe > 1 ? 'people like' : 'person likes'} you</b><p class="muted" style="margin:2px 0 0">Keep swiping to find them.</p></div></div>` : ''}
    ${streaks.length ? `<h3 style="margin-top:18px">🔥 Streaks</h3><div class="streak-row">${streaks.map((s) => `<button class="streak-chip ${s.atRisk ? 'risk' : ''}" data-streak="${s.user.id}"><span class="face">${esc(s.user.avatar)}</span><b>${esc(s.user.username)}</b><span>🔥${s.count}${s.atRisk ? ' ⏳' : ''}</span>${s.doneToday ? '<small>✓ today</small>' : s.youSentToday ? '<small>waiting on them</small>' : '<small>your turn</small>'}</button>`).join('')}</div>
    <p class="muted" style="font-size:12px;margin:6px 0 0">Message each other every day to grow your streak. Miss a day and it resets. ⏳ means it ends tonight.</p>` : ''}
    <h3 style="margin-top:18px">New matches</h3>
    <div class="new-matches">${fresh.map((m) => `<button class="nm" data-open="${m.user.id}"><div class="nm-pic ${m.mode}">${avatar(m.user)}</div><small>${esc(m.user.username)}</small></button>`).join('') || '<p class="muted">No new matches yet. Go swipe!</p>'}</div>
    <h3 style="margin-top:18px">Chats</h3>
    <div class="card" style="padding:6px">${chats.map((c) => { const m = matchBy.get(c.user.id), st = c.streak;
        const hint = !st.count ? '' : st.doneToday ? `<span class="cs-hint ok">🔥 ${st.count} · ✓ done today</span>`
          : st.atRisk ? `<span class="cs-hint risk">⏳ streak ends in ${Math.max(1, Math.ceil(st.hoursLeft))}h${st.youSentToday ? ', waiting on them' : ', your turn'}</span>`
          : `<span class="cs-hint">🔥 ${st.count} · ${st.youSentToday ? 'waiting on them' : 'your turn today'}</span>`;
        return `<div class="conv">
        <div class="nm-pic small ${m ? m.mode : ''}">${m ? avatar(m.user) : c.user.photo ? `<img src="${esc(c.user.photo)}" alt="">` : `<span style="background:linear-gradient(150deg,${hueOf(c.user.id)[0]},${hueOf(c.user.id)[1]})">${esc(c.user.avatar)}</span>`}</div>
        <div class="conv-body" data-chat="${c.user.id}"><b>${esc(c.user.username)}</b>${Streaks.badge(c.user.id)} <span class="muted" style="font-size:12px">${m ? (m.mode === 'dating' ? '💘 ' : '🎮 ') : ''}${ago(c.last.createdAt)}</span>
          <div class="muted conv-last">${c.last.mine ? 'You: ' : ''}${esc(c.last.text)}</div>${hint}</div>
        <div class="row conv-actions"><button class="btn small" data-play="${c.user.id}" title="Video call">📹</button>${m ? `<button class="btn small ghost" data-more="${c.user.id}" title="More">⋯</button>` : `<a class="btn small ghost" href="#/u/${c.user.id}" title="Profile">👤</a>`}</div>
      </div>`; }).join('') || '<p class="muted" style="padding:12px">No chats yet. Message a friend or a match, and talk every day to start a 🔥 streak.</p>'}</div>
    <p class="note" style="margin-top:18px">Stay safe: keep chats on ${esc(App.cfg.appName)} until you trust someone, meet in public, and <b>never send money, tokens or wallet keys to a match</b>. Report anyone who asks.</p>
  </div>`;
  const byId = new Map(list.map((m) => [m.user.id, m]));
  const chatBy = new Map(chats.map((c) => [c.user.id, c]));
  $$('[data-open]').forEach((b) => b.onclick = () => openDM(byId.get(Number(b.dataset.open)).user));
  $$('[data-chat]').forEach((b) => b.onclick = () => openDM(chatBy.get(Number(b.dataset.chat)).user));
  $$('[data-play]').forEach((b) => b.onclick = () => inviteToPlay((byId.get(Number(b.dataset.play)) || chatBy.get(Number(b.dataset.play))).user));
  $$('[data-streak]').forEach((b) => b.onclick = () => openDM(Streaks.map.get(Number(b.dataset.streak)).user));
  $$('[data-more]').forEach((b) => b.onclick = () => {
    const u = byId.get(Number(b.dataset.more)).user;
    modal(`<h2>${esc(u.username)}</h2><div class="stack">
      <a class="btn" href="#/u/${u.id}" data-action="close-modal">👤 View profile</a>
      <button class="btn" id="um">💔 Unmatch</button><button class="btn" id="bl">🚫 Block</button><button class="btn" id="rp">⚑ Report</button>
      <button class="btn ghost" data-action="close-modal">Cancel</button></div>`, (el) => {
      $('#um', el).onclick = guard(async () => { await api('/dating/unmatch/' + u.id, { method: 'POST' }); closeModal(); toast('Unmatched'); matchesPage(); });
      $('#bl', el).onclick = guard(async () => { await api('/block/' + u.id, { method: 'POST' }); closeModal(); toast('Blocked', 'ok'); matchesPage(); });
      $('#rp', el).onclick = () => { closeModal(); reportModal('user', u.id); };
    });
  });
}

// ---------- dating profile editor ----------
function profileEditor() {
  const p = D.profile, o = p.options;
  const st = { photos: [...p.photos], interests: new Set(p.interests || []), favGames: new Set(p.favGames || []) };
  const allGames = [...App.gameMeta.games.map((g) => g.id), 'g2048', 'math'];
  const max = new Date(Date.now() - 18 * 365.25 * 864e5).toISOString().slice(0, 10);
  view.innerHTML = `<div style="max-width:720px" class="stack">
    <div class="hero small-hero"><span class="eyebrow">❤️ Discover</span><h1>${p.exists ? 'Your Discover profile' : 'Find your playmate'}</h1>
      <p>Swipe to meet people who love the same games, or find a date. Match, jump on video and play together.</p></div>
    <div class="card stack">
      <h3>Profile picture</h3><p class="muted" style="margin-top:-8px">One clear photo of you. Uploading a new one replaces it.</p>
      <div class="photo-grid" id="pg"></div>
      <input type="file" id="pf" accept="image/*" class="hidden">
    </div>
    <div class="card stack">
      <h3>About you</h3>
      <div class="row"><div style="flex:1;min-width:160px"><label>Birth date (18+, can't be changed later)</label><input type="date" id="bd" max="${max}" value="${esc(p.birthDate || '')}" ${p.exists ? 'disabled' : ''} style="width:100%"></div>
        <div style="flex:1;min-width:160px"><label>I am</label><select id="gd" style="width:100%">${o.genders.includes(p.gender) ? '' : '<option value="" selected disabled>Choose…</option>'}${o.genders.map((g) => `<option value="${g}" ${p.gender === g ? 'selected' : ''}>${GENDER_LABEL[g]}</option>`).join('')}</select></div>
        <div style="flex:1;min-width:160px"><label>City (optional)</label><input id="ct" maxlength="40" value="${esc(p.city || '')}" placeholder="Austin, TX" style="width:100%"></div></div>
      <div><label>Your line (shown on your card)</label><input id="pr" maxlength="140" value="${esc(p.prompt || '')}" placeholder="My perfect game night is…" style="width:100%"></div>
      <div><label>Bio</label><textarea id="ab" maxlength="300" placeholder="A little about you">${esc(p.about || '')}</textarea></div>
    </div>
    <div class="card stack">
      <h3>I'm looking for</h3>
      <div class="seg big" id="lf">${[['friends', '🎮 Playmates', 'Friends to play with'], ['dating', '💘 Dating', 'Someone special'], ['both', '✨ Both', 'Open to both']].map(([v, t, s]) =>
        `<button data-v="${v}" class="${(p.lookingFor || 'friends') === v ? 'on' : ''}"><b>${t}</b><small>${s}</small></button>`).join('')}</div>
      <div id="dating-prefs" class="row">
        <div style="flex:1;min-width:160px"><label>Show me (dating)</label><select id="sm" style="width:100%">${o.showMe.map((g) => `<option value="${g}" ${p.showMe === g ? 'selected' : ''}>${SHOW_ME_LABEL[g] || g}</option>`).join('')}</select></div>
        <div style="flex:1;min-width:160px"><label>Ages</label><div class="row" style="flex-wrap:nowrap"><input type="number" id="amin" min="18" max="99" value="${p.ageMin || 18}" style="width:80px"> to <input type="number" id="amax" min="18" max="99" value="${p.ageMax || 99}" style="width:80px"></div></div>
      </div>
    </div>
    <div class="card stack">
      <h3>Favorite games</h3><div class="pick" id="fg">${allGames.map((g) => `<button data-v="${g}" class="${st.favGames.has(g) ? 'on' : ''}">${GAME_ICONS[g] || '🎮'} ${esc(gameName(g))}</button>`).join('')}</div>
      <h3>Interests</h3><div class="pick" id="it">${o.interests.map((t) => `<button data-v="${esc(t)}" class="${st.interests.has(t) ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>
    </div>
    <div class="card spread"><label style="margin:0;display:flex;gap:8px;align-items:center;font-size:15px;color:var(--text)"><input type="checkbox" id="vis" ${p.visible !== false ? 'checked' : ''}> Show me in Discover</label>
      <div class="row">${p.exists ? '<a class="btn ghost" href="#/discover">Cancel</a>' : ''}<button class="btn primary" id="save">${p.exists ? 'Save' : 'Start swiping ❤️'}</button></div></div>
    <p class="footer-note">Discover is 18+. Your birth date is never shown, only your age. Your wallet is never shown on your card.</p>
  </div>`;
  const renderPhotos = () => {
    $('#pg').innerHTML = st.photos.map((k, i) => `<div class="ph" data-k="${k}"><img src="${photoUrl(k)}" alt=""><button class="ph-x" data-x="${k}" title="Remove">✕</button></div>`).join('')
      + `<button class="ph add" id="ph-add">＋<small>${st.photos.length ? 'Change photo' : 'Add photo'}</small></button>`;
    $('#ph-add') && ($('#ph-add').onclick = () => $('#pf').click());
    $$('[data-x]').forEach((b) => b.onclick = guard(async (e) => { e.stopPropagation(); st.photos = (await api('/dating/photos/' + b.dataset.x, { method: 'DELETE' })).photos; renderPhotos(); }));
  };
  renderPhotos();
  $('#pf').onchange = guard(async () => {
    const f = $('#pf').files[0]; $('#pf').value = ''; if (!f) return;
    const image = await shrinkImage(f);
    st.photos = (await api('/dating/photos', { method: 'POST', body: { image } })).photos; renderPhotos();
  });
  let lookingFor = p.lookingFor || 'friends';
  const syncPrefs = () => $('#dating-prefs').classList.toggle('hidden', lookingFor === 'friends');
  syncPrefs();
  $$('#lf button').forEach((b) => b.onclick = () => { lookingFor = b.dataset.v; $$('#lf button').forEach((x) => x.classList.toggle('on', x === b)); syncPrefs(); });
  const toggler = (sel, set, max) => $$(sel + ' button').forEach((b) => b.onclick = () => {
    if (set.has(b.dataset.v)) set.delete(b.dataset.v); else { if (set.size >= max) return toast(`Pick up to ${max}`, 'err'); set.add(b.dataset.v); }
    b.classList.toggle('on', set.has(b.dataset.v));
  });
  toggler('#fg', st.favGames, 6); toggler('#it', st.interests, 8);
  $('#save').onclick = guard(async () => {
    D.profile = await api('/dating/profile', { method: 'PUT', body: {
      birthDate: p.exists ? undefined : $('#bd').value, gender: $('#gd').value || undefined, city: $('#ct').value, prompt: $('#pr').value, about: $('#ab').value,
      lookingFor, showMe: $('#sm').value, ageMin: $('#amin').value, ageMax: $('#amax').value,
      interests: [...st.interests], favGames: [...st.favGames], visible: $('#vis').checked } });
    toast(p.exists ? 'Saved ✓' : 'Welcome to Discover ❤️', 'ok');
    location.hash = '#/discover';
  });
}

routes.discover = discover;
routes.matches = matchesPage;
window.matchOverlay = matchOverlay;

// ---------- "Here to date / get discovered" switches (own profile and Discover) ----------
// Two quick switches: 💘 open to dating (adds dating to what you're looking for) and 👀 get discovered
// (show your card in Discover). Only you see these; Discover is 18+, so the first time sends you to set it up.
async function vibeSwitches(box, { compact } = {}) {
  if (!box) return;
  let p;
  try { p = await api('/dating/profile'); } catch { return; }
  if (!box.isConnected) return;
  if (!p.exists) {
    box.innerHTML = `<button class="vibe-setup" data-setup><span>💘 👀</span><span><b>Want to date or get discovered?</b><small>Set up your Discover card (18+) and switch it on</small></span><span class="vibe-go">›</span></button>`;
    $('[data-setup]', box).onclick = () => { location.hash = '#/discover/edit'; };
    return;
  }
  const dating = p.lookingFor !== 'friends';
  const sw = (key, on, ic, title, sub) => `<button class="vibe-sw ${on ? 'on' : ''}" data-vibe="${key}" role="switch" aria-checked="${on}"><span class="vibe-ic">${ic}</span><span class="vibe-t"><b>${title}</b>${compact ? '' : `<small>${sub}</small>`}</span><span class="vibe-knob"></span></button>`;
  box.innerHTML = `${compact ? '' : '<div class="vibe-head"><b>Discover</b><small>🔒 Only you see these switches</small></div>'}
    <div class="vibe-row">${sw('dating', dating, '💘', 'Open to dating', dating ? 'You can match for dates' : 'Playmates only')}
    ${sw('visible', p.visible, '👀', 'Get discovered', p.visible ? 'Your card shows in Discover' : 'Hidden from Discover')}</div>`;
  $('[data-vibe="dating"]', box).onclick = guard(async () => {
    const lookingFor = dating ? 'friends' : 'both';
    await api('/dating/status', { method: 'PATCH', body: { lookingFor } });
    toast(dating ? 'Dating off: playmates only' : '💘 Open to dating', 'ok');
    if (location.hash.startsWith('#/discover')) discover(); else vibeSwitches(box, { compact });
  });
  $('[data-vibe="visible"]', box).onclick = guard(async () => {
    await api('/dating/status', { method: 'PATCH', body: { visible: !p.visible } });
    toast(p.visible ? 'Hidden from Discover' : '👀 You can be discovered now', 'ok');
    if (location.hash.startsWith('#/discover')) discover(); else vibeSwitches(box, { compact });
  });
}
window.vibeSwitches = vibeSwitches;
