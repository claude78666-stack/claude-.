/* "Time freeze" big-win moment: the game freezes, rewinds for a beat, then gravity switches off and
   the win floats away weightless. Silent, never blocks clicks, and skipped for reduced motion. */
const FX = {
  bigWinMult: 5,
  _seen: new Set(),
  _busy: false,

  // Called with a play result once it's on screen. Only big wins (5x or more, with a profit) get the effect.
  maybeBigWin(r) {
    if (!r || !(r.bet > 0) || !(r.payout > r.bet)) return;
    const mult = r.payout / r.bet;
    if (mult < this.bigWinMult) return;
    const key = r.playId || `${r.game}:${r.payout}:${r.bet}:${Date.now() >> 10}`;
    if (this._seen.has(key)) return;
    this._seen.add(key);
    if (this._seen.size > 50) this._seen.clear();
    setTimeout(() => this.timeFreeze({ mult, profit: r.payout - r.bet }), 0);
  },

  // Every win: a quick pop of coins from the result and a tiny buzz on phones. Silent; skipped for reduced motion.
  smallWin(profit) {
    if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    try { navigator.vibrate && navigator.vibrate(18); } catch {}
    setTimeout(() => {
      const res = document.querySelector('#view #res') || document.querySelector('#view .result');
      const r = res && res.getBoundingClientRect();
      const x = r && r.width ? r.left + r.width / 2 : innerWidth / 2, y = r && r.height ? r.top + r.height / 2 : innerHeight / 2;
      const n = Math.min(10, 4 + Math.floor(Math.log10(Math.max(10, profit))));
      for (let i = 0; i < n; i++) {
        const c = document.createElement('i');
        c.className = 'fx-coin'; c.textContent = i % 4 === 3 ? '✨' : '🪙';
        c.style.left = x + 'px'; c.style.top = y + 'px';
        c.style.setProperty('--dx', (Math.random() * 160 - 80).toFixed(0) + 'px');
        c.style.setProperty('--dy', (-60 - Math.random() * 90).toFixed(0) + 'px');
        c.style.setProperty('--delay', (i * 0.03).toFixed(2) + 's');
        document.body.appendChild(c);
        setTimeout(() => c.remove(), 1100);
      }
    }, 30);
  },

  timeFreeze({ mult, profit }) {
    if (this._busy || document.hidden) return;
    this._busy = true;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const view = document.getElementById('view');
    const o = document.createElement('div');
    o.className = 'fx-freeze' + (reduce ? ' calm' : '');
    o.setAttribute('aria-hidden', 'true');
    const label = `${mult >= 100 ? Math.round(mult) : mult.toFixed(mult >= 10 ? 1 : 2)}x`;
    o.innerHTML = `<div class="fx-scan"></div><div class="fx-stamp">⏸ TIME FROZEN</div><div class="fx-rewind">◀◀</div>
      <div class="fx-win"><b>${label}</b><span>+${fmt(Math.floor(profit))} chips</span></div>`;
    document.body.appendChild(o);
    const done = () => { o.remove(); view && view.classList.remove('fx-frozen', 'fx-rewinding'); this._busy = false; };
    if (reduce) { o.classList.add('float'); setTimeout(done, 1800); return; }

    // 1. Freeze: colour drains out, a scan line passes.
    view && view.classList.add('fx-frozen');
    // 2. Rewind: the screen jitters back for a moment.
    setTimeout(() => { o.classList.add('rewind'); view && view.classList.add('fx-rewinding'); }, 650);
    // 3. Gravity off: colour comes back and the win floats up, weightless, with drifting chips.
    setTimeout(() => {
      view && view.classList.remove('fx-frozen', 'fx-rewinding');
      o.classList.remove('rewind'); o.classList.add('float');
      const n = Math.min(26, 10 + Math.floor(mult));
      const icons = ['🪙', '🪙', '💎', '⭐', '🪙', '✨'];
      for (let i = 0; i < n; i++) {
        const p = document.createElement('i');
        p.className = 'fx-bit';
        p.textContent = icons[i % icons.length];
        p.style.left = (4 + Math.random() * 92) + '%';
        p.style.setProperty('--dx', (Math.random() * 120 - 60).toFixed(0) + 'px');
        p.style.setProperty('--rot', (Math.random() * 540 - 270).toFixed(0) + 'deg');
        p.style.setProperty('--d', (1.6 + Math.random() * 1.4).toFixed(2) + 's');
        p.style.setProperty('--delay', (Math.random() * 0.35).toFixed(2) + 's');
        p.style.fontSize = (16 + Math.random() * 18).toFixed(0) + 'px';
        o.appendChild(p);
      }
    }, 1150);
    setTimeout(done, 3900);
  },
};
window.FX = FX;
