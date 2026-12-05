// Profile: notes, play streak, game and tournament history, streaks with friends.
process.env.DB_FILE = ':memory:';
process.env.DEMO_LOGIN = 'true';
const test = require('node:test');
const assert = require('node:assert');
const { db } = require('../server/db');
const { server } = require('../server/index');

let base;
test.before(() => new Promise((ok) => server.listen(0, '127.0.0.1', () => { base = 'http://127.0.0.1:' + server.address().port; ok(); })));
test.after(() => { server.close(); setTimeout(() => process.exit(0), 50); });

const call = async (path, { method = 'GET', body, token } = {}) => {
  const r = await fetch(base + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const login = async (name) => {
  const { token } = (await call('/auth/demo', { method: 'POST', body: { name } })).json;
  const me = (await call('/me', { token })).json;
  return { token, id: me.id };
};

test('notes show for 24 hours and can be deleted', async () => {
  const a = await login('notey');
  await call('/me', { method: 'PATCH', token: a.token, body: { note: '  Ludo tonight?  ' } });
  assert.equal((await call('/users/' + a.id, { token: a.token })).json.note, 'Ludo tonight?');
  db.prepare('UPDATE users SET note_at=? WHERE id=?').run(Date.now() - 25 * 3600 * 1000, a.id);
  assert.equal((await call('/users/' + a.id, { token: a.token })).json.note, null);
  await call('/me', { method: 'PATCH', token: a.token, body: { note: 'again' } });
  await call('/me', { method: 'PATCH', token: a.token, body: { note: '' } });
  assert.equal((await call('/users/' + a.id, { token: a.token })).json.note, null);
});

test('play streak counts days in a row and ends after a missed day', async () => {
  const a = await login('streaky'), day = 864e5, now = Date.now();
  const play = (t) => db.prepare("INSERT INTO plays (user_id, game, bet, payout, created_at) VALUES (?, 'dice', 100, 150, ?)").run(a.id, t);
  assert.equal((await call('/users/' + a.id, { token: a.token })).json.playStreak.days, 0);
  play(now - 2 * day); play(now - day); play(now - day - 1000);
  let s = (await call('/users/' + a.id, { token: a.token })).json.playStreak;
  assert.deepEqual(s, { days: 2, playedToday: false });
  play(now);
  s = (await call('/users/' + a.id, { token: a.token })).json.playStreak;
  assert.deepEqual(s, { days: 3, playedToday: true });
  // A gap of a whole day ends it.
  const b = await login('gappy');
  db.prepare("INSERT INTO plays (user_id, game, bet, payout, created_at) VALUES (?, 'dice', 100, 0, ?)").run(b.id, now - 3 * day);
  assert.equal((await call('/users/' + b.id, { token: b.token })).json.playStreak.days, 0);
});

test('game history: recent rounds, per-game totals and tournaments, hidden from blocked people', async () => {
  const a = await login('hist'), v = await login('viewer');
  for (const [bet, payout] of [[100, 0], [100, 300], [200, 0]]) db.prepare("INSERT INTO plays (user_id, game, bet, payout, created_at) VALUES (?, 'coinflip', ?, ?, ?)").run(a.id, bet, payout, Date.now());
  const t = (await call('/my-tournaments', { method: 'POST', token: a.token, body: { title: 'Profile cup', game: 'dice', entry: 100, maxPlayers: 2, rounds: 10, window: '10m' } })).json;
  const h = (await call(`/users/${a.id}/games`, { token: v.token })).json;
  assert.equal(h.recent.length, 3);
  assert.deepEqual(h.perGame[0], { game: 'coinflip', plays: 3, wins: 1, net: -100 });
  assert.equal(h.tournaments[0].id, t.id);
  assert.equal(h.tournaments[0].hosted, true);
  const prof = (await call('/users/' + a.id, { token: v.token })).json;
  assert.equal(prof.stats.wins, 1);
  assert.ok(prof.streakWithMe && prof.streaks === undefined);
  assert.ok(Array.isArray((await call('/users/' + a.id, { token: a.token })).json.streaks));
  await call('/block/' + a.id, { method: 'POST', token: v.token });
  assert.equal((await call(`/users/${a.id}/games`, { token: v.token })).status, 404);
});

test('date / get-discovered switches need a Discover profile, then flip', async () => {
  const a = await login('switchy');
  assert.equal((await call('/dating/status', { method: 'PATCH', token: a.token, body: { visible: false } })).status, 409);
  await call('/dating/profile', { method: 'PUT', token: a.token, body: { birthDate: '1996-04-02', gender: 'woman', lookingFor: 'friends' } });
  assert.deepEqual((await call('/dating/status', { method: 'PATCH', token: a.token, body: { lookingFor: 'both' } })).json, { lookingFor: 'both', visible: true });
  assert.deepEqual((await call('/dating/status', { method: 'PATCH', token: a.token, body: { visible: false } })).json, { lookingFor: 'both', visible: false });
  const p = (await call('/dating/profile', { token: a.token })).json;
  assert.equal(p.lookingFor, 'both'); assert.equal(p.visible, false);
});

test('chats list every DM with its streak, and hides blocked people', async () => {
  const social = require('../server/social');
  const a = await login('chatA'), b = await login('chatB'), c = await login('chatC');
  const dm = (x, y, text) => db.prepare('INSERT INTO messages (room, user_id, text, created_at) VALUES (?,?,?,?)').run(`dm:${Math.min(x.id, y.id)}-${Math.max(x.id, y.id)}`, x.id, text, Date.now());
  dm(a, b, 'gg'); social.onMessage(a.id, b.id); dm(b, a, 'rematch?'); social.onMessage(b.id, a.id);
  dm(c, a, 'hi');
  const chats = (await call('/chats', { token: a.token })).json;
  assert.deepEqual(chats.map((x) => x.user.id), [c.id, b.id]);
  assert.equal(chats[1].streak.count, 1); assert.equal(chats[1].streak.doneToday, true);
  assert.equal(chats[1].last.text, 'rematch?'); assert.equal(chats[1].last.mine, false);
  await call('/block/' + c.id, { method: 'POST', token: a.token });
  assert.deepEqual((await call('/chats', { token: a.token })).json.map((x) => x.user.id), [b.id]);
});
