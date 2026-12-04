/* Cups that players host: the host form, the payment screen and invite links. */
const Cups = {
  // The "Host a cup" form. Prize is in the token only; the fee is shown before the host pays.
  async host() {
    const o = await api('/cups/options');
    const sym = '$' + o.symbol;
    const seg = (name, list, label, pick) => `<div class="seg" data-seg="${name}">${list.map((v) => `<button type="button" class="btn small ${v === pick ? 'sel' : ''}" data-v="${v}">${label(v)}</button>`).join('')}</div>`;
    modal(`<h2>🎉 Host a cup</h2>
      <p class="muted" style="margin-top:0">Players join for free. You put up the prize pool in <b>${sym}</b>; winners get their share straight to their wallets when the cup ends.</p>
      <form id="cup-form" class="cup-form">
        <label>Cup name<input name="title" maxlength="40" placeholder="Friday night crash" required></label>
        <label>Game<select name="game">${o.games.map((g) => `<option value="${g.id}">${GAME_ICONS[g.id] || '🎮'} ${esc(g.name)}</option>`).join('')}</select></label>
        <label>Prize pool you pay (${sym})<input name="prize" type="number" min="${o.minPrize}" max="${o.maxPrize}" step="any" value="${Math.max(o.minPrize, 1000)}" required></label>
        <div><small class="muted">Runs for</small>${seg('duration', o.durations, (v) => v, '1h')}</div>
        <div><small class="muted">Players</small>${seg('maxPlayers', o.seats, (v) => 'up to ' + v, 50)}</div>
        <div><small class="muted">Rounds each</small>${seg('rounds', o.rounds, (v) => v, 30)}</div>
        <label class="check"><input type="checkbox" name="inviteOnly"> Invite only (only people with your link can join)</label>
        <div class="cup-quote" id="cup-quote"></div>
        <button class="btn primary" style="width:100%">Create cup and pay prize</button>
      </form>
      <p class="muted" style="font-size:12px">Only ${sym} is accepted${o.mint ? ` (mint <code>${esc(o.mint.slice(0, 4))}…${esc(o.mint.slice(-4))}</code>)` : ''}. If nobody finishes, or fewer players finish than there are prize places, the unwon part of the winners' share is sent back to you. Unpaid cups are dropped after ${o.fundMinutes} minutes.</p>`, (el) => {
      const f = $('#cup-form', el);
      const picked = {};
      $$('[data-seg]', el).forEach((s) => {
        picked[s.dataset.seg] = $('.sel', s).dataset.v;
        $$('button', s).forEach((b) => b.onclick = () => { $$('button', s).forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); picked[s.dataset.seg] = b.dataset.v; });
      });
      const showQuote = () => {
        const pool = Math.floor(Number(f.prize.value) * 1e6) / 1e6 || 0;
        const fee = Math.floor(pool * o.feePct / 100 * 1e6) / 1e6;
        $('#cup-quote', el).innerHTML = `<div class="spread"><span>You pay (prize pool)</span><b>${fmt(pool)} ${sym}</b></div>
          <div class="spread"><span>Platform fee (${o.feePct}% of pool)</span><b>−${fmt(fee)} ${sym}</b></div>
          <div class="spread total"><span>Winners share</span><b>${fmt(Math.floor((pool - fee) * 1e6) / 1e6)} ${sym}</b></div>`;
      };
      f.prize.oninput = showQuote; showQuote();
      f.onsubmit = guard(async (e) => {
        e.preventDefault();
        const r = await api('/cups', { method: 'POST', body: { title: f.title.value, game: f.game.value, pool: Number(f.prize.value),
          duration: picked.duration, maxPlayers: Number(picked.maxPlayers), rounds: Number(picked.rounds), inviteOnly: f.inviteOnly.checked } });
        Cups.pay(r.id);
      });
    });
  },

  // Paying the prize: Solana Pay QR + "open in wallet" link, then the server finds the payment on-chain.
  async pay(id) {
    const p = await api(`/cups/${id}/pay`);
    const sym = '$' + p.symbol;
    if (p.status !== 'funding') { closeModal(); route(); return; }
    modal(`<h2>💳 Pay the prize pool</h2>
      <p class="muted" style="margin-top:0">“${esc(p.title)}” goes live as soon as your payment is confirmed.</p>
      <div class="cup-quote"><div class="spread"><span>Winners share</span><b>${fmt(p.prize)} ${sym}</b></div>
        <div class="spread"><span>Platform fee (${p.feePct}% of pool)</span><b>${fmt(p.fee)} ${sym}</b></div>
        <div class="spread total"><span>You pay</span><b>${fmt(p.total)} ${sym}</b></div></div>
      ${p.url ? `<div class="pay-qr" id="pay-qr"></div>
        <a class="btn primary" style="width:100%" href="${esc(p.url)}">Open in wallet</a>
        <p class="muted" style="font-size:12px">Scan with Phantom or Solflare, or tap the button on your phone. Pay from <b>your signed-in wallet</b>, in ${sym} only: other tokens and other wallets won't count.</p>
        <button class="btn" id="pay-check" style="width:100%">I've paid: check now</button>
        <details style="margin-top:10px"><summary class="muted">Paid another way? Paste the transaction signature</summary>
          <form id="pay-sig" class="row" style="margin-top:8px"><input name="sig" placeholder="Transaction signature" style="flex:1"><button class="btn small">Check</button></form></details>`
      : `<p class="note">This server isn't connected to the token yet (local demo). Press the button to pretend the prize was paid.</p>
        <button class="btn primary" id="pay-sim" style="width:100%">Simulate payment</button>`}
      <p class="muted" id="pay-status" style="font-size:13px;margin-top:10px">Waiting for payment… pay by ${new Date(p.payBy).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
      <button class="btn small" id="pay-cancel">Cancel this cup</button>`, async (el) => {
      const done = (r) => { clearInterval(poll); closeModal(); toast(`“${r.title}” is live! 🎉`, 'ok'); sessionStorage.setItem('t_tab', 'hosted'); location.hash = '#/tournaments'; route(); };
      const check = async (body, quiet) => {
        try { const r = await api(`/cups/${id}/verify`, { method: 'POST', body }); if (r.status !== 'funding') done(r); }
        catch (e) { if (!quiet) $('#pay-status', el).textContent = e.message; }
      };
      let poll = null;
      if (p.url) {
        api(`/cups/${id}/qr`).then((q) => { if ($('#pay-qr', el)) $('#pay-qr', el).innerHTML = q.svg; }).catch(() => {});
        $('#pay-check', el).onclick = () => check({}, false);
        $('#pay-sig', el).onsubmit = (e) => { e.preventDefault(); check({ signature: e.target.sig.value.trim() }, false); };
        poll = setInterval(() => { if (!document.body.contains(el) || $('#modal').classList.contains('hidden')) return clearInterval(poll); check({}, true); }, 6000);
      } else {
        $('#pay-sim', el).onclick = guard(async () => done(await api(`/cups/${id}/simulate`, { method: 'POST' })));
      }
      $('#pay-cancel', el).onclick = guard(async () => {
        if (!confirm('Cancel this cup? Nothing has been paid yet.')) return;
        clearInterval(poll); await api(`/cups/${id}/cancel`, { method: 'POST' }); closeModal(); route();
      });
    });
  },

  async cancelLive(id) {
    if (!confirm('Cancel this cup? Nobody has joined yet, so the whole payment is sent back to your wallet.')) return;
    const r = await api(`/cups/${id}/cancel`, { method: 'POST' });
    toast(`Cancelled. ${fmt(r.refunded)} $${App.cfg.tokenSymbol} is on its way back to you.`, 'ok'); route();
  },

  inviteLink: (t) => `${location.origin}/#/cup/${t.id}/${t.inviteCode}`,
};

// #/cup/<id>/<code>: an invite link to a private cup.
async function cupInvite(id, code) {
  if (!App.me) { view.innerHTML = needLogin(); return; }
  const t = await api(`/cups/${id}/invite/${encodeURIComponent(code || '')}`);
  view.innerHTML = `<div style="max-width:420px;margin:0 auto"><h1>🎟️ You're invited</h1>
    <div class="grid">${tCard(t, code)}</div><p><a href="#/tournaments">See all tournaments</a></p></div>`;
  wireTCards(view);
}
