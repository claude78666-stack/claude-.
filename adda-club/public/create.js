/* The ＋ button: one place to add a post, a story, a player cup or a video room. */
const Create = {
  open() {
    if (!App.me) { toast('Connect your wallet first', 'err'); return; }
    closeSheet();
    const s = document.createElement('div');
    s.className = 'sheet-wrap';
    s.innerHTML = `<div class="sheet" role="dialog" aria-label="Create">
      <div class="sheet-grab"></div><h3>Create</h3>
      <button class="sheet-item" data-c="post"><span class="si-ic">📷</span><span><b>Post</b><small>A photo or a thought for your feed</small></span></button>
      <button class="sheet-item" data-c="story"><span class="si-ic grad">✨</span><span><b>Story</b><small>A photo that disappears after 24 hours</small></span></button>
      <button class="sheet-item" data-c="cup"><span class="si-ic">🎉</span><span><b>Host a cup</b><small>A tournament with a $${esc(App.cfg.tokenSymbol)} prize, free for players</small></span></button>
      <button class="sheet-item" data-c="room"><span class="si-ic">📹</span><span><b>Video room</b><small>Hang out and play with friends</small></span></button>
    </div>`;
    document.body.appendChild(s);
    requestAnimationFrame(() => s.classList.add('in'));
    s.onclick = (e) => { if (e.target === s) closeSheet(); };
    $('[data-c="post"]', s).onclick = () => { closeSheet(); Create.post(); };
    $('[data-c="story"]', s).onclick = () => { closeSheet(); Stories.pick(); };
    $('[data-c="cup"]', s).onclick = () => { closeSheet(); sessionStorage.setItem('t_tab', 'hosted'); location.hash = '#/tournaments'; setTimeout(() => guard(() => Cups.host())(), 400); };
    $('[data-c="room"]', s).onclick = () => { closeSheet(); location.hash = '#/rooms'; };
  },

  // New post: photo first (like Instagram), then a caption. Text-only posts work too.
  post(image = null) {
    modal(`<div class="new-post"><div class="spread"><h2 style="margin:0">New post</h2><button class="icon-btn" data-x>✕</button></div>
      <label class="np-photo ${image ? 'has' : ''}" id="np-photo">${image ? `<img src="${image}" alt="">` : '<span>📷</span><b>Add a photo</b><small>or just write something below</small>'}<input type="file" accept="image/*" hidden id="np-file"></label>
      <div class="row np-me"><span class="np-av">${esc(App.me.avatar)}</span><textarea id="np-text" maxlength="1000" placeholder="Write a caption…"></textarea></div>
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
};
function closeSheet() { document.querySelectorAll('.sheet-wrap').forEach((s) => s.remove()); }
window.Create = Create;
document.addEventListener('click', (e) => { if (e.target.closest('[data-create]')) { e.preventDefault(); Create.open(); } });
