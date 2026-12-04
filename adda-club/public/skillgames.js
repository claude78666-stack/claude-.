/* Skill games for tournaments (and free practice). The server replays every
   tournament run with the same engine (shared/skill.js) to check the score. */
const TILE_COLORS = { 2: '#3b3060', 4: '#4a3a78', 8: '#ff8a00', 16: '#ff6a3d', 32: '#ff3d7f', 64: '#e0245e', 128: '#ffd166', 256: '#f4c430', 512: '#2ee59d', 1024: '#4da3ff', 2048: '#b388ff' };

function mountSkill(el, { game, tournamentId }) {
  const practice = !tournamentId;
  let timer = null, ended = false, keyHandler = null;
  const cleanup = () => { clearInterval(timer); keyHandler && window.removeEventListener('keydown', keyHandler); };
  const title = game === 'g2048' ? '2048 Speed Run' : 'Math Sprint';

  el.innerHTML = `<div class="card stage" style="min-height:480px">
    <div class="spread" style="width:100%"><h2 style="margin:0">${GAME_ICONS[game]} ${title} ${practice ? '<span class="badge">practice</span>' : '<span class="badge skill">tournament</span>'}</h2>
    <div class="timer" id="timer">–</div></div>
    <div id="area" class="stage" style="min-height:0"></div><div class="result" id="res"></div></div>`;
  const area = $('#area', el);

  function countdown(deadlineLocal) {
    const tick = () => {
      const left = Math.max(0, deadlineLocal - Date.now());
      $('#timer', el).textContent = `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`;
      $('#timer', el).classList.toggle('low', left < 10000);
      if (left <= 0) finish();
    };
    tick(); timer = setInterval(tick, 250);
  }

  let finish = () => {};
  async function begin() {
    let seed, questions, deadlineLocal;
    if (practice) {
      seed = Math.random().toString(36).slice(2);
      deadlineLocal = Date.now() + (game === 'g2048' ? 180000 : 60000);
      if (game === 'math') questions = Skill.mathQuestions(seed).map((q) => q.q);
    } else {
      const s = await api(`/tournaments/${tournamentId}/start`, { method: 'POST' });
      seed = s.seed; questions = s.questions; deadlineLocal = Date.now() + (s.deadline - s.now);
    }
    if (game === 'g2048') play2048(seed); else playMath(seed, questions);
    countdown(deadlineLocal);
  }

  async function submit(payload, localScore) {
    if (ended) return; ended = true; cleanup();
    if (practice) {
      $('#res', el).innerHTML = `Practice score: <b>${fmt(localScore)}</b> <button class="btn small" id="again">Play again</button>`;
      $('#again', el).onclick = () => { App.cleanup = mountSkill(el, { game }); };
      return;
    }
    $('#res', el).innerHTML = 'Submitting…';
    try {
      const r = await api(`/tournaments/${tournamentId}/submit`, { method: 'POST', body: payload });
      $('#res', el).innerHTML = r.late ? '<span class="lose">Time was up, so this run scored 0.</span>' : `Verified score: <b class="win">${fmt(r.score)}</b>. Results appear when everyone has played. <a class="btn small" href="#/tournaments">Back to tournaments</a>`;
    } catch (e) { $('#res', el).innerHTML = `<span class="lose">${esc(e.message)}</span>`; }
  }

  function play2048(seed) {
    const g = Skill.g2048New(seed); let moves = '';
    area.innerHTML = `<div class="spread" style="width:100%;max-width:340px"><span>Score <b id="score">0</b></span><button class="btn small" id="stop">Finish now</button></div><div class="g2048" id="board"></div>
      <p class="muted" style="font-size:13px">Arrow keys / WASD, or swipe.</p>`;
    const render = () => {
      $('#board', el).innerHTML = g.board.map((v) => `<div style="background:${v ? TILE_COLORS[v] || '#fff' : ''};${v >= 1024 ? 'font-size:20px' : ''}">${v || ''}</div>`).join('');
      $('#score', el).textContent = fmt(g.score);
    };
    const move = (d) => { if (ended) return; if (Skill.g2048Move(g, d)) { moves += d; render(); if (g.over) finish(); } };
    finish = () => submit({ moves }, g.score);
    keyHandler = (e) => {
      const d = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'U', ArrowDown: 'D', a: 'L', d: 'R', w: 'U', s: 'D' }[e.key];
      if (d) { e.preventDefault(); move(d); }
    };
    window.addEventListener('keydown', keyHandler);
    let sx, sy; const b = $('#board', el);
    b.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    b.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 25) move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U'));
    });
    $('#stop', el).onclick = () => finish();
    render();
  }

  function playMath(seed, questions) {
    const answers = []; let i = 0; let score = 0; let streak = 0;
    const key = practice ? Skill.mathQuestions(seed) : null;
    area.innerHTML = `<div class="muted">Question <b id="qn">1</b> · streak <b id="streak">0</b>${practice ? ' · score <b id="ps">0</b>' : ''}</div>
      <div class="math-q" id="q"></div><form id="mf" class="row"><input id="ans" type="number" inputmode="numeric" autocomplete="off" style="font-size:28px;width:180px;text-align:center"><button class="btn primary">↵</button></form>
      <button class="btn small ghost" id="skip">Skip</button>`;
    const show = () => { $('#q', el).textContent = questions[i] + ' = ?'; $('#qn', el).textContent = i + 1; $('#ans', el).value = ''; $('#ans', el).focus(); };
    const next = (val) => {
      if (ended) return;
      answers.push(val);
      if (practice) {
        if (Number(val) === key[i].a && val !== '') { streak++; score += 10 + Math.min(streak, 10) * 2; } else { streak = 0; score = Math.max(0, score - 5); }
        $('#ps', el).textContent = score;
      } else streak = val === '' ? 0 : streak + 1; // real streak is only known by the server
      $('#streak', el).textContent = practice ? streak : '–';
      i++; if (i >= questions.length) return finish(); show();
    };
    $('#mf', el).onsubmit = (e) => { e.preventDefault(); const v = $('#ans', el).value.trim(); if (v !== '') next(v); };
    $('#skip', el).onclick = () => next('');
    finish = () => submit({ answers }, score);
    show();
  }

  begin().catch((e) => { $('#res', el).innerHTML = `<span class="lose">${esc(e.message)}</span>`; });
  return cleanup;
}
