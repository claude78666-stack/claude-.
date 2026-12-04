// Payout transactions, checked offline: decode every instruction the server would sign and send.
process.env.DB_FILE = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const web3 = require('@solana/web3.js');
const spl = require('@solana/spl-token');
const payouts = require('../server/payouts');

test('token amounts convert to base units exactly', () => {
  assert.equal(payouts.toRaw(1.5, 6), 1500000n);
  assert.equal(payouts.toRaw(0.1 + 0.2, 6), 300000n);
  assert.equal(payouts.toRaw(3000, 9), 3000000000000n);
  assert.equal(payouts.toRaw(10000, 0), 10000n);
  assert.throws(() => payouts.toRaw(0, 6));
  assert.throws(() => payouts.toRaw(-5, 6));
});

for (const [label, programId] of [['classic SPL Token', spl.TOKEN_PROGRAM_ID], ['Token-2022', spl.TOKEN_2022_PROGRAM_ID]]) {
  test(`payout transaction is correct for ${label}`, () => {
    const payer = web3.Keypair.generate().publicKey, mint = web3.Keypair.generate().publicKey, winner = web3.Keypair.generate().publicKey;
    const txn = payouts.buildTransfer({ payer, mint, programId, decimals: 6, toWallet: winner.toBase58(), amount: 3000 });
    assert.equal(txn.instructions.length, 2);
    const [create, transfer] = txn.instructions;
    const winnerAta = spl.getAssociatedTokenAddressSync(mint, winner, false, programId);
    const treasuryAta = spl.getAssociatedTokenAddressSync(mint, payer, false, programId);
    // 1. create the winner's token account if missing (idempotent: never fails if it exists)
    assert.ok(create.programId.equals(spl.ASSOCIATED_TOKEN_PROGRAM_ID));
    assert.deepEqual([...create.data], [1]);
    assert.ok(create.keys[0].pubkey.equals(payer) && create.keys[0].isSigner);
    assert.ok(create.keys[1].pubkey.equals(winnerAta));
    assert.ok(create.keys[2].pubkey.equals(winner));
    assert.ok(create.keys[3].pubkey.equals(mint));
    assert.ok(create.keys[5].pubkey.equals(programId));
    // 2. transferChecked of exactly our mint, amount and decimals, treasury -> winner
    const d = spl.decodeTransferCheckedInstruction(transfer, programId);
    assert.equal(d.data.amount, 3000000000n);
    assert.equal(d.data.decimals, 6);
    assert.ok(d.keys.mint.pubkey.equals(mint));
    assert.ok(d.keys.source.pubkey.equals(treasuryAta));
    assert.ok(d.keys.destination.pubkey.equals(winnerAta));
    assert.ok(d.keys.owner.pubkey.equals(payer) && d.keys.owner.isSigner);
    // the treasury is the only signer and pays the fee
    txn.recentBlockhash = web3.Keypair.generate().publicKey.toBase58(); txn.feePayer = payer;
    const msg = txn.compileMessage();
    assert.equal(msg.header.numRequiredSignatures, 1);
    assert.ok(msg.accountKeys[0].equals(payer));
  });
}

test('refuses to pay a program-owned (off-curve) address', () => {
  const mint = web3.Keypair.generate().publicKey;
  const [pda] = web3.PublicKey.findProgramAddressSync([Buffer.from('x')], spl.TOKEN_PROGRAM_ID);
  assert.throws(() => payouts.buildTransfer({ payer: web3.Keypair.generate().publicKey, mint, programId: spl.TOKEN_PROGRAM_ID, decimals: 6, toWallet: pda.toBase58(), amount: 1 }), /normal wallet/);
});

test('reads the mint from chain and detects Token-2022 (pump.fun)', async () => {
  const config = require('../server/config');
  const mint = web3.Keypair.generate().publicKey;
  config.tokenMint = mint.toBase58();
  const data = Buffer.alloc(spl.MINT_SIZE);
  spl.MintLayout.encode({ mintAuthorityOption: 0, mintAuthority: web3.PublicKey.default, supply: 1000000000000000n, decimals: 6,
    isInitialized: true, freezeAuthorityOption: 0, freezeAuthority: web3.PublicKey.default }, data);
  const acc = { owner: spl.TOKEN_2022_PROGRAM_ID, data, lamports: 1, executable: false };
  const conn = { getAccountInfo: async (pk) => (pk.equals(mint) ? acc : null), commitment: 'confirmed' };
  const info = await payouts.getMintInfo(conn);
  assert.ok(info.mint.equals(mint));
  assert.ok(info.programId.equals(spl.TOKEN_2022_PROGRAM_ID));
  assert.equal(info.decimals, 6);
});
