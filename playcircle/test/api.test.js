'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../server/index');

async function withServer(fn) {
  const { server, db } = createApp({ dbFile: ':memory:' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { server.close(); db.close(); }
}

function client(base) {
  let cookie = '';
  return async (path, body, extraHeaders = {}) => {
    const res = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

test('signup, login, session and validation', async () => {
  await withServer(async (base) => {
    const a = client(base);
    assert.strictEqual((await a('/api/signup', { username: 'ab', password: 'secret123' })).status, 400, 'short username');
    assert.strictEqual((await a('/api/signup', { username: 'alice', password: 'short' })).status, 400, 'weak password');
    const ok = await a('/api/signup', { username: 'alice', password: 'secret123' });
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.data.user.coins, 10000);
    assert.strictEqual(ok.data.user.pass_hash, undefined, 'never leaks the hash');
    assert.strictEqual((await a('/api/signup', { username: 'ALICE', password: 'secret123' })).status, 400, 'case-insensitive unique');
    assert.strictEqual((await a('/api/me')).status, 200);
    await a('/api/logout', {});
    assert.strictEqual((await a('/api/me')).status, 401);
    assert.strictEqual((await a('/api/login', { username: 'alice', password: 'wrong1234' })).status, 400);
    assert.strictEqual((await a('/api/login', { username: 'alice', password: 'secret123' })).status, 200);
  });
});

test('cross-site POSTs are rejected', async () => {
  await withServer(async (base) => {
    const a = client(base);
    const r = await a('/api/signup', { username: 'eve', password: 'secret123' }, { Origin: 'https://evil.example' });
    assert.strictEqual(r.status, 403);
  });
});

test('messages are only between friends', async () => {
  await withServer(async (base) => {
    const a = client(base);
    const b = client(base);
    await a('/api/signup', { username: 'alice', password: 'secret123' });
    const bob = await b('/api/signup', { username: 'bob', password: 'secret123' });
    assert.strictEqual((await a(`/api/messages/${bob.data.user.id}`)).status, 403);
    await a('/api/friends/request', { username: 'bob' });
    const friendsOfBob = await b('/api/friends');
    assert.strictEqual(friendsOfBob.data.friends[0].incoming, true);
    const aliceId = friendsOfBob.data.friends[0].id;
    // The requester cannot accept their own request.
    assert.strictEqual((await a('/api/friends/accept', { userId: bob.data.user.id })).status, 400);
    assert.strictEqual((await b('/api/friends/accept', { userId: aliceId })).status, 200);
    assert.strictEqual((await a(`/api/messages/${bob.data.user.id}`)).status, 200);
  });
});

test('daily bonus only once per day', async () => {
  await withServer(async (base) => {
    const a = client(base);
    await a('/api/signup', { username: 'alice', password: 'secret123' });
    const first = await a('/api/bonus', {});
    assert.strictEqual(first.status, 200);
    assert.strictEqual(first.data.user.coins, 11000);
    assert.strictEqual((await a('/api/bonus', {})).status, 400);
  });
});
