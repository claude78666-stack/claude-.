const path = require('path');
const crypto = require('crypto');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const config = require('./config');
const { db, tx, adjust } = require('./db');
const auth = require('./auth');
const fair = require('./fair');
const games = require('./games');
const tourn = require('./tournaments');
const price = require('./price');
const wallet = require('./wallet');
const accounts = require('./accounts');
const gifts = require('./gifts');
const hosted = require('./hosted');
const { createCrash } = require('./crash');
const { createColors } = require('./colors');
const payouts = require('./payouts');
const dating = require('./dating');
const social = require('./social');

const app = express();
const server = http.createServer(app);
// Messages over a socket are small (chat, video call setup); 100 KB is plenty and keeps floods cheap.
const io = new Server(server, { maxHttpBufferSize: 1e5 });

// Last line of defence: an unexpected error is logged, and the server keeps serving everyone else.
// (Known risky spots, like socket handlers, game rounds and tournament settling, already catch their own errors.)
if (!process.listenerCount('unhandledRejection')) {
  process.on('unhandledRejection', (e) => console.error('Unhandled promise rejection:', e));
  process.on('uncaughtException', (e) => console.error('Uncaught error:', e));
}

app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);
// The visitor's IP, for rate limits and anti-farming. X-Forwarded-For is only believed from trusted proxies.
const clientIp = (req) => (config.cloudflare && req.headers['cf-connecting-ip']) || req.ip;
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=()',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  });
  // Browsers that reached the site over HTTPS keep using HTTPS for it.
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') res.set('Strict-Transport-Security', 'max-age=15552000');
  next();
});
app.use(express.json({ limit: '2mb' }));

// API rate limit, per logged-in session and per IP. Logged-in players are counted on their own, so many
// friends behind one home or office connection don't use up each other's allowance; the per-IP cap is
// higher and stops one machine from flooding. Media (photos, videos) has its own, looser budget.
const hits = new Map();
const over = (key, max, now) => {
  const h = hits.get(key) || { n: 0, t: now };
  if (now - h.t > 10000) { h.n = 0; h.t = now; }
  h.n++; hits.set(key, h);
  return h.n > max;
};
app.use('/api', (req, res, next) => {
  const now = Date.now(), ip = clientIp(req);
  const media = /^\/(photos|stories\/media|post-images|reels\/media)\//.test(req.path);
  if (media) return over('m:' + ip, 600, now) ? res.status(429).end() : next();
  const tok = String(req.headers.authorization || '').slice(7);
  if ((tok && over('u:' + tok.slice(-24), 150, now)) || over('ip:' + ip, tok ? 1500 : 200, now)) return res.status(429).json({ error: 'Slow down a little' });
  next();
});
setInterval(() => hits.clear(), 60000).unref();
// Per-player limit for one kind of action, e.g. limit('follow', 30, 60e3) = 30 follows a minute.
const actionHits = new Map();
const limit = (name, max, windowMs) => (req, res, next) => {
  const key = name + ':' + (req.user ? req.user.id : clientIp(req)), now = Date.now();
  const t = (actionHits.get(key) || []).filter((x) => now - x < windowMs);
  if (t.length >= max) return res.status(429).json({ error: 'You are doing that too often. Try again in a bit.' });
  t.push(now); actionHits.set(key, t); next();
};
setInterval(() => { const now = Date.now(); for (const [k, t] of actionHits) if (!t.some((x) => now - x < 3600e3)) actionHits.delete(k); }, 300e3).unref();

const wrap = (fn) => async (req, res) => {
  try { res.json(await fn(req, res)); }
  catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong' }); if (!e.status) console.error(e); }
};

function countryOf(req) {
  const c = String(req.headers[config.countryHeader] || '').toUpperCase();
  const region = String(req.headers['cf-region-code'] || '').toUpperCase();
  if (c && config.paidBlockedCountries.includes(`${c}-${region}`)) return `${c}-${region}`;
  return c || null;
}

const shortWallet = (w) => (/^(DEMO|MAIL)/.test(w) ? '' : w.slice(0, 4) + '…' + w.slice(-4));
const displayName = (u) => u.username || shortWallet(u.wallet) || 'player' + u.id;
const NOTE_MS = 24 * 3600 * 1000;
function photoOf(userId) {
  const ph = db.prepare('SELECT key FROM profile_photos WHERE user_id=? ORDER BY idx LIMIT 1').get(userId);
  return ph ? '/api/photos/' + ph.key : null;
}
function publicUser(u) {
  return { id: u.id, username: displayName(u), avatar: u.avatar, bio: u.bio, holder: !!u.is_holder, wallet: shortWallet(u.wallet), photo: photoOf(u.id),
    note: u.note && u.note_at > Date.now() - NOTE_MS ? u.note : null };
}
function me(u) {
  return { ...publicUser(u), fullWallet: accounts.hasWallet(u) ? u.wallet : null, hasWallet: accounts.hasWallet(u), email: accounts.maskEmail(u.email), phone: accounts.maskPhone(u.phone), hasPassword: !!u.pass_hash, hasUsername: !!u.username, chips: u.chips, tokenBalance: u.token_balance, tokenUsd: price.get()?.usd ?? null,
    admin: auth.isAdmin(u), nextBonusAt: u.last_bonus + 24 * 3600 * 1000 };
}

const BLOCKED = (process.env.BLOCKED_WORDS || '').split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
function clean(text, max) {
  if (typeof text !== 'string' && typeof text !== 'number') text = ''; // objects/arrays from a crafted request are treated as empty
  let t = String(text).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max);
  for (const w of BLOCKED) t = t.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '***');
  return t;
}

// ---------- config & auth ----------
// QR code on the landing page: scan with a phone camera to open the site (and its "Open in Phantom" buttons).
// The address comes from PUBLIC_URL in production, so the code always points at the real site.
const qrCache = new Map();
app.get('/qr.svg', async (req, res, next) => {
  try {
    const url = auth.siteOrigin(req.headers.host, req.protocol).origin + '/?connect=1';
    if (!qrCache.has(url)) {
      if (qrCache.size > 20) qrCache.clear();
      qrCache.set(url, await require('qrcode').toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0e0a1f', light: '#ffffff' } }));
    }
    res.set({ 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' }).send(qrCache.get(url));
  } catch (e) { next(e); }
});
app.get('/api/config', (req, res) => res.json({
  appName: config.appName, tokenSymbol: config.tokenSymbol, tokenMint: config.tokenMint, demoLogin: config.demoLogin, platformFeePct: config.platformFeePct, hostFeePct: config.hosted.feePct,
  paidMode: config.paidMode, payoutsLive: payouts.enabled(), explorer: process.env.EXPLORER_TX_URL || 'https://solscan.io/tx/', paidAvailableHere: config.testMoney || (config.paidMode && !!countryOf(req) && !config.paidBlockedCountries.includes(countryOf(req))),
  testTokens: config.testMoney, giftFeePct: config.gifts.feePct, partyMax: config.partyMax,
}));
// Video-call relay servers (STUN/TURN). A TURN password lets anyone use your relay, so only logged-in players get it.
const ICE_SERVERS = (() => {
  try { const v = JSON.parse(process.env.ICE_SERVERS || 'null'); if (Array.isArray(v) && v.length) return v; } catch { console.error('ICE_SERVERS is not valid JSON: using the free STUN server only'); }
  return [{ urls: 'stun:stun.l.google.com:19302' }];
})();
app.get('/api/ice', auth.requireUser, (req, res) => res.set('Cache-Control', 'no-store').json({ iceServers: ICE_SERVERS }));
app.get('/api/auth/nonce', wrap((req) => auth.newNonce(req.query.wallet, req.headers.host, req.protocol)));
app.post('/api/auth/verify', wrap(async (req) => {
  const wallet = auth.verifyLogin(req.body || {});
  const u = auth.userForWallet(wallet);
  if (u.banned) throw Object.assign(new Error('This account is banned'), { status: 403 });
  await auth.refreshHolder(u, { force: true });
  return { token: auth.createSession(u.id), me: me(db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) };
}));
// Email accounts: the main way in. A wallet is optional and can be linked later.
const grantTestTokens = (u) => { if (config.testMoney && config.demoTokens > 0 && u.token_balance < config.demoTokens / 20) adjust(u.id, 'token', config.demoTokens - u.token_balance, 'demo_tokens', null); };
const session = (u) => ({ token: auth.createSession(u.id), me: me(db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) });
app.post('/api/auth/signup', wrap(async (req) => { const u = await accounts.signup(req.body, { ip: clientIp(req) }); grantTestTokens(u); return session(u); }));
app.post('/api/auth/login', wrap(async (req) => { const u = await accounts.login(req.body, { ip: clientIp(req) }); grantTestTokens(u); return session(u); }));
app.post('/api/auth/password', auth.requireUser, wrap((req) => accounts.changePassword(req.user, req.body, auth.tokenHash(String(req.headers.authorization || '').slice(7)))));
app.post('/api/auth/link-wallet', auth.requireUser, wrap(async (req) => {
  const w = auth.verifyLogin(req.body || {});
  const u = accounts.linkWallet(req.user, w);
  await auth.refreshHolder(u, { force: true });
  return me(db.prepare('SELECT * FROM users WHERE id=?').get(u.id));
}));
app.post('/api/auth/demo', limit('demo', 60, 3600e3), wrap((req) => {
  if (!config.demoLogin) throw Object.assign(new Error('Demo login is off'), { status: 403 });
  const name = clean(req.body.name, 20).replace(/[^a-zA-Z0-9_]/g, '') || 'guest' + Math.floor(Math.random() * 1e4);
  const u = auth.userForWallet('DEMO' + name.padEnd(8, '0'));
  if (!u.username) { try { claimUsername(u.id, name); } catch { /* taken: they pick one on first login */ } }
  // Demo accounts play tournaments with test tokens (no real money); topped up whenever they run low.
  if (config.testMoney && config.demoTokens > 0 && u.token_balance < config.demoTokens / 20) adjust(u.id, 'token', config.demoTokens - u.token_balance, 'demo_tokens', null);
  return { token: auth.createSession(u.id), me: me(db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) };
}));
app.post('/api/auth/logout', auth.requireUser, wrap(async (req) => {
  const token = req.headers.authorization.slice(7);
  auth.endSession(token);
  // close this device's live connection too
  for (const s of await io.in('user:' + req.user.id).fetchSockets()) if (s.data.session === auth.tokenHash(token)) s.disconnect(true);
  return { ok: true };
}));

// ---------- usernames: one per wallet, forever ----------
const { RESERVED_NAMES } = accounts;
function claimUsername(userId, name) {
  const n = String(name || '').trim();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(n)) throw Object.assign(new Error('Username: 3–20 letters, numbers or _'), { status: 400 });
  if (RESERVED_NAMES.test(n) && !config.demoLogin) throw Object.assign(new Error('That username is reserved'), { status: 400 });
  return tx(() => {
    const u = db.prepare('SELECT username FROM users WHERE id=?').get(userId);
    if (u.username) throw Object.assign(new Error('Your username is permanent and can\'t be changed'), { status: 400 });
    if (db.prepare('SELECT 1 FROM usernames WHERE name_lower=?').get(n.toLowerCase())) throw Object.assign(new Error('That username is taken'), { status: 400 });
    db.prepare('INSERT INTO usernames (name_lower, user_id, created_at) VALUES (?,?,?)').run(n.toLowerCase(), userId, Date.now());
    db.prepare('UPDATE users SET username=? WHERE id=?').run(n, userId);
    return n;
  });
}

// ---------- profile ----------
app.get('/api/me', auth.requireUser, wrap(async (req) => { await auth.refreshHolder(req.user); return me(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)); }));
app.patch('/api/me', auth.requireUser, wrap((req) => {
  const { username, avatar, bio, note } = req.body;
  if (note != null) { const n = clean(note, 60); db.prepare('UPDATE users SET note=?, note_at=? WHERE id=?').run(n || null, n ? Date.now() : null, req.user.id); }
  if (username != null && String(username).trim() !== '') {
    const current = db.prepare('SELECT username FROM users WHERE id=?').get(req.user.id).username;
    if (current) {
      if (String(username).trim().toLowerCase() !== current.toLowerCase()) throw Object.assign(new Error('Your username is permanent and can\'t be changed'), { status: 400 });
    } else claimUsername(req.user.id, String(username).trim());
  }
  if (avatar != null) db.prepare('UPDATE users SET avatar=? WHERE id=?').run([...String(avatar)].slice(0, 2).join('') || '😎', req.user.id);
  if (bio != null) db.prepare('UPDATE users SET bio=? WHERE id=?').run(clean(bio, 160), req.user.id);
  return me(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id));
}));
app.post('/api/bonus', auth.requireUser, wrap((req) => {
  const u = req.user;
  if (Date.now() < u.last_bonus + 24 * 3600 * 1000) throw Object.assign(new Error('Come back tomorrow for your next bonus'), { status: 400 });
  tx(() => { adjust(u.id, 'chips', config.dailyBonus, 'daily_bonus'); db.prepare('UPDATE users SET last_bonus=? WHERE id=?').run(Date.now(), u.id); });
  return me(db.prepare('SELECT * FROM users WHERE id=?').get(u.id));
}));
for (const sql of ['ALTER TABLE users ADD COLUMN note TEXT', 'ALTER TABLE users ADD COLUMN note_at INTEGER']) { try { db.exec(sql); } catch { /* already there */ } }

// Play streak: days in a row (UTC) with at least one game or tournament round. Alive if you played today or yesterday.
function playStreak(userId, now = Date.now()) {
  const days = db.prepare(`SELECT DISTINCT d FROM (SELECT created_at / 86400000 AS d FROM plays WHERE user_id=? AND created_at > ?
      UNION SELECT started_at / 86400000 AS d FROM entries WHERE user_id=? AND started_at > ?) ORDER BY d DESC`).all(userId, now - 400 * 864e5, userId, now - 400 * 864e5).map((r) => Math.floor(r.d));
  const today = Math.floor(now / 864e5);
  if (!days.length || days[0] < today - 1) return { days: 0, playedToday: false };
  let n = 1;
  while (n < days.length && days[n] === days[0] - n) n++;
  return { days: n, playedToday: days[0] === today };
}
// Game history for the profile's Games tab: recent rounds, tournaments joined, and per-game totals.
app.get('/api/users/:id/games', auth.requireUser, wrap((req) => {
  const u = db.prepare('SELECT id, banned FROM users WHERE id=?').get(Number(req.params.id));
  if (!u || u.banned || (u.id !== req.user.id && dating.isBlocked(req.user.id, u.id))) throw Object.assign(new Error('User not found'), { status: 404 });
  const mine = u.id === req.user.id;
  const recent = db.prepare('SELECT id, game, bet, payout, created_at FROM plays WHERE user_id=? ORDER BY id DESC LIMIT 30').all(u.id)
    .map((r) => ({ id: r.id, game: r.game, bet: r.bet, payout: r.payout, at: r.created_at }));
  const tournaments = db.prepare(`SELECT t.id, t.kind, t.game, t.title, t.currency, t.entry_fee, t.status, t.prize_currency, t.invite_code, t.host_id, t.created_at,
      e.rank, e.prize, e.started_at, (SELECT COUNT(*) FROM entries x WHERE x.tournament_id = t.id) AS players
      FROM entries e JOIN tournaments t ON t.id = e.tournament_id WHERE e.user_id=? AND t.status <> 'cancelled' ORDER BY COALESCE(e.started_at, t.created_at) DESC LIMIT 30`).all(u.id)
    .map((t) => ({ id: t.id, kind: t.kind, game: t.game, title: t.title, status: t.status, players: t.players, rank: t.rank, prize: t.prize,
      unit: t.kind === 'freeroll' || t.kind === 'hosted' ? t.prize_currency : t.currency, entry: t.entry_fee, at: t.started_at || t.created_at,
      hosted: t.host_id === u.id, open: !t.invite_code || mine || t.host_id === req.user.id }));
  const perGame = db.prepare('SELECT game, COUNT(*) AS plays, SUM(CASE WHEN payout > bet THEN 1 ELSE 0 END) AS wins, SUM(payout - bet) AS net FROM plays WHERE user_id=? GROUP BY game ORDER BY plays DESC LIMIT 12').all(u.id);
  return { recent, tournaments, perGame, streak: playStreak(u.id) };
}));

app.get('/api/users/:id', auth.requireUser, wrap((req) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(Number(req.params.id));
  if (!u || u.banned || (u.id !== req.user.id && dating.isBlocked(req.user.id, u.id))) throw Object.assign(new Error('User not found'), { status: 404 });
  const stats = db.prepare('SELECT COUNT(*) AS plays, SUM(CASE WHEN payout > bet THEN 1 ELSE 0 END) AS wins, COALESCE(MAX(payout - bet),0) AS bestWin FROM plays WHERE user_id=?').get(u.id);
  stats.wins = stats.wins || 0;
  const t = db.prepare('SELECT COUNT(*) AS played, SUM(CASE WHEN rank=1 THEN 1 ELSE 0 END) AS wins FROM entries WHERE user_id=? AND rank IS NOT NULL').get(u.id);
  const mine = u.id === req.user.id;
  return { ...publicUser(u), stats: { ...stats, tournaments: t.played, tournamentWins: t.wins || 0 }, playStreak: playStreak(u.id),
    // Snapchat-style 🔥 streaks: all of yours on your own profile, or the one you share with this person.
    streaks: mine ? social.streaksOf(u.id).map((s) => ({ ...s, user: { ...s.user, photo: photoOf(s.user.id) } })) : undefined,
    streakWithMe: mine ? undefined : social.streakWith(req.user.id, u.id),
    followers: db.prepare('SELECT COUNT(*) AS n FROM follows WHERE followee=?').get(u.id).n,
    following: db.prepare('SELECT COUNT(*) AS n FROM follows WHERE follower=?').get(u.id).n,
    isFollowing: !!db.prepare('SELECT 1 FROM follows WHERE follower=? AND followee=?').get(req.user.id, u.id),
    posts: feed(req.user.id, { userId: u.id }) };
}));
app.post('/api/users/:id/follow', auth.requireUser, limit('follow', 30, 60e3), wrap((req) => {
  const id = Number(req.params.id);
  if (id === req.user.id) throw Object.assign(new Error("You can't follow yourself"), { status: 400 });
  const r = db.prepare('DELETE FROM follows WHERE follower=? AND followee=?').run(req.user.id, id);
  if (!r.changes) db.prepare('INSERT INTO follows (follower, followee) VALUES (?,?)').run(req.user.id, id);
  return { following: !r.changes };
}));
app.get('/api/leaderboard', auth.requireUser, wrap(() => ({
  chips: db.prepare('SELECT * FROM users WHERE banned=0 ORDER BY chips DESC LIMIT 20').all().map((u) => ({ ...publicUser(u), value: u.chips })),
  tournaments: db.prepare('SELECT u.*, COUNT(*) AS wins FROM entries e JOIN users u ON u.id=e.user_id WHERE e.rank=1 AND u.banned=0 GROUP BY u.id ORDER BY wins DESC LIMIT 20').all().map((u) => ({ ...publicUser(u), value: u.wins })),
})));
// People to invite to a call or to follow back: who you follow, who follows you, and your matches.
app.get('/api/people', auth.requireUser, wrap((req) => {
  const me = req.user.id;
  const rows = db.prepare(`SELECT u.*, EXISTS(SELECT 1 FROM follows f WHERE f.follower=? AND f.followee=u.id) AS following FROM users u WHERE u.banned=0 AND u.id<>? AND (
      u.id IN (SELECT followee FROM follows WHERE follower=?) OR u.id IN (SELECT follower FROM follows WHERE followee=?)
      OR u.id IN (SELECT CASE WHEN a=? THEN b ELSE a END FROM matches WHERE (a=? OR b=?) AND ended_by IS NULL)) LIMIT 200`).all(me, me, me, me, me, me, me);
  const people = rows.filter((u) => !dating.isBlocked(me, u.id)).map((u) => ({ ...publicUser(u), following: !!u.following }));
  // Suggestions: active people you don't follow yet.
  const known = new Set([me, ...people.map((p) => p.id)]);
  const suggested = db.prepare('SELECT u.* FROM users u WHERE u.banned=0 AND u.username IS NOT NULL ORDER BY u.id DESC LIMIT 60').all()
    .filter((u) => !known.has(u.id) && !dating.isBlocked(me, u.id)).slice(0, 12).map((u) => ({ ...publicUser(u), following: false }));
  return { people, suggested };
}));
app.get('/api/search', auth.requireUser, wrap((req) => db.prepare("SELECT * FROM users WHERE banned=0 AND username LIKE ? LIMIT 10").all('%' + String(req.query.q || '').replace(/[%_]/g, '') + '%')
  .map((u) => ({ ...publicUser(u), following: !!db.prepare('SELECT 1 FROM follows WHERE follower=? AND followee=?').get(req.user.id, u.id) }))));

// ---------- feed ----------
db.exec('CREATE TABLE IF NOT EXISTS saves (post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (post_id, user_id))');
// Extra data for special posts, as JSON: a win's game and multiplier (challenge cards), or a poll's options.
try { db.exec('ALTER TABLE posts ADD COLUMN meta TEXT'); } catch { /* already there */ }
db.exec('CREATE TABLE IF NOT EXISTS poll_votes (post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, choice INTEGER NOT NULL, PRIMARY KEY (post_id, user_id))');
const TAG_RE = /(^|[^\w&#])#([A-Za-z][A-Za-z0-9_]{1,29})\b/g;
const tagsOf = (text) => [...new Set([...String(text || '').matchAll(TAG_RE)].map((m) => m[2].toLowerCase()))];
function pollOf(p, viewerId) {
  let meta = null; try { meta = p.meta ? JSON.parse(p.meta) : null; } catch { /* ignore bad data */ }
  if (!meta) return {};
  if (p.kind === 'poll' && Array.isArray(meta.options)) {
    const counts = meta.options.map(() => 0);
    for (const v of db.prepare('SELECT choice, COUNT(*) AS n FROM poll_votes WHERE post_id=? GROUP BY choice').all(p.id)) if (counts[v.choice] != null) counts[v.choice] = v.n;
    const mine = db.prepare('SELECT choice FROM poll_votes WHERE post_id=? AND user_id=?').get(p.id, viewerId);
    return { poll: { options: meta.options.map((text, i) => ({ text, votes: counts[i] })), total: counts.reduce((a, b) => a + b, 0), voted: mine ? mine.choice : null } };
  }
  if (p.kind === 'win' && meta.game) return { challenge: meta };
  return {};
}
function feed(viewerId, { userId, following, friends, saved, before, reels, tag, ids } = {}) {
  const where = ['p.hidden = 0', 'u.banned = 0'], args = [];
  if (userId) { where.push('p.user_id = ?'); args.push(userId); }
  if (following) { where.push('(p.user_id IN (SELECT followee FROM follows WHERE follower = ?) OR p.user_id = ?)'); args.push(viewerId, viewerId); }
  if (friends) { where.push('p.user_id IN (SELECT followee FROM follows WHERE follower = ?)'); args.push(viewerId); }
  if (saved) { where.push('p.id IN (SELECT post_id FROM saves WHERE user_id = ?)'); args.push(viewerId); }
  if (before) { where.push('p.id < ?'); args.push(Number(before)); }
  if (reels) where.push('p.video IS NOT NULL');
  if (tag) { where.push("p.text LIKE ? ESCAPE '\\'"); args.push('%#' + tag + '%'); }
  if (ids) { where.push(`p.id IN (${ids.map(() => '?').join(',') || 'NULL'})`); args.push(...ids); }
  return db.prepare(`SELECT p.*, u.username, u.wallet, u.avatar, u.is_holder,
      (SELECT key FROM profile_photos pp WHERE pp.user_id=p.user_id ORDER BY idx LIMIT 1) AS photo,
      (SELECT COUNT(*) FROM likes l WHERE l.post_id=p.id) AS likes,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id=p.id) AS comments,
      EXISTS(SELECT 1 FROM likes l WHERE l.post_id=p.id AND l.user_id=?) AS liked,
      EXISTS(SELECT 1 FROM saves s WHERE s.post_id=p.id AND s.user_id=?) AS saved,
      EXISTS(SELECT 1 FROM follows f WHERE f.follower=? AND f.followee=p.user_id) AS following
    FROM posts p JOIN users u ON u.id = p.user_id WHERE ${where.join(' AND ')} ORDER BY p.id DESC LIMIT 20`).all(viewerId, viewerId, viewerId, ...args)
    .filter((p) => p.user_id === viewerId || !dating.isBlocked(viewerId, p.user_id))
    .filter((p) => !tag || tagsOf(p.text).includes(tag))
    .map((p) => ({ id: p.id, text: p.text, image: p.image, video: p.video ? '/api/reels/media/' + p.video : null, kind: p.kind, createdAt: p.created_at, ...pollOf(p, viewerId),
      likes: p.likes, comments: p.comments, liked: !!p.liked, saved: !!p.saved, following: !!p.following,
      user: { id: p.user_id, username: p.username || shortWallet(p.wallet), avatar: p.avatar, holder: !!p.is_holder, photo: p.photo ? '/api/photos/' + p.photo : null } }));
}
const tagParam = (q) => { const t = String(q || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30); return t.length >= 2 ? t : null; };
app.get('/api/feed', auth.requireUser, wrap((req) => feed(req.user.id, { following: req.query.scope === 'following', before: req.query.before, tag: tagParam(req.query.tag) })));

// Cards that sit between posts: cups you can join, fresh results, suggested reels, friends' open video rooms.
app.get('/api/feed/extras', auth.requireUser, wrap((req) => {
  const me = req.user.id;
  const all = tourn.list(me);
  const cups = all.filter((t) => (t.status === 'live' || t.status === 'open') && !t.joined && t.playerCount < t.maxPlayers && (config.freeTournaments ? t.kind === 'freeroll' || t.kind === 'hosted' : true))
    .sort((a, b) => b.playerCount - a.playerCount).slice(0, 2)
    .map((t) => ({ id: t.id, kind: t.kind, game: t.game, gameName: t.gameName, title: t.title || null, players: t.playerCount, max: t.maxPlayers, endsAt: t.endsAt, entry: t.entryFee, entryUsd: t.entryUsd, prize: t.kind === 'skill' ? t.fullPool : t.prizePool, unit: t.prizeCurrency === 'token' ? '$' + config.tokenSymbol : 'chips' }));
  const results = all.filter((t) => t.status === 'settled' && t.playerCount >= 2).slice(0, 2)
    .map((t) => ({ id: t.id, kind: t.kind, game: t.game, gameName: t.gameName, title: t.title || null, players: t.playerCount, unit: t.prizeCurrency === 'token' ? '$' + config.tokenSymbol : 'chips',
      top: t.players.filter((p) => p.rank && p.rank <= 3).sort((a, b) => a.rank - b.rank).map((p) => ({ userId: p.userId, username: p.username, avatar: p.avatar, rank: p.rank, prize: p.prize })) }))
    .filter((r) => r.top.length);
  const reels = feed(me, { reels: true }).filter((p) => p.user.id !== me).slice(0, 8).map((p) => ({ id: p.id, video: p.video, user: p.user, likes: p.likes }));
  return { cups, results, reels, rooms: openRooms(me) };
}));

// Explore: the most liked and talked-about posts of the last 2 weeks, plus trending hashtags.
app.get('/api/explore', auth.requireUser, wrap((req) => {
  const since = Date.now() - 14 * 864e5;
  const rows = db.prepare(`SELECT p.id, p.text, (SELECT COUNT(*) FROM likes l WHERE l.post_id=p.id) * 2 + (SELECT COUNT(*) FROM comments c WHERE c.post_id=p.id) * 3 AS heat
    FROM posts p JOIN users u ON u.id=p.user_id WHERE p.hidden=0 AND u.banned=0 AND p.created_at>? ORDER BY heat DESC, p.id DESC LIMIT 300`).all(since);
  const tags = new Map();
  for (const r of rows) for (const t of tagsOf(r.text)) tags.set(t, (tags.get(t) || 0) + 1);
  const ids = rows.slice(0, 30).map((r) => r.id);
  const order = new Map(ids.map((id, i) => [id, i]));
  const byId = [];
  for (let i = 0; i < ids.length; i += 20) byId.push(...feed(req.user.id, { ids: ids.slice(i, i + 20) }));
  return { tags: [...tags].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([tag, posts]) => ({ tag, posts })), posts: byId.sort((a, b) => order.get(a.id) - order.get(b.id)) };
}));

// Polls: one vote each; you can change it.
app.post('/api/posts/:id/vote', auth.requireUser, wrap((req) => {
  const p = db.prepare("SELECT * FROM posts WHERE id=? AND hidden=0 AND kind='poll'").get(Number(req.params.id));
  if (!p || dating.isBlocked(req.user.id, p.user_id)) throw Object.assign(new Error('Poll not found'), { status: 404 });
  const n = JSON.parse(p.meta).options.length, choice = Number(req.body.choice);
  if (!Number.isInteger(choice) || choice < 0 || choice >= n) throw Object.assign(new Error('Pick one of the options'), { status: 400 });
  db.prepare('INSERT INTO poll_votes (post_id, user_id, choice) VALUES (?,?,?) ON CONFLICT(post_id, user_id) DO UPDATE SET choice=excluded.choice').run(p.id, req.user.id, choice);
  return pollOf(p, req.user.id).poll;
}));
app.get('/api/reels', auth.requireUser, wrap((req) => feed(req.user.id, { reels: true, friends: req.query.scope === 'friends', before: req.query.before })));
// The faces next to the Friends tab: people you follow with the newest reels.
app.get('/api/reels/friends', auth.requireUser, wrap((req) => db.prepare(`SELECT u.*, MAX(p.id) AS last FROM posts p JOIN users u ON u.id=p.user_id
    WHERE p.video IS NOT NULL AND p.hidden=0 AND u.banned=0 AND p.user_id IN (SELECT followee FROM follows WHERE follower=?) GROUP BY u.id ORDER BY last DESC LIMIT 6`).all(req.user.id)
  .filter((u) => !dating.isBlocked(req.user.id, u.id)).slice(0, 3).map(publicUser)));
// Saved posts and reels: private to you.
app.post('/api/posts/:id/save', auth.requireUser, wrap((req) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM posts WHERE id=? AND hidden=0').get(id)) throw Object.assign(new Error('Post not found'), { status: 404 });
  const r = db.prepare('DELETE FROM saves WHERE post_id=? AND user_id=?').run(id, req.user.id);
  if (!r.changes) db.prepare('INSERT INTO saves (post_id, user_id, created_at) VALUES (?,?,?)').run(id, req.user.id, Date.now());
  return { saved: !r.changes };
}));
app.get('/api/saved', auth.requireUser, wrap((req) => feed(req.user.id, { saved: true, before: req.query.before })));

// ---------- reels: short videos (MP4 / WebM / MOV, up to 20 MB, 60 s) ----------
// The video is uploaded first as raw bytes, then shared as a post with { video: key }.
db.exec('CREATE TABLE IF NOT EXISTS post_videos (key TEXT PRIMARY KEY, user_id INTEGER NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, used INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)');
try { db.exec('ALTER TABLE posts ADD COLUMN video TEXT'); } catch { /* already there */ }
const REELS = { maxBytes: 20 * 1024 * 1024, perDay: 10,
  // Storage guards so uploads can never fill the host's disk.
  maxTotalBytes: Number(process.env.REELS_MAX_TOTAL_MB || 300) * 1024 * 1024,
  minFreeBytes: Number(process.env.REELS_MIN_FREE_MB || 1024) * 1024 * 1024 };
const DB_DIR = require('path').dirname(require('path').resolve(process.env.DB_FILE && process.env.DB_FILE !== ':memory:' ? process.env.DB_FILE : require('path').join(__dirname, '..', 'data', 'x')));
function reelSpaceError(incoming) {
  // Drafts uploaded but never posted are cleared after an hour.
  db.prepare('DELETE FROM post_videos WHERE used=0 AND created_at<?').run(Date.now() - 3600e3);
  const total = db.prepare('SELECT COALESCE(SUM(length(data)),0) AS n FROM post_videos').get().n;
  if (total + incoming > REELS.maxTotalBytes) return 'Reels storage is full right now. Try again later.';
  try { const st = require('fs').statfsSync(DB_DIR); if (st.bavail * st.bsize - incoming < REELS.minFreeBytes) return 'Reels are paused: the server is low on space.'; } catch { /* statfs not available */ }
  return null;
}
function videoType(b) {
  if (b.length > 12 && b.subarray(4, 8).toString('latin1') === 'ftyp') return b.subarray(8, 10).toString('latin1') === 'qt' ? 'video/quicktime' : 'video/mp4';
  if (b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm';
  return null;
}
app.post('/api/reels/upload', auth.requireUser, express.raw({ type: () => true, limit: REELS.maxBytes }), wrap((req) => {
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) throw Object.assign(new Error('Pick a video'), { status: 400 });
  const mime = videoType(buf);
  if (!mime) throw Object.assign(new Error('Reels must be an MP4, MOV or WebM video'), { status: 400 });
  if (db.prepare('SELECT COUNT(*) AS n FROM post_videos WHERE user_id=? AND created_at>?').get(req.user.id, Date.now() - 864e5).n >= REELS.perDay) throw Object.assign(new Error(`Up to ${REELS.perDay} reels a day`), { status: 429 });
  const full = reelSpaceError(buf.length);
  if (full) throw Object.assign(new Error(full), { status: 507 });
  const key = crypto.randomBytes(16).toString('hex');
  db.prepare('INSERT INTO post_videos (key, user_id, mime, data, created_at) VALUES (?,?,?,?,?)').run(key, req.user.id, mime, buf, Date.now());
  return { key };
}));
// Served with Range support so phones can stream and seek.
app.get('/api/reels/media/:key', (req, res) => {
  // Only the requested piece of the video is read from the database (at most 2 MB per request),
  // so seeking or many viewers don't each load a whole 20 MB file into memory.
  const v = db.prepare('SELECT v.rowid AS rid, v.mime, length(v.data) AS size FROM post_videos v JOIN users u ON u.id=v.user_id WHERE v.key=? AND v.used=1 AND u.banned=0').get(String(req.params.key));
  if (!v) return res.status(404).end();
  const size = v.size, CHUNK = 2 * 1024 * 1024;
  res.set({ 'Content-Type': v.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=604800, immutable', 'X-Content-Type-Options': 'nosniff' });
  const part = (start, len) => { const r = db.prepare('SELECT substr(data, ?, ?) AS d FROM post_videos WHERE rowid=?').get(start + 1, len, v.rid).d; return Buffer.from(r.buffer, r.byteOffset, r.byteLength); };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (!m) {
    if (size <= CHUNK) return res.set('Content-Length', size).send(part(0, size));
    return res.status(206).set({ 'Content-Range': `bytes 0-${CHUNK - 1}/${size}`, 'Content-Length': CHUNK }).send(part(0, CHUNK));
  }
  let start = m[1] === '' ? size - Number(m[2]) : Number(m[1]);
  let end = m[1] === '' || m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (!(start >= 0 && start <= end && end < size)) return res.status(416).set('Content-Range', `bytes */${size}`).end();
  end = Math.min(end, start + CHUNK - 1);
  res.status(206).set({ 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 }).send(part(start, end - start + 1));
});
db.exec('CREATE TABLE IF NOT EXISTS post_images (key TEXT PRIMARY KEY, user_id INTEGER NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, created_at INTEGER NOT NULL)');
const POST_LIMITS = { gapMs: 10000, perDay: 40, imagesPerDay: 15 };
app.get('/api/post-images/:key', (req, res) => {
  const m = db.prepare('SELECT i.mime, i.data FROM post_images i JOIN users u ON u.id=i.user_id WHERE i.key=? AND u.banned=0').get(String(req.params.key));
  if (!m) return res.status(404).end();
  res.set({ 'Content-Type': m.mime, 'Cache-Control': 'public, max-age=604800, immutable', 'X-Content-Type-Options': 'nosniff' }).send(Buffer.from(m.data));
});
app.post('/api/posts', auth.requireUser, wrap((req) => {
  const last = db.prepare('SELECT created_at FROM posts WHERE user_id=? ORDER BY id DESC LIMIT 1').get(req.user.id);
  if (last && Date.now() - last.created_at < POST_LIMITS.gapMs) throw Object.assign(new Error('Slow down a little'), { status: 429 });
  if (db.prepare('SELECT COUNT(*) AS n FROM posts WHERE user_id=? AND created_at>?').get(req.user.id, Date.now() - 864e5).n >= POST_LIMITS.perDay) throw Object.assign(new Error('Daily post limit reached'), { status: 429 });
  let { text, image, playId, video, poll } = req.body, kind = 'post', meta = null;
  text = clean(text, 1000);
  if (playId) {
    const p = db.prepare('SELECT * FROM plays WHERE id=? AND user_id=?').get(Number(playId), req.user.id);
    if (!p) throw Object.assign(new Error('Play not found'), { status: 404 });
    const name = (games.CATALOG.find((g) => g.id === p.game) || {}).name || p.game;
    kind = 'win';
    meta = { game: p.game, gameName: name, mult: Math.floor((p.payout / p.bet) * 100) / 100, profit: p.payout - p.bet };
    text = `${text ? text + '\n\n' : ''}🏆 Won ${(p.payout - p.bet).toLocaleString('en-US')} chips on ${name} (${(p.payout / p.bet).toFixed(2)}x). Provably fair: nonce ${p.nonce}, seed hash ${p.server_seed_hash.slice(0, 12)}…`;
  }
  if (image != null && image !== '') {
    const img = require('./media').decodeImage(image, 1_100_000, 'Image', { gif: true });
    if (db.prepare('SELECT COUNT(*) AS n FROM post_images WHERE user_id=? AND created_at>?').get(req.user.id, Date.now() - 864e5).n >= POST_LIMITS.imagesPerDay) throw Object.assign(new Error('Daily photo limit reached'), { status: 429 });
    const key = crypto.randomBytes(16).toString('hex');
    db.prepare('INSERT INTO post_images (key, user_id, mime, data, created_at) VALUES (?,?,?,?,?)').run(key, req.user.id, img.mime, img.buf, Date.now());
    image = '/api/post-images/' + key;
  } else image = null;
  if (video) {
    const v = db.prepare('SELECT key FROM post_videos WHERE key=? AND user_id=? AND used=0').get(String(video), req.user.id);
    if (!v) throw Object.assign(new Error('Upload the video first'), { status: 400 });
    if (image) throw Object.assign(new Error('A reel is a video, not a photo'), { status: 400 });
    db.prepare('UPDATE post_videos SET used=1 WHERE key=?').run(v.key);
    video = v.key; kind = 'reel';
  } else video = null;
  if (poll != null) {
    if (image || video || playId) throw Object.assign(new Error('A poll is just a question and its options'), { status: 400 });
    const options = (Array.isArray(poll) ? poll : []).map((o) => clean(o, 60)).filter(Boolean);
    if (!text) throw Object.assign(new Error('Ask a question'), { status: 400 });
    if (options.length < 2 || options.length > 4) throw Object.assign(new Error('A poll needs 2 to 4 options'), { status: 400 });
    if (new Set(options.map((o) => o.toLowerCase())).size < options.length) throw Object.assign(new Error('Each option must be different'), { status: 400 });
    kind = 'poll'; meta = { options };
  }
  if (!text && !image && !video) throw Object.assign(new Error('Write something or add a photo'), { status: 400 });
  const r = db.prepare('INSERT INTO posts (user_id, text, image, kind, created_at, video, meta) VALUES (?,?,?,?,?,?,?)').run(req.user.id, text, image, kind, Date.now(), video, meta && JSON.stringify(meta));
  const post = feed(req.user.id, { before: Number(r.lastInsertRowid) + 1 })[0];
  io.emit('feed:new', { id: post.id, user: post.user.username });
  return post;
}));
app.delete('/api/posts/:id', auth.requireUser, wrap((req) => {
  const p = db.prepare('SELECT * FROM posts WHERE id=?').get(Number(req.params.id));
  if (!p || (p.user_id !== req.user.id && !auth.isAdmin(req.user))) throw Object.assign(new Error('Not allowed'), { status: 403 });
  db.prepare('UPDATE posts SET hidden=1 WHERE id=?').run(p.id);
  return { ok: true };
}));
// A post someone may see and react to: not deleted, owner not banned, and neither has blocked the other.
function visiblePost(viewerId, id) {
  const p = db.prepare('SELECT p.id, p.user_id FROM posts p JOIN users u ON u.id=p.user_id WHERE p.id=? AND p.hidden=0 AND u.banned=0').get(Number(id));
  if (!p || (p.user_id !== viewerId && dating.isBlocked(viewerId, p.user_id))) throw Object.assign(new Error('Post not found'), { status: 404 });
  return p;
}
const lastComment = new Map(); // userId -> time of last comment
app.post('/api/posts/:id/like', auth.requireUser, limit('like', 60, 60e3), wrap((req) => {
  const id = visiblePost(req.user.id, req.params.id).id;
  const r = db.prepare('DELETE FROM likes WHERE post_id=? AND user_id=?').run(id, req.user.id);
  if (!r.changes) db.prepare('INSERT INTO likes (post_id, user_id) VALUES (?,?)').run(id, req.user.id);
  return { liked: !r.changes, likes: db.prepare('SELECT COUNT(*) AS n FROM likes WHERE post_id=?').get(id).n };
}));
app.get('/api/posts/:id/comments', auth.requireUser, wrap((req) => db.prepare(
  `SELECT c.*, u.username, u.wallet, u.avatar FROM comments c JOIN users u ON u.id=c.user_id WHERE post_id=? AND u.banned=0
   AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.user_id=? AND b.target_id=c.user_id) OR (b.user_id=c.user_id AND b.target_id=?)) ORDER BY c.id LIMIT 200`)
  .all(visiblePost(req.user.id, req.params.id).id, req.user.id, req.user.id)
  .map((c) => ({ id: c.id, text: c.text, createdAt: c.created_at, user: { id: c.user_id, username: c.username || shortWallet(c.wallet), avatar: c.avatar } }))));
app.post('/api/posts/:id/comments', auth.requireUser, wrap((req) => {
  const text = clean(req.body.text, 500);
  if (!text) throw Object.assign(new Error('Comment is empty'), { status: 400 });
  const post = visiblePost(req.user.id, req.params.id);
  if (Date.now() - (lastComment.get(req.user.id) || 0) < 3000) throw Object.assign(new Error('One comment every few seconds'), { status: 429 });
  lastComment.set(req.user.id, Date.now());
  db.prepare('INSERT INTO comments (post_id, user_id, text, created_at) VALUES (?,?,?,?)').run(post.id, req.user.id, text, Date.now());
  return { ok: true };
}));
app.post('/api/report', auth.requireUser, limit('report', 10, 3600e3), wrap((req) => {
  const { type, id, reason } = req.body;
  if (!['post', 'user', 'message', 'comment'].includes(type)) throw Object.assign(new Error('Bad report'), { status: 400 });
  db.prepare('INSERT INTO reports (reporter, target_type, target_id, reason, created_at) VALUES (?,?,?,?,?)').run(req.user.id, type, Number(id), clean(reason, 300), Date.now());
  return { ok: true };
}));

// ---------- discover: swipe to find playmates / dates (18+) ----------
const GAME_IDS = () => [...games.CATALOG.map((g) => g.id), 'g2048', 'math'];
app.get('/api/dating/profile', auth.requireUser, wrap((req) => dating.myProfile(req.user.id)));
app.put('/api/dating/profile', auth.requireUser, wrap((req) => dating.saveProfile(req.user, req.body || {}, GAME_IDS())));
app.patch('/api/dating/status', auth.requireUser, wrap((req) => dating.setStatus(req.user.id, req.body || {})));
app.post('/api/dating/photos', auth.requireUser, wrap((req) => ({ photos: dating.addPhoto(req.user.id, req.body.image) })));
app.delete('/api/dating/photos/:key', auth.requireUser, wrap((req) => ({ photos: dating.removePhoto(req.user.id, req.params.key) })));
app.post('/api/dating/photos/:key/main', auth.requireUser, wrap((req) => ({ photos: dating.makeMain(req.user.id, req.params.key) })));
app.get('/api/dating/deck', auth.requireUser, wrap((req) => dating.deck(req.user.id, String(req.query.mode || 'friends'), { online: new Set(online.keys()) })));
app.post('/api/dating/swipe', auth.requireUser, wrap((req) => {
  const { targetId, dir, mode } = req.body || {};
  const r = dating.swipe(req.user.id, targetId, dir, mode);
  if (dir === 'super' && r.fresh) io.to('user:' + Number(targetId)).emit('dating:superlike');
  delete r.fresh;
  if (r.match) {
    const me = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id), other = db.prepare('SELECT * FROM users WHERE id=?').get(Number(targetId));
    io.to('user:' + other.id).emit('match:new', { ...r.match, user: dating.card(me, dating.getProfile(me.id), other.id) });
    r.match.user = dating.card(other, dating.getProfile(other.id), me.id);
  }
  return r;
}));
app.get('/api/dating/matches', auth.requireUser, wrap((req) => dating.matchesOf(req.user.id)));
app.post('/api/dating/unmatch/:id', auth.requireUser, wrap((req) => dating.unmatch(req.user.id, req.params.id)));
app.post('/api/block/:id', auth.requireUser, wrap((req) => dating.block(req.user.id, req.params.id)));
// Profile photos are served by an unguessable key so <img> tags can load them.
app.get('/api/photos/:key', (req, res) => {
  const p = dating.photo(req.params.key);
  if (!p) return res.status(404).end();
  res.set({ 'Content-Type': p.mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' }).send(Buffer.from(p.data));
});

// ---------- stories & streaks ----------
const storyPosts = new Map(); // userId -> last post time (simple flood guard)
app.get('/api/stories', auth.requireUser, wrap((req) => ({ people: social.storyFeed(req.user.id) })));
app.post('/api/stories', auth.requireUser, wrap((req) => {
  if (Date.now() - (storyPosts.get(req.user.id) || 0) < 5000) throw Object.assign(new Error('One story every few seconds'), { status: 429 });
  storyPosts.set(req.user.id, Date.now());
  const s = social.addStory(req.user, { image: req.body.image, caption: clean(req.body.caption, 200), audience: req.body.audience });
  io.emit('stories:new', { userId: req.user.id });
  return s;
}));
app.get('/api/stories/media/:key', (req, res) => {
  const m = social.media(req.params.key);
  if (!m) return res.status(404).end();
  res.set({ 'Content-Type': m.mime, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' }).send(Buffer.from(m.data));
});
app.post('/api/stories/:id/view', auth.requireUser, wrap((req) => social.markViewed(req.user.id, req.params.id)));
app.get('/api/stories/:id/viewers', auth.requireUser, wrap((req) => ({ viewers: social.viewers(req.user.id, req.params.id) })));
app.delete('/api/stories/:id', auth.requireUser, wrap((req) => social.removeStory(req.user.id, req.params.id)));
app.post('/api/stories/:id/reply', auth.requireUser, limit('storyreply', 20, 60e3), wrap((req) => {
  const s = social.getStory(req.params.id);
  if (!s || !social.canSee(req.user.id, s.user_id, s.audience)) throw Object.assign(new Error('Story not found'), { status: 404 });
  if (s.user_id === req.user.id) throw Object.assign(new Error("That's your own story"), { status: 400 });
  const text = clean(req.body.text, 300);
  if (!text) throw Object.assign(new Error('Write a reply'), { status: 400 });
  sendDM(req.user, s.user_id, `↩️ Replied to your story: ${text}`);
  return { ok: true };
}));
// Every direct-message chat you're in, newest first, with the 🔥 streak you share.
app.get('/api/chats', auth.requireUser, wrap((req) => {
  const me = req.user.id;
  const rows = db.prepare(`SELECT m.room, m.text, m.user_id, m.created_at FROM dm_rooms d JOIN messages m ON m.id = d.last_id
      WHERE d.user_id=? ORDER BY d.last_id DESC LIMIT 100`).all(me);
  return rows.map((r) => {
    const [x, y] = r.room.slice(3).split('-').map(Number);
    if (x !== me && y !== me) return null;
    const other = x === me ? y : x;
    const u = db.prepare('SELECT * FROM users WHERE id=? AND banned=0').get(other);
    if (!u || dating.isBlocked(me, other)) return null;
    return { room: r.room, user: publicUser(u), last: { text: r.text, mine: r.user_id === me, createdAt: r.created_at }, streak: social.streakWith(me, other) };
  }).filter(Boolean);
}));
app.get('/api/streaks', auth.requireUser, wrap((req) => ({ streaks: social.streaksOf(req.user.id) })));
app.get('/api/streaks/:id', auth.requireUser, wrap((req) => social.streakWith(req.user.id, Number(req.params.id))));
setInterval(() => { try { social.cleanup(); } catch (e) { console.error('stories cleanup', e.message); } }, 10 * 60 * 1000).unref();

// ---------- house games (free chips) ----------
app.get('/api/games', (req, res) => res.json({ games: games.CATALOG, plinko: games.PLINKO, wheel: games.WHEEL, slots: games.SLOTS,
  keno: games.KENO, racers: games.RACERS, more: require('./games2').META }));
app.get('/api/fair', auth.requireUser, wrap((req) => fair.publicSeeds(req.user.id)));
app.post('/api/fair/rotate', auth.requireUser, limit('rotate', 10, 60e3), wrap((req) => {
  // Revealing the server seed while a round is open would reveal that round's outcome (mines, cards).
  if (games.hasAnyLive(req.user.id)) throw Object.assign(new Error('Finish your open round (Mines, Hi-Lo, Blackjack, Tower, Poker…) before changing seeds'), { status: 400 });
  return fair.rotate(req.user.id, req.body.clientSeed);
}));
app.get('/api/history', auth.requireUser, wrap((req) => db.prepare('SELECT id, game, bet, payout, server_seed_hash, client_seed, nonce, created_at FROM plays WHERE user_id=? ORDER BY id DESC LIMIT 50').all(req.user.id)));
app.post('/api/play/:game', auth.requireUser, wrap((req) => {
  const out = games.playInstant(req.user, req.params.game, req.body);
  out.playId = out.currency === 'chips' ? db.prepare('SELECT MAX(id) AS id FROM plays WHERE user_id=?').get(req.user.id).id : null;
  if (out.currency === 'chips' && out.profit >= 25000) bigWin(req.user, (games.CATALOG.find((g) => g.id === out.game) || {}).name, out.payout, out.payout / out.bet);
  return out;
}));
app.get('/api/step', auth.requireUser, wrap((req) => games.current(req.user, req.query.tournamentId ? Number(req.query.tournamentId) : null)));
app.post('/api/step/:game/:action', auth.requireUser, wrap((req) => {
  const out = games.stepGame(req.user, req.params.game, req.params.action, req.body);
  if (out.done) {
    out.playId = db.prepare('SELECT MAX(id) AS id FROM plays WHERE user_id=?').get(req.user.id).id;
    if (!req.body.tournamentId && out.payout - out.bet >= 25000) bigWin(req.user, (games.CATALOG.find((g) => g.id === req.params.game) || {}).name, out.payout, out.payout / out.bet);
  }
  return out;
}));
app.post('/api/crash/bet', auth.requireUser, wrap((req) => { crash.bet(req.user, req.body.bet, req.body.auto, req.body.tournamentId); return { ok: true }; }));
app.post('/api/colors/bet', auth.requireUser, wrap((req) => colors.bet(req.user, req.body)));
app.post('/api/crash/cashout', auth.requireUser, wrap((req) => crash.cashout(req.user)));

// ---------- skill tournaments ----------
app.get('/api/tournaments', auth.requireUser, wrap((req) => ({ list: tourn.list(req.user.id), games: tourn.GAMES, price: price.get(),
  freeroll: { prize: config.freeroll.prize, minAccountAgeH: config.freeroll.minAccountAgeH, payoutsLive: payouts.enabled(), eligible: tourn.eligibleForToken(req.user.id) } })));
app.get('/api/tournaments/:id', auth.requireUser, wrap((req) => tourn.get(Number(req.params.id), req.user.id)));
app.post('/api/tournaments/:id/join', auth.requireUser, limit('tjoin', 20, 60e3), wrap((req) => { const r = tourn.join(req.user, Number(req.params.id), { country: countryOf(req), ip: clientIp(req), code: req.body?.code }); io.emit('tournaments:update'); return r; }));
// Cups that players host (free to enter, prize paid by the host in the token).
app.get('/api/cups/options', auth.requireUser, wrap(() => hosted.options()));
app.get('/api/cups/quote', auth.requireUser, wrap((req) => hosted.quote(req.query.prize)));
app.post('/api/cups', auth.requireUser, wrap((req) => { const r = hosted.create(req.user, req.body); io.to('user:' + req.user.id).emit('tournaments:update'); return r; }));
app.get('/api/cups/:id/pay', auth.requireUser, wrap((req) => hosted.pay(req.user, Number(req.params.id))));
app.get('/api/cups/:id/qr', auth.requireUser, wrap(async (req) => ({ svg: await hosted.qrSvg(req.user, Number(req.params.id)) })));
const cupDone = (r) => { if (r.status !== 'funding') io.emit('tournaments:update'); return r; };
app.post('/api/cups/:id/verify', auth.requireUser, wrap(async (req) => cupDone(await hosted.verify(req.user, Number(req.params.id), { signature: req.body?.signature }))));
app.post('/api/cups/:id/simulate', auth.requireUser, wrap((req) => cupDone(hosted.simulate(req.user, Number(req.params.id)))));
app.post('/api/cups/:id/cancel', auth.requireUser, wrap((req) => { const r = hosted.cancel(req.user, Number(req.params.id)); io.emit('tournaments:update'); return r; }));
app.get('/api/cups/:id/invite/:code', auth.requireUser, wrap((req) => hosted.byInvite(Number(req.params.id), req.params.code, req.user.id)));
// Player-made chip tournaments (＋ → Tournament)
app.get('/api/my-tournaments/options', auth.requireUser, wrap(() => tourn.mineOptions()));
app.post('/api/my-tournaments', auth.requireUser, wrap((req) => { const r = tourn.createMine(req.user, req.body); io.emit('tournaments:update'); return r; }));
app.post('/api/my-tournaments/:id/begin', auth.requireUser, wrap((req) => { const r = tourn.beginMine(req.user, Number(req.params.id)); io.emit('tournaments:update'); return r; }));
app.post('/api/my-tournaments/:id/cancel', auth.requireUser, wrap((req) => { const r = tourn.cancelMine(req.user, Number(req.params.id)); io.emit('tournaments:update'); return r; }));
app.get('/api/my-tournaments/:id/invite/:code', auth.requireUser, wrap((req) => tourn.byInviteMine(Number(req.params.id), req.params.code, req.user.id)));
app.post('/api/tournaments/:id/leave', auth.requireUser, limit('tjoin', 20, 60e3), wrap((req) => { const r = tourn.leave(req.user, Number(req.params.id)); io.emit('tournaments:update'); return r; }));
app.post('/api/tournaments/:id/start', auth.requireUser, wrap((req) => tourn.start(req.user, Number(req.params.id))));
app.post('/api/tournaments/:id/submit', auth.requireUser, wrap((req) => { const r = tourn.submit(req.user, Number(req.params.id), req.body); io.emit('tournaments:update'); return r; }));

// ---------- admin ----------
function requireAdmin(req, res, next) { if (!auth.isAdmin(req.user)) return res.status(403).json({ error: 'Admins only' }); next(); }
app.get('/api/admin/reports', auth.requireUser, requireAdmin, wrap(() => db.prepare('SELECT * FROM reports ORDER BY id DESC LIMIT 100').all()));
app.post('/api/admin/ban', auth.requireUser, requireAdmin, wrap((req) => {
  const id = Number(req.body.userId), banned = req.body.banned === false ? 0 : 1;
  db.prepare('UPDATE users SET banned=? WHERE id=?').run(banned, id);
  if (banned) { db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); io.in('user:' + id).disconnectSockets(true); }
  return { ok: true };
}));
// ---------- gifts between players (tokens, 5% fee) ----------
app.get('/api/gifts', auth.requireUser, wrap((req) => gifts.options(req.user)));
app.post('/api/gifts', auth.requireUser, limit('gift', 20, 60e3), wrap((req) => {
  const r = gifts.send(req.user, req.body, { blocked: (a, b) => !!db.prepare('SELECT 1 FROM blocks WHERE (user_id=? AND target_id=?) OR (user_id=? AND target_id=?)').get(a, b, b, a) });
  io.to('user:' + r.to).emit('gift:received', { from: displayName(req.user), fromId: req.user.id, item: r.item, amount: r.receives, note: r.note });
  io.to('user:' + r.to).emit('balance:update');
  return r;
}));

// ---------- wallet: deposits and withdrawals of the token ----------
const myBalance = (id) => io.to('user:' + id).emit('balance:update');
app.get('/api/wallet', auth.requireUser, wrap((req) => wallet.info(req.user, countryOf(req))));
app.post('/api/wallet/deposits', auth.requireUser, wrap((req) => wallet.createDeposit(req.user, req.body, { country: countryOf(req) })));
app.get('/api/wallet/deposits/:id', auth.requireUser, wrap((req) => wallet.getDeposit(req.user, Number(req.params.id))));
app.get('/api/wallet/deposits/:id/qr', auth.requireUser, wrap(async (req) => ({ svg: await wallet.qrSvg(req.user, Number(req.params.id)) })));
app.post('/api/wallet/deposits/:id/verify', auth.requireUser, wrap(async (req) => wallet.verifyDeposit(req.user, Number(req.params.id), { signature: req.body?.signature })));
app.post('/api/wallet/deposits/:id/simulate', auth.requireUser, wrap((req) => wallet.simulateDeposit(req.user, Number(req.params.id))));
app.post('/api/wallet/deposits/:id/cancel', auth.requireUser, wrap((req) => wallet.cancelDeposit(req.user, Number(req.params.id))));
app.post('/api/wallet/withdrawals', auth.requireUser, wrap((req) => wallet.withdraw(req.user, req.body)));
app.post('/api/wallet/withdrawals/:id/cancel', auth.requireUser, wrap((req) => wallet.cancelWithdrawal(req.user, Number(req.params.id))));

app.get('/api/rewards', auth.requireUser, wrap((req) => db.prepare('SELECT id, amount, reason, ref, status, tx_sig, error, created_at FROM payouts WHERE user_id=? ORDER BY id DESC LIMIT 100').all(req.user.id)
  .map((p) => ({ ...p, error: p.error ? (p.status === 'skipped' ? p.error : 'Being checked by the team') : null }))));
app.get('/api/admin/payouts', auth.requireUser, requireAdmin, wrap((req) => db.prepare(
  'SELECT p.*, u.username FROM payouts p JOIN users u ON u.id=p.user_id ' + (req.query.status ? 'WHERE p.status=? ' : '') + 'ORDER BY p.id DESC LIMIT 200').all(...(req.query.status ? [String(req.query.status)] : []))));
app.post('/api/admin/payouts/:id', auth.requireUser, requireAdmin, wrap((req) => payouts.setStatus(Number(req.params.id), String(req.body.status), { checkedExplorer: req.body.checkedExplorer === true })));
app.get('/api/admin/preflight', auth.requireUser, requireAdmin, wrap(() => require('./preflight').preflight()));
app.get('/api/admin/treasury', auth.requireUser, requireAdmin, wrap(() => payouts.treasuryStatus()));
app.get('/api/admin/stats', auth.requireUser, requireAdmin, wrap(() => ({
  users: db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
  plays24h: db.prepare('SELECT COUNT(*) AS n FROM plays WHERE created_at > ?').get(Date.now() - 864e5).n,
  platformFees: db.prepare("SELECT currency, SUM(amount) AS total FROM ledger WHERE reason='platform_fee' GROUP BY currency").all(),
})));

app.get('/health', (req, res) => res.json({ ok: true }));
// Bad JSON bodies and any other thrown error: short JSON answer, no stack traces or file paths.
app.use('/api', (e, req, res, next) => {
  if (res.headersSent) return next(e);
  if (e.type === 'entity.parse.failed' || e.type === 'entity.too.large') return res.status(e.status || 400).json({ error: e.type === 'entity.too.large' ? 'Too large' : 'Bad request' });
  console.error(e); res.status(500).json({ error: 'Something went wrong' });
});
app.use('/shared', express.static(path.join(__dirname, '..', 'shared')));
app.use(express.static(path.join(__dirname, '..', 'public'), {
  setHeaders: (res, file) => { if (/index\.html$/.test(file)) res.set('Cache-Control', 'no-cache'); },
}));
app.get(/^\/(?!api|socket\.io).*/, (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

// ---------- realtime: chat, presence, party rooms with video ----------
const online = new Map(); // userId -> count of sockets
const parties = new Map(); // code -> Map(socketId -> member)
const openParties = new Set(); // codes whose members chose "friends can join" (off by default: the code is the invite)
// Video rooms a friend (you follow each other) has opened to friends, with a free spot.
function openRooms(me) {
  const out = [];
  for (const code of openParties) {
    const p = parties.get(code);
    if (!p || p.size >= config.partyMax) continue;
    const members = [...p.values()];
    if (members.some((m) => m.userId === me)) continue;
    if (members.some((m) => dating.isBlocked(me, m.userId))) continue;
    const friend = members.find((m) => db.prepare('SELECT 1 FROM follows a JOIN follows b ON b.follower=a.followee AND b.followee=a.follower WHERE a.follower=? AND a.followee=?').get(me, m.userId));
    if (!friend) continue;
    out.push({ code, friend: { id: friend.userId, username: friend.username, avatar: friend.avatar }, playing: friend.playing || members.map((m) => m.playing).find(Boolean) || null, people: p.size, spots: config.partyMax - p.size });
  }
  return out.slice(0, 3);
}
const lastMsg = new Map();
// The "N online" count goes to everyone at most every 2 seconds, so many people joining at once isn't N×N messages.
let presenceTimer = null;
const sendPresence = () => { presenceTimer ??= setTimeout(() => { presenceTimer = null; io.emit('presence', { online: online.size }); }, 2000); };
const partyJoinTries = new Map(); // userId -> recent room-join attempts
// Small per-user memory (rate-limit timestamps) is cleared out regularly so it can't grow forever.
setInterval(() => {
  const now = Date.now();
  for (const [k, t] of lastMsg) if (now - t > 60000) lastMsg.delete(k);
  for (const [k, a] of partyJoinTries) if (!a.some((t) => now - t < 60000)) partyJoinTries.delete(k);
  for (const [k, t] of storyPosts) if (now - t > 60000) storyPosts.delete(k);
  for (const [k, t] of lastComment) if (now - t > 60000) lastComment.delete(k);
}, 5 * 60000).unref();

function bigWin(user, gameName, payout, mult) {
  const text = `🔥 ${displayName(user)} just won ${payout.toLocaleString('en-US')} chips on ${gameName} (${Number(mult).toFixed(2)}x)!`;
  io.to('chat:lobby').emit('chat:system', { room: 'lobby', text, createdAt: Date.now() });
}
const crash = createCrash(io, { onBigWin: (b, g, payout, mult) => bigWin({ username: b.username, wallet: '' }, g, payout, mult) });
const colors = createColors(io, { onBigWin: (b, g, payout, mult) => bigWin({ username: b.username, wallet: '' }, g, payout, mult) });
tourn.init((t, results) => {
  io.emit('tournaments:update', { settled: t.id });
  const unit = tourn.isCup(t) ? '$' + config.tokenSymbol : t.currency === 'token' ? '$' + config.tokenSymbol : 'chips';
  for (const r of results) io.to('user:' + r.userId).emit('tournament:result', { id: t.id, rank: r.rank, prize: r.prize, unit, game: t.game, kind: t.kind });
  if (t.kind === 'hosted') io.to('user:' + t.host_id).emit('cup:ended', { id: t.id, title: t.title, players: results.length, paid: results.filter((r) => r.prize > 0).length });
  const top = results.find((r) => r.rank === 1 && r.prize > 0);
  if (top && tourn.isCup(t) && !t.invite_code) {
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(top.userId);
    const cup = t.kind === 'hosted' ? `"${t.title}" cup` : `free ${t.game} cup`;
    io.to('chat:lobby').emit('chat:system', { room: 'lobby', text: `🏆 ${displayName(u)} won ${top.prize.toLocaleString('en-US')} $${config.tokenSymbol} in the ${cup}!`, createdAt: Date.now() });
  }
});
wallet.start({ onCredited: (d) => myBalance(d.user_id) });
payouts.start({ onSent: (p) => io.to('user:' + p.user_id).emit('payout:sent', { amount: p.amount, sig: p.tx_sig }) });

function canJoinChat(user, room) {
  if (room === 'lobby') return true;
  if (/^game:[a-z0-9]+$/.test(room)) return true;
  if (/^party:[A-Z0-9]{6,12}$/.test(room)) return parties.has(room.slice(6)) && [...parties.get(room.slice(6)).values()].some((m) => m.userId === user.id);
  const dm = /^dm:(\d+)-(\d+)$/.exec(room);
  if (dm) return Number(dm[1]) < Number(dm[2]) && (Number(dm[1]) === user.id || Number(dm[2]) === user.id) && !dating.isBlocked(Number(dm[1]), Number(dm[2]));
  if (/^tourn:\d+$/.test(room)) return !!db.prepare('SELECT 1 FROM entries WHERE tournament_id=? AND user_id=?').get(Number(room.slice(6)), user.id);
  return false;
}
function history(room) {
  return db.prepare('SELECT m.*, u.username, u.wallet, u.avatar, u.is_holder FROM messages m JOIN users u ON u.id=m.user_id WHERE room=? AND u.banned=0 ORDER BY m.id DESC LIMIT 50').all(room)
    .reverse().map(msgOut);
}
function postMessage(u, room, text) {
  const now = Date.now();
  const r = db.prepare('INSERT INTO messages (room, user_id, text, created_at) VALUES (?,?,?,?)').run(room, u.id, text, now);
  const msg = msgOut({ id: Number(r.lastInsertRowid), room, text, created_at: now, user_id: u.id, username: u.username, wallet: u.wallet, avatar: u.avatar, is_holder: u.is_holder });
  io.to('chat:' + room).emit('chat:message', msg);
  return msg;
}
// Direct messages: delivered live, notify the other person, and keep the 🔥 streak going.
// Each person's DM conversations with the latest message id, so the chats list is one indexed lookup
// instead of scanning every message ever sent. Filled from old messages once, then kept up to date.
db.exec('CREATE TABLE IF NOT EXISTS dm_rooms (user_id INTEGER NOT NULL, room TEXT NOT NULL, last_id INTEGER NOT NULL, PRIMARY KEY (user_id, room))');
db.exec('CREATE INDEX IF NOT EXISTS idx_dm_rooms_last ON dm_rooms(user_id, last_id DESC)');
if (!db.prepare('SELECT 1 FROM dm_rooms LIMIT 1').get()) {
  for (const r of db.prepare("SELECT room, MAX(id) AS id FROM messages WHERE room LIKE 'dm:%' GROUP BY room").all()) {
    const m = /^dm:(\d+)-(\d+)$/.exec(r.room); if (!m) continue;
    for (const uid of [Number(m[1]), Number(m[2])]) db.prepare('INSERT OR REPLACE INTO dm_rooms (user_id, room, last_id) VALUES (?,?,?)').run(uid, r.room, r.id);
  }
}
// A trigger keeps it current for every saved DM, whatever code path saved it.
db.exec(`CREATE TRIGGER IF NOT EXISTS trg_dm_rooms AFTER INSERT ON messages WHEN NEW.room LIKE 'dm:%-%' BEGIN
  INSERT INTO dm_rooms (user_id, room, last_id) VALUES (CAST(substr(NEW.room, 4, instr(NEW.room, '-') - 4) AS INTEGER), NEW.room, NEW.id)
    ON CONFLICT(user_id, room) DO UPDATE SET last_id = excluded.last_id;
  INSERT INTO dm_rooms (user_id, room, last_id) VALUES (CAST(substr(NEW.room, instr(NEW.room, '-') + 1) AS INTEGER), NEW.room, NEW.id)
    ON CONFLICT(user_id, room) DO UPDATE SET last_id = excluded.last_id;
END`);
function sendDM(u, otherId, text) {
  const other = db.prepare('SELECT id FROM users WHERE id=? AND banned=0').get(otherId);
  if (!other || otherId === u.id) throw Object.assign(new Error('User not found'), { status: 404 });
  if (dating.isBlocked(u.id, otherId)) throw Object.assign(new Error("You can't message this person"), { status: 403 });
  const room = `dm:${Math.min(u.id, otherId)}-${Math.max(u.id, otherId)}`;
  const msg = postMessage(u, room, text);
  io.to('user:' + otherId).emit('dm:notify', { room, from: msg.user });
  const st = social.onMessage(u.id, otherId);
  if (st) for (const [me, them] of [[u.id, otherId], [otherId, u.id]]) io.to('user:' + me).emit('streak:update', { userId: them, ...social.streakWith(me, them) });
  return msg;
}
function msgOut(m) { return { id: m.id, room: m.room, text: m.text, createdAt: m.created_at, user: { id: m.user_id, username: m.username || shortWallet(m.wallet), avatar: m.avatar, holder: !!m.is_holder } }; }
// 10 characters from a 31-letter alphabet (no 0/O/1/I/L): about 50 bits, from the OS random generator.
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function partyCode() { return [...crypto.randomBytes(10)].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join(''); }
function partyMembers(code) { return [...(parties.get(code) || new Map()).entries()].map(([sid, m]) => ({ socketId: sid, ...m })); }
function leaveParty(socket) {
  const code = socket.data.party;
  if (!code) return;
  const p = parties.get(code);
  socket.data.party = null;
  socket.leave('party:' + code);
  socket.leave('chat:party:' + code); // leaving the room also ends access to its chat
  if (!p) return;
  p.delete(socket.id);
  if (!p.size) { parties.delete(code); openParties.delete(code); }
  else io.to('party:' + code).emit('party:members', { code, members: partyMembers(code) });
  io.to('party:' + code).emit('rtc:left', { socketId: socket.id });
}

io.use((socket, next) => {
  const u = auth.userFromToken(socket.handshake.auth?.token);
  if (!u) return next(new Error('unauthorized'));
  if ((online.get(u.id) || 0) >= 12) return next(new Error('Too many open tabs')); // each tab is one connection
  socket.data.userId = u.id;
  socket.data.session = auth.tokenHash(socket.handshake.auth.token);
  next();
});
io.on('connection', (socket) => {
  const userId = socket.data.userId;
  // Every event handler is guarded: a bad payload or a bug logs an error instead of stopping the server,
  // and each connection gets an event budget so one client can't flood the server or a room.
  const on = socket.on.bind(socket);
  const budget = { t: Date.now(), n: 0, sig: 0 };
  socket.on = (ev, fn) => on(ev, (...args) => {
    const cb = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null;
    if (ev !== 'disconnect') {
      const now = Date.now();
      if (now - budget.t > 10000) { budget.t = now; budget.n = 0; budget.sig = 0; }
      // Video signalling is chatty (one message per network route per person), so it has its own, larger budget.
      if (ev === 'rtc:signal' ? ++budget.sig > 1500 : ++budget.n > 80) return cb && cb({ error: 'Slow down a little' });
    }
    const fail = (e) => { console.error('socket', ev, e); if (cb) try { cb({ error: 'Something went wrong' }); } catch {} };
    try { const r = fn(...args); if (r && typeof r.catch === 'function') r.catch(fail); } catch (e) { fail(e); }
  });
  const getUser = () => db.prepare('SELECT * FROM users WHERE id=?').get(userId);
  socket.join('user:' + userId);
  socket.join('chat:lobby');
  online.set(userId, (online.get(userId) || 0) + 1);
  sendPresence();
  const ack = (cb, v) => typeof cb === 'function' && cb(v);

  socket.on('chat:join', (room, cb) => {
    room = String(room || '');
    const u = getUser();
    if (!u || u.banned || !canJoinChat(u, room)) return ack(cb, { error: 'Not allowed' });
    socket.join('chat:' + room);
    if (room === 'game:crash') socket.join('game:crash'), socket.emit('crash:state', crash.state());
    if (room === 'game:colors') socket.join('game:colors'), socket.emit('colors:state', colors.state());
    ack(cb, { room, messages: history(room) });
  });
  socket.on('chat:leave', (room) => { socket.leave('chat:' + room); if (room === 'game:crash' || room === 'game:colors') socket.leave(room); });
  socket.on('chat:send', (msg, cb) => {
    let { room, text } = msg || {};
    const u = getUser();
    room = String(room || '');
    if (!u || u.banned || !socket.rooms.has('chat:' + room)) return ack(cb, { error: 'Join the room first' });
    if (room.startsWith('party:') && !canJoinChat(u, room)) { socket.leave('chat:' + room); return ack(cb, { error: 'You left this room' }); }
    const now = Date.now();
    if (now - (lastMsg.get(userId) || 0) < 600) return ack(cb, { error: 'Too fast' });
    lastMsg.set(userId, now);
    const t = clean(text, 500);
    if (!t) return ack(cb, { error: 'Empty' });
    const dmPair = /^dm:(\d+)-(\d+)$/.exec(room);
    if (dmPair) {
      const other = Number(dmPair[1]) === userId ? Number(dmPair[2]) : Number(dmPair[1]);
      try { sendDM(u, other, t); } catch (e) { return ack(cb, { error: e.message }); }
      return ack(cb, { ok: true });
    }
    postMessage(u, room, t);
    ack(cb, { ok: true });
  });

  // Party rooms: friends hang out with video + chat while each plays any game.
  socket.on('party:create', (_, cb) => {
    leaveParty(socket);
    let code;
    do code = partyCode(); while (parties.has(code));
    parties.set(code, new Map());
    joinParty(code, cb);
  });
  socket.on('party:join', (code, cb) => {
    // A room code is the invite: rate-limit guesses per person (not per tab) so codes can't be brute-forced.
    const now = Date.now();
    const joinTries = (partyJoinTries.get(userId) || []).filter((t) => now - t < 60000);
    if (joinTries.length >= 12) return ack(cb, { error: 'Too many tries. Wait a minute.' });
    joinTries.push(now); partyJoinTries.set(userId, joinTries);
    const u = getUser();
    if (!u || u.banned) return ack(cb, { error: 'Not allowed' });
    joinParty(String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12), cb);
  });
  socket.on('party:leave', () => leaveParty(socket));
  function joinParty(code, cb) {
    const p = parties.get(code);
    if (!p) return ack(cb, { error: 'Room not found' });
    if (p.size >= config.partyMax && !p.has(socket.id)) return ack(cb, { error: `Room is full (${config.partyMax} max)` });
    if (socket.data.party && socket.data.party !== code) leaveParty(socket);
    const u = getUser();
    const peers = partyMembers(code).filter((m) => m.socketId !== socket.id);
    p.set(socket.id, { userId, username: displayName(u), avatar: u.avatar, playing: null });
    socket.data.party = code;
    socket.join('party:' + code);
    socket.join('chat:party:' + code);
    io.to('party:' + code).emit('party:members', { code, members: partyMembers(code) });
    ack(cb, { code, peers, messages: history('party:' + code), open: openParties.has(code) });
  }
  socket.on('party:open', (on, cb) => {
    const code = socket.data.party, p = parties.get(code);
    if (!p || !p.has(socket.id)) return ack(cb, { error: 'Join a room first' });
    if (on) openParties.add(code); else openParties.delete(code);
    io.to('party:' + code).emit('party:open', { code, open: openParties.has(code) });
    ack(cb, { open: openParties.has(code) });
  });
  socket.on('party:status', (playing) => {
    const p = parties.get(socket.data.party);
    if (!p || !p.has(socket.id)) return;
    p.get(socket.id).playing = String(playing || '').slice(0, 30) || null;
    io.to('party:' + socket.data.party).emit('party:members', { code: socket.data.party, members: partyMembers(socket.data.party) });
  });
  // WebRTC signalling, only between members of the same party room.
  socket.on('rtc:signal', (msg) => {
    const { to, data } = msg || {};
    if (typeof to !== 'string' || !data || typeof data !== 'object' || JSON.stringify(data).length > 20000) return;
    const p = parties.get(socket.data.party);
    if (!p || !p.has(socket.id) || !p.has(to)) return;
    io.to(to).emit('rtc:signal', { from: socket.id, data });
  });
  socket.on('disconnect', () => {
    leaveParty(socket);
    const n = (online.get(userId) || 1) - 1;
    if (n <= 0) online.delete(userId); else online.set(userId, n);
    sendPresence();
  });
});

// Indexes for lookups that run on every feed, profile and tournament check (each skipped if its table isn't there).
for (const sql of [
  'CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id)',
  'CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id, id)',
  'CREATE INDEX IF NOT EXISTS idx_entries_user ON entries(user_id)',
  'CREATE INDEX IF NOT EXISTS idx_follows_followee ON follows(followee)',
  'CREATE INDEX IF NOT EXISTS idx_tournaments_status ON tournaments(status)',
  'CREATE INDEX IF NOT EXISTS idx_payouts_status ON payouts(status)',
  'CREATE INDEX IF NOT EXISTS idx_payouts_user ON payouts(user_id)',
  'CREATE INDEX IF NOT EXISTS idx_post_images_user ON post_images(user_id, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_post_videos_user ON post_videos(user_id, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_matches_a ON matches(a)',
  'CREATE INDEX IF NOT EXISTS idx_matches_b ON matches(b)',
  'CREATE INDEX IF NOT EXISTS idx_sessions_created ON sessions(created_at)',
  'CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)',
  'CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits(status, created_at)',
]) { try { db.exec(sql); } catch (e) { console.warn('index skipped:', e.message); } }

if (require.main === module) {
  server.listen(config.port, () => {
    console.log(`${config.appName} running on http://localhost:${config.port}${config.demoLogin ? ' (demo login ON)' : ''}`);
    require('./preflight').printPreflight().catch((e) => console.error('preflight', e.message));
  });
}
module.exports = { app, server, io };
