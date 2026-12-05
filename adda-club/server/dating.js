// Discover: Tinder-style swiping to find people to play with, or to date.
//
// Rules enforced here:
//  - 18+ only (birth date required, age checked on the server).
//  - You only see people whose "looking for" matches yours, and for dating, whose gender preferences match both ways.
//  - Blocking works both ways: neither person sees the other again, the match ends and DMs are refused.
//  - Only an approximate city (free text) is ever shown; birth dates are never sent to other users, only age.
const crypto = require('crypto');
const { db, tx } = require('./db');

db.exec(`
CREATE TABLE IF NOT EXISTS dating_profiles (
  user_id INTEGER PRIMARY KEY,
  birth_date TEXT NOT NULL,
  gender TEXT NOT NULL DEFAULT 'other',
  show_me TEXT NOT NULL DEFAULT 'everyone',
  looking_for TEXT NOT NULL DEFAULT 'friends',
  age_min INTEGER NOT NULL DEFAULT 18,
  age_max INTEGER NOT NULL DEFAULT 99,
  city TEXT NOT NULL DEFAULT '',
  about TEXT NOT NULL DEFAULT '',
  prompt TEXT NOT NULL DEFAULT '',
  interests TEXT NOT NULL DEFAULT '',
  fav_games TEXT NOT NULL DEFAULT '',
  visible INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS profile_photos (
  key TEXT PRIMARY KEY, user_id INTEGER NOT NULL, idx INTEGER NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_photos_user ON profile_photos(user_id, idx);
CREATE TABLE IF NOT EXISTS swipes (
  user_id INTEGER NOT NULL, target_id INTEGER NOT NULL, dir TEXT NOT NULL, mode TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, target_id)
);
CREATE INDEX IF NOT EXISTS idx_swipes_target ON swipes(target_id, dir);
CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT, a INTEGER NOT NULL, b INTEGER NOT NULL, mode TEXT NOT NULL,
  created_at INTEGER NOT NULL, ended_by INTEGER, UNIQUE (a, b)
);
CREATE TABLE IF NOT EXISTS blocks (
  user_id INTEGER NOT NULL, target_id INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, target_id)
);
`);

const GENDERS = ['woman', 'man']; // Female or Male, nothing else
const SHOW_ME = ['women', 'men', 'everyone'];
const LOOKING = ['friends', 'dating', 'both'];
const INTERESTS = ['Gaming nights', 'Teen Patti', 'Esports', 'Anime', 'Music', 'Movies', 'Travel', 'Food', 'Fitness', 'Cricket', 'Football',
  'Basketball', 'Crypto', 'Memes', 'Art', 'Photography', 'Books', 'Coding', 'Fashion', 'Dancing', 'Karaoke', 'Pets', 'Coffee', 'Startups'];
const LIMITS = { likesPerDay: 100, supersPerDay: 3, photos: 1 }; // one profile picture
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });

function ageOf(birth, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth || '');
  if (!m) return null;
  const b = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (isNaN(b) || b.getUTCMonth() !== +m[2] - 1) return null;
  let age = now.getUTCFullYear() - b.getUTCFullYear();
  if (now.getUTCMonth() < b.getUTCMonth() || (now.getUTCMonth() === b.getUTCMonth() && now.getUTCDate() < b.getUTCDate())) age--;
  return age;
}
const list = (s) => String(s || '').split('|').filter(Boolean);
const modesOf = (lookingFor) => (lookingFor === 'both' ? ['friends', 'dating'] : [lookingFor]);
const wants = (showMe, gender) => showMe === 'everyone' || (showMe === 'women' && gender === 'woman') || (showMe === 'men' && gender === 'man');
const pair = (x, y) => (x < y ? [x, y] : [y, x]);

function getProfile(userId) {
  return db.prepare('SELECT * FROM dating_profiles WHERE user_id=?').get(userId);
}
function photoKeys(userId) {
  return db.prepare('SELECT key FROM profile_photos WHERE user_id=? ORDER BY idx LIMIT 1').all(userId).map((r) => r.key); // one profile picture
}
function isBlocked(x, y) {
  return !!db.prepare('SELECT 1 FROM blocks WHERE (user_id=? AND target_id=?) OR (user_id=? AND target_id=?)').get(x, y, y, x);
}

// What the owner sees about their own profile (includes birth date and preferences).
function myProfile(userId) {
  const p = getProfile(userId);
  const likedMe = db.prepare(`SELECT COUNT(*) AS n FROM swipes s WHERE s.target_id=? AND s.dir IN ('like','super')
    AND NOT EXISTS (SELECT 1 FROM swipes m WHERE m.user_id=? AND m.target_id=s.user_id)`).get(userId, userId).n;
  if (!p) return { exists: false, photos: photoKeys(userId), likedMe, options: { genders: GENDERS, showMe: SHOW_ME, lookingFor: LOOKING, interests: INTERESTS } };
  return { exists: true, birthDate: p.birth_date, age: ageOf(p.birth_date), gender: p.gender, showMe: p.show_me, lookingFor: p.looking_for,
    ageMin: p.age_min, ageMax: p.age_max, city: p.city, about: p.about, prompt: p.prompt, interests: list(p.interests), favGames: list(p.fav_games),
    visible: !!p.visible, photos: photoKeys(userId), likedMe, limits: LIMITS, usage: usage(userId),
    options: { genders: GENDERS, showMe: SHOW_ME, lookingFor: LOOKING, interests: INTERESTS } };
}

function saveProfile(user, body, gameIds = []) {
  // A person can't change their birth date to dodge the age check once it is set.
  const existing = getProfile(user.id);
  if (existing && body.birthDate && body.birthDate !== existing.birth_date) throw err('Birth date can only be changed by support');
  const birth = existing ? existing.birth_date : body.birthDate;
  const age = ageOf(birth);
  if (age == null) throw err('Enter your birth date');
  if (age < 18) throw err('Discover is for adults only (18+)');
  if (age > 110) throw err('Check your birth date');
  if (!GENDERS.includes(body.gender)) throw err('Pick Female or Male');
  const gender = body.gender;
  const showMe = SHOW_ME.includes(body.showMe) ? body.showMe : 'everyone';
  const lookingFor = LOOKING.includes(body.lookingFor) ? body.lookingFor : 'friends';
  let ageMin = Math.max(18, Math.min(99, Number(body.ageMin) || 18));
  let ageMax = Math.max(18, Math.min(99, Number(body.ageMax) || 99));
  if (ageMin > ageMax) [ageMin, ageMax] = [ageMax, ageMin];
  const text = (s, n) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  const interests = [...new Set((Array.isArray(body.interests) ? body.interests : []).filter((i) => INTERESTS.includes(i)))].slice(0, 8);
  const favGames = [...new Set((Array.isArray(body.favGames) ? body.favGames : []).filter((g) => gameIds.includes(g)))].slice(0, 6);
  db.prepare(`INSERT INTO dating_profiles (user_id, birth_date, gender, show_me, looking_for, age_min, age_max, city, about, prompt, interests, fav_games, visible, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET gender=excluded.gender, show_me=excluded.show_me, looking_for=excluded.looking_for, age_min=excluded.age_min,
      age_max=excluded.age_max, city=excluded.city, about=excluded.about, prompt=excluded.prompt, interests=excluded.interests,
      fav_games=excluded.fav_games, visible=excluded.visible, updated_at=excluded.updated_at`)
    .run(user.id, birth, gender, showMe, lookingFor, ageMin, ageMax, text(body.city, 40), text(body.about, 300), text(body.prompt, 140),
      interests.join('|'), favGames.join('|'), body.visible === false ? 0 : 1, Date.now());
  return myProfile(user.id);
}

// The quick switches on your profile: open to dating, and whether you show up in Discover at all.
function setStatus(userId, body) {
  const p = getProfile(userId);
  if (!p) throw Object.assign(err('Set up your Discover profile first (18+)', 409), { needsProfile: true });
  const lookingFor = LOOKING.includes(body.lookingFor) ? body.lookingFor : p.looking_for;
  const visible = typeof body.visible === 'boolean' ? (body.visible ? 1 : 0) : p.visible;
  db.prepare('UPDATE dating_profiles SET looking_for=?, visible=?, updated_at=? WHERE user_id=?').run(lookingFor, visible, Date.now(), userId);
  return { lookingFor, visible: !!visible };
}

function addPhoto(userId, dataUrl) {
  const { mime, buf } = require('./media').decodeImage(dataUrl, 1_000_000);
  const key = crypto.randomBytes(12).toString('hex');
  // One profile picture: a new one replaces the old one.
  tx(() => {
    db.prepare('DELETE FROM profile_photos WHERE user_id=?').run(userId);
    db.prepare('INSERT INTO profile_photos (key, user_id, idx, mime, data, created_at) VALUES (?,?,?,?,?,?)').run(key, userId, 0, mime, buf, Date.now());
  });
  return photoKeys(userId);
}
function removePhoto(userId, key) {
  tx(() => {
    db.prepare('DELETE FROM profile_photos WHERE key=? AND user_id=?').run(String(key), userId);
    db.prepare('SELECT key FROM profile_photos WHERE user_id=? ORDER BY idx').all(userId)
      .forEach((r, i) => db.prepare('UPDATE profile_photos SET idx=? WHERE key=?').run(i, r.key));
  });
  return photoKeys(userId);
}
function makeMain(userId, key) {
  const keys = photoKeys(userId);
  if (!keys.includes(key)) throw err('Photo not found', 404);
  tx(() => [key, ...keys.filter((k) => k !== key)].forEach((k, i) => db.prepare('UPDATE profile_photos SET idx=? WHERE key=?').run(i, k)));
  return photoKeys(userId);
}
function photo(key) {
  return db.prepare('SELECT p.mime, p.data FROM profile_photos p JOIN users u ON u.id=p.user_id WHERE p.key=? AND u.banned=0').get(String(key));
}

// The card other people see.
function card(u, p, viewer) {
  const vp = viewer && getProfile(viewer);
  const mine = vp ? list(vp.fav_games) : [], myInt = vp ? list(vp.interests) : [];
  const games = list(p.fav_games), interests = list(p.interests);
  const wins = db.prepare('SELECT COUNT(*) AS n FROM entries WHERE user_id=? AND rank=1').get(u.id).n;
  return { id: u.id, username: u.username || u.wallet.slice(0, 4) + '…', avatar: u.avatar, holder: !!u.is_holder, age: ageOf(p.birth_date),
    gender: p.gender, lookingFor: p.looking_for, city: p.city, about: p.about, prompt: p.prompt, interests, favGames: games,
    sharedGames: games.filter((g) => mine.includes(g)), sharedInterests: interests.filter((i) => myInt.includes(i)),
    photos: photoKeys(u.id), cupWins: wins };
}

function compatible(me, them, mode) {
  if (!modesOf(me.looking_for).includes(mode) || !modesOf(them.looking_for).includes(mode)) return false;
  const myAge = ageOf(me.birth_date), theirAge = ageOf(them.birth_date);
  if (theirAge < me.age_min || theirAge > me.age_max) return false;
  if (mode === 'dating') {
    if (myAge < them.age_min || myAge > them.age_max) return false;
    if (!wants(me.show_me, them.gender) || !wants(them.show_me, me.gender)) return false;
  }
  return true;
}

function deck(userId, mode, { online = new Set(), limit = 20 } = {}) {
  const me = getProfile(userId);
  if (!me) throw err('Create your profile first');
  if (!modesOf(me.looking_for).includes(mode)) mode = modesOf(me.looking_for)[0];
  const rows = db.prepare(`SELECT u.*, p.* FROM dating_profiles p JOIN users u ON u.id=p.user_id
    WHERE p.visible=1 AND u.banned=0 AND u.id<>?
      AND NOT EXISTS (SELECT 1 FROM swipes s WHERE s.user_id=? AND s.target_id=u.id)
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.user_id=? AND b.target_id=u.id) OR (b.user_id=u.id AND b.target_id=?))
    ORDER BY p.updated_at DESC LIMIT 500`).all(userId, userId, userId, userId);
  const likedMe = new Map(db.prepare("SELECT user_id, dir FROM swipes WHERE target_id=? AND dir IN ('like','super')").all(userId).map((r) => [r.user_id, r.dir]));
  return { mode, cards: rows.filter((r) => ageOf(r.birth_date) >= 18 && compatible(me, r, mode)).map((r) => {
    const c = card(r, r, userId);
    // Ranking: shared games and interests first, people online now, people who already liked you, then some randomness.
    const score = c.sharedGames.length * 3 + c.sharedInterests.length * 2 + (online.has(r.id) ? 3 : 0) + (likedMe.has(r.id) ? 2 : 0) + (c.photos.length ? 1 : 0) + Math.random() * 2;
    return { ...c, online: online.has(r.id), superLikedYou: likedMe.get(r.id) === 'super', score };
  }).sort((a, b) => b.score - a.score).slice(0, limit).map(({ score, ...c }) => c) };
}

function usage(userId) {
  const since = Date.now() - 864e5;
  const r = db.prepare("SELECT SUM(dir='like') AS likes, SUM(dir='super') AS supers FROM swipes WHERE user_id=? AND created_at>?").get(userId, since);
  return { likes: r.likes || 0, supers: r.supers || 0 };
}

function swipe(userId, targetId, dir, mode) {
  if (!['like', 'pass', 'super'].includes(dir)) throw err('Bad swipe');
  if (!['friends', 'dating'].includes(mode)) throw err('Bad mode');
  targetId = Number(targetId);
  if (targetId === userId) throw err("That's you");
  const me = getProfile(userId), them = getProfile(targetId);
  if (!me) throw err('Create your profile first');
  if (!them || !them.visible || isBlocked(userId, targetId)) throw err('Profile not available', 404);
  if (!compatible(me, them, mode)) throw err('Profile not available', 404);
  const u = usage(userId);
  if (dir === 'like' && u.likes >= LIMITS.likesPerDay) throw err('Out of likes for today. Come back tomorrow ❤️');
  if (dir === 'super' && u.supers >= LIMITS.supersPerDay) throw err('Out of super likes for today');
  return tx(() => {
    const r = db.prepare('INSERT OR IGNORE INTO swipes (user_id, target_id, dir, mode, created_at) VALUES (?,?,?,?,?)').run(userId, targetId, dir, mode, Date.now());
    if (!r.changes || dir === 'pass') return { match: null, fresh: !!r.changes };
    const back = db.prepare("SELECT 1 FROM swipes WHERE user_id=? AND target_id=? AND dir IN ('like','super')").get(targetId, userId);
    if (!back) return { match: null, fresh: true };
    const [a, b] = pair(userId, targetId);
    db.prepare('INSERT INTO matches (a, b, mode, created_at) VALUES (?,?,?,?) ON CONFLICT(a,b) DO UPDATE SET ended_by=NULL, mode=excluded.mode, created_at=excluded.created_at').run(a, b, mode, Date.now());
    const m = db.prepare('SELECT * FROM matches WHERE a=? AND b=?').get(a, b);
    return { match: { id: m.id, mode, room: `dm:${a}-${b}` }, fresh: true };
  });
}

function matchesOf(userId) {
  return db.prepare(`SELECT m.*, CASE WHEN m.a=? THEN m.b ELSE m.a END AS other FROM matches m
    WHERE (m.a=? OR m.b=?) AND m.ended_by IS NULL ORDER BY m.created_at DESC LIMIT 200`).all(userId, userId, userId)
    .filter((m) => !isBlocked(userId, m.other))
    .map((m) => {
      const u = db.prepare('SELECT * FROM users WHERE id=? AND banned=0').get(m.other);
      const p = getProfile(m.other);
      if (!u || !p) return null;
      const room = `dm:${m.a}-${m.b}`;
      const last = db.prepare('SELECT text, user_id, created_at FROM messages WHERE room=? ORDER BY id DESC LIMIT 1').get(room);
      return { id: m.id, mode: m.mode, createdAt: m.created_at, room, user: card(u, p, userId),
        last: last ? { text: last.text, mine: last.user_id === userId, createdAt: last.created_at } : null };
    }).filter(Boolean);
}

function unmatch(userId, otherId) {
  const [a, b] = pair(userId, Number(otherId));
  db.prepare('UPDATE matches SET ended_by=? WHERE a=? AND b=?').run(userId, a, b);
  return { ok: true };
}
function block(userId, targetId) {
  targetId = Number(targetId);
  if (!targetId || targetId === userId) throw err('Bad user');
  tx(() => {
    db.prepare('INSERT OR IGNORE INTO blocks (user_id, target_id, created_at) VALUES (?,?,?)').run(userId, targetId, Date.now());
    unmatch(userId, targetId);
  });
  return { ok: true };
}

module.exports = { setStatus, myProfile, saveProfile, addPhoto, removePhoto, makeMain, photo, deck, swipe, matchesOf, unmatch, block, isBlocked, ageOf, compatible, card, getProfile, LIMITS, INTERESTS };
