# PutUp

Talk is cheap on Crypto Twitter. PutUp makes it cost something.

PutUp turns a trading call into a prediction market on Solana. A caller stakes on their own call, or someone pastes a call they disagree with and stakes against it. Everyone else backs or fades. When the market closes it settles on the real price, winners split the pot, and the result goes on the caller's permanent track record.

**Live on Solana devnet:** https://tryputup.vercel.app. It runs on test USDC, so it's free to try.

Built for the Perps & Prediction Markets hackathon.

## The problem

Calls on X are free. Someone tells 100,000 followers "ETH to $10k". If it hits, they're a genius. If it misses, they delete the post. The followers carry all the risk and the caller carries none.

PutUp puts money behind every call and keeps a record that can't be deleted.

## What it does

### Features

- **Make a call.** Pick a coin, up or down, a target price and a close date, then stake on it. The form shows live prices.
- **Bet on someone else's call.** Paste an X post. AI finds the call in it (coin, direction, target, deadline) and turns it into a market. Stake to back it or to fade it.
- **Back or fade.** Anyone can bet on either side of an open market. Back means the call is right, fade means it's wrong.
- **Settlement on the real price.** After the market closes, anyone can press **Settle market**. The server looks up the CoinGecko price at the close time and records the result on-chain.
- **Claim.** Winners claim their share of the pot to their wallet.
- **Caller track records.** Every settled market counts toward the caller's X handle: hit rate, calls made, money pooled, and what the caller won or lost on their own calls.
- **Portfolio.** Your open bets, settled bets and anything waiting to be claimed.
- **Share.** Each market has a share image and a ready-made post for X.
- **Test USDC faucet.** One button gives 100 test USDC, so anyone can try it with any wallet.
- **Demo mode.** A market can close in 5 minutes, which is enough to show bet, settle and claim live.

Supported coins: SOL, BTC, ETH, JUP, BONK and WIF.

### What it doesn't do

- **No real money.** It runs on Solana devnet with a test token.
- **Settlement isn't trustless yet.** A server-held resolver key signs the final price from CoinGecko. The program trusts that key. Reading the price from Pyth on-chain is the planned replacement.
- **Price calls only.** A call must be a coin going above or below a price by a date. Other predictions (launches, events, "this coin will flip that one") aren't supported.
- **No way to sell a position early.** A bet stays in until the market settles.
- **No order book or odds.** Payouts are parimutuel: the pot is split among winners in proportion to their stake.
- **Callers aren't verified.** A market is tied to an X handle by the post link. PutUp doesn't check that the person who opened it owns that handle.

## User stories

**Caller: "I want people to know I mean it."**
Ada thinks SOL will be at $300 by March 31. She opens **Make a call**, picks SOL, up, $300 and the date, stakes 50 test USDC and posts the share link on X. Her followers back or fade her. When the market settles, the result lands on her track record whichever way it goes.

**Fader: "That call is wrong, and I'll stake on it."**
Mei sees a post saying ETH will hit $10k by the end of the year. She pastes the post link into PutUp. AI reads the call: ETH, up, $10,000, December 31. She stakes against it, and her share post invites others to join the fade.

**Follower: "I want to bet on whether this person is right."**
Priya opens Mei's market from X. She connects her wallet, takes 100 test USDC from the faucet and backs the original call with 10.

**Anyone: "The market closed. Settle it and pay me."**
When the close time passes, Lucas presses **Settle market**. The program records the outcome, and each winner presses **Claim** to get their share of the pot.

**Reader: "Who is actually worth listening to?"**
On **Callers**, every X handle with a market shows its record: calls, hits, misses, hit rate and money pooled.

## Architecture

```
            Browser (SvelteKit app, Svelte 5)
            ├─ Wallet Standard: Phantom, Solflare, Backpack…
            ├─ Builds and signs transactions in the wallet
            └─ Reads markets and positions from the program
                    │                         │
          /api/* on the server          JSON-RPC via /api/rpc
                    │                         │
   ┌────────────────┼──────────────┐          ▼
   │ extract  ──► AI (Groq, any    │   OrbitFlare RPC (devnet)
   │              OpenAI-compatible│          │
   │ call, prices ─► CoinGecko     │          ▼
   │ resolve  ──► CoinGecko price, │   Anchor program on Solana
   │              signs with the   │   create_market · bet ·
   │              resolver key ────┼─► resolve · claim
   │ faucet   ──► mints test USDC  │   Market, Position, vault PDAs
   └───────────────────────────────┘
```

### Parts

| Part | Where | What it does |
|---|---|---|
| Solana program | [programs/conviction_markets/src/lib.rs](programs/conviction_markets/src/lib.rs) | Holds stakes in a vault per market, records outcomes and pays out. Anchor, Rust. |
| Web app | [app/src/routes/](app/src/routes/) | Pages for Make a call, Markets, a market page, Callers, Portfolio and How it works. SvelteKit, deployed on Vercel. |
| Program client | [app/src/lib/program.ts](app/src/lib/program.ts) | Instruction builders, account decoding and payout math, matched byte for byte to the program. |
| Transaction sender | [app/src/lib/send.ts](app/src/lib/send.ts) | Sends a signed transaction, re-sends it until it confirms and polls status over HTTP. |
| Call extraction | [app/src/lib/server/extract.ts](app/src/lib/server/extract.ts) | Prompts an OpenAI-compatible model to find calls in a post and return JSON. |
| Market rules | [app/src/lib/server/markets.ts](app/src/lib/server/markets.ts) | Turns a call into market parameters, checks the coin is supported and fetches prices. |
| RPC relay | [app/src/routes/api/rpc/+server.ts](app/src/routes/api/rpc/+server.ts) | Forwards browser RPC calls to OrbitFlare, so the RPC key stays on the server. Falls back to the public devnet RPC if OrbitFlare can't be reached. |

### On-chain accounts

| Account | Seeds | Holds |
|---|---|---|
| `Market` | `"market"`, creator, market id | Coin, direction, target price, close time, post link, pool sizes, outcome, final price |
| Vault (token account) | `"vault"`, market | Every stake in the market, owned by the market account |
| `Position` | `"position"`, market, user | One user's back and fade amounts in one market, and whether they've claimed |

Prices are stored as USD × 10⁹, so small-priced coins like BONK keep their precision. Test USDC has 6 decimals.

### Program instructions

| Instruction | Who signs | Rules |
|---|---|---|
| `create_market` | Creator | Target above zero, close time in the future |
| `bet` | Bettor | Market open and not yet settled. Moves the stake into the vault. |
| `resolve` | Resolver key | Only after the close time, only once. If nobody bet on the winning side, the market is voided and everyone is refunded. |
| `claim` | Bettor | After settlement, once per position. Pays `your stake × total pot ÷ winning pool`, or your full stake back if the market was voided. |

## Technical flow

**Making a market from a post**
1. The browser sends the post text and date to `/api/extract`.
2. The server asks the model for the calls in the post. Relative deadlines ("by end of month", "2026") are converted to days from the post date.
3. `markets.ts` checks the coin is supported, fetches the live price, rejects targets that have already been hit and builds the market parameters. With no deadline in the post, the market closes in 7 days.
4. The browser builds one transaction with `create_market` and, if the opener is staking, `bet`. The wallet signs it.
5. `send.ts` sends it through `/api/rpc` and waits until it confirms.

**Making your own call:** the same flow, with `/api/call` checking the form instead of `/api/extract`.

**Betting:** the browser builds `bet` for Back (YES) or Fade (NO). The program moves the stake from the bettor's token account into the market's vault and adds it to their `Position`.

**Settling**
1. After the close time, anyone presses **Settle market**, which calls `/api/resolve`.
2. The server checks the market has closed and isn't settled, then fetches the CoinGecko price closest to the close time.
3. The server signs `resolve` with the resolver key. The program compares the final price with the target and records the outcome: call right, call wrong or refunded.

**Claiming:** the winner signs `claim`. The market account signs the transfer out of the vault.

**Reading data:** market lists, caller records and portfolios come straight from the program through `getProgramAccounts`. There is no separate database.

## Run it yourself

You need Node 22 or later, Rust, the [Solana CLI](https://solana.com/docs/intro/installation) and [Anchor](https://www.anchor-lang.com/docs/installation).

### 1. Deploy the program

```bash
solana config set --url devnet
solana-keygen new          # skip if you already have ~/.config/solana/id.json
solana airdrop 2           # or https://faucet.solana.com

anchor keys sync           # puts your own program ID in place
anchor build
anchor deploy --provider.cluster devnet
cargo test                 # program tests, no validator needed
```

Note the program ID it prints.

### 2. Configure and run the app

```bash
cd app
npm install
cp .env.example .env
```

In `.env`, set:

| Variable | Value |
|---|---|
| `LLM_API_KEY` | A free key from https://console.groq.com |
| `RPC_URL` | Your OrbitFlare devnet URL, starting with `https://`. Server only. |
| `PUBLIC_PROGRAM_ID` | The program ID from step 1 |
| `CG_API_KEY` | A CoinGecko demo key |

Then:

```bash
npm run setup    # creates the resolver key and test-USDC mint, writes them to .env
npm run dev      # http://localhost:5173
```

If `npm run setup` reports a failed airdrop, send devnet SOL to the address it prints and run it again.

### 3. Test

```bash
cargo test                  # program
cd app && npx tsx scripts/e2e.ts   # every feature against devnet, with the app running
```

### Deploying the app

On Vercel, set the root directory to `app` and add the same variables as `.env`. `ADMIN_SECRET_KEY` holds the resolver key. Keep it out of git and out of any `PUBLIC_` variable.

## Next

- Settle from a Pyth price on-chain instead of the resolver key
- Verify that a caller owns their X handle
- Let people sell a position before the market closes
- Mainnet with real USDC
