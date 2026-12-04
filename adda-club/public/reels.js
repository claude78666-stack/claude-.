/* Reels: short vertical videos. Swipe up for the next one, double-tap to like, tap to mute/unmute. */
const REEL_LIMITS = { maxBytes: 20 * 1024 * 1024, maxSeconds: 60 };

// A round profile picture: the user's photo if they have one, otherwise their emoji.
function avHtml(u, cls = '') {
  return u.photo ? `<span class="pf-av ${cls}"><img src="${esc(u.photo)}" alt=""></span>` : `<span class="pf-av ${cls}"><span>${esc(u.avatar || '🙂')}</span></span>`;
}

const REEL_ICON = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5v15M4.5 12h15"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
};

// Reels like Instagram: ＋ · Reels / Friends on top, actions down the right, who + caption bottom-left.
// #/reels/123 opens at reel 123 (that's what shared links point to).
async function reelsPage(startId) {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  document.body.classList.add('reels-mode');
  let scope = sessionStorage.getItem('reels_scope') === 'friends' && !startId ? 'friends' : 'all';
  view.innerHTML = `<div class="reels" id="reels"><div class="reels-top">
      <button class="rt-btn" data-new-reel aria-label="New reel">${REEL_ICON.plus}</button>
      <div class="rt-tabs" role="tablist"><button data-scope="all" role="tab">Reels</button><button data-scope="friends" role="tab">Friends <span class="rt-faces" id="rt-faces"></span></button></div>
      <span class="rt-btn ghost"></span></div><div id="rl-list"></div></div>`;
  $('[data-new-reel]').onclick = () => Create.reel();
  const box = $('#reels'), list = $('#rl-list');
  const hidden = new Set(JSON.parse(localStorage.getItem('reels_hidden') || '[]'));
  let last = startId ? Number(startId) + 1 : null, loading = false, done = false, muted = true, gen = 0;
  const io = new IntersectionObserver((items) => items.forEach((it) => {
    const v = $('video', it.target); if (!v) return;
    if (it.isIntersecting && it.intersectionRatio > 0.6) { v.muted = muted; v.play().catch(() => {}); } else { v.pause(); }
  }), { threshold: [0, 0.6, 1] });

  api('/reels/friends').then((faces) => { const f = $('#rt-faces'); if (f) f.innerHTML = faces.map((u) => avHtml(u, 'xs')).join(''); }).catch(() => {});

  function setScope(s) {
    scope = s; sessionStorage.setItem('reels_scope', s);
    $$('[data-scope]').forEach((b) => { b.classList.toggle('sel', b.dataset.scope === s); b.setAttribute('aria-selected', b.dataset.scope === s); });
    $$('video', list).forEach((v) => v.pause()); list.innerHTML = '';
    last = null; done = false; loading = false; gen++; box.scrollTop = 0; more();
  }
  $$('[data-scope]').forEach((b) => { b.classList.toggle('sel', b.dataset.scope === scope); b.onclick = () => { if (b.dataset.scope !== scope) setScope(b.dataset.scope); }; });

  async function more() {
    if (loading || done) return; loading = true; const g = gen;
    try {
      const q = [scope === 'friends' ? 'scope=friends' : '', last ? 'before=' + last : ''].filter(Boolean).join('&');
      const page = await api('/reels' + (q ? '?' + q : ''));
      if (g !== gen) return;
      if (!page.length) {
        done = true;
        if (!$('.rl-item', list)) list.innerHTML = scope === 'friends'
          ? `<div class="rl-item empty"><div><div style="font-size:54px">👥</div><h2>No reels from friends yet</h2><p class="muted">Follow people and their reels show up here.</p><button class="btn primary" data-find>Find people</button></div></div>`
          : `<div class="rl-item empty"><div><div style="font-size:54px">🎬</div><h2>No reels yet</h2><p class="muted">Be the first: share a short video.</p><button class="btn primary" data-first>＋ New reel</button></div></div>`;
        $('[data-first]', list) && ($('[data-first]', list).onclick = () => Create.reel());
        $('[data-find]', list) && ($('[data-find]', list).onclick = () => Create.people());
        return;
      }
      last = page[page.length - 1].id;
      list.insertAdjacentHTML('beforeend', page.filter((p) => !hidden.has(p.id)).map(reelHtml).join(''));
      $$('.rl-item:not([data-wired]):not(.empty)', list).forEach((el) => { wireReel(el, page.find((p) => p.id === Number(el.dataset.id))); io.observe(el); });
      if (box.scrollHeight <= box.clientHeight * 1.5) { loading = false; more(); }
    } finally { if (g === gen) loading = false; }
  }

  function wireReel(el, p) {
    el.dataset.wired = 1;
    const v = $('video', el), id = el.dataset.id, likeBtn = $('[data-like]', el), saveBtn = $('[data-save]', el);
    const setLike = (r) => { likeBtn.classList.toggle('liked', r.liked); $('[data-n]', el).textContent = fmt(r.likes); };
    const like = guard(async () => setLike(await api(`/posts/${id}/like`, { method: 'POST' })));
    likeBtn.onclick = () => { likeBtn.classList.add('bump'); setTimeout(() => likeBtn.classList.remove('bump'), 300); like(); };
    let lastTap = 0, tapTimer = null;
    $('.reel-tap', el).onclick = () => {
      const now = Date.now();
      if (now - lastTap < 300) { // double tap: like
        clearTimeout(tapTimer); lastTap = 0;
        el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
        if (!likeBtn.classList.contains('liked')) like();
        return;
      }
      lastTap = now;
      tapTimer = setTimeout(() => { // single tap: sound on / off
        muted = !muted; $$('#reels video').forEach((x) => { x.muted = muted; });
        const m = $('.reel-mute', el); m.textContent = muted ? '🔇' : '🔊'; m.classList.remove('show'); void m.offsetWidth; m.classList.add('show');
      }, 280);
    };
    v.ontimeupdate = () => { const b = $('.reel-progress b', el); if (b && v.duration) b.style.width = (v.currentTime / v.duration) * 100 + '%'; };
    $('[data-comments]', el).onclick = () => commentsSheet(id, (n) => { $('[data-c]', el).textContent = n ? fmt(n) : ''; });
    const link = `${location.origin}/#/reels/${id}`;
    $('[data-share]', el).onclick = async () => {
      try { if (navigator.share) await navigator.share({ title: 'Playmate reel', url: link }); else { await navigator.clipboard.writeText(link); toast('Link copied', 'ok'); } } catch {}
    };
    saveBtn.onclick = guard(() => toggleSave(id, saveBtn));
    const cap = $('.reel-cap', el);
    if (cap) cap.onclick = (e) => { e.stopPropagation(); el.classList.toggle('open'); };
    const f = $('[data-follow]', el);
    if (f) f.onclick = guard(async () => {
      const r = await api(`/users/${el.dataset.user}/follow`, { method: 'POST' });
      // Every reel by this person updates together.
      $$(`.rl-item[data-user="${el.dataset.user}"] [data-follow]`, list).forEach((b) => { b.textContent = r.following ? 'Following' : 'Follow'; b.classList.toggle('on', r.following); });
    });
    $('[data-menu]', el).onclick = () => {
      const mine = p.user.id === App.me.id;
      menuSheet([
        ['🔖', saveBtn.classList.contains('saved') ? 'Remove from saved' : 'Save', guard(() => toggleSave(id, saveBtn))],
        ['🔗', 'Copy link', () => { navigator.clipboard?.writeText(link); toast('Link copied', 'ok'); }],
        ['👤', `Go to ${p.user.username}`, () => { location.hash = '#/u/' + p.user.id; }],
        ...(mine ? [['🗑️', 'Delete reel', guard(async () => { if (!confirm('Delete this reel?')) return; await api('/posts/' + id, { method: 'DELETE' }); drop(); toast('Reel deleted', 'ok'); }), 'danger']]
          : [['🙈', 'Not interested', () => { hidden.add(Number(id)); localStorage.setItem('reels_hidden', JSON.stringify([...hidden].slice(-300))); drop(); toast("You'll see fewer reels like this", 'ok'); }],
            ['⚑', 'Report', () => reportModal('post', id), 'danger']]),
      ]);
    };
    function drop() { io.unobserve(el); v.pause(); el.remove(); more(); }
  }
  box.addEventListener('scroll', () => { if (box.scrollTop + box.clientHeight * 2.5 > box.scrollHeight) more(); }, { passive: true });
  App.cleanup = () => { io.disconnect(); $$('#reels video').forEach((v) => v.pause()); document.body.classList.remove('reels-mode'); };
  await more();
}

function reelHtml(p) {
  const mine = p.user.id === App.me.id;
  const text = p.text || '';
  return `<section class="rl-item" data-id="${p.id}" data-user="${p.user.id}">
    <video src="${esc(p.video)}" loop playsinline muted preload="metadata"></video>
    <div class="reel-tap"></div><span class="reel-mute">🔇</span><span class="ig-pop">${ICON.heart}</span>
    <div class="reel-side">
      <button data-like class="${p.liked ? 'liked' : ''}" aria-label="Like">${ICON.heart}<small data-n>${p.likes ? fmt(p.likes) : ''}</small></button>
      <button data-comments aria-label="Comments">${ICON.comment}<small data-c>${p.comments ? fmt(p.comments) : ''}</small></button>
      <button data-share aria-label="Send">${ICON.share}</button>
      <button data-save class="${p.saved ? 'saved' : ''}" aria-label="Save">${ICON.save}</button>
      <button data-menu aria-label="More">${REEL_ICON.menu}</button>
    </div>
    <div class="reel-info">
      <div class="reel-who"><a href="#/u/${p.user.id}" class="reel-user">${avHtml(p.user, 'ring')}<b>${esc(p.user.username)}</b></a>${mine ? '' : `<button class="reel-follow ${p.following ? 'on' : ''}" data-follow>${p.following ? 'Following' : 'Follow'}</button>`}</div>
      ${text ? `<p class="reel-cap"><span>${esc(text)}</span>${text.length > 60 || text.includes('\n') ? '<b class="reel-more">See more</b>' : ''}</p>` : ''}
    </div>
    <div class="reel-progress"><b></b></div>
  </section>`;
}

// Saved posts and reels (from the profile ☰ menu). Only you can see them.
async function savedPage() {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  const list = await api('/saved');
  view.innerHTML = `<div class="saved-page"><div class="pf-bar"><button class="pf-bar-btn" id="sv-back" aria-label="Back">←</button><b class="pf-handle">Saved</b><span class="pf-bar-btn"></span></div>
    <p class="muted" style="text-align:center;margin:4px 0 12px">🔒 Only you can see what you've saved</p>
    ${list.length ? `<div class="pf-grid">${list.map(pgTile).join('')}</div>` : `<div class="pf-empty"><div class="pf-empty-ic">${ICON.save}</div><h2>Save posts and reels</h2><p>Tap the bookmark on any post or reel to keep it here.</p></div>`}</div>`;
  $('#sv-back').onclick = () => (history.length > 1 ? history.back() : (location.hash = '#/me'));
  $$('[data-open-post]').forEach((b) => b.onclick = () => openPost(list.find((p) => p.id === Number(b.dataset.openPost))));
}

// Comments in a bottom sheet (reels and the profile grid use this).
async function commentsSheet(postId, onCount) {
  closeSheet();
  const sh = document.createElement('div');
  sh.className = 'sheet-wrap';
  sh.innerHTML = `<div class="sheet comments-sheet"><div class="sheet-grab"></div><h3>Comments</h3><div class="cs-list"></div>
    <form class="ig-reply">${avHtml(App.me, 'sm')}<input placeholder="Add a comment…" maxlength="500"><button class="linkish">Post</button></form></div>`;
  document.body.appendChild(sh); requestAnimationFrame(() => sh.classList.add('in'));
  sh.onclick = (e) => { if (e.target === sh) closeSheet(); };
  const load = async () => {
    const list = await api(`/posts/${postId}/comments`);
    $('.cs-list', sh).innerHTML = list.map((c) => `<div class="ig-comment"><a href="#/u/${c.user.id}"><b>${esc(c.user.username)}</b></a> ${esc(c.text)} <span class="muted">${ago(c.createdAt)}</span></div>`).join('') || '<p class="muted" style="text-align:center">No comments yet. Start the conversation.</p>';
    onCount && onCount(list.length);
  };
  $('form', sh).onsubmit = guard(async (e) => {
    e.preventDefault(); const i = $('input', sh); if (!i.value.trim()) return;
    await api(`/posts/${postId}/comments`, { method: 'POST', body: { text: i.value } }); i.value = ''; await load();
  });
  await load();
}

// ＋ → Reel: pick a short video, add a caption, share. Uploads with a progress bar.
Create.reel = function reel() {
  if (!App.me) return toast('Connect your wallet first', 'err');
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'video/mp4,video/webm,video/quicktime,video/*';
  input.onchange = () => {
    const f = input.files[0]; if (!f) return;
    if (f.size > REEL_LIMITS.maxBytes) return toast('Reels must be under 20 MB', 'err');
    const url = URL.createObjectURL(f);
    modal(`<div class="new-post"><div class="spread"><h2 style="margin:0">New reel</h2><button class="icon-btn" data-x>✕</button></div>
      <video class="np-video" src="${url}" playsinline muted autoplay loop></video>
      <div class="row np-me">${avHtml(App.me, 'sm')}<textarea id="rl-text" maxlength="1000" placeholder="Write a caption…"></textarea></div>
      <div class="upload-bar hidden" id="rl-bar"><b></b></div>
      <button class="btn primary" style="width:100%" id="rl-go">Share reel</button></div>`, (el) => {
      const v = $('video', el);
      const done = () => URL.revokeObjectURL(url);
      $('[data-x]', el).onclick = () => { done(); closeModal(); };
      v.onloadedmetadata = () => { if (v.duration > REEL_LIMITS.maxSeconds + 0.5) { toast('Reels can be up to 60 seconds', 'err'); $('#rl-go', el).disabled = true; } };
      v.onerror = () => toast("This browser can't play that video. Try an MP4.", 'err');
      $('#rl-go', el).onclick = guard(async () => {
        const go = $('#rl-go', el); go.disabled = true; $('#rl-bar', el).classList.remove('hidden');
        try {
          const { key } = await uploadWithProgress('/api/reels/upload', f, (p) => { $('#rl-bar b', el).style.width = Math.round(p * 100) + '%'; });
          await api('/posts', { method: 'POST', body: { text: $('#rl-text', el).value, video: key } });
        } catch (e) { go.disabled = false; $('#rl-bar', el).classList.add('hidden'); throw e; }
        done(); closeModal(); toast('Reel shared 🎬', 'ok');
        if (location.hash.startsWith('#/reels')) route(); else location.hash = '#/reels';
      });
    });
  };
  input.click();
};

function uploadWithProgress(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', url);
    x.setRequestHeader('authorization', 'Bearer ' + App.token);
    x.setRequestHeader('content-type', file.type || 'application/octet-stream');
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch {} x.status < 300 ? resolve(d) : reject(new Error(d.error || (x.status === 413 ? 'Reels must be under 20 MB' : 'Upload failed'))); };
    x.onerror = () => reject(new Error('Upload failed: check your connection'));
    x.send(file);
  });
}

routes.reels = reelsPage;
routes.saved = savedPage;
window.avHtml = avHtml;
window.commentsSheet = commentsSheet;
