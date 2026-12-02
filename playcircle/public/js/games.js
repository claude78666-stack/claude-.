// Renderers for each playable game. Each returns a DOM node built from the server's view.
import { h, cardEl, avatar, fmt, icon } from './lib.js';

function logList(log) {
  return h('div', { class: 'log', 'aria-live': 'polite' }, (log || []).slice(-5).map((l) => h('span', {}, l)));
}

function resultBanner(view, table) {
  if (!view.result) return null;
  const names = view.result.winners.map((s) => (table.seats[s] ? table.seats[s].name : 'Player')).join(' and ');
  const iWon = view.result.winners.includes(table.mySeat);
  return h('div', { class: 'result-banner', role: 'status' }, iWon ? 'You won!' : `${names} won`,
    view.result.share ? h('div', { class: 'faint' }, `+${fmt(view.result.share)} coins`) : null);
}

/* ---------------- Teen Patti ---------------- */
export function renderTeenPatti(view, ctx) {
  const { table, act } = ctx;
  const seatsOrdered = [...view.players].sort((a, b) => (a.seat === table.mySeat ? 1 : 0) - (b.seat === table.mySeat ? 1 : 0));
  const felt = h('div', { class: 'tp-felt' },
    seatsOrdered.filter((p) => p.seat !== table.mySeat).map((p) => seatBox(p, table)),
    h('div', { class: 'tp-pot' }, h('small', {}, 'POT'), fmt(view.pot),
      h('div', { class: 'faint', style: { fontFamily: 'Inter, sans-serif', fontSize: '12px', fontWeight: 500 } }, `Stake ${fmt(view.stake)} · limit ${fmt(view.maxPot)}`)),
    seatsOrdered.filter((p) => p.seat === table.mySeat).map((p) => seatBox(p, table, true)));

  const controls = [];
  if (view.me) {
    const m = view.me;
    if (m.status === 'blind') controls.push(h('button', { class: 'btn', type: 'button', onClick: () => act({ type: 'see' }) }, 'See cards'));
    controls.push(h('button', { class: 'btn ghost', type: 'button', onClick: () => act({ type: 'pack' }) }, 'Pack'));
    if (m.myTurn) {
      controls.push(h('button', { class: 'btn primary', type: 'button', onClick: () => act({ type: 'chaal' }) }, `${m.status === 'blind' ? 'Blind' : 'Chaal'} ${fmt(m.chaal)}`));
      controls.push(h('button', { class: 'btn', type: 'button', onClick: () => act({ type: 'raise' }) }, `Raise ${fmt(m.raise)}`));
      if (m.canShow) controls.push(h('button', { class: 'btn teal', type: 'button', onClick: () => act({ type: 'show' }) }, `Show ${fmt(m.chaal)}`));
    }
  }
  return h('div', {},
    felt,
    resultBanner(view, table),
    controls.length ? h('div', { class: 'controls' }, controls) : null,
    view.me && !view.me.myTurn ? h('p', { class: 'faint', style: { textAlign: 'center' } }, 'Waiting for other players…') : null,
    logList(view.log));
}

function seatBox(p, table, isMe = false) {
  const seat = table.seats[p.seat];
  const statusText = { blind: 'Blind', seen: 'Seen', packed: 'Packed' }[p.status];
  return h('div', { class: `tp-seat${p.isTurn ? ' turn' : ''}${p.status === 'packed' ? ' packed' : ''}${isMe ? ' me' : ''}` },
    h('div', { class: 'row', style: { gap: '8px' } },
      avatar(p.name, seat && seat.color),
      h('div', { class: 'grow' }, h('b', {}, isMe ? 'You' : p.name), h('div', { class: 'faint' }, `${statusText} · in ${fmt(p.invested)}`))),
    h('div', { class: 'cards-row', style: { justifyContent: isMe ? 'center' : 'flex-start' } },
      p.status === 'packed' && !p.cards ? null : [0, 1, 2].map((i) => cardEl(p.cards ? p.cards[i] : null))),
    p.handName ? h('span', { class: 'badge teal' }, p.handName) : null);
}

/* ---------------- Ludo ---------------- */
const PATH = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5], [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14], [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9], [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8], [14, 7], [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0], [7, 0], [6, 0]
];
const START = { red: 0, green: 13, yellow: 26, blue: 39 };
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const BASE_ORIGIN = { red: [0, 0], green: [0, 9], yellow: [9, 9], blue: [9, 0] };
const HOME_COL = {
  red: (k) => [7, 1 + k], green: (k) => [1 + k, 7], yellow: (k) => [7, 13 - k], blue: (k) => [13 - k, 7]
};

function tokenCell(color, progress, i) {
  if (progress === -1) {
    const [r, c] = BASE_ORIGIN[color];
    return [r + 1.5 + (i >> 1) * 2, c + 1.5 + (i & 1) * 2];
  }
  if (progress <= 50) return PATH[(START[color] + progress) % 52];
  if (progress <= 55) return HOME_COL[color](progress - 51);
  return [7, 7];
}

function boardCells() {
  const cls = Array.from({ length: 15 }, () => new Array(15).fill(''));
  for (const [color, [r0, c0]] of Object.entries(BASE_ORIGIN)) {
    for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
      const inner = r >= 1 && r <= 4 && c >= 1 && c <= 4;
      cls[r0 + r][c0 + c] = inner ? 'base-inner base' : `${color} base`;
    }
  }
  PATH.forEach(([r, c], i) => {
    const startColor = Object.keys(START).find((k) => START[k] === i);
    cls[r][c] = startColor ? `${startColor} track` : 'track';
  });
  for (const color of Object.keys(HOME_COL)) for (let k = 0; k < 5; k++) { const [r, c] = HOME_COL[color](k); cls[r][c] = color; }
  for (let r = 6; r <= 8; r++) for (let c = 6; c <= 8; c++) cls[r][c] = 'center';
  const cells = [];
  for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) {
    const idx = PATH.findIndex(([pr, pc]) => pr === r && pc === c);
    cells.push(h('div', { class: `ludo-cell ${cls[r][c]}` }, idx >= 0 && SAFE.has(idx) && !Object.values(START).includes(idx) ? '★' : ''));
  }
  return cells;
}

export function renderLudo(view, ctx) {
  const { table, act } = ctx;
  const movable = new Set(view.me && view.me.movable ? view.me.movable : []);
  const board = h('div', { class: 'ludo-board', role: 'img', 'aria-label': 'Ludo board' }, boardCells());
  const stackCount = new Map();
  for (const p of view.players) {
    p.tokens.forEach((t, i) => {
      const [r, c] = tokenCell(p.color, t, i);
      const key = `${r},${c}`;
      const n = stackCount.get(key) || 0;
      stackCount.set(key, n + 1);
      const mine = p.seat === table.mySeat;
      const canMove = mine && movable.has(i);
      const offset = t >= 0 && t < 56 ? n * 1.2 : 0;
      board.append(h(canMove ? 'button' : 'span', {
        class: `token ${p.color}${canMove ? ' movable' : ''}`,
        type: canMove ? 'button' : null,
        'aria-label': canMove ? `Move ${p.color} token ${i + 1}` : null,
        style: { left: `calc(${(c / 15) * 100}% + ${offset}%)`, top: `calc(${(r / 15) * 100}% - ${offset}%)` },
        onClick: canMove ? () => act({ type: 'move', token: i }) : null
      }));
    });
  }
  const turnPlayer = view.players.find((p) => p.seat === view.turnSeat);
  const myTurn = view.me && view.me.myTurn;
  return h('div', {},
    board,
    resultBanner(view, table),
    h('div', { class: 'row', style: { marginTop: '14px', justifyContent: 'space-between' } },
      h('div', { class: 'stack', style: { gap: '4px' } },
        view.players.map((p) => h('div', { class: 'row', style: { gap: '8px', fontSize: '13px' } },
          h('span', { class: `token ${p.color}`, style: { position: 'static', width: '14px', height: '14px', margin: 0 } }),
          h('span', { style: { fontWeight: p.seat === view.turnSeat ? 700 : 400 } }, p.seat === table.mySeat ? 'You' : p.name),
          h('span', { class: 'faint' }, `${p.home}/4 home`)))),
      h('div', { class: 'stack', style: { alignItems: 'center', gap: '6px' } },
        myTurn && view.me.canRoll
          ? h('button', { class: 'dice', type: 'button', 'aria-label': 'Roll the dice', onClick: () => act({ type: 'roll' }) }, view.dice || '?')
          : h('div', { class: 'dice', 'aria-label': `Dice shows ${view.dice || 'nothing yet'}` }, view.dice || '–'),
        h('span', { class: 'faint' }, view.phase === 'ended' ? 'Game over' : myTurn ? (view.me.canRoll ? 'Tap to roll' : 'Pick a token') : `${turnPlayer ? turnPlayer.name : ''}'s turn`))),
    logList(view.log));
}

/* ---------------- Rummy ---------------- */
let selectedCard = null;
const GROUP_LABEL = (g) => (g.type === 'set' ? 'Set' : g.pure ? 'Pure sequence' : 'Sequence');

export function renderRummy(view, ctx) {
  const { table, act } = ctx;
  const me = view.me;
  const byId = new Map((me ? me.hand : []).map((c) => [c.id, c]));
  if (selectedCard && !byId.has(selectedCard)) selectedCard = null;
  const rerender = () => ctx.rerender();
  const step = me && me.myTurn ? me.step : null;

  const piles = h('div', { class: 'rm-piles' },
    h('div', { class: 'rm-pile' }, cardEl(view.wildCard), 'Wild joker'),
    h('div', { class: 'rm-pile' },
      cardEl(null, { button: step === 'draw', onClick: step === 'draw' ? () => act({ type: 'draw', from: 'closed' }) : null }),
      `Deck (${view.closedCount})`),
    h('div', { class: 'rm-pile' },
      view.openTop ? cardEl(view.openTop, { wildRank: view.wildRank, button: step === 'draw', onClick: step === 'draw' ? () => act({ type: 'draw', from: 'open' }) : null }) : h('span', { class: 'pcard', style: { opacity: 0.3 } }),
      'Open pile'));

  let handArea = null;
  if (me) {
    const plan = me.hand.length === 14 ? me.bestDiscard : me.suggestion;
    const used = new Set();
    const groups = [];
    if (plan) {
      for (const g of plan.groups) { groups.push({ label: GROUP_LABEL(g), pure: g.pure, ids: g.ids }); g.ids.forEach((id) => used.add(id)); }
      const SUIT_ORDER = { S: 0, H: 1, C: 2, D: 3, X: 4 };
      const rest = me.hand.filter((c) => !used.has(c.id))
        .sort((x, y) => SUIT_ORDER[x.suit] - SUIT_ORDER[y.suit] || x.rank - y.rank).map((c) => c.id);
      if (rest.length) groups.push({ label: 'Unmatched', dead: true, ids: rest });
    } else groups.push({ label: 'Your cards', ids: me.hand.map((c) => c.id) });
    const hint = me.hand.length === 14 && me.bestDiscard ? me.bestDiscard.card : null;
    handArea = h('div', {},
      h('div', { class: 'rm-groups' }, groups.map((g) => h('div', { class: `rm-group${g.pure ? ' pure' : ''}${g.dead ? ' dead' : ''}` },
        h('span', { class: 'label' }, g.label),
        h('div', { class: 'cards-row' }, g.ids.map((id) => cardEl(byId.get(id), {
          wildRank: view.wildRank,
          button: true,
          selected: selectedCard === id,
          hint: id === hint,
          onClick: () => { selectedCard = selectedCard === id ? null : id; rerender(); }
        })))))),
      h('p', { class: 'faint' }, plan
        ? (plan.valid ? 'Your hand is complete. Select a card to throw, then Declare.' : `Points if someone declares now: ${plan.points}.${hint ? ' Highlighted card is a suggested discard.' : ''}`)
        : ''));
  }

  const controls = [];
  if (step === 'draw') {
    controls.push(h('span', { class: 'faint', style: { gridColumn: '1 / -1' } }, 'Your turn: pick from the deck or the open pile.'));
    if (me.canDrop) controls.push(h('button', { class: 'btn ghost', type: 'button', onClick: () => act({ type: 'drop' }) }, 'Drop'));
  }
  if (step === 'discard') {
    controls.push(h('button', { class: 'btn primary', type: 'button', disabled: !selectedCard, onClick: () => { const c = selectedCard; selectedCard = null; act({ type: 'discard', card: c }); } }, 'Discard'));
    controls.push(h('button', { class: 'btn teal', type: 'button', disabled: !selectedCard, onClick: () => {
      if (!confirm('Declare now? A wrong declaration costs 80 points.')) return;
      const c = selectedCard; selectedCard = null; act({ type: 'declare', card: c });
    } }, 'Declare'));
  }

  const others = h('div', { class: 'stack', style: { gap: '6px', marginTop: '12px' } }, view.players.map((p) => {
    const seat = table.seats[p.seat];
    return h('div', { class: 'row', style: { fontSize: '13px' } },
      avatar(p.name, seat && seat.color),
      h('div', { class: 'grow' }, h('b', { style: { fontWeight: p.seat === view.turnSeat ? 700 : 500 } }, p.seat === table.mySeat ? 'You' : p.name),
        h('div', { class: 'faint' }, p.status === 'playing' ? `${p.cardCount} cards` : p.status === 'dropped' ? 'Dropped' : 'Wrong declaration')),
      p.points !== null ? h('span', { class: 'badge' }, `${p.points} pts`) : null,
      view.phase === 'ended' && p.hand ? h('div', { class: 'cards-row', style: { flexWrap: 'wrap', maxWidth: '60%' } }, p.hand.map((c) => cardEl(c, { wildRank: view.wildRank }))) : null);
  }));

  return h('div', {}, piles, resultBanner(view, table), handArea, controls.length ? h('div', { class: 'controls' }, controls) : null, others, logList(view.log));
}

export const RENDERERS = { teenpatti: renderTeenPatti, ludo: renderLudo, rummy: renderRummy };
export { icon };
