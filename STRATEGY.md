# Conviction — Strategy and Pivot

_Sun 6 Dec 2026. Perps & Prediction Markets deadline ~Wed 9 Dec. About 2.5 days left._

## 1. Honest assessment of the current version

The build quality and design are strong. The idea, as it stands, is not distinctive.

**Weakness 1: the market is just a price bet.**
"Will SOL be above $300 by March?" is the same product Polymarket and others already sell. Short-dated SOL price contracts already trade (e.g. a 15-minute SOL target contract on Public; daily "Solana up or down" markets on Polymarket). The tweet is only a label. A judge will ask: *why not just use Polymarket?*

**Weakness 2: tracking callers' accuracy already exists.**
- Santiment runs a KOL leaderboard that ranks influencers by historical alpha
- Shillist plots every coin top Crypto Twitter accounts mention against its price at the time of the tweet
- TraderRanker ranks Telegram callers by ROI and accuracy
- Since This Call tracks public financial predictions

**Weakness 3: nobody bets on a random person's tweet.**
With parimutuel payouts and no one else in the pool, most markets would sit empty.

**Weakness 4: nobody wants to paste other people's posts.**
The current flow asks users to do work (find a tweet, paste it) for no reward.

**Verdict:** two existing ideas combined, with very good design. Not yet a winner.

---

## 2. The pivot: bet on people, not prices

**Make every call cost something.** Whoever opens a market has to stake on it.

> Crypto Twitter is full of calls that cost nothing to make. Conviction makes them cost something. Callers stake on their own calls, and everyone else can back them or fade them, all on-chain.

**Proof people care:** two crypto influencers each put $100,000 in escrow with Myriad on Bitcoin's next move, with a prediction market alongside. The bearish one (Keyboard Monkey) won $200,000 when BTC crashed, and it made news. A call with real money behind it makes a story. A call with nothing behind it doesn't.

### What changes

| Before | After |
|---|---|
| Anyone pastes any tweet | A **caller** makes their own call and stakes on it, or a **fader** pastes someone else's call and stakes **against** it |
| Markets start empty | Every market starts with the opener's stake in it |
| "Bet on SOL's price" | "Back or fade **this person**" |
| Scoreboard = who tweeted well | Scoreboard = who **risked money** and won |
| The name is decoration | "Conviction" = put your money where your mouth is |

---

## 3. Why each kind of user shows up

Nobody should paste posts as a chore. Each role has its own reason to act.

### Callers: "Make a call"
- **Who:** traders and Crypto Twitter accounts who want credibility
- **What they do:** write a call in the app (asset, direction, target, date) and stake on it. One click shares it to X with a link to the market
- **Why:** if they're right, they win the faders' money. They also build a verifiable on-chain track record ("receipts") they can show off
- **No X API needed:** sharing uses X's free "post intent" link (`https://x.com/intent/post?text=…&url=…`)

### Faders: "Fade a call"
- **Who:** anyone who sees a loud call they think is wrong
- **What they do:** paste the link to someone else's post, then open the market by betting **against** it
- **Why:** they want to profit from someone being wrong. That's a much stronger reason than "paste a post"
- **Bonus:** the caller can later claim the market and stake on their own call ("@caller, 3 people are fading you, back yourself?")

### Everyone else: browse and bet
- **Who:** people scrolling X or the app
- **What they do:** open a shared link, then back or fade with a couple of clicks. They never post anything
- **Why:** it's fun to bet against loud accounts, and the less popular side pays more

### Later (roadmap, not for this hackathon)
- **Reply bot:** reply "@conviction fade" under any tweet to open a market. Needs paid X API access
- **Auto-feed:** watch a list of big callers and open markets on their calls automatically

---

## 4. What to build (2.5 days)

### Program: no change needed
The program already allows this: put `create_market` and `bet` in the same transaction. The caller's stake is just the creator's position on that market.

- **Caller's stake** = the position account for (`market`, `market.creator`)
- **Make a call** → `create_market` + `bet(YES, stake)` in one transaction
- **Fade a call** → `create_market` + `bet(NO, stake)` in one transaction
- **Optional hardening later:** add `opener_side` and `min_stake` to the program so the stake is enforced on-chain, not just by the interface. Would require updating `program.ts` decoders

### App changes

| # | Change | Where | Size |
|---|---|---|---|
| 1 | Home: two big actions, **Make a call** and **Fade a call**, replacing "Paste a call" | `routes/+page.svelte` | M |
| 2 | Make a call form: asset, up/down, target price, date, stake amount. AI not needed | new section on home | M |
| 3 | Fade a call: paste link + text (existing AI extraction), then stake amount on NO | reuse existing flow | S |
| 4 | Create + stake in one transaction | `program.ts` helper, home page | S |
| 5 | Market page: show **"@caller staked X on YES"** or **"opened by a fader with X on NO"** at the top | `markets/[address]` | S |
| 6 | Rename buttons: YES → **Back**, NO → **Fade** | market page, list | S |
| 7 | **Share to X** button using the intent link | market page | S |
| 8 | Share image per market (OG image: "@caller staked 500 on SOL ▲ $300 · 72% fading") | new `+server.ts` image route | M, stretch |
| 9 | Callers scoreboard ranked by staked money won, not just hit rate | `routes/callers` | M, stretch |
| 10 | Move the OrbitFlare URL to a private `RPC_URL` so the API key stops reaching the browser | `env.ts`, `solana.ts`, `/api/rpc` | S, must before deploy |

### Plan by day

| Day | Do | Must / stretch |
|---|---|---|
| **Mon 7 Dec** | #10 private RPC key · #4 create + stake transaction · #1–#3 Make a call / Fade a call · first full on-chain run | Must |
| **Tue 8 Dec** | #5–#7 caller stake, Back/Fade, share to X · deploy app · record demo · write submission | Must |
| **Tue 8 Dec** (if time) | #8 share image · #9 scoreboard by money won | Stretch |
| **Wed 9 Dec** | Buffer. Submit early | Must |

**Cut order if behind:** share image → scoreboard by money → fade flow (keep Make a call). Never cut: make a call with stake → someone fades → settle → claim.

---

## 5. Demo script (3 minutes)

1. **Hook (15s):** "Crypto Twitter calls cost nothing to make. Here's a real one from this week." Show a real, recent call (with link).
2. **Fade it (40s):** paste the link, AI pulls out the call, stake 50 tUSDC against it. The market opens with money already in it.
3. **Make a call (40s):** from a second wallet, make your own call and stake on it. Press Share to X and show the post with the link.
4. **Back or fade (30s):** a third wallet backs it. The odds bar moves and the payout multiplier updates.
5. **Settle (30s):** a 5-minute demo market closes, settles on the CoinGecko price, the winner claims, and the scoreboard updates.
6. **Close (15s):** "Conviction: put your money where your mouth is. Live on Solana devnet." Mention OrbitFlare RPC.

**Use real posts only.** The example posts used so far (e.g. "@solchad_example") are made up. Don't present them as real. Save a link and a screenshot of each real post you use.

---

## 6. Submission pitch

**One line:** Prediction markets on people, not prices. Callers stake on their calls; everyone else backs or fades them.

**Problem:** Crypto Twitter calls cost nothing to make, so loud accounts face no consequences for being wrong, and followers carry all the risk.

**Solution:** Every call on Conviction has money behind it. Make a call and stake on it, or fade someone else's call by staking against it. Markets settle on the real price, and winners split the pool.

**Why it's different:**
- Price markets (Polymarket, Kalshi) let you bet on assets. Conviction lets you bet on **people**
- Call trackers (Santiment, Shillist) record who was right. Conviction makes being wrong **cost money**
- Every market starts with the opener's stake, so there's no empty-pool problem

**How it grows:** every call is shareable to X. Each share invites the caller's followers to back or fade them.

**Tech:** Anchor program (parimutuel markets, PDA vaults, refunds when one side is empty), SvelteKit app, AI extraction of calls from posts, CoinGecko settlement (Pyth on the roadmap), OrbitFlare RPC.

---

## 7. Risks to address honestly

| Risk | What to say or do |
|---|---|
| Settlement is admin-signed | Disclose it. Pyth price verification is the next step |
| Using people's posts without their consent | Fade markets reference public posts only. Callers can claim their markets. No impersonation |
| Prediction-market regulation | Devnet and test USDC only. One slide on compliance for mainnet |
| Stake enforced only in the interface | Fine for the demo. Mention the on-chain `min_stake` hardening |
| Judges ask "why not Polymarket?" | Polymarket bets on assets. This bets on whether a specific person is right, with their own money at stake |

---

## Sources

- Public — SOL 15-minute price contract: https://public.com/prediction-markets/sol-15-minutes-26oct300115-w0c5pp1
- lines.com — "Solana up or down" daily markets (Polymarket): https://www.lines.com/prediction-markets/crypto/solana-up-or-down-on-june-22-2026
- Santiment KOL alpha leaderboard: https://blockchainnews.azurewebsites.net/flashnews/santiment-highlights-top-kol-alpha-leaderboard-elliotrades-eth-call-underwhelms-track-influencer-accuracy-for-crypto-trades
- Shillist: https://www.producthunt.com/posts/shillist
- TraderRanker: https://amuller18.github.io/traderRankerWebsite
- Since This Call: https://www.producthunt.com/products/since-this-call/alternatives
- Influencers' $200K escrowed bet (Myriad): https://www.mexc.com/news/157163
