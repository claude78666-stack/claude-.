# Launch tonight: step by step

Plan for about 1–2 hours. Do the steps in order. Nothing here needs code changes.

## 0. What you need

| Thing | Where | Cost |
|---|---|---|
| Domain | Cloudflare Registrar, Porkbun or Namecheap | ~$10/yr |
| Host that keeps the server running (websockets + a disk) | **Render** (easiest), Railway, Fly.io, or a $5 VPS | ~$7/mo |
| Solana RPC key | helius.dev (free plan is enough to start) | free |
| TURN server for video on mobile data | metered.ca (free tier) or Cloudflare Calls TURN | free to start |
| Your admin wallet | your normal Phantom address | free |
| **A new treasury wallet** for prizes | make a fresh wallet in Phantom just for this | 0.5–1 SOL + prize tokens |

> ❌ Not Vercel/Netlify: they can't keep websockets (chat, video, live games) or the database running.

## 1. The treasury wallet (deposits and withdrawals)

1. In Phantom: **Add account → Create new**. Name it "Playmate treasury". Use it for nothing else.
2. Send it **0.5–1 SOL** (network fees: ~0.000005 SOL per prize, plus ~0.002 SOL the first time a winner has no $MATE account yet. We pay that, not the player).
3. Players' deposits arrive in this wallet and withdrawals are paid from it. Keep **only a few days of withdrawals** in it; move the rest to your main/cold wallet and top up by hand.
4. Export its private key (Phantom → Settings → the account → Show private key). It goes **only** into the host's secret settings as `TREASURY_SECRET_KEY`. Never in chat, GitHub, screenshots or a file in the repo.

## 2. Deploy on Render (easiest)

1. render.com → **New → Web Service** → connect this GitHub repo.
2. Root directory: `adda-club`. Runtime: **Docker** (it uses the `Dockerfile`).
3. Plan: **Starter** (the free plan sleeps and has no disk).
4. **Disks → Add disk**: mount path `/data`, 1 GB. (This holds the database. Without it, everything resets on each deploy.)
5. **Environment**: copy the variables from `.env.example`, fill in yours. Must-haves:
   - `PUBLIC_URL=https://yourdomain.com`
   - `DEMO_LOGIN=false`
   - `ADMIN_WALLETS=<your Phantom address>`
   - `TOKEN_MINT=<your pump.fun CA>`, `TOKEN_SYMBOL=MATE`
   - `SOLANA_RPC_URL=<Helius URL>`
   - `ICE_SERVERS=<with your TURN server>`
   - `TREASURY_SECRET_KEY=<treasury key>` (Render keeps it secret)
   - `PAYOUTS_ENABLED=false` for now
6. Deploy. Open the logs: you'll see a **launch checklist** (✓ / !). Fix every "!" except payouts.

**Railway / Fly.io** work the same way: Docker, a volume at `/data`, the same variables.
**VPS** (Hetzner/DigitalOcean): `docker run -d --restart=always -p 3000:3000 -v playmate:/data --env-file .env playmate`, with Caddy in front for automatic HTTPS (`yourdomain.com { reverse_proxy localhost:3000 }`).

## 3. Point your domain

1. Render → your service → **Settings → Custom domains → Add** `yourdomain.com` and `www.yourdomain.com`.
2. At your registrar, add the DNS records Render shows (a CNAME / A record). HTTPS turns on by itself in a few minutes.
3. If you use Cloudflare DNS: proxy (orange cloud) is fine. Leave `CLOUDFLARE=false` (your Render URL is still reachable directly).

`PUBLIC_URL` must be exactly the address people use. Wallet sign-in only works there, so look-alike phishing sites can't reuse logins.

## 4. Check everything (10 minutes)

On your laptop:
- [ ] The landing page loads, the phone preview animates, the QR code shows.
- [ ] **Connect wallet** → Phantom shows "yourdomain.com wants you to sign in" → sign → pick a name.
- [ ] Open `#/admin` (your admin wallet): the **Launch checklist** card is all green except payouts.
- [ ] Play 2–3 games. Open a video room, copy the link.

On your phone (on **mobile data**, not Wi-Fi):
- [ ] Scan the QR code → tap **Open in Phantom** → the site opens inside Phantom → Connect.
- [ ] Join the video room from your laptop's link. You should see each other. (If video fails only on mobile data, the TURN server in `ICE_SERVERS` is wrong.)
- [ ] Post a story, message a friend, check the 🔥 streak.

## 5. First real deposit and withdrawal (do this before opening to players)

The deposit and withdrawal code has only been tested against a fake Solana connection. Test it for real, with small amounts, before anyone else uses it.

1. Set `PAID_MODE=true`, `PAYOUTS_ENABLED=true`, `PAYOUT_AUTO_APPROVE_MAX=0` (every withdrawal waits for you). Redeploy.
2. Sign in with a second wallet that holds a little $MATE. Open **Wallet → Deposit**, pay a small amount, and check your balance goes up by what you sent.
3. Join a $1 tournament with a friend and finish it. Check the winner's balance and the 10% fee.
4. Withdraw a small amount. Open `#/admin` → Payouts → **Approve** it.
5. Open the transaction link → Solscan: it must show **your $MATE contract**, the right amount, to your own wallet.
6. All good? Set `PAYOUT_AUTO_APPROVE_MAX=2000` (or your own limit). Redeploy.

If a payout says "check explorer", **look on Solscan first** before approving it again. It may already have landed.

## 6. Announce

- Post the CA and the site link together everywhere. The site shows the CA with Copy / pump.fun / Solscan buttons.
- Tell people: "We never DM you, never ask for your seed phrase, and login is a free signature, never a transaction."

## 7. Keep it safe

- Turn on 2-factor login for Render, your registrar, GitHub, Helius and Cloudflare. Those are the real keys to the site.
- Treasury = hot wallet. Small balance, top up by hand. `PAYOUT_DAILY_CAP` stops a bug from draining it.
- Back up the database: Render → Disks → snapshots (daily, automatic on paid plans).
- Watch `#/admin` → Reports daily. Discover is 18+ and needs a human eye on photos and reports.
- Run **one** server only (SQLite). If you outgrow it, move to Postgres + Redis.
- If the treasury SOL drops below `PAYOUT_MIN_SOL`, payouts pause and the logs warn you. Top up SOL and they resume.

## Fees

`PLATFORM_FEE_PCT` (default 10%) is taken automatically from every tournament's entries. It's shown as "after 10% fee" on every lobby and explained in Terms. There are no free tournaments and no fee on deposits or withdrawals (you pay the small Solana network fee on withdrawals).
