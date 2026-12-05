/* Feed extras: challenge cards, polls, hashtags + Explore, tournament cards, a reels row,
   and "join my video room" invites from friends. */
const FeedX = (() => {
  const TAG = /(^|[^\w&#])#([A-Za-z][A-Za-z0-9_]{1,29})\b/g;
  // Escaped caption text with #hashtags turned into links.
  const caption = (text) => esc(text).replace(TAG, (m, pre, tag) => `${pre}<a class="tag" href="#/tag/${tag.toLowerCase()}">#${tag}</a>`);

  // ---- special post bodies ----
  function challengeHtml(p) {
    const c = p.challenge, mine = App.me && p.user.id === App.me.id;
    return `<div class="ig-media fx-challenge" style="${gameColors(c.game)}" data-dbl>
      <span class="fx-ch-ic">${GAME_ICONS[c.game] || '🎮'}</span>
      <b class="fx-ch-mult">${c.mult}x</b>
      <p>${mine ? 'You' : esc(p.user.username)} hit <b>${c.mult}x</b> on ${esc(c.gameName)}<br><small>+${fmt(c.profit)} chips</small></p>
      <a class="btn fx-ch-go" href="#/game/${esc(c.game)}">${mine ? 'Play again' : 'Beat it'} →</a>
      <span class="ig-pop">${ICON.heart}</span></div>`;
  }
  function pollBody(poll) {
    const voted = poll.voted != null, lead = Math.max(...poll.options.map((o) => o.votes));
    return poll.options.map((o, i) => {
      const pct = poll.total ? Math.round((o.votes / poll.total) * 100) : 0;
      return `<button class="fx-opt ${poll.voted === i ? 'mine' : ''} ${voted && o.votes === lead && lead ? 'lead' : ''}" data-vote="${i}">
        ${voted ? `<i style="width:${pct}%"></i>` : ''}<span>${esc(o.text)}</span>${voted ? `<b>${pct}%</b>` : ''}</button>`;
    }).join('') + `<small class="muted fx-poll-n">${fmt(poll.total)} ${poll.total === 1 ? 'vote' : 'votes'}${voted ? ' · tap another option to change yours' : ''}</small>`;
  }
  const pollHtml = (p) => `<div class="fx-poll" data-poll><p class="fx-q">${caption(p.text)}</p><div class="fx-opts">${pollBody(p.poll)}</div></div>`;
  function wire(root) {
    $$('[data-poll]', root).forEach((box) => {
      if (box.dataset.wired) return; box.dataset.wired = 1;
      const id = box.closest('[data-id]').dataset.id;
      box.addEventListener('click', guard(async (e) => {
        const b = e.target.closest('[data-vote]'); if (!b) return;
        const poll = await api(`/posts/${id}/vote`, { method: 'POST', body: { choice: Number(b.dataset.vote) } });
        $('.fx-opts', box).innerHTML = pollBody(poll);
      }));
    });
  }

  // ---- cards between posts ----
  const left = (ms) => { const m = Math.max(0, Math.round((ms - Date.now()) / 60000)); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
  const card = (cls, inner) => `<article class="ig-post fx-card ${cls}">${inner}</article>`;
  const cupCard = (t) => card('fx-cup', `<div class="fx-card-in" style="${gameColors(t.game)}">
    <span class="fx-kicker">🏆 Skill tournament · ${t.players ? 'filling up' : 'open'}</span>
    <h3>${GAME_ICONS[t.game] || '🎮'} ${esc(t.title || t.gameName)}</h3>
    <p><b>${fmt(t.prize)} ${esc(t.unit)}</b> prize pool · entry ${t.entryUsd ? '$' + t.entryUsd + ' (' + fmt(t.entry) + ' ' + esc(t.unit) + ')' : fmt(t.entry) + ' ' + esc(t.unit)}</p>
    <div class="fx-meter"><i style="width:${Math.min(100, Math.round((t.players / t.max) * 100))}%"></i></div>
    <div class="spread"><small>${fmt(t.players)}/${fmt(t.max)} players${t.endsAt ? ` · ends in ${left(t.endsAt)}` : ''}</small><a class="btn small primary" href="#/tournaments">Join →</a></div></div>`);
  const resultCard = (t) => card('fx-result', `<div class="fx-card-in fx-dark">
    <span class="fx-kicker">🏁 Results · ${esc(t.title || t.gameName)}</span>
    <div class="fx-podium">${t.top.map((p) => `<a href="#/u/${p.userId}"><span class="fx-medal">${['', '🥇', '🥈', '🥉'][p.rank]}</span><span class="fx-pod-av">${esc(p.avatar || '🙂')}</span><b>${esc(p.username)}</b>${p.prize ? `<small>+${fmt(p.prize)} ${esc(t.unit)}</small>` : ''}</a>`).join('')}</div>
    <div class="spread"><small>${fmt(t.players)} players</small><a class="btn small" href="#/tournaments">Play the next one →</a></div></div>`);
  const roomCard = (r) => card('fx-room', `<div class="fx-card-in fx-live">
    <span class="fx-kicker"><i class="fx-dot"></i> Live video room</span>
    <h3>${esc(r.friend.avatar || '🙂')} ${esc(r.friend.username)} is ${r.playing ? `playing ${esc(r.playing)}` : 'hanging out'}</h3>
    <div class="spread"><small>${r.people} in the room · ${r.spots} ${r.spots === 1 ? 'spot' : 'spots'} left</small><button class="btn small primary" data-join-room="${esc(r.code)}">📹 Join</button></div></div>`);
  const reelsRow = (list) => card('fx-reels', `<div class="spread fx-row-head"><b>Suggested reels</b><a href="#/reels">See all</a></div>
    <div class="fx-reel-row">${list.map((p) => `<a class="fx-reel" href="#/reels/${p.id}"><video src="${esc(p.video)}#t=0.5" muted playsinline preload="metadata"></video><span>▶ ${esc(p.user.username)}</span></a>`).join('')}</div>`);

  // Fetch the extra cards and slot them in between the first posts.
  async function extras(list) {
    let x; try { x = await api('/feed/extras'); } catch { return; }
    if (!list.isConnected) return;
    const posts = () => $$(':scope > .post', list);
    const after = (n, html) => { const p = posts(); const at = p[Math.min(n, p.length) - 1]; if (at) at.insertAdjacentHTML('afterend', html); else list.insertAdjacentHTML('afterbegin', html); };
    if (x.results[0]) after(6, resultCard(x.results[0]));
    if (x.reels.length >= 2) after(4, reelsRow(x.reels));
    if (x.cups[0]) after(2, cupCard(x.cups[0]));
    x.rooms.forEach((r) => after(1, roomCard(r)));
    $$('[data-join-room]', list).forEach((b) => b.onclick = () => joinCall(b.dataset.joinRoom));
  }

  // ---- pages ----
  async function tagPage(tag) {
    if (!App.me) { view.innerHTML = needLogin(); return; }
    tag = String(tag || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
    view.innerHTML = `<div class="ig-feed"><div class="fx-tag-head"><a class="icon-btn" href="#/explore" aria-label="Back">←</a><div><h1>#${esc(tag)}</h1><small class="muted" id="tag-n"></small></div></div>
      <div id="posts" class="ig-posts"></div><div style="text-align:center;margin:16px"><button class="btn hidden" id="more">Load more</button></div></div>`;
    let last = null, shown = 0;
    const load = async () => {
      const posts = await api(`/feed?tag=${encodeURIComponent(tag)}${last ? '&before=' + last : ''}`);
      shown += posts.length;
      $('#posts').insertAdjacentHTML('beforeend', posts.map(postHtml).join('') || (last ? '' : '<p class="muted" style="text-align:center;padding:30px 0">No posts with this tag yet. Add it to your next post!</p>'));
      wirePosts($('#posts'));
      if (posts.length) last = posts[posts.length - 1].id;
      $('#tag-n').textContent = `${shown} ${shown === 1 ? 'post' : 'posts'}${posts.length === 20 ? '+' : ''}`;
      $('#more').classList.toggle('hidden', posts.length < 20);
    };
    $('#more').onclick = guard(load);
    await load();
  }
  async function explore() {
    if (!App.me) { view.innerHTML = needLogin(); return; }
    const x = await api('/explore');
    view.innerHTML = `<div class="ig-feed fx-explore"><div class="fx-tag-head"><a class="icon-btn" href="#/feed" aria-label="Back">←</a><h1>Explore</h1></div>
      ${x.tags.length ? `<div class="fx-tags">${x.tags.map((t) => `<a class="chip" href="#/tag/${esc(t.tag)}">#${esc(t.tag)} <small>${t.posts}</small></a>`).join('')}</div>` : ''}
      ${x.posts.length ? `<div class="pf-grid">${x.posts.map(pgTile).join('')}</div>` : '<p class="muted" style="text-align:center;padding:30px 0">Nothing trending yet. Be the first to post!</p>'}</div>`;
    $$('[data-open-post]').forEach((b) => b.onclick = () => openPost(x.posts.find((p) => p.id === Number(b.dataset.openPost))));
  }

  // ---- new poll (from the ＋ menu) ----
  function newPoll() {
    modal(`<div class="new-post"><div class="spread"><h2 style="margin:0">New poll</h2><button class="icon-btn" data-x>✕</button></div>
      <input id="pl-q" maxlength="200" placeholder="Ask something… (Spades or Craps tonight?)">
      <div class="stack" id="pl-opts">${[1, 2].map((i) => `<input class="pl-opt" maxlength="60" placeholder="Option ${i}">`).join('')}</div>
      <button class="btn small" id="pl-add">＋ Add option</button>
      <button class="btn primary" style="width:100%" id="pl-go">Post poll</button></div>`, (el) => {
      $('[data-x]', el).onclick = closeModal;
      $('#pl-add', el).onclick = () => {
        const n = $$('.pl-opt', el).length;
        if (n < 4) $('#pl-opts', el).insertAdjacentHTML('beforeend', `<input class="pl-opt" maxlength="60" placeholder="Option ${n + 1}">`);
        if (n + 1 >= 4) $('#pl-add', el).classList.add('hidden');
      };
      $('#pl-go', el).onclick = guard(async () => {
        const text = $('#pl-q', el).value.trim(), poll = $$('.pl-opt', el).map((i) => i.value.trim()).filter(Boolean);
        if (!text) throw new Error('Ask a question');
        if (poll.length < 2) throw new Error('Add at least 2 options');
        $('#pl-go', el).disabled = true;
        try { await api('/posts', { method: 'POST', body: { text, poll } }); } catch (e) { $('#pl-go', el).disabled = false; throw e; }
        closeModal(); toast('Poll posted 📊', 'ok');
        if (location.hash.startsWith('#/feed')) route(); else location.hash = '#/feed';
      });
      setTimeout(() => $('#pl-q', el)?.focus(), 50);
    });
  }

  return { caption, challengeHtml, pollHtml, wire, extras, tagPage, explore, newPoll };
})();
