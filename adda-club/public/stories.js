/* Stories (photos that vanish after 24h) and 🔥 streaks with friends. */
const Streaks = {
  map: new Map(), // userId -> { count, atRisk, doneToday, youSentToday, best }
  async load() {
    if (!App.me) return;
    try { const { streaks } = await api('/streaks'); this.map = new Map(streaks.map((s) => [s.user.id, s])); } catch {}
    Chat.render();
    // Once a day: a heads-up when a streak is about to end and it's your turn.
    const risky = [...this.map.values()].filter((s) => s.atRisk && !s.youSentToday && s.user);
    const key = 'pm_streak_warn_' + new Date().toISOString().slice(0, 10);
    if (risky.length && !localStorage.getItem(key)) {
      localStorage.setItem(key, '1');
      toast(`⏳ Your 🔥${risky[0].count} streak with ${risky[0].user.username}${risky.length > 1 ? ` and ${risky.length - 1} more` : ''} ends tonight. Send a message!`, 'err');
    }
  },
  set(userId, s) { this.map.set(userId, { ...this.map.get(userId), ...s }); Chat.render(); },
  badge(userId) {
    const s = this.map.get(userId);
    if (!s || !s.count) return '';
    return ` <span class="streak ${s.atRisk ? 'risk' : ''}" title="${s.count}-day streak${s.atRisk ? `: send something in the next ${Math.ceil(s.hoursLeft)}h or it ends!` : ''}">🔥${s.count}${s.atRisk ? '⏳' : ''}</span>`;
  },
  roomUser(room) {
    const m = /^dm:(\d+)-(\d+)$/.exec(room);
    if (!m || !App.me) return null;
    return Number(m[1]) === App.me.id ? Number(m[2]) : Number(m[1]);
  },
};

const face = (u) => (u.photo ? `<img class="face img" src="${esc(u.photo)}" alt="">` : `<span class="face">${esc(u.avatar)}</span>`);
const STORY_BG = [['#ff3d8b', '#ff8a3d'], ['#7b5cff', '#00d4ff'], ['#12c2a0', '#0b6cff'], ['#1c1440', '#5b2bd6'], ['#ffb800', '#ff3d6e']];
const Stories = {
  people: [],
  async bar(el) {
    if (!el || !App.me) return;
    try { this.people = (await api('/stories')).people; } catch { return; }
    const mine = this.people.find((p) => p.me);
    const others = this.people.filter((p) => !p.me);
    el.innerHTML = `<div class="stories-bar">
      <div class="story-bubble me"><button class="ring ${mine ? (mine.unseen ? 'unseen' : 'seen') : 'none'}" data-story-me>${face(App.me)}</button>
        <button class="plus" data-story-add title="Add to your story">+</button><small>Your story</small></div>
      ${others.map((p, i) => `<button class="story-bubble" data-story-open="${i}"><span class="ring ${p.unseen ? 'unseen' : 'seen'}">${face(p.user)}</span><small>${esc(p.user.username)}</small></button>`).join('')}
      ${others.length ? '' : '<div class="stories-empty muted">Share a moment: stories disappear after 24 hours ✨</div>'}
    </div>`;
    $('[data-story-add]', el).onclick = () => this.pick();
    $('[data-story-me]', el).onclick = () => (mine ? this.view([mine, ...others], 0, () => this.bar(el)) : this.pick());
    $$('[data-story-open]', el).forEach((b) => b.onclick = () => this.view(others, Number(b.dataset.storyOpen), () => this.bar(el)));
    this.refreshBar = () => document.body.contains(el) && this.bar(el);
  },

  // ＋ Story: a photo from your gallery, or a text story on a colour background.
  pick() {
    if (typeof menuSheet === 'function') return menuSheet([['📷', 'Photo story', () => this.photo()], ['Aa', 'Text story', () => this.text()]]);
    this.photo();
  },
  photo() {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = async () => {
      const f = input.files[0]; if (!f) return;
      try { this.compose(await shrinkImage(f, 1440)); } catch (e) { toast(e.message, 'err'); }
    };
    input.click();
  },

  // Text story: type, pick a colour, and it's drawn as an image (so it works everywhere stories do).
  text() {
    let bg = 0;
    const o = document.createElement('div');
    o.className = 'story-viewer';
    o.innerHTML = `<div class="sv-frame text-story" style="--a:${STORY_BG[0][0]};--b:${STORY_BG[0][1]}">
      <div class="sv-head"><span class="sv-who"><b>Text story</b></span><button class="sv-x" data-x>✕</button></div>
      <textarea class="ts-input" maxlength="160" placeholder="Type something…"></textarea>
      <div class="sv-compose"><div class="row ts-colors">${STORY_BG.map((c, i) => `<button class="ts-dot ${i ? '' : 'on'}" data-bg="${i}" style="background:linear-gradient(135deg,${c[0]},${c[1]})" aria-label="Colour ${i + 1}"></button>`).join('')}</div>
        <button class="btn primary" data-next>Next →</button></div></div>`;
    document.body.appendChild(o);
    const frame = $('.sv-frame', o), ta = $('textarea', o);
    $('[data-x]', o).onclick = () => o.remove();
    $$('[data-bg]', o).forEach((b) => b.onclick = () => { bg = Number(b.dataset.bg); frame.style.setProperty('--a', STORY_BG[bg][0]); frame.style.setProperty('--b', STORY_BG[bg][1]); $$('[data-bg]', o).forEach((x) => x.classList.toggle('on', x === b)); });
    $('[data-next]', o).onclick = () => {
      const text = ta.value.trim();
      if (!text) return toast('Write something first', 'err');
      const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
      const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 1080, 1920);
      grad.addColorStop(0, STORY_BG[bg][0]); grad.addColorStop(1, STORY_BG[bg][1]);
      g.fillStyle = grad; g.fillRect(0, 0, 1080, 1920);
      const size = text.length > 90 ? 64 : text.length > 40 ? 84 : 110;
      g.font = `800 ${size}px Inter, system-ui, sans-serif`; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 18;
      const lines = [];
      for (const para of text.split('\n')) {
        let line = '';
        for (const w of para.split(' ')) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > 900 && line) { lines.push(line); line = w; } else line = t; }
        lines.push(line);
      }
      const lh = size * 1.25, top = 960 - ((lines.length - 1) * lh) / 2;
      lines.forEach((l, i) => g.fillText(l, 540, top + i * lh));
      o.remove();
      this.compose(c.toDataURL('image/jpeg', 0.9));
    };
    setTimeout(() => ta.focus(), 50);
  },

  compose(image) {
    let audience = 'everyone';
    const o = document.createElement('div');
    o.className = 'story-viewer';
    o.innerHTML = `<div class="sv-frame"><div class="sv-bg" style="background-image:url('${image}')"></div><img class="sv-img" src="${image}" alt="">
      <div class="sv-head"><span class="sv-who"><b>New story</b></span><button class="sv-x" data-x>✕</button></div>
      <div class="sv-compose"><input id="sv-cap" maxlength="200" placeholder="Add a caption…">
        <div class="row" style="justify-content:space-between"><div class="seg small"><button class="on" data-aud="everyone">🌍 Everyone</button><button data-aud="friends">💛 Friends</button></div>
        <button class="btn primary" data-post>Share story</button></div></div></div>`;
    document.body.appendChild(o);
    const close = () => o.remove();
    $('[data-x]', o).onclick = close;
    $$('[data-aud]', o).forEach((b) => b.onclick = () => { audience = b.dataset.aud; $$('[data-aud]', o).forEach((x) => x.classList.toggle('on', x === b)); });
    $('[data-post]', o).onclick = guard(async () => {
      $('[data-post]', o).disabled = true;
      try { await api('/stories', { method: 'POST', body: { image, caption: $('#sv-cap', o).value, audience } }); }
      catch (e) { $('[data-post]', o).disabled = false; throw e; }
      close(); toast('Added to your story ✨', 'ok'); this.refreshBar && this.refreshBar();
    });
    setTimeout(() => $('#sv-cap', o)?.focus(), 50);
  },

  // Full-screen viewer: tap right/left to move, hold to pause, swipe down or ✕ to close.
  view(people, pi, onClose) {
    let si = Math.max(0, people[pi].stories.findIndex((s) => !s.seen)), timer = null, started = 0, elapsed = 0, paused = false;
    const DUR = 5500;
    const o = document.createElement('div');
    o.className = 'story-viewer';
    document.body.appendChild(o);
    const close = () => { clearInterval(timer); o.remove(); document.removeEventListener('keydown', onKey); onClose && onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') prev(); };
    document.addEventListener('keydown', onKey);
    const next = () => { const p = people[pi]; if (si < p.stories.length - 1) si++; else if (pi < people.length - 1) { pi++; si = 0; } else return close(); show(); };
    const prev = () => { if (si > 0) si--; else if (pi > 0) { pi--; si = people[pi].stories.length - 1; } else elapsed = 0; show(); };
    const tick = () => {
      if (paused) return;
      const t = elapsed + (Date.now() - started);
      const bar = $('.sv-bars i.now b', o); if (bar) bar.style.width = Math.min(100, (t / DUR) * 100) + '%';
      if (t >= DUR) next();
    };
    function show() {
      clearInterval(timer); elapsed = 0; started = Date.now(); paused = false;
      const p = people[pi], s = p.stories[si];
      const own = p.me;
      o.innerHTML = `<div class="sv-frame"><div class="sv-bg" style="background-image:url('${esc(s.url)}')"></div><img class="sv-img" src="${esc(s.url)}" alt="">
        <div class="sv-bars">${p.stories.map((_, i) => `<i class="${i < si ? 'done' : i === si ? 'now' : ''}"><b></b></i>`).join('')}</div>
        <div class="sv-head"><a class="sv-who" href="#/u/${p.user.id}"><span class="sv-av">${p.user.photo ? `<img src="${esc(p.user.photo)}" alt="">` : esc(p.user.avatar)}</span><b>${esc(p.user.username)}</b>${Streaks.badge(p.user.id)}<span class="muted">${ago(s.createdAt)}</span></a>
          <span class="row" style="gap:6px">${own ? '<button class="sv-x" data-add title="Add another">＋</button><button class="sv-x" data-del title="Delete">🗑</button>' : ''}<button class="sv-x" data-x>✕</button></span></div>
        <button class="sv-tap left" data-prev aria-label="Previous"></button><button class="sv-tap right" data-next aria-label="Next"></button>
        ${s.caption ? `<div class="sv-cap">${esc(s.caption)}</div>` : ''}
        <div class="sv-foot">${own ? `<button class="btn small" data-viewers>👁 ${s.views} ${s.views === 1 ? 'view' : 'views'}</button><span class="muted">${s.audience === 'friends' ? '💛 Friends only' : '🌍 Everyone'} · ${Math.max(1, Math.round((s.expiresAt - Date.now()) / 3600e3))}h left</span>`
          : `<form class="sv-reply" data-reply><input maxlength="300" placeholder="Reply to ${esc(p.user.username)}…"><button class="sv-heart" type="button" data-heart title="Send a heart">😘</button><button class="btn primary small">Send</button></form>`}</div></div>`;
      if (!s.seen && !own) { s.seen = true; api(`/stories/${s.id}/view`, { method: 'POST' }).catch(() => {}); }
      p.unseen = p.stories.some((x) => !x.seen);
      $('[data-x]', o).onclick = close;
      $('[data-next]', o).onclick = next; $('[data-prev]', o).onclick = prev;
      const frame = $('.sv-frame', o);
      // hold to pause
      frame.onpointerdown = (e) => { if (e.target.closest('form,button:not(.sv-tap),a')) return; paused = true; elapsed += Date.now() - started; };
      frame.onpointerup = frame.onpointercancel = () => { if (paused) { paused = false; started = Date.now(); } };
      const pauseWhileTyping = (input) => { input.onfocus = () => { paused = true; elapsed += Date.now() - started; }; input.onblur = () => { paused = false; started = Date.now(); }; };
      if (own) {
        $('[data-del]', o).onclick = guard(async () => { if (!confirm('Delete this story?')) return; await api('/stories/' + s.id, { method: 'DELETE' }); p.stories.splice(si, 1); if (!p.stories.length) return close(); si = Math.min(si, p.stories.length - 1); show(); });
        $('[data-add]', o).onclick = () => { close(); Stories.pick(); };
        $('[data-viewers]', o).onclick = guard(async () => {
          paused = true; elapsed += Date.now() - started;
          const { viewers } = await api(`/stories/${s.id}/viewers`);
          modal(`<h2>👁 Seen by ${viewers.length}</h2><div class="stack">${viewers.map((v) => `<div class="row"><span style="font-size:22px">${esc(v.avatar)}</span><b>${esc(v.username)}</b><span class="muted">${ago(v.viewedAt)}</span></div>`).join('') || '<p class="muted">Nobody yet.</p>'}</div>
            <div class="row" style="margin-top:12px"><button class="btn" data-action="close-modal">Close</button></div>`);
        });
      } else {
        const form = $('[data-reply]', o), input = $('input', form);
        pauseWhileTyping(input);
        const send = guard(async (text) => {
          await api(`/stories/${s.id}/reply`, { method: 'POST', body: { text } });
          toast(`Sent to ${p.user.username} 💬`, 'ok'); input.value = ''; input.blur();
        });
        form.onsubmit = (e) => { e.preventDefault(); if (input.value.trim()) send(input.value.trim()); };
        $('[data-heart]', o).onclick = () => send('😘');
      }
      timer = setInterval(tick, 50);
    }
    // swipe down to close on phones
    let y0 = null;
    o.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
    o.addEventListener('touchend', (e) => { if (y0 != null && e.changedTouches[0].clientY - y0 > 110) close(); y0 = null; });
    show();
  },
};
window.Stories = Stories;
window.Streaks = Streaks;
