// Streaks count days when BOTH people message; stories respect audience, blocking and the 24h expiry.
process.env.DB_FILE = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const { db } = require('../server/db');
const dating = require('../server/dating');
const social = require('../server/social');

let n = 0;
const person = (name) => {
  db.prepare('INSERT INTO users (wallet, username, created_at) VALUES (?,?,?)').run('S' + (++n) + name, name, Date.now());
  return db.prepare('SELECT * FROM users WHERE username=?').get(name);
};
const DAY = 864e5;
const day0 = Math.floor(Date.now() / DAY) * DAY + 10 * 3600e3; // 10:00 UTC today
// a tiny valid JPEG header is enough for the byte check
const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0]).toString('base64');

test('a streak needs both people on the same day, grows daily and ends after a missed day', () => {
  const a = person('ana'), b = person('bo');
  assert.equal(social.onMessage(a.id, b.id, day0), null, 'one-sided day does not count');
  assert.equal(social.streakWith(a.id, b.id, day0).count, 0);
  assert.equal(social.onMessage(b.id, a.id, day0 + 60e3).count, 1);
  assert.equal(social.onMessage(a.id, b.id, day0 + 120e3), null, 'already counted today');
  social.onMessage(a.id, b.id, day0 + DAY); const d2 = social.onMessage(b.id, a.id, day0 + DAY + 1);
  assert.equal(d2.count, 2);
  // Day 3: nobody talks until late evening: at risk
  const late = day0 + 2 * DAY + 11 * 3600e3; // 21:00 UTC
  const v = social.streakWith(a.id, b.id, late);
  assert.equal(v.count, 2); assert.equal(v.atRisk, true); assert.equal(v.doneToday, false);
  // Day 4 with nothing on day 3: streak is gone, then restarts at 1
  assert.equal(social.streakWith(a.id, b.id, day0 + 3 * DAY).count, 0);
  social.onMessage(a.id, b.id, day0 + 3 * DAY); assert.equal(social.onMessage(b.id, a.id, day0 + 3 * DAY + 5).count, 1);
  assert.equal(social.streakWith(b.id, a.id, day0 + 3 * DAY + 10).best, 2);
  assert.equal(social.streaksOf(a.id, day0 + 3 * DAY + 10)[0].user.username, 'bo');
});

test('stories: real images only, audience and blocks respected, viewers tracked, expire after 24h', () => {
  const owner = person('olive'), fan = person('fred'), stranger = person('sam');
  assert.throws(() => social.addStory(owner, { image: 'data:image/png;base64,' + Buffer.from('<svg onload=alert(1)>').toString('base64') }), /not a valid image/);
  const pub = social.addStory(owner, { image: jpeg, caption: 'game night 🎲' });
  const priv = social.addStory(owner, { image: jpeg, audience: 'friends' });
  const ids = (viewer) => social.storyFeed(viewer).flatMap((p) => p.stories.map((s) => s.id));
  assert.deepEqual(ids(stranger.id), [pub.id], 'friends-only story hidden from strangers');
  db.prepare('INSERT INTO follows (follower, followee) VALUES (?,?)').run(owner.id, fan.id);
  assert.deepEqual(ids(fan.id).sort(), [pub.id, priv.id].sort(), 'people the owner follows see friends-only stories');
  social.markViewed(fan.id, pub.id);
  assert.equal(social.viewers(owner.id, pub.id)[0].username, 'fred');
  assert.throws(() => social.viewers(fan.id, pub.id), /not found/, 'only the owner sees viewers');
  assert.throws(() => social.markViewed(stranger.id, priv.id), /not found/);
  assert.ok(social.media(pub.key));
  dating.block(owner.id, stranger.id);
  assert.deepEqual(ids(stranger.id), [], 'blocked people see nothing');
  assert.throws(() => social.removeStory(fan.id, pub.id), /not found/, "can't delete someone else's story");
  db.prepare('UPDATE stories SET expires_at=? WHERE id=?').run(Date.now() - 1, pub.id);
  assert.equal(social.media(pub.key), undefined, 'expired story image is gone');
  assert.ok(social.cleanup() >= 1);
});
