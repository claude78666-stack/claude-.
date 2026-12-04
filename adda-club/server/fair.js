// Provably fair randomness.
// Each player has a secret server seed (only its SHA-256 hash is shown in advance),
// their own client seed, and a nonce that goes up by one every round.
// Result floats = HMAC_SHA256(serverSeed, `${clientSeed}:${nonce}:${round}`), 4 bytes per float.
// When the player rotates seeds, the old server seed is revealed and every past
// result can be recomputed to prove nothing was changed after the bet.
const crypto = require('crypto');
const { db } = require('./db');

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function getSeeds(userId) {
  let s = db.prepare('SELECT * FROM seeds WHERE user_id = ?').get(userId);
  if (!s) {
    db.prepare('INSERT INTO seeds (user_id, server_seed, client_seed, nonce) VALUES (?,?,?,0)')
      .run(userId, crypto.randomBytes(32).toString('hex'), crypto.randomBytes(8).toString('hex'));
    s = db.prepare('SELECT * FROM seeds WHERE user_id = ?').get(userId);
  }
  return s;
}

function publicSeeds(userId) {
  const s = getSeeds(userId);
  return { serverSeedHash: sha256(s.server_seed), clientSeed: s.client_seed, nonce: s.nonce };
}

function rotate(userId, newClientSeed) {
  const s = getSeeds(userId);
  const client = String(newClientSeed || crypto.randomBytes(8).toString('hex')).slice(0, 64);
  db.prepare('UPDATE seeds SET server_seed = ?, client_seed = ?, nonce = 0 WHERE user_id = ?')
    .run(crypto.randomBytes(32).toString('hex'), client, userId);
  return { revealedServerSeed: s.server_seed, revealedHash: sha256(s.server_seed), ...publicSeeds(userId) };
}

function floatStream(serverSeed, clientSeed, nonce) {
  let round = 0, buf = null, pos = 32;
  return function next() {
    if (pos >= 32) {
      buf = crypto.createHmac('sha256', serverSeed).update(`${clientSeed}:${nonce}:${round++}`).digest();
      pos = 0;
    }
    const f = buf.readUInt32BE(pos) / 4294967296;
    pos += 4;
    return f;
  };
}

// Takes the next nonce for a user and returns a float generator plus proof info.
function nextRound(userId) {
  const s = getSeeds(userId);
  db.prepare('UPDATE seeds SET nonce = nonce + 1 WHERE user_id = ?').run(userId);
  return { rng: floatStream(s.server_seed, s.client_seed, s.nonce), proof: { serverSeedHash: sha256(s.server_seed), clientSeed: s.client_seed, nonce: s.nonce } };
}

function shuffle(rng, n) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

module.exports = { sha256, publicSeeds, rotate, nextRound, floatStream, shuffle };
