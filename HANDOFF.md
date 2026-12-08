# Handoff — Conviction Markets

_Last updated: Sat 5 Dec 2026. Hackathon: Perps & Prediction Markets, deadline ~Wed 9 Dec (confirm exact time + time zone)._

Prediction markets on public trading calls. Paste a post from X → AI extracts the call → a YES/NO market is created on Solana devnet → people bet test USDC → it settles on the real price → winners claim.

**Where things are**
- Repo: https://github.com/adetyaz/conviction-markets (private, branch `main`). Clone it on Ubuntu into your home folder. It was built on Windows at `Documents\Projects\Work\conviction-markets`.
- Plan doc (idea, pitch, user stories, how we win): https://claude.ai/artifact/4p3rGo1uxN8V318zszUs2u
- Setup steps: `README.md`

**Status in one line:** the program and the full app UI are written and type-check clean. **Nothing has run on devnet yet.** The next job is the deploy in §2.

---

## 1. What's done

### Program and backend

| Area | What exists | Verified how |
|---|---|---|
| Solana program | `create_market`, `bet`, `resolve`, `claim`. Parimutuel payouts, refunds if winning side is empty, USDC vault owned by the market PDA | `cargo test`: 2 tests, full flow + refund path, all error cases. Passing |
| Program client (TS) | Instruction builders, account decoders, PDAs, payout math. No IDL needed. Also `fetchPositionsByUser` (memcmp on user at offset 8) and `fetchMarketsByAddress` (batches of 100) | Compared byte-for-byte with Rust encodings: 8/8 checks pass |
| AI extraction | `POST /api/extract`: post text → calls → market questions. Groq free tier, any OpenAI-compatible API | Ran against a fake AI server: recap → no call, unsupported token → skipped with reason, empty input → 400 |
| Faucet | `POST /api/faucet`: 100 test USDC, once per minute per wallet | Input validation tested. Minting needs devnet |
| Settlement | `POST /api/resolve`: admin key signs with CoinGecko price closest to expiry | Input validation tested. Needs devnet |
| Devnet setup script | `npm run setup`: admin keypair, SOL airdrop, test-USDC mint → writes `.env` | Type-checked only |

### App UI (redesigned 5 Dec)

The design is an orange textured hero, cream background, dark brown ink and yellow accents. Display type is Anton, labels Barlow Condensed and body text Inter. All tokens and utility classes are in `app/src/app.css`.

| Page | Route | What it does |
|---|---|---|
| Home | `/` | Hero, paste form with example posts, 3-step progress, extracted calls with **Create market**, demo-mode switch, 3 live markets, how-it-works rows |
| Markets | `/markets` | Stats panel, filters (All / Open / Awaiting settlement / Settled), sort, market cards. On error: retry + "Open market by address" |
| Market | `/markets/[address]` | Odds, details, bet form (YES/NO, amount, quick picks, estimated payout), settle, result, your position, claim. Polls every 10 s while open |
| My bets | `/portfolio` | Your positions grouped: Ready to claim / Open / Waiting for settlement / Finished. Inline Claim |
| Callers | `/callers` | Scoreboard of X accounts ranked by hit rate |
| Caller | `/callers/[handle]` | One account's stats and calls |
| How it works | `/how-it-works` | Steps, settlement disclosure, payout maths, test money, FAQ |
| Errors | `+error.svelte`, `src/error.html` | 404 (page / market / caller), 400, 429, 503, 500, plus a static last-resort page |

Shared pieces:
- **Wallet:** a picker dialog for Phantom, Solflare and Backpack, with download links if none is installed. It reconnects silently on reload. The account menu shows balance, **Get 100 test USDC**, copy address, My bets, explorer and Disconnect.
- **Errors:** `lib/errors.ts` turns program errors (6000–6012), wallet rejections, missing SOL, expired blockhash and network errors into plain sentences.
- **Footer:** shows RPC status and the current slot, read server-side with a 4 s timeout.

| Check | Result |
|---|---|
| `npm run check` (svelte-check) | 0 errors, 0 warnings |
| `npm run build` | Succeeds |
| Screenshots, desktop + 390 px mobile | Home, Markets (no-config state), market 404, bad-address 404, My bets (not connected), How it works, `/nope` 404 |
| **Not seen yet** | Anything that needs a deployed program or a real wallet: market cards with data, betting, settling, claiming, My bets with positions, callers with data |

### Fixed during the redesign

- **`Buffer is not defined` crashed every page in the browser.** This was already in the code before the redesign and would have broken all on-chain features. It's fixed in `app/src/hooks.client.ts`.
- **Demo-mode label:** the home page card now says "closes 5 min after creation" when demo mode is on.
- **`error()` calls:** moved to the SvelteKit 3 form `error(404, message, { kind })`.

---

## 2. Do this first, on Ubuntu (about 45–90 min)

1. **Install the toolchain:**
   ```bash
   # Solana CLI + Rust + Anchor (avm) in one go
   curl --proto '=https' --tlsv1.2 -sSfL https://solana-install.solana.workers.dev | bash
   avm install 0.31.1 && avm use 0.31.1     # must match anchor-lang = 0.31.1
   # Node 22 via nvm
   curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
   nvm install 22
   ```
   Check with `solana --version`, `anchor --version` and `node -v`.
2. **Deploy the program:**
   ```bash
   solana-keygen new                 # skip if ~/.config/solana/id.json exists
   solana config set --url devnet
   solana airdrop 2                  # or https://faucet.solana.com
   anchor keys sync                  # replaces the placeholder program ID
   anchor build
   anchor deploy --provider.cluster devnet
   cargo test
   ```
   - `Anchor.toml` says `cluster = "localnet"`, so keep `--provider.cluster devnet` on the deploy command (or change it there).
   - **Back up `target/deploy/conviction_markets-keypair.json`.** It's the program's key, and `target/` is not in git. Without it you can't upgrade the program.
   - Commit the files `anchor keys sync` changes (`lib.rs` `declare_id!` and `Anchor.toml`).
3. **Configure the app:**
   ```bash
   cd app && npm install && cp .env.example .env
   ```
   Fill in `LLM_API_KEY` (console.groq.com), `RPC_URL` (OrbitFlare devnet, server only) and `PUBLIC_PROGRAM_ID` (from the deploy).
4. **Run setup, then the app:**
   ```bash
   npm run setup
   npm run dev
   ```
5. **End-to-end test** (README §3):
   1. Switch the wallet to devnet.
   2. Get 100 test USDC.
   3. Create a market with demo mode on.
   4. Bet from two wallets, one YES and one NO.
   5. Wait 5 min, then press Settle.
   6. Claim, and check the claim appears in My bets.

---

## 3. What's left

| Day | Task | Priority |
|---|---|---|
| Sat 5 Dec | Deploy program, first end-to-end run on devnet, fix whatever breaks | Must |
| Sat 5 Dec | Run 10–20 real X posts through extraction; tune the prompt in `app/src/lib/server/extract.ts` | Must |
| Sun 6 Dec | Check the pages not yet seen with real data (see §1 "Not seen yet"), on desktop and a real phone | Must |
| Sun 6 Dec | Pyth price verification in `resolve` (or keep admin settlement; it's already disclosed on `/how-it-works#settlement` and in the footer) | Should |
| Mon 7 Dec | "Copy / fade on perps" button | Stretch, cut first |
| Tue 8 Dec | Deploy app to Vercel, set env vars there, record 3-min demo video, write submission | Must |
| Wed 9 Dec | Buffer. Submit early | Must |

The caller profile pages and UI polish (loading, empty and error states, mobile) are done.

**Cut order if behind:** perps button → Pyth. Never cut paste → create → bet → settle → claim.

**Vercel deploy**
- Import the GitHub repo and set **Root Directory = `app`**. `adapter-auto` picks Vercel up automatically.
- Copy every var from `app/.env` into Vercel's env settings. `ADMIN_SECRET_KEY` must be a server-only (non-`PUBLIC_`) var.
- The faucet cooldown is in memory, so on serverless it's per instance. That's fine for judging.

**Submission checklist**
- [ ] Confirm deadline, judging criteria, submission requirements (Discord / email)
- [ ] Live app URL + program ID + GitHub repo (make it public, or give judges access)
- [ ] Demo video ≤ 3 min, using a real, recognisable call
- [ ] Mention OrbitFlare RPC in the submission (bounty)
- [ ] Say plainly that settlement is admin-signed with CoinGecko prices (if Pyth isn't done)

---

## 4. Code map

```
programs/conviction_markets/src/lib.rs        The program. Prices = USD × 10^9. Bets = test USDC (6 decimals)
programs/conviction_markets/tests/markets.rs  Program tests (solana-program-test, real SPL Token)
app/src/env.ts                                Every env var, with descriptions (SvelteKit 3 env system)
app/src/app.css                               Design system: tokens, type, buttons, chips, cards, fields
app/src/app.html                              Fonts, theme colour
app/src/error.html                            Static fallback if the app itself can't render
app/src/hooks.client.ts                       Buffer polyfill. Don't remove: spl-token needs it in the browser
app/src/lib/program.ts                        Client: instructions, decoders, PDAs, payoutFor(), yesOdds(), fetch helpers
app/src/lib/actions.ts                        createMarket, placeBet, claimPayout, settleMarket (shared by pages)
app/src/lib/solana.ts                         Connection, program/mint/resolver keys, explorer links
app/src/lib/wallet.svelte.ts                  Wallet state, picker, silent reconnect, faucet, signAndSend()
app/src/lib/errors.ts                         friendlyError(): error → plain sentence
app/src/lib/format.ts                         Money, dates, countdown, market status, X handle parsing
app/src/lib/callers.ts                        Hit-rate stats per X account
app/src/lib/clock.svelte.ts                   Shared 1-second clock for countdowns
app/src/lib/components/                       Icon, Notice, PageHero, OddsBar, StatusChip, MarketCard,
                                              ErrorState, WalletPicker, WalletButton
app/src/lib/server/extract.ts                 AI prompt + call to the AI provider
app/src/lib/server/markets.ts                 Supported assets, call → market params, CoinGecko prices
app/src/lib/server/admin.ts                   Admin keypair from ADMIN_SECRET_KEY
app/src/routes/                               Pages listed in §1, plus api/{extract,faucet,resolve}
app/static/topo.svg, topo-dark.svg            Background textures
app/scripts/setup-devnet.ts                   One-time devnet setup (npm run setup)
```

**Env vars** (`app/.env`, never committed)

| Var | Set by | Notes |
|---|---|---|
| `LLM_API_KEY` | You | Groq free key |
| `LLM_BASE_URL`, `LLM_MODEL` | Default | Groq + `openai/gpt-oss-120b`. Check model still exists at console.groq.com/docs/models |
| `RPC_URL` | You | OrbitFlare devnet URL (server only; the browser goes through `/api/rpc`) |
| `PUBLIC_PROGRAM_ID` | You | From `anchor deploy` |
| `PUBLIC_USDC_MINT`, `PUBLIC_RESOLVER`, `ADMIN_SECRET_KEY` | `npm run setup` | Never commit `ADMIN_SECRET_KEY` |
| `CG_API_KEY`, `CG_PRO` | You (optional) | Works without a key at low volume |

---

## 5. Decisions made (change freely)

- **Assets:** SOL, BTC, ETH, JUP, BONK, WIF only (`SUPPORTED` in `markets.ts`)
- **Default expiry** when the post gives none: 7 days. **Demo mode:** 5 minutes
- **Payouts:** parimutuel, 0% fee
- **Settlement:** admin key + CoinGecko price nearest expiry (live price if settled within 15 min)
- **Bets:** our own test-USDC mint; faucet gives 100 per minute per wallet
- **No IDL:** the client is hand-written and checked against Rust. If you change an instruction, account or error in `lib.rs`, update `program.ts` (and the error list in `errors.ts`) to match
- **Caller hit rate** = markets that resolved YES ÷ (YES + NO). Refunded markets don't count
- **UI:** no component libraries. Dialogs use native `<dialog>` and `popover`. YES/NO are always written out, never shown by colour alone. Small text on orange is ink; cream-on-orange is only for big display type

---

## 6. Known issues and risks

- **Not run on devnet yet.** Expect small fixes on first run.
- **Placeholder program ID** (`GLDo5Cp…`) until you run `anchor keys sync`.
- **Wallet network:** wallets must be in devnet/testnet mode or they may warn on signing.
- **Faucet cooldown is in memory.** It resets on restart and isn't shared across serverless instances. Fine for a demo.
- **Settlement trusts the admin key.** Disclosed in the app; add Pyth if time allows.
- **CoinGecko history** (`market_chart/range`) is only used when settling 15+ min after expiry; not yet tried against a real key.
- **`getProgramAccounts`** powers the markets list, callers, and My bets. If OrbitFlare limits it, those pages show an error with retry; single market pages still work.
- **Fonts load from Google Fonts.** Offline or blocked, the app falls back to system fonts.

---

## 7. Hackathons

| | Perps & Prediction Markets | Long Tail (CoinGecko × Superteam) |
|---|---|---|
| Deadline | ~Dec 9 (confirm) | Dec 15, results Dec 22 |
| This repo | Yes, this is the entry | Next: caller scoreboard using CoinGecko long-tail prices, reusing `extract.ts` and `/callers` |
| Prizes | $50k / $30k / $20k + OrbitFlare bounty | $100k+ across 20 winners, 4 tracks |
| Unknown | Judging criteria, rules | Track names, judging criteria, whether reusing this project is allowed |
