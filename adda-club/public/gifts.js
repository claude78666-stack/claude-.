/* Gifts: send another player tokens from your balance. 5% goes to the platform as a transaction fee. */
(() => {
  const tok = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 6 });
  async function open(u) {
    const o = await api('/gifts');
    const sym = '$' + o.symbol, p = App.me.tokenUsd;
    const usd = (t) => (p ? ' ≈ $' + (t * p).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
    modal(`<h2>🎁 Send a gift to ${esc(u.username)}</h2>
      <p class="muted" style="margin-top:0">Paid from your balance: <b>${tok(o.balance)} ${sym}</b>${usd(o.balance)}</p>
      <div class="gift-grid">${o.catalog.map((g) => `<button type="button" class="gift-item" data-gift="${g.id}" data-amount="${g.amount}"><span>${g.emoji}</span><b>${esc(g.name)}</b><small>${tok(g.amount)} ${sym}</small></button>`).join('')}</div>
      <label class="gift-custom">Or any amount<input id="gift-amount" type="number" min="${o.min}" step="any" inputmode="decimal" placeholder="${sym}"></label>
      <label class="gift-custom">Message (optional)<input id="gift-note" maxlength="120" placeholder="Good game!"></label>
      <div class="cup-quote" id="gift-quote"><div class="muted">Pick a gift to see what ${esc(u.username)} receives.</div></div>
      <button class="btn primary big" id="gift-send" style="width:100%" disabled>Send gift</button>
      <p class="muted" style="font-size:12px">A ${o.feePct}% transaction fee is taken from every gift. Gifts can't be undone.</p>`, (el) => {
      let pick = null, amount = 0;
      const show = () => {
        const fee = Math.round(amount * o.feePct * 1e4) / 1e6, ok = amount >= o.min && amount <= o.balance;
        $('#gift-quote', el).innerHTML = amount > 0 ? `<div class="spread"><span>You send</span><b>${tok(amount)} ${sym}${usd(amount)}</b></div>
          <div class="spread"><span>Transaction fee (${o.feePct}%)</span><b>${tok(fee)} ${sym}</b></div>
          <div class="spread total"><span>${esc(u.username)} receives</span><b>${tok(Math.round((amount - fee) * 1e6) / 1e6)} ${sym}</b></div>
          ${amount > o.balance ? `<div class="lose">You only have ${tok(o.balance)} ${sym}.</div>` : ''}` : `<div class="muted">Pick a gift to see what ${esc(u.username)} receives.</div>`;
        $('#gift-send', el).disabled = !ok;
      };
      $$('[data-gift]', el).forEach((b) => b.onclick = () => { pick = b.dataset.gift; amount = Number(b.dataset.amount); $('#gift-amount', el).value = ''; $$('[data-gift]', el).forEach((x) => x.classList.toggle('sel', x === b)); show(); });
      $('#gift-amount', el).oninput = (e) => { pick = null; amount = Number(e.target.value) || 0; $$('[data-gift]', el).forEach((x) => x.classList.remove('sel')); show(); };
      $('#gift-send', el).onclick = guard(async () => {
        const r = await api('/gifts', { method: 'POST', body: { to: u.id, ...(pick ? { gift: pick } : { amount }), note: $('#gift-note', el).value } });
        closeModal(); await refreshMe();
        toast(`${r.item ? r.item.emoji + ' ' + r.item.name : '🎁 Gift'} sent to ${u.username}: they get ${tok(r.receives)} ${sym}`, 'ok');
      });
    });
  }
  window.Gifts = { open };
})();
