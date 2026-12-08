# Conviction Markets

Paste a trading call from X → AI finds the call → it becomes a YES/NO prediction market on Solana → people bet test USDC → it settles on the real price → winners claim.

Built for the **Perps & Prediction Markets** hackathon (deadline ~Dec 9).

## What's here

```
conviction-markets/
├── programs/conviction_markets/
│   ├── src/lib.rs                 Anchor program: create_market, bet, resolve, claim
│   └── tests/markets.rs           Full-flow tests against the real SPL Token program
└── app/                           SvelteKit frontend + API
    ├── scripts/setup-devnet.ts    One-time: admin key, devnet SOL, test-USDC mint → .env
    ├── src/env.ts                 All config (reads .env)
    ├── src/lib/program.ts         Client for the program (instructions, accounts, payout math)
    ├── src/lib/wallet.svelte.ts   Wallet Standard connect (Phantom, Solflare, Backpack…)
    ├── src/lib/server/extract.ts  Post → calls (any OpenAI-compatible AI, default Groq free tier)
    ├── src/lib/server/markets.ts  Call → market question; CoinGecko prices for settlement
    └── src/routes/
        ├── +page.svelte           Paste post → see call → Create market
        ├── markets/               All markets, and one page per market (bet, settle, claim)
        └── api/                   extract · faucet (100 test USDC) · resolve (settle a market)
```

## Status

| Part | Status |
|---|---|
| Paste post → call → market question | Working (needs a Groq key) |
| Program: create, bet, resolve, claim, refunds | Tests pass (`cargo test`) |
| App ↔ program encoding | Checked byte-for-byte against the Rust program |
| Wallet connect, create market, bet, settle, claim, faucet | Built and type-checked; first real run is on devnet after you deploy |
| Settlement | Admin key signs with the CoinGecko price at expiry. Pyth is a later upgrade |

## How it works

- **Payouts are parimutuel.** Every bet goes into one pot. Winners split the whole pot by stake. If nobody bet on the winning side, everyone is refunded.
- **Demo mode** (on by default when creating a market): the market closes in 5 minutes, so you can show bet → settle → claim live.
- **Test USDC:** the "+100 test USDC" button mints from a faucet the server controls, so judges can try it with any wallet.
- **Settle market:** after a market closes, anyone can press it. The server fetches the CoinGecko price closest to expiry and signs as the resolver.
- **Prices on-chain** are USD × 10^9, so small tokens like BONK keep their precision.

## Setup

### 1. Deploy the program (Linux, macOS, or WSL on Windows)

Install guides: https://solana.com/docs/intro/installation · https://www.anchor-lang.com/docs/installation

```bash
solana config set --url devnet
solana-keygen new                 # skip if you already have ~/.config/solana/id.json
solana airdrop 2                  # or https://faucet.solana.com

anchor keys sync                  # replaces the placeholder program ID with your own
anchor build
anchor deploy --provider.cluster devnet
cargo test                        # runs the program tests (no validator needed)
```

Copy the program ID it prints.

### 2. Configure and run the app

```bash
cd app
npm install
cp .env.example .env
```

In `.env`, set:
- `LLM_API_KEY`: free key from https://console.groq.com
- `RPC_URL`: your OrbitFlare devnet URL (server only; the browser goes through `/api/rpc`)
- `PUBLIC_PROGRAM_ID`: from step 1

Then:

```bash
npm run setup     # creates admin key + test-USDC mint, writes them to .env
npm run dev       # http://localhost:5173
```

If `npm run setup` says the airdrop failed, send devnet SOL to the admin address it prints (https://faucet.solana.com) and run it again.

### 3. Try the full flow

1. Set your wallet to **devnet** (Phantom: Settings → Developer settings → Testnet mode).
2. Connect, then press **+100 test USDC**.
3. Paste a post (or click an example) → **Find the call** → **Create market** (demo mode on).
4. On the market page, bet YES or NO. Bet from a second wallet too, so both sides have money.
5. After 5 minutes, press **Settle market**, then **Claim**.

## Decisions (change any of these)

- **Assets:** SOL, BTC, ETH, JUP, BONK, WIF (`app/src/lib/server/markets.ts`)
- **Default expiry** when the post gives none: 7 days
- **Faucet:** 100 test USDC, once a minute per wallet (`app/src/routes/api/faucet/+server.ts`)
- **AI:** Groq free tier. Swap to Gemini or local Ollama by changing `LLM_BASE_URL` / `LLM_MODEL`
- **RPC:** OrbitFlare

## Next

- Pyth price verification in `resolve` (replaces trusting the admin key)
- Caller profiles: hit rate per X account
- Stretch: "copy / fade on perps" button
- Deploy the app (e.g. Vercel) and record the demo video
