// Stories (photos that disappear after 24 hours) and streaks (Snapchat-style 🔥 day counts between two people).
const crypto = require('crypto');
const { db, tx } = require('./db');
const { decodeImage } = require('./media');
const dating = require('./dating');

db.exec(`
CREATE TABLE IF NOT EXISTS stories (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, key TEXT UNIQUE NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL,
  caption TEXT, audience TEXT NOT NULL DEFAULT 'everyone', created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_stories_live ON stories(expires_at, user_id);
CREATE TABLE IF NOT EXISTS story_views (story_id INTEGER NOT NULL, user_id INTEGER NOT NULL, viewed_at INTEGER NOT NULL, PRIMARY KEY (story_id, user_id));
CREATE TABLE IF NOT EXISTS streaks (
  a INTEGER NOT NULL, b INTEGER NOT NULL, count INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0,
  last_day INTEGER NOT NULL DEFAULT 0, a_day INTEGER NOT NULL DEFAULT 0, b_day INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (a, b));
`);

const DAY = 864e5;
const STORY_MS = 24 * 3600 * 1000;
const LIMITS = { storiesPerDay: 30, captionLen: 200 };
const err = (m, status = 400) => Object.assign(new Error(m), { status });
const dayOf = (ts) => Math.floor(ts / DAY); // UTC day number

// ---------- streaks ----------
// A streak day counts when BOTH people send each other something (a message or a story reply) that day (UTC).
// Miss a whole day and the streak ends, like on Snapchat. ⏳ shows in the last 4 hours if today isn't done yet.
function pair(x, y) { return x < y ? [x, y] : [y, x]; }
function onMessage(fromId, toId, now = Date.now()) {
  if (fromId === toId) return null;
  const [a, b] = pair(fromId, toId);
  const today = dayOf(now);
  return tx(() => {
    db.prepare('INSERT OR IGNORE INTO streaks (a, b) VALUES (?,?)').run(a, b);
    db.prepare(`UPDATE streaks SET ${fromId === a ? 'a_day' : 'b_day'}=? WHERE a=? AND b=?`).run(today, a, b);
    const s = db.prepare('SELECT * FROM streaks WHERE a=? AND b=?').get(a, b);
    if (s.a_day === today && s.b_day === today && s.last_day !== today) {
      const count = s.last_day === today - 1 ? s.count + 1 : 1;
      db.prepare('UPDATE streaks SET count=?, best=MAX(best, ?), last_day=? WHERE a=? AND b=?').run(count, count, today, a, b);
      return { a, b, count, extended: true };
    }
    return null;
  });
}
function view(s, me, now = Date.now()) {
  const today = dayOf(now);
  const alive = s.last_day >= today - 1 && s.count > 0;
  const doneToday = s.last_day === today;
  const myDay = me === s.a ? s.a_day : s.b_day;
  const hoursLeft = ((today + 1) * DAY - now) / 3600e3;
  return { count: alive ? s.count : 0, best: s.best, doneToday, youSentToday: myDay === today,
    atRisk: alive && !doneToday && hoursLeft <= 4, hoursLeft: Math.round(hoursLeft * 10) / 10 };
}
function streakWith(me, other, now) {
  const [a, b] = pair(me, other);
  const s = db.prepare('SELECT * FROM streaks WHERE a=? AND b=?').get(a, b);
  return s ? view(s, me, now) : { count: 0, best: 0, doneToday: false, youSentToday: false, atRisk: false };
}
function streaksOf(me, now = Date.now()) {
  const today = dayOf(now);
  return db.prepare(`SELECT s.*, u.id AS uid, u.username, u.wallet, u.avatar FROM streaks s JOIN users u ON u.id = CASE WHEN s.a=? THEN s.b ELSE s.a END
    WHERE (s.a=? OR s.b=?) AND s.last_day >= ? AND s.count > 0 AND u.banned=0 ORDER BY s.count DESC LIMIT 200`).all(me, me, me, today - 1)
    .filter((s) => !dating.isBlocked(me, s.uid))
    .map((s) => ({ user: { id: s.uid, username: s.username || s.wallet.slice(0, 4) + '…' + s.wallet.slice(-4), avatar: s.avatar }, ...view(s, me, now) }));
}

// ---------- stories ----------
const matched = (x, y) => !!db.prepare('SELECT 1 FROM matches WHERE a=? AND b=? AND ended_by IS NULL').get(...pair(x, y));
const matchIds = (me) => new Set(db.prepare('SELECT CASE WHEN a=? THEN b ELSE a END AS o FROM matches WHERE (a=? OR b=?) AND ended_by IS NULL').all(me, me, me).map((r) => r.o));
function canSee(viewerId, ownerId, audience) {
  if (viewerId === ownerId) return true;
  if (dating.isBlocked(viewerId, ownerId)) return false;
  if (audience === 'everyone') return true;
  // 'friends': people the owner follows, or their matches.
  return !!db.prepare('SELECT 1 FROM follows WHERE follower=? AND followee=?').get(ownerId, viewerId)
    || matched(ownerId, viewerId);
}
function addStory(user, { image, caption, audience } = {}) {
  const since = Date.now() - DAY;
  const n = db.prepare('SELECT COUNT(*) AS n FROM stories WHERE user_id=? AND created_at>?').get(user.id, since).n;
  if (n >= LIMITS.storiesPerDay) throw err(`Up to ${LIMITS.storiesPerDay} stories a day`);
  const { mime, buf } = decodeImage(image, 1_300_000, 'Story');
  const key = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  const r = db.prepare('INSERT INTO stories (user_id, key, mime, data, caption, audience, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(user.id, key, mime, buf, String(caption || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, LIMITS.captionLen) || null,
      audience === 'friends' ? 'friends' : 'everyone', now, now + STORY_MS);
  return { id: Number(r.lastInsertRowid), key };
}
function storyOut(s, viewerId) {
  const out = { id: s.id, url: '/api/stories/media/' + s.key, caption: s.caption, createdAt: s.created_at, expiresAt: s.expires_at,
    seen: !!db.prepare('SELECT 1 FROM story_views WHERE story_id=? AND user_id=?').get(s.id, viewerId) };
  if (s.user_id === viewerId) { out.audience = s.audience; out.views = db.prepare('SELECT COUNT(*) AS n FROM story_views WHERE story_id=? AND user_id<>?').get(s.id, viewerId).n; }
  return out;
}
// Stories grouped by person: me first, then people with unseen stories (friends first), then the rest.
function storyFeed(viewerId, now = Date.now()) {
  const rows = db.prepare(`SELECT s.*, u.username, u.wallet, u.avatar, u.is_holder FROM stories s JOIN users u ON u.id=s.user_id
    WHERE s.expires_at > ? AND u.banned=0 ORDER BY s.created_at ASC LIMIT 2000`).all(now);
  const follows = new Set(db.prepare('SELECT followee FROM follows WHERE follower=?').all(viewerId).map((r) => r.followee));
  const matches = matchIds(viewerId);
  const people = new Map();
  for (const s of rows) {
    if (!canSee(viewerId, s.user_id, s.audience)) continue;
    if (!people.has(s.user_id)) people.set(s.user_id, { user: { id: s.user_id, username: s.username || s.wallet.slice(0, 4) + '…' + s.wallet.slice(-4), avatar: s.avatar, holder: !!s.is_holder,
      photo: (() => { const ph = db.prepare('SELECT key FROM profile_photos WHERE user_id=? ORDER BY idx LIMIT 1').get(s.user_id); return ph ? '/api/photos/' + ph.key : null; })() },
      me: s.user_id === viewerId, friend: follows.has(s.user_id) || matches.has(s.user_id), stories: [] });
    people.get(s.user_id).stories.push(storyOut(s, viewerId));
  }
  const list = [...people.values()].map((p) => ({ ...p, unseen: p.stories.some((s) => !s.seen), latest: p.stories[p.stories.length - 1].createdAt }));
  const rank = (p) => (p.me ? 0 : p.unseen ? (p.friend ? 1 : 2) : p.friend ? 3 : 4);
  return list.sort((x, y) => rank(x) - rank(y) || y.latest - x.latest).slice(0, 100);
}
function getStory(id) { return db.prepare('SELECT * FROM stories WHERE id=? AND expires_at>?').get(Number(id), Date.now()); }
function markViewed(viewerId, id) {
  const s = getStory(id);
  if (!s || !canSee(viewerId, s.user_id, s.audience)) throw err('Story not found', 404);
  db.prepare('INSERT OR IGNORE INTO story_views (story_id, user_id, viewed_at) VALUES (?,?,?)').run(s.id, viewerId, Date.now());
  return { ok: true };
}
function viewers(ownerId, id) {
  const s = getStory(id);
  if (!s || s.user_id !== ownerId) throw err('Story not found', 404);
  return db.prepare(`SELECT u.id, u.username, u.wallet, u.avatar, v.viewed_at FROM story_views v JOIN users u ON u.id=v.user_id
    WHERE v.story_id=? AND v.user_id<>? ORDER BY v.viewed_at DESC LIMIT 500`).all(s.id, ownerId)
    .map((u) => ({ id: u.id, username: u.username || u.wallet.slice(0, 4) + '…' + u.wallet.slice(-4), avatar: u.avatar, viewedAt: u.viewed_at }));
}
function removeStory(ownerId, id) {
  const r = db.prepare('DELETE FROM stories WHERE id=? AND user_id=?').run(Number(id), ownerId);
  if (!r.changes) throw err('Story not found', 404);
  db.prepare('DELETE FROM story_views WHERE story_id=?').run(Number(id));
  return { ok: true };
}
// Image bytes. The key is long and random and only handed to people allowed to see the story.
function media(key) {
  return db.prepare('SELECT s.mime, s.data FROM stories s JOIN users u ON u.id=s.user_id WHERE s.key=? AND s.expires_at>? AND u.banned=0').get(String(key), Date.now());
}
function cleanup(now = Date.now()) {
  const old = db.prepare('SELECT id FROM stories WHERE expires_at<=?').all(now).map((r) => r.id);
  for (const id of old) { db.prepare('DELETE FROM story_views WHERE story_id=?').run(id); db.prepare('DELETE FROM stories WHERE id=?').run(id); }
  return old.length;
}

module.exports = { onMessage, streakWith, streaksOf, addStory, storyFeed, getStory, markViewed, viewers, removeStory, media, cleanup, canSee, LIMITS, dayOf };
