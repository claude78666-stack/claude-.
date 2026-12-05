/* The ＋ button: post, story, reel, tournament, group video call, or add people. */
const Create = {
  open() {
    if (!App.me) { toast('Connect your wallet first', 'err'); return; }
    closeSheet();
    const s = document.createElement('div');
    s.className = 'sheet-wrap';
    const item = (c, ic, title, sub, cls = '') => `<button class="sheet-item" data-c="${c}"><span class="si-ic ${cls}">${ic}</span><span><b>${title}</b><small>${sub}</small></span></button>`;
    s.innerHTML = `<div class="sheet" role="dialog" aria-label="Create">
      <div class="sheet-grab"></div><h3>Create</h3>
      <div class="create-grid">
        ${item('post', '📷', 'Post', 'Photo or a thought')}
        ${item('story', '✨', 'Story', 'Gone in 24 hours', 'grad')}
        ${item('reel', '🎬', 'Reel', 'Short video')}
        ${item('poll', '📊', 'Poll', 'Ask your friends')}
        ${item('tournament', '🏆', 'Tournament', 'Name it, same entry for all')}
        ${item('call', '📹', 'Video call', 'Group call, up to 6')}
        ${item('people', '👋', 'Add people', 'Find and follow friends')}
      </div>
    </div>`;
    document.body.appendChild(s);
    requestAnimationFrame(() => s.classList.add('in'));
    s.onclick = (e) => { if (e.target === s) closeSheet(); };
    const on = (c, fn) => { $(`[data-c="${c}"]`, s).onclick = () => { closeSheet(); fn(); }; };
    on('post', () => Create.post());
    on('story', () => Stories.pick());
    on('reel', () => Create.reel());
    on('poll', () => FeedX.newPoll());
    on('tournament', guard(() => Cups.create()));
    on('call', guard(() => Create.call()));
    on('people', guard(() => Create.people()));
  },

  // New post: photo first (like Instagram), then a caption. Text-only posts work too.
  post(image = null) {
    modal(`<div class="new-post"><div class="spread"><h2 style="margin:0">New post</h2><button class="icon-btn" data-x>✕</button></div>
      <label class="np-photo ${image ? 'has' : ''}" id="np-photo">${image ? `<img src="${image}" alt="">` : '<span>📷</span><b>Add a photo</b><small>or just write something below</small>'}<input type="file" accept="image/*" hidden id="np-file"></label>
      <div class="row np-me">${avHtml(App.me, 'sm')}<textarea id="np-text" maxlength="1000" placeholder="Write a caption…"></textarea></div>
      <button class="btn primary" style="width:100%" id="np-go">Share</button></div>`, (el) => {
      $('[data-x]', el).onclick = closeModal;
      const onFile = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { image = await shrinkImage(f); } catch (err) { toast(err.message, 'err'); return; }
        $('#np-photo', el).classList.add('has');
        $('#np-photo', el).innerHTML = `<img src="${image}" alt=""><input type="file" accept="image/*" hidden id="np-file">`;
        $('#np-file', el).onchange = onFile;
      };
      $('#np-file', el).onchange = onFile;
      $('#np-go', el).onclick = guard(async () => {
        const text = $('#np-text', el).value;
        if (!image && !text.trim()) throw new Error('Add a photo or write something');
        $('#np-go', el).disabled = true;
        try { await api('/posts', { method: 'POST', body: { text, image } }); } catch (e) { $('#np-go', el).disabled = false; throw e; }
        closeModal(); toast('Shared ✨', 'ok');
        if (location.hash.startsWith('#/feed')) route(); else location.hash = '#/feed';
      });
      setTimeout(() => $('#np-text', el)?.focus(), 50);
    });
  },

  // Group video call: start (or keep) a call, then ring friends: each gets a "Join video call" button in your DM.
  async call() {
    if (!Party.code) await new Promise((ok) => { Party.create(ok); setTimeout(ok, 8000); });
    if (!Party.code) return;
    const { people } = await api('/people');
    const rung = new Set();
    modal(`<div class="spread"><h2 style="margin:0">📹 Video call</h2><button class="icon-btn" data-x>✕</button></div>
      <p class="muted">You're live in room <b>${esc(Party.code)}</b>. Up to 6 people. The call stays open while you play any game.</p>
      <input id="cl-q" placeholder="Search friends…" style="width:100%;margin-bottom:8px">
      <div class="people-list" id="cl-list"></div>
      <div class="row" style="margin-top:12px"><button class="btn" id="cl-copy">🔗 Copy invite link</button><a class="btn primary" href="#/games" data-action="close-modal">🎮 Pick a game</a></div>`, (el) => {
      $('[data-x]', el).onclick = closeModal;
      const draw = () => {
        const q = $('#cl-q', el).value.trim().toLowerCase();
        const list = people.filter((p) => !q || p.username.toLowerCase().includes(q));
        $('#cl-list', el).innerHTML = list.map((p) => `<div class="person">${avHtml(p, 'sm')}<b>${esc(p.username)}</b>
          <button class="btn small ${rung.has(p.id) ? '' : 'primary'}" data-ring="${p.id}" ${rung.has(p.id) ? 'disabled' : ''}>${rung.has(p.id) ? 'Invited ✓' : 'Invite'}</button></div>`).join('')
          || `<p class="muted">${people.length ? 'Nobody by that name.' : 'Follow people or match in Discover, and they show up here. You can also copy the link.'}</p>`;
        $$('[data-ring]', el).forEach((b) => b.onclick = () => {
          const p = people.find((x) => x.id === Number(b.dataset.ring));
          const [a, c] = [App.me.id, p.id].sort((x, y) => x - y);
          Chat.open(`dm:${a}-${c}`, '💬 ' + p.username, false);
          App.socket.emit('chat:send', { room: `dm:${a}-${c}`, text: `📹 Video call: join me ${location.origin}/#/rooms/${Party.code}` }, (r) => { if (r?.error) toast(r.error, 'err'); });
          rung.add(p.id); draw();
        });
      };
      $('#cl-q', el).oninput = draw; draw();
      $('#cl-copy', el).onclick = () => { navigator.clipboard?.writeText(`${location.origin}/#/rooms/${Party.code}`); toast('Invite link copied', 'ok'); };
    });
  },

  // Add people: search by name, follow suggestions, or swipe in Discover.
  async people() {
    const { suggested } = await api('/people');
    modal(`<div class="spread"><h2 style="margin:0">👋 Add people</h2><button class="icon-btn" data-x>✕</button></div>
      <input id="ap-q" placeholder="Search by username…" style="width:100%;margin:10px 0">
      <div class="people-list" id="ap-list"></div>
      <a class="btn primary" style="width:100%;margin-top:12px" href="#/discover" data-action="close-modal">💘 Swipe to meet new people</a>`, (el) => {
      $('[data-x]', el).onclick = closeModal;
      const draw = (list, title) => {
        $('#ap-list', el).innerHTML = `<small class="muted">${title}</small>` + (list.map((p) => `<div class="person"><a href="#/u/${p.id}" data-action="close-modal" class="row" style="gap:10px;flex:1">${avHtml(p, 'sm')}<b>${esc(p.username)}</b></a>
          <button class="btn small ${p.following ? '' : 'primary'}" data-f="${p.id}">${p.following ? 'Following' : 'Follow'}</button></div>`).join('') || '<p class="muted">Nobody found.</p>');
        $$('[data-f]', el).forEach((b) => b.onclick = guard(async () => {
          await api(`/users/${b.dataset.f}/follow`, { method: 'POST' });
          const p = list.find((x) => x.id === Number(b.dataset.f)); p.following = !p.following; draw(list, title);
        }));
      };
      draw(suggested, 'Suggested for you');
      let t = null;
      $('#ap-q', el).oninput = (e) => {
        clearTimeout(t); const q = e.target.value.trim();
        if (!q) return draw(suggested, 'Suggested for you');
        t = setTimeout(guard(async () => draw((await api('/search?q=' + encodeURIComponent(q))).filter((p) => p.id !== App.me.id), 'Results')), 250);
      };
    });
  },
};
function closeSheet() { document.querySelectorAll('.sheet-wrap').forEach((s) => s.remove()); }
window.Create = Create;
document.addEventListener('click', (e) => { if (e.target.closest('[data-create]')) { e.preventDefault(); Create.open(); } });
