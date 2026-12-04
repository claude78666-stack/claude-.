// Deterministic skill-game engines shared by the browser and the server.
// The server replays every tournament submission with these same functions,
// so a player cannot simply claim a score: it has to come from real moves.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Skill = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function hashSeed(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return h >>> 0;
  }
  function rngFrom(seed) {
    let a = hashSeed(String(seed));
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- 2048 ----------
  const SIZE = 4;
  function g2048New(seed) {
    const g = { board: new Array(SIZE * SIZE).fill(0), score: 0, rng: rngFrom(seed), over: false, moves: 0 };
    spawn(g); spawn(g);
    return g;
  }
  function spawn(g) {
    const empty = [];
    g.board.forEach((v, i) => { if (!v) empty.push(i); });
    if (!empty.length) return;
    const idx = empty[Math.floor(g.rng() * empty.length)];
    g.board[idx] = g.rng() < 0.9 ? 2 : 4;
  }
  function lineIndices(dir, k) {
    const out = [];
    for (let j = 0; j < SIZE; j++) {
      if (dir === 'L') out.push(k * SIZE + j);
      else if (dir === 'R') out.push(k * SIZE + (SIZE - 1 - j));
      else if (dir === 'U') out.push(j * SIZE + k);
      else out.push((SIZE - 1 - j) * SIZE + k);
    }
    return out;
  }
  function g2048Move(g, dir) {
    if (g.over || !'LRUD'.includes(dir)) return false;
    let moved = false;
    for (let k = 0; k < SIZE; k++) {
      const idx = lineIndices(dir, k);
      const vals = idx.map((i) => g.board[i]).filter((v) => v);
      const merged = [];
      for (let i = 0; i < vals.length; i++) {
        if (i + 1 < vals.length && vals[i] === vals[i + 1]) {
          merged.push(vals[i] * 2); g.score += vals[i] * 2; i++;
        } else merged.push(vals[i]);
      }
      while (merged.length < SIZE) merged.push(0);
      idx.forEach((bi, j) => { if (g.board[bi] !== merged[j]) moved = true; g.board[bi] = merged[j]; });
    }
    if (moved) { g.moves++; spawn(g); if (!g2048CanMove(g)) g.over = true; }
    return moved;
  }
  function g2048CanMove(g) {
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (!g.board[i]) return true;
      const r = Math.floor(i / SIZE), c = i % SIZE;
      if (c < SIZE - 1 && g.board[i] === g.board[i + 1]) return true;
      if (r < SIZE - 1 && g.board[i] === g.board[i + SIZE]) return true;
    }
    return false;
  }
  function g2048Replay(seed, moves) {
    const g = g2048New(seed);
    for (const m of String(moves).slice(0, 20000)) g2048Move(g, m);
    return { score: g.score, board: g.board, over: g.over, moves: g.moves };
  }

  // ---------- Math Sprint ----------
  function mathQuestions(seed, count = 60) {
    const r = rngFrom(seed);
    const qs = [];
    for (let i = 0; i < count; i++) {
      const level = Math.min(4, Math.floor(i / 10));
      const op = ['+', '-', '×', '÷'][Math.floor(r() * (level >= 2 ? 4 : 2))];
      const max = [10, 20, 50, 99, 199][level];
      let a = 1 + Math.floor(r() * max), b = 1 + Math.floor(r() * max), ans;
      if (op === '+') ans = a + b;
      else if (op === '-') { if (b > a) [a, b] = [b, a]; ans = a - b; }
      else if (op === '×') { a = 2 + Math.floor(r() * (4 + level * 3)); b = 2 + Math.floor(r() * 12); ans = a * b; }
      else { b = 2 + Math.floor(r() * 11); ans = 1 + Math.floor(r() * (5 + level * 4)); a = ans * b; }
      qs.push({ q: `${a} ${op} ${b}`, a: ans });
    }
    return qs;
  }
  function mathScore(seed, answers) {
    const qs = mathQuestions(seed);
    let score = 0, streak = 0;
    (Array.isArray(answers) ? answers : []).slice(0, qs.length).forEach((ans, i) => {
      if (Number(ans) === qs[i].a) { streak++; score += 10 + Math.min(streak, 10) * 2; }
      else { streak = 0; score = Math.max(0, score - 5); }
    });
    return score;
  }

  return { rngFrom, g2048New, g2048Move, g2048Replay, mathQuestions, mathScore };
});
