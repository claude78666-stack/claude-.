// Security checks against the real HTTP server: wallet sign-in, seed rotation, error handling, uploads.
process.env.DB_FILE = ':memory:';
process.env.DEMO_LOGIN = 'true';
const test = require('node:test');
const assert = require('node:assert');
const nacl = require('tweetnacl');
const bs58 = require('bs58').default || require('bs58');
const config = require('../server/config');
const { server } = require('../server/index');

let base, host;
test.before(() => new Promise((ok) => server.listen(0, '127.0.0.1', () => {
  host = '127.0.0.1:' + server.address().port; base = 'http://' + host;
  config.publicUrl = base; // sign-in is locked to this address
  ok();
})));
test.after(() => { server.close(); setTimeout(() => process.exit(0), 50); });

const call = async (path, { method = 'GET', body, token, headers = {} } = {}) => {
  const r = await fetch(base + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = null; }
  return { status: r.status, json, text };
};
const b64 = (u8) => Buffer.from(u8).toString('base64');
const wallet = () => { const kp = nacl.sign.keyPair(); return { kp, pk: bs58.encode(kp.publicKey) }; };
const sign = (kp, message) => b64(nacl.sign.detached(new TextEncoder().encode(message), kp.secretKey));

test('wallet sign-in: SIWS message for our domain, bound to the wallet, single use', async () => {
  const a = wallet(), b = wallet();
  assert.equal((await call('/auth/nonce')).status, 400, 'a wallet address is required');
  const n = (await call('/auth/nonce?wallet=' + a.pk)).json;
  assert.ok(n.message.startsWith(`${host} wants you to sign in with your Solana account:\n${a.pk}\n`), 'standard SIWS header with our domain');
  assert.match(n.message, /Nonce: [0-9a-f]{32}\nIssued At: .+\nExpiration Time: .+$/);
  // a look-alike domain can't get a message
  // (fetch can't fake the Host header, so use the raw http module)
  const status = await new Promise((ok) => require('http').get({ host: '127.0.0.1', port: server.address().port, path: '/api/auth/nonce?wallet=' + a.pk, headers: { host: 'evil.example' } }, (r) => { r.resume(); ok(r.statusCode); }));
  assert.equal(status, 400);
  // someone else's signature over this message is refused, and the nonce is burned
  assert.equal((await call('/auth/verify', { method: 'POST', body: { wallet: a.pk, nonce: n.nonce, signature: sign(b.kp, n.message) } })).status, 401);
  assert.equal((await call('/auth/verify', { method: 'POST', body: { wallet: a.pk, nonce: n.nonce, signature: sign(a.kp, n.message) } })).status, 400, 'nonce is single use');
  // a nonce issued for wallet A can't be used to log in as wallet B
  const n2 = (await call('/auth/nonce?wallet=' + a.pk)).json;
  assert.equal((await call('/auth/verify', { method: 'POST', body: { wallet: b.pk, nonce: n2.nonce, signature: sign(b.kp, n2.message) } })).status, 400);
  // the right wallet signing the right message works
  const n3 = (await call('/auth/nonce?wallet=' + a.pk)).json;
  const ok = await call('/auth/verify', { method: 'POST', body: { wallet: a.pk, nonce: n3.nonce, signature: sign(a.kp, n3.message) } });
  assert.equal(ok.status, 200); assert.equal(ok.json.me.fullWallet, a.pk);
  // the session works, and stops working after logout
  assert.equal((await call('/me', { token: ok.json.token })).status, 200);
  await call('/auth/logout', { method: 'POST', token: ok.json.token });
  assert.equal((await call('/me', { token: ok.json.token })).status, 401);
});

test('sessions are stored hashed, never as the raw token', async () => {
  const { token } = (await call('/auth/demo', { method: 'POST', body: { name: 'hashy' } })).json;
  const { db } = require('../server/db');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE token=?').get(token).n, 0);
  assert.equal((await call('/me', { token })).status, 200);
});

test('seeds cannot be revealed while a Mines round is open (would reveal the bombs)', async () => {
  const { token } = (await call('/auth/demo', { method: 'POST', body: { name: 'miner' } })).json;
  const start = await call('/step/mines/start', { method: 'POST', token, body: { bet: 100, mines: 12 } });
  assert.equal(start.status, 200, start.text);
  const rot = await call('/fair/rotate', { method: 'POST', token, body: {} });
  assert.equal(rot.status, 400); assert.match(rot.json.error, /Finish your open/);
  // finish the round, then rotating is fine
  const done = await call('/step/mines/reveal', { method: 'POST', token, body: { tile: 0 } });
  if (!done.json.done) await call('/step/mines/cashout', { method: 'POST', token, body: {} });
  assert.equal((await call('/fair/rotate', { method: 'POST', token, body: {} })).status, 200);
});

test('bad JSON gets a short JSON error, never a stack trace', async () => {
  const r = await call('/posts', { method: 'POST', body: '{"text":', token: 'x' });
  assert.ok(r.status >= 400 && r.status < 500);
  assert.ok(!/at .*\.js:\d+/.test(r.text) && !r.text.includes('node_modules'), r.text);
});

test('post images are checked, stored by key and rate limited', async () => {
  const { token } = (await call('/auth/demo', { method: 'POST', body: { name: 'poster' } })).json;
  const fake = 'data:image/png;base64,' + Buffer.from('<script>alert(1)</script>xxxxxxxx').toString('base64');
  assert.equal((await call('/posts', { method: 'POST', token, body: { text: 'hi', image: fake } })).status, 400);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const p = await call('/posts', { method: 'POST', token, body: { text: 'pic', image: png } });
  assert.equal(p.status, 200, p.text);
  assert.match(p.json.image, /^\/api\/post-images\/[0-9a-f]{32}$/);
  const img = await fetch(base + p.json.image);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await call('/posts', { method: 'POST', token, body: { text: 'again' } })).status, 429, 'second post right away is slowed down');
});
