// Reels storage guard: uploads stop before they can fill the disk.
process.env.DB_FILE = ':memory:';
process.env.DEMO_LOGIN = 'true';
process.env.REELS_MAX_TOTAL_MB = '1';
process.env.REELS_MIN_FREE_MB = '0';
const test = require('node:test');
const assert = require('node:assert');
const { db } = require('../server/db');
const { server } = require('../server/index');

let base;
test.before(() => new Promise((ok) => server.listen(0, '127.0.0.1', () => { base = 'http://127.0.0.1:' + server.address().port; ok(); })));
test.after(() => { server.close(); setTimeout(() => process.exit(0), 50); });

const webm = (kb) => { const b = Buffer.alloc(kb * 1024); b.set([0x1a, 0x45, 0xdf, 0xa3]); return b; };
const upload = (token, buf) => fetch(base + '/api/reels/upload', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'video/webm' }, body: buf })
  .then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));

test('total reel storage is capped, and old unposted drafts are cleared', async () => {
  const { token } = await (await fetch(base + '/api/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'reeler' }) })).json();
  assert.equal((await upload(token, webm(600))).status, 200);
  const full = await upload(token, webm(600));
  assert.equal(full.status, 507);
  assert.match(full.json.error, /storage is full/);
  // The first upload was never posted: after an hour it's cleared and there's room again.
  db.prepare('UPDATE post_videos SET created_at=?').run(Date.now() - 2 * 3600e3);
  assert.equal((await upload(token, webm(600))).status, 200);
});

test('save toggles, saved list is private, Friends shows only people you follow', async () => {
  const demo = async (name) => (await (await fetch(base + '/api/auth/demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) })).json()).token;
  const call = (path, token, method = 'GET', body) => fetch(base + '/api' + path, { method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }).then((r) => r.json());
  const maker = await demo('maker'), viewer = await demo('viewer');
  db.prepare('UPDATE post_videos SET created_at=?').run(Date.now() - 2 * 3600e3); // clear earlier drafts to make room
  const { key } = (await upload(maker, webm(10))).json;
  const post = await call('/posts', maker, 'POST', { text: 'hi', video: key });
  assert.deepEqual(await call(`/posts/${post.id}/save`, viewer, 'POST'), { saved: true });
  assert.equal((await call('/saved', viewer))[0].id, post.id);
  assert.equal((await call('/saved', maker)).length, 0);
  assert.equal((await call('/reels', viewer)).find((p) => p.id === post.id).saved, true);
  assert.equal((await call('/reels?scope=friends', viewer)).length, 0);
  const makerId = (await call('/me', maker)).id;
  await call(`/users/${makerId}/follow`, viewer, 'POST');
  const friends = await call('/reels?scope=friends', viewer);
  assert.equal(friends.length, 1); assert.equal(friends[0].following, true);
  assert.equal((await call('/reels/friends', viewer))[0].id, makerId);
  assert.deepEqual(await call(`/posts/${post.id}/save`, viewer, 'POST'), { saved: false });
  assert.equal((await call('/saved', viewer)).length, 0);
});
