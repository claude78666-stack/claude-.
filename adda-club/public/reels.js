/* Reels: short vertical videos. Swipe up for the next one, double-tap to like, tap to mute/unmute. */
const REEL_LIMITS = { maxBytes: 20 * 1024 * 1024, maxSeconds: 60 };

// A round profile picture: the user's photo if they have one, otherwise their emoji.
function avHtml(u, cls = '') {
  return u.photo ? `<span class="pf-av ${cls}"><img src="${esc(u.photo)}" alt=""></span>` : `<span class="pf-av ${cls}"><span>${esc(u.avatar || '🙂')}</span></span>`;
}

async function reelsPage() {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  document.body.classList.add('reels-mode');
  view.innerHTML = `<div class="reels" id="reels"><div class="reels-top"><b>Reels</b><button class="icon-btn" data-new-reel aria-label="New reel">📷</button></div></div>`;
  $('[data-new-reel]').onclick = () => Create.reel();
  const box = $('#reels');
  let last = null, loading = false, done = false, muted = true;
  const io = new IntersectionObserver((items) => items.forEach((it) => {
    const v = $('video', it.target);
    if (it.isIntersecting && it.intersectionRatio > 0.6) { v.muted = muted; v.play().catch(() => {}); } else { v.pause(); }
  }), { threshold: [0, 0.6, 1] });
  async function more() {
    if (loading || done) return; loading = true;
    try {
      const list = await api('/reels' + (last ? '?before=' + last : ''));
      if (!list.length) {
        done = true;
        if (!last) box.insertAdjacentHTML('beforeend', `<div class="rl-item empty"><div><div style="font-size:54px">🎬</div><h2>No reels yet</h2><p class="muted">Be the first: share a short video.</p><button class="btn primary" data-first>＋ New reel</button></div></div>`);
        $('[data-first]', box) && ($('[data-first]', box).onclick = () => Create.reel());
        return;
      }
      last = list[list.length - 1].id;
      box.insertAdjacentHTML('beforeend', list.map(reelHtml).join(''));
      $$('.rl-item:not([data-wired])', box).forEach((el) => { wireReel(el); io.observe(el); });
    } finally { loading = false; }
  }
  function wireReel(el) {
    el.dataset.wired = 1;
    const v = $('video', el), id = el.dataset.id, likeBtn = $('[data-like]', el);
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
    $('[data-comments]', el).onclick = () => commentsSheet(id, (n) => { $('[data-c]', el).textContent = fmt(n); });
    $('[data-share]', el).onclick = async () => {
      const url = `${location.origin}/#/u/${el.dataset.user}`;
      try { if (navigator.share) await navigator.share({ title: 'Playmate reel', url }); else { await navigator.clipboard.writeText(url); toast('Link copied', 'ok'); } } catch {}
    };
    const f = $('[data-follow]', el);
    if (f) f.onclick = guard(async () => { await api(`/users/${el.dataset.user}/follow`, { method: 'POST' }); f.textContent = f.textContent === 'Follow' ? 'Following' : 'Follow'; });
  }
  box.addEventListener('scroll', () => { if (box.scrollTop + box.clientHeight * 2.5 > box.scrollHeight) more(); }, { passive: true });
  App.cleanup = () => { io.disconnect(); $$('#reels video').forEach((v) => v.pause()); document.body.classList.remove('reels-mode'); };
  await more();
}

function reelHtml(p) {
  const mine = p.user.id === App.me.id;
  return `<section class="rl-item" data-id="${p.id}" data-user="${p.user.id}">
    <video src="${esc(p.video)}" loop playsinline muted preload="metadata"></video>
    <div class="reel-tap"></div><span class="reel-mute">🔇</span><span class="ig-pop">${ICON.heart}</span>
    <div class="reel-side">
      <button data-like class="${p.liked ? 'liked' : ''}" aria-label="Like">${ICON.heart}<small data-n>${fmt(p.likes)}</small></button>
      <button data-comments aria-label="Comments">${ICON.comment}<small data-c>${fmt(p.comments)}</small></button>
      <button data-share aria-label="Share">${ICON.share}<small>Share</small></button>
    </div>
    <div class="reel-info">
      <div class="row"><a href="#/u/${p.user.id}" class="row" style="gap:8px">${avHtml(p.user, 'sm')}<b>${esc(p.user.username)}</b></a>${mine ? '' : '<button class="btn small ghost reel-follow" data-follow>Follow</button>'}</div>
      ${p.text ? `<p>${esc(p.text)}</p>` : ''}
    </div>
    <div class="reel-progress"><b></b></div>
  </section>`;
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
window.avHtml = avHtml;
window.commentsSheet = commentsSheet;
