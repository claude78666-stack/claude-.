'use strict';
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const { Server } = require('socket.io');
const { openDb, DAILY_BONUS } = require('./db');
const { createAuth } = require('./auth');
const { createTableManager } = require('./tables');
const { catalog, ENGINES } = require('./games/catalog');

function createApp({ dbFile } = {}) {
  const db = openDb(dbFile);
  const auth = createAuth(db);
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { maxHttpBufferSize: 1e5 });
  const tables = createTableManager({ io, db });
  const secureCookies = process.env.NODE_ENV === 'production';
  app.set('trust proxy', 1);

  const q = {
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    userByName: db.prepare('SELECT * FROM users WHERE username = ?'),
    search: db.prepare("SELECT id, username, display_name, avatar_color FROM users WHERE username LIKE ? ESCAPE '\\' AND id != ? ORDER BY username LIMIT 20"),
    friendship: db.prepare('SELECT * FROM friendships WHERE a = ? AND b = ?'),
    insertFriend: db.prepare("INSERT INTO friendships (a, b, status, requested_by, created_at) VALUES (?, ?, 'pending', ?, ?)"),
    acceptFriend: db.prepare("UPDATE friendships SET status = 'accepted' WHERE a = ? AND b = ? AND status = 'pending' AND requested_by != ?"),
    deleteFriend: db.prepare('DELETE FROM friendships WHERE a = ? AND b = ?'),
    friendsOf: db.prepare(`
      SELECT u.id, u.username, u.display_name, u.avatar_color, f.status, f.requested_by
      FROM friendships f JOIN users u ON u.id = CASE WHEN f.a = ? THEN f.b ELSE f.a END
      WHERE f.a = ? OR f.b = ? ORDER BY u.username`),
    insertMsg: db.prepare('INSERT INTO messages (from_id, to_id, body, created_at) VALUES (?, ?, ?, ?)'),
    thread: db.prepare(`
      SELECT * FROM (SELECT id, from_id, to_id, body, created_at FROM messages
      WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?) ORDER BY id DESC LIMIT 100) ORDER BY id`),
    bonus: db.prepare('UPDATE users SET coins = coins + ?, last_bonus_at = ? WHERE id = ? AND last_bonus_at < ?'),
    ledger: db.prepare('INSERT INTO coin_ledger (user_id, delta, reason, created_at) VALUES (?, ?, ?, ?)'),
    updateProfile: db.prepare('UPDATE users SET display_name = ?, bio = ? WHERE id = ?')
  };

  const pair = (x, y) => (x < y ? [x, y] : [y, x]);
  const areFriends = (x, y) => {
    const f = q.friendship.get(...pair(x, y));
    return !!f && f.status === 'accepted';
  };
  const publicUser = (u) => ({
    id: u.id, username: u.username, displayName: u.display_name, avatarColor: u.avatar_color,
    bio: u.bio, coins: u.coins, wins: u.wins, gamesPlayed: u.games_played,
    bonusReadyAt: u.last_bonus_at + 24 * 3600 * 1000
  });

  // Presence: count of open sockets per user.
  const online = new Map();
  const leaveTimers = new Map();
  function notifyFriends(userId, isOnline) {
    for (const f of q.friendsOf.all(userId, userId, userId)) {
      if (f.status === 'accepted') io.to(`user:${f.id}`).emit('presence', { userId, online: isOnline });
    }
  }

  // --- HTTP middleware ---
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "connect-src 'self' ws: wss:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'"
    ].join('; '));
    next();
  });
  app.use(express.json({ limit: '10kb' }));

  // Reject cross-site state-changing requests.
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET') return next();
    const origin = req.get('origin');
    if (origin) {
      try {
        if (new URL(origin).host !== req.get('host')) return res.status(403).json({ error: 'Bad origin.' });
      } catch { return res.status(403).json({ error: 'Bad origin.' }); }
    }
    if (!req.is('application/json')) return res.status(415).json({ error: 'JSON only.' });
    next();
  });

  function requireUser(req, res, next) {
    const token = auth.tokenFromCookieHeader(req.headers.cookie);
    const user = auth.userFromToken(token);
    if (!user) return res.status(401).json({ error: 'Please log in.' });
    req.user = user;
    req.token = token;
    next();
  }

  // --- Auth ---
  app.post('/api/signup', (req, res) => {
    const { username, password } = req.body || {};
    const r = auth.signup(username, password);
    if (r.error) return res.status(400).json({ error: r.error });
    const token = auth.createSession(r.userId);
    res.setHeader('Set-Cookie', auth.cookieHeader(token, secureCookies));
    res.json({ user: publicUser(q.userById.get(r.userId)) });
  });

  app.post('/api/login', (req, res) => {
    const { username, password } = req.body || {};
    const r = auth.login(username, password, req.ip);
    if (r.error) return res.status(400).json({ error: r.error });
    const token = auth.createSession(r.userId);
    res.setHeader('Set-Cookie', auth.cookieHeader(token, secureCookies));
    res.json({ user: publicUser(q.userById.get(r.userId)) });
  });

  app.post('/api/logout', (req, res) => {
    auth.destroySession(auth.tokenFromCookieHeader(req.headers.cookie));
    res.setHeader('Set-Cookie', auth.clearCookieHeader());
    res.json({ ok: true });
  });

  app.get('/api/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }));

  app.post('/api/me', requireUser, (req, res) => {
    const name = String((req.body && req.body.displayName) || '').trim().slice(0, 30);
    const bio = String((req.body && req.body.bio) || '').trim().slice(0, 160);
    if (name.length < 2) return res.status(400).json({ error: 'Display name must be at least 2 characters.' });
    q.updateProfile.run(name, bio, req.user.id);
    res.json({ user: publicUser(q.userById.get(req.user.id)) });
  });

  app.post('/api/bonus', requireUser, (req, res) => {
    const now = Date.now();
    const info = q.bonus.run(DAILY_BONUS, now, req.user.id, now - 24 * 3600 * 1000);
    if (info.changes !== 1) return res.status(400).json({ error: 'Your free coins are not ready yet.' });
    q.ledger.run(req.user.id, DAILY_BONUS, 'daily free coins', now);
    res.json({ user: publicUser(q.userById.get(req.user.id)) });
  });

  // --- Games ---
  app.get('/api/games', requireUser, (req, res) => res.json({ categories: catalog() }));
  app.get('/api/tables', requireUser, (req, res) => res.json({ tables: tables.list(req.query.game), boots: tables.BOOTS }));

  // --- Friends ---
  app.get('/api/users/search', requireUser, (req, res) => {
    const term = String(req.query.q || '').trim().slice(0, 20).replace(/[\\%_]/g, (m) => '\\' + m);
    if (term.length < 2) return res.json({ users: [] });
    res.json({ users: q.search.all(`${term}%`, req.user.id).map((u) => ({ id: u.id, username: u.username, displayName: u.display_name, avatarColor: u.avatar_color })) });
  });

  app.get('/api/friends', requireUser, (req, res) => {
    const me = req.user.id;
    const rows = q.friendsOf.all(me, me, me).map((f) => ({
      id: f.id, username: f.username, displayName: f.display_name, avatarColor: f.avatar_color,
      status: f.status, incoming: f.status === 'pending' && f.requested_by !== me, online: online.has(f.id)
    }));
    res.json({ friends: rows });
  });

  app.post('/api/friends/request', requireUser, (req, res) => {
    const other = q.userByName.get(String((req.body && req.body.username) || ''));
    if (!other || other.id === req.user.id) return res.status(404).json({ error: 'User not found.' });
    const [a, b] = pair(req.user.id, other.id);
    const existing = q.friendship.get(a, b);
    if (existing) {
      if (existing.status === 'pending' && existing.requested_by !== req.user.id) {
        q.acceptFriend.run(a, b, req.user.id);
        io.to(`user:${other.id}`).emit('friends:changed');
        return res.json({ ok: true, status: 'accepted' });
      }
      return res.json({ ok: true, status: existing.status });
    }
    q.insertFriend.run(a, b, req.user.id, Date.now());
    io.to(`user:${other.id}`).emit('friends:changed');
    res.json({ ok: true, status: 'pending' });
  });

  app.post('/api/friends/accept', requireUser, (req, res) => {
    const otherId = Number(req.body && req.body.userId);
    const [a, b] = pair(req.user.id, otherId);
    const info = q.acceptFriend.run(a, b, req.user.id);
    if (info.changes !== 1) return res.status(400).json({ error: 'No request to accept.' });
    io.to(`user:${otherId}`).emit('friends:changed');
    res.json({ ok: true });
  });

  app.post('/api/friends/remove', requireUser, (req, res) => {
    const otherId = Number(req.body && req.body.userId);
    q.deleteFriend.run(...pair(req.user.id, otherId));
    io.to(`user:${otherId}`).emit('friends:changed');
    res.json({ ok: true });
  });

  app.get('/api/messages/:userId', requireUser, (req, res) => {
    const other = Number(req.params.userId);
    if (!areFriends(req.user.id, other)) return res.status(403).json({ error: 'You can only message friends.' });
    res.json({ messages: q.thread.all(req.user.id, other, other, req.user.id) });
  });

  app.get('/health', (req, res) => res.json({ ok: true }));
  app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));
  app.get(/^\/(?!api\/|socket\.io\/).*/, (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

  // --- Realtime ---
  io.use((socket, next) => {
    const user = auth.userFromToken(auth.tokenFromCookieHeader(socket.request.headers.cookie));
    if (!user) return next(new Error('unauthorized'));
    socket.data.userId = user.id;
    next();
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId;
    const currentUser = () => q.userById.get(userId);
    socket.join(`user:${userId}`);
    clearTimeout(leaveTimers.get(userId));
    leaveTimers.delete(userId);
    const count = (online.get(userId) || 0) + 1;
    online.set(userId, count);
    if (count === 1) notifyFriends(userId, true);

    const reply = (cb, value) => { if (typeof cb === 'function') cb(value); };
    const limited = (() => {
      let windowStart = Date.now();
      let n = 0;
      return () => {
        const now = Date.now();
        if (now - windowStart > 10000) { windowStart = now; n = 0; }
        return ++n > 60;
      };
    })();

    socket.on('dm:send', (msg, cb) => {
      if (limited()) return reply(cb, { error: 'Slow down a little.' });
      const to = Number(msg && msg.to);
      const body = String((msg && msg.body) || '').trim().slice(0, 1000);
      if (!body) return reply(cb, { error: 'Empty message.' });
      if (!areFriends(userId, to)) return reply(cb, { error: 'You can only message friends.' });
      const now = Date.now();
      const info = q.insertMsg.run(userId, to, body, now);
      const out = { id: Number(info.lastInsertRowid), from_id: userId, to_id: to, body, created_at: now };
      io.to(`user:${to}`).to(`user:${userId}`).emit('dm:new', out);
      reply(cb, { ok: true });
    });

    socket.on('table:create', (opts, cb) => {
      const r = tables.create(currentUser(), opts || {});
      if (r.error) return reply(cb, r);
      reply(cb, { id: r.table.id });
    });
    socket.on('table:watch', (id, cb) => reply(cb, tables.watch(currentUser(), id)));
    socket.on('table:sit', (id, cb) => reply(cb, tables.sit(currentUser(), id)));
    socket.on('table:addBot', (id, cb) => reply(cb, tables.addBot(currentUser(), id)));
    socket.on('table:leave', (id, cb) => reply(cb, tables.leave(currentUser(), id)));
    socket.on('table:start', (id, cb) => reply(cb, tables.start(currentUser(), id)));
    socket.on('table:action', (p, cb) => {
      if (limited()) return reply(cb, { error: 'Slow down a little.' });
      reply(cb, tables.act(currentUser(), p && p.id, p && p.action));
    });
    socket.on('table:chat', (p, cb) => {
      if (limited()) return reply(cb, { error: 'Slow down a little.' });
      reply(cb, tables.chat(currentUser(), p && p.id, p && p.body));
    });

    socket.on('disconnect', () => {
      const left = (online.get(userId) || 1) - 1;
      if (left > 0) { online.set(userId, left); return; }
      online.delete(userId);
      notifyFriends(userId, false);
      // Give people a short grace period to reconnect (page reloads) before freeing their seat.
      leaveTimers.set(userId, setTimeout(() => {
        leaveTimers.delete(userId);
        if (!online.has(userId)) tables.disconnectUser(userId);
      }, 20000));
    });
  });

  return { app, server, io, db, ENGINES };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const { server } = createApp();
  server.listen(port, () => console.log(`PlayCircle running on http://localhost:${port}`));
}

module.exports = { createApp };
