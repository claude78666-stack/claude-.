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
