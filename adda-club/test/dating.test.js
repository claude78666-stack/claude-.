// Discover: 18+ only, mutual likes make a match, preferences are respected both ways, blocking hides people.
process.env.DB_FILE = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const { db } = require('../server/db');
const dating = require('../server/dating');

let n = 0;
function person(name, profile = {}) {
  db.prepare('INSERT INTO users (wallet, username, created_at) VALUES (?,?,?)').run('W' + (++n) + name, name, Date.now());
  const u = db.prepare('SELECT * FROM users WHERE username=?').get(name);
  if (profile !== null) dating.saveProfile(u, { birthDate: '1998-05-10', lookingFor: 'friends', gender: 'woman', ...profile }, ['blackjack', 'crash']);
  return u;
}
const ids = (userId, mode) => dating.deck(userId, mode).cards.map((c) => c.username);
const yearsAgo = (y) => { const d = new Date(); d.setFullYear(d.getFullYear() - y); return d.toISOString().slice(0, 10); };

test('under-18s cannot create a profile', () => {
  const kid = person('kid', null);
  assert.throws(() => dating.saveProfile(kid, { birthDate: yearsAgo(17), gender: 'man' }), /18\+/);
  assert.doesNotThrow(() => dating.saveProfile(kid, { birthDate: yearsAgo(18), gender: 'man' }));
  assert.throws(() => dating.saveProfile(kid, { birthDate: yearsAgo(30), gender: 'man' }), /support/); // birth date is locked once set
});

test('mutual like makes a match, a pass never does', () => {
  const a = person('amy', { favGames: ['blackjack'] }), b = person('ben', { favGames: ['blackjack'] }), c = person('cal');
  assert.ok(ids(a.id, 'friends').includes('ben'));
  assert.equal(dating.swipe(a.id, b.id, 'like', 'friends').match, null);
  const r = dating.swipe(b.id, a.id, 'like', 'friends');
  assert.ok(r.match && r.match.room === `dm:${Math.min(a.id, b.id)}-${Math.max(a.id, b.id)}`);
  assert.equal(dating.matchesOf(a.id).length, 1);
  dating.swipe(a.id, c.id, 'pass', 'friends');
  assert.equal(dating.swipe(c.id, a.id, 'like', 'friends').match, null);
  assert.ok(!ids(a.id, 'friends').includes('ben'), 'swiped people leave the deck');
  assert.ok(dating.card(b, dating.getProfile(b.id), a.id).sharedGames.includes('blackjack'));
});

test('dating preferences must match both ways; friends-only people never show in dating', () => {
  const w = person('wendy', { lookingFor: 'dating', gender: 'woman', showMe: 'men' });
  const m = person('mike', { lookingFor: 'both', gender: 'man', showMe: 'women' });
  const m2 = person('max', { lookingFor: 'dating', gender: 'man', showMe: 'men' });
  const f = person('fran', { lookingFor: 'friends', gender: 'man' });
  const old = person('olga', { lookingFor: 'dating', gender: 'woman', showMe: 'men', birthDate: yearsAgo(60) });
  dating.saveProfile(m, { lookingFor: 'both', gender: 'man', showMe: 'women', ageMax: 40 }, []);
  const deck = ids(w.id, 'dating');
  assert.ok(deck.includes('mike'));
  assert.ok(!deck.includes('max'), 'max only wants men');
  assert.ok(!deck.includes('fran'), 'fran only wants friends');
  assert.ok(!ids(m.id, 'dating').includes('olga'), "outside mike's age range");
  assert.throws(() => dating.swipe(w.id, f.id, 'like', 'dating'), /not available/);
});

test('blocking hides both people from each other and ends the match', () => {
  const x = person('xena'), y = person('yuri');
  dating.swipe(x.id, y.id, 'like', 'friends'); dating.swipe(y.id, x.id, 'like', 'friends');
  assert.equal(dating.matchesOf(x.id).length, 1);
  dating.block(y.id, x.id);
  assert.equal(dating.matchesOf(x.id).length, 0);
  assert.ok(dating.isBlocked(x.id, y.id));
  const z = person('zed');
  assert.ok(ids(z.id, 'friends').includes('xena'));
  assert.throws(() => dating.swipe(x.id, y.id, 'like', 'friends'), /not available/);
});

test('daily super-like limit', () => {
  const s = person('sam');
  const others = [1, 2, 3, 4].map((i) => person('o' + i));
  for (const o of others.slice(0, dating.LIMITS.supersPerDay)) dating.swipe(s.id, o.id, 'super', 'friends');
  assert.throws(() => dating.swipe(s.id, others[3].id, 'super', 'friends'), /super likes/);
});
