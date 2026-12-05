/* Wallet page: add tokens to the in-app balance, withdraw them, and see the history. */
(() => {
  const symOf = () => '$' + App.cfg.tokenSymbol;
  const money = (v) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tok = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 6 });
  const STATUS = { credited: 'added', pending: 'waiting', cancelled: 'cancelled', approved: 'on its way', sending: 'sending', sent: 'sent', rejected: 'returned', failed: 'being checked', skipped: 'skipped' };

  async function page() {
    if (!App.me) { view.innerHTML = needLogin(); return; }
    const w = await api('/wallet');
    const sym = symOf(), p = w.price ? w.price.usd : null;
    const usd = (t) => (p ? money(t * p) : '');
    const short = !w.wallet ? '' : w.wallet.length > 12 ? w.wallet.slice(0, 4) + '…' + w.wallet.slice(-4) : w.wallet;
    const noWallet = !w.wallet ? `<p class="note">Deposits and withdrawals need a Solana wallet. They're optional: you can play and send gifts without one.</p><button type="button" class="btn" data-link-wallet>🔗 Link a wallet</button>` : '';
    view.innerHTML = `<div class="wl"><h1>💰 Wallet</h1>
      <div class="card wl-bal"><small>Your balance</small><b>${tok(w.balance)} ${sym}</b><span>${p ? '≈ ' + usd(w.balance) + ` · 1 ${sym} = $${Number(p.toPrecision(4))}${w.price.source === 'demo' ? ' (demo price)' : ''}` : 'price unavailable'}</span></div>
      ${w.canSimulate ? `<p class="note"><b>Demo mode.</b> No real tokens move here. Deposits are simulated and withdrawals are only recorded.</p>` : ''}
      <div class="wl-grid">
        <form class="card" id="dep"><h3>⬇️ Deposit</h3>
          ${noWallet || (w.depositsClosed ? `<p class="note">${esc(w.depositsClosed)}.</p>` : `
          <p class="muted">Pay from your signed-in wallet <b>${esc(short)}</b>, in ${sym} only.</p>
          <label>Amount in dollars<input name="usd" type="number" min="0" step="any" inputmode="decimal" placeholder="50" ${p ? '' : 'disabled'}></label>
          <div class="row wl-quick">${[5, 10, 50, 100].map((v) => `<button type="button" class="btn small" data-usd="${v}" ${p ? '' : 'disabled'}>$${v}</button>`).join('')}</div>
          <label>= ${sym} to send<input name="amount" type="number" min="${w.minDeposit}" step="any" inputmode="decimal" required placeholder="${w.minDeposit}"></label>
          <button class="btn primary" style="width:100%">Continue</button>
          <small class="muted">Smallest deposit ${tok(w.minDeposit)} ${sym}. Your balance gets whatever arrives.</small>`)}
        </form>
        <form class="card" id="wd"><h3>⬆️ Withdraw</h3>
          ${noWallet ? noWallet + '<div hidden>' : '<div class="wl-inner">'}
          <p class="muted">Sent to the wallet you signed in with: <b>${esc(short)}</b>. It can't go anywhere else.</p>
          <label>Amount in ${sym}<input name="amount" type="number" min="${w.minWithdraw}" step="any" inputmode="decimal" required placeholder="${w.minWithdraw}"></label>
          <div class="spread"><small class="muted" id="wd-usd">&nbsp;</small><button type="button" class="btn small" id="wd-max">Max</button></div>
          <button class="btn primary" style="width:100%" ${w.balance >= w.minWithdraw ? '' : 'disabled'}>Withdraw</button>
          <small class="muted">Up to ${tok(w.autoApproveMax)} ${sym} goes out automatically; more than that is checked by a moderator first. We pay the network fee.${w.payoutsLive || w.canSimulate ? '' : ' Sending is switched off on this server right now, so withdrawals wait in the queue.'}</small></div>
        </form>
      </div>
      <div class="card"><h3>History</h3>${w.history.length ? `<div class="wl-hist">${w.history.map((h) => `<div class="wl-row">
          <span class="wl-ic">${h.type === 'deposit' ? '⬇️' : h.type === 'withdrawal' ? '⬆️' : esc(h.emoji)}</span>
          <span class="wl-main"><b>${h.type === 'deposit' ? 'Deposit' : h.type === 'withdrawal' ? 'Withdrawal' : h.type === 'gift_sent' ? 'Gift to ' + esc(h.who) : 'Gift from ' + esc(h.who)}</b><small>${new Date(h.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}${h.note ? ' · ' + esc(h.note) : ''}</small></span>
          <span class="wl-end"><b class="${(h.type === 'deposit' && h.status === 'credited') || h.type === 'gift_received' ? 'win' : ''}">${h.type === 'deposit' || h.type === 'gift_received' ? '+' : '−'}${tok(h.amount)}</b>
            <small><span class="status-pill ${esc(h.status)}">${STATUS[h.status] || esc(h.status)}</span>${h.sig ? ` <a href="${esc(App.cfg.explorer + h.sig)}" target="_blank" rel="noopener">view ↗</a>` : ''}
            ${h.type === 'deposit' && h.status === 'pending' ? `<a href="#" data-resume="${h.id}">open</a>` : ''}${h.type === 'withdrawal' && h.status === 'pending' ? `<a href="#" data-unwd="${h.id}">cancel</a>` : ''}</small></span></div>`).join('')}</div>`
        : '<p class="muted">Nothing yet.</p>'}</div>
      <p class="footer-note">${sym} is a community token and its price moves, so the dollar values here change. Only deposit what you plan to play with. 18+.</p></div>`;

    $$('[data-link-wallet]').forEach((b) => b.onclick = guard(async () => { await linkWallet(); page(); }));
    const dep = $('#dep');
    if (dep.amount) {
      const setUsd = (v) => { dep.usd.value = v; dep.amount.value = p ? Number((v / p).toPrecision(6)) : ''; };
      dep.usd.oninput = () => { dep.amount.value = p && dep.usd.value > 0 ? Number((dep.usd.value / p).toPrecision(6)) : ''; };
      dep.amount.oninput = () => { dep.usd.value = p && dep.amount.value > 0 ? Number((dep.amount.value * p).toFixed(2)) : ''; };
      $$('[data-usd]', dep).forEach((b) => b.onclick = () => setUsd(Number(b.dataset.usd)));
      dep.onsubmit = guard(async (e) => { e.preventDefault(); pay(await api('/wallet/deposits', { method: 'POST', body: { amount: Number(dep.amount.value) } })); });
    } else dep.onsubmit = (e) => e.preventDefault();
    const wd = $('#wd');
    if (!w.wallet) { wd.onsubmit = (e) => e.preventDefault(); window.onBalanceUpdate = () => { if (location.hash.startsWith('#/wallet')) page(); }; return; }
    wd.amount.oninput = () => { $('#wd-usd').textContent = p && wd.amount.value > 0 ? '≈ ' + usd(Number(wd.amount.value)) : ' '; };
    $('#wd-max').onclick = () => { wd.amount.value = w.balance; wd.amount.oninput(); };
    wd.onsubmit = guard(async (e) => {
      e.preventDefault();
      const amount = Number(wd.amount.value);
      if (!confirm(`Withdraw ${tok(amount)} ${sym}${p ? ' (≈ ' + usd(amount) + ')' : ''} to ${short}?`)) return;
      const r = await api('/wallet/withdrawals', { method: 'POST', body: { amount } });
      await refreshMe();
      toast(r.status === 'pending' ? 'Withdrawal requested. A moderator checks larger amounts first.' : r.status === 'sent' ? 'Withdrawal recorded (demo: nothing was sent)' : 'Withdrawal on its way 💸', 'ok');
      page();
    });
    $$('[data-resume]').forEach((a) => a.onclick = guard(async (e) => { e.preventDefault(); pay(await api('/wallet/deposits/' + a.dataset.resume)); }));
    $$('[data-unwd]').forEach((a) => a.onclick = guard(async (e) => {
      e.preventDefault();
      if (!confirm('Cancel this withdrawal? The tokens go back to your balance.')) return;
      await api(`/wallet/withdrawals/${a.dataset.unwd}/cancel`, { method: 'POST' }); await refreshMe(); page();
    }));
    window.onBalanceUpdate = () => { if (location.hash.startsWith('#/wallet')) page(); };
  }

  function pay(d) {
    const sym = symOf();
    modal(`<h2>⬇️ Deposit ${tok(d.amount)} ${sym}</h2>
      ${d.url ? `<div class="pay-qr" id="pay-qr"></div>
        <a class="btn primary" style="width:100%" href="${esc(d.url)}">Open in wallet</a>
        <p class="muted" style="font-size:12px">Scan with Phantom or Solflare, or tap the button on your phone. Pay from <b>your signed-in wallet</b>, in ${sym} only: other tokens and other wallets won't count.</p>
        <button class="btn" id="pay-check" style="width:100%">I've paid: check now</button>
        <details style="margin-top:10px"><summary class="muted">Paid another way? Paste the transaction signature</summary>
          <form id="pay-sig" class="row" style="margin-top:8px"><input name="sig" placeholder="Transaction signature" style="flex:1"><button class="btn small">Check</button></form></details>`
      : `<p class="note">This server isn't connected to the token yet (local demo). Press the button to pretend you paid.</p>
        <button class="btn primary" id="pay-sim" style="width:100%">Simulate payment</button>`}
      <p class="muted" id="pay-status" style="font-size:13px;margin-top:10px">Waiting for payment… pay by ${new Date(d.payBy).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
      <button class="btn small" id="pay-cancel">Cancel</button>`, (el) => {
      let poll = null;
      const done = async (r) => { clearInterval(poll); closeModal(); await refreshMe(); toast(`+${tok(r.credited)} ${sym} added to your balance 🎉`, 'ok'); if (location.hash.startsWith('#/wallet')) page(); };
      let checking = false;
      const check = async (body, quiet) => {
        checking = true;
        try { const r = await api(`/wallet/deposits/${d.id}/verify`, { method: 'POST', body }); if (r.status === 'credited') done(r); }
        catch (e) { if (!quiet) $('#pay-status', el).textContent = e.message; }
        finally { checking = false; }
      };
      if (d.url) {
        api(`/wallet/deposits/${d.id}/qr`).then((q) => { if ($('#pay-qr', el)) $('#pay-qr', el).innerHTML = q.svg; }).catch(() => {});
        $('#pay-check', el).onclick = () => check({}, false);
        $('#pay-sig', el).onsubmit = (e) => { e.preventDefault(); check({ signature: e.target.sig.value.trim() }, false); };
        poll = setInterval(() => { if (!document.body.contains(el) || $('#modal').classList.contains('hidden')) return clearInterval(poll); if (!checking) check({}, true); }, 6000); // never two checks at once
      } else $('#pay-sim', el).onclick = guard(async () => done(await api(`/wallet/deposits/${d.id}/simulate`, { method: 'POST' })));
      $('#pay-cancel', el).onclick = guard(async () => { clearInterval(poll); await api(`/wallet/deposits/${d.id}/cancel`, { method: 'POST' }); closeModal(); if (location.hash.startsWith('#/wallet')) page(); });
    });
  }

  window.WalletPage = { page };
})();
