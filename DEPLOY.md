# Deploy PutUp

The app is SvelteKit with `adapter-auto`, which deploys to Vercel with no config changes. The Solana program deploys separately from WSL.

## 0. Before you deploy

1. **Push your local work first.** Your local copy has changes that aren't on GitHub yet (for example the `/api/rpc` proxy). Commit and push them to `main`, then merge the `putup-brand` branch (see "Merging the branding" below).
2. **Keep the OrbitFlare key private.** On `main` as of Dec 5, `PUBLIC_RPC_URL` is a public variable, so its value (including the API key) is sent to every visitor's browser. Your local `/api/rpc` proxy fixes the browser side. Before deploying, also:
   - rename it to a private variable, e.g. `RPC_URL`, in `app/src/env.ts` (remove `public: true`)
   - read it only in server code (`/api/rpc`, `+layout.server.ts`, `api/faucet`, `api/resolve`)
   - make the browser's `Connection` point at `/api/rpc`
3. **Program deployed to devnet**, and its ID in `PUBLIC_PROGRAM_ID` (see README).
4. `npm run setup` done, so `ADMIN_SECRET_KEY`, `PUBLIC_USDC_MINT` and `PUBLIC_RESOLVER` exist.

## 1. Vercel

1. Go to vercel.com → **Add New → Project** → import `adetyaz/conviction-markets`.
2. **Root Directory:** `app`. Framework preset: SvelteKit (auto-detected).
3. **Environment Variables:** add every value from your `app/.env`:

| Variable | Notes |
|---|---|
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` | Groq |
| `RPC_URL` (or `PUBLIC_RPC_URL` until renamed) | OrbitFlare devnet URL |
| `PUBLIC_PROGRAM_ID` | From `anchor deploy` |
| `PUBLIC_USDC_MINT`, `PUBLIC_RESOLVER` | From `npm run setup` |
| `ADMIN_SECRET_KEY` | From `npm run setup`. Secret: mark it **Sensitive** |
| `CG_API_KEY`, `CG_PRO` | CoinGecko (optional) |

4. **Deploy.** Vercel gives you a URL like `putup.vercel.app`. You can change the project name to get a nicer one.

## 2. After the first deploy

- In `app/src/app.html`, change `og:image` to the full URL, e.g. `https://putup.vercel.app/brand/og-image.png`, and redeploy. X and Telegram ignore relative image URLs in link previews.
- Open the live URL in a private window and run the full loop once: connect a wallet (devnet mode) → **+100 test USDC** → create a market (demo mode) → bet from two wallets → settle after 5 minutes → claim.
- The faucet's once-a-minute limit is held in memory. On Vercel each server instance has its own memory, so the limit is loose. That's fine for a demo.

## Merging the branding

The `putup-brand` branch renames the visible app to PutUp, adds the logo, favicons and share-image tags, and touches these files:

```
app/src/app.html                 favicons + share meta tags
app/src/routes/+layout.svelte    header logo, page title, removes old favicon import
app/src/routes/**/+page.svelte   "· Conviction Markets" → "· PutUp" in page titles
app/src/routes/+error.svelte, app/src/error.html, app/src/app.css (comment only)
app/static/brand/*               logo files
app/static/favicon.ico
```

If your local copy also changed `+layout.svelte`, Git may ask you to resolve a conflict there. Keep your version and re-apply just the logo `<img>`, the `<title>`, and the removal of the `favicon` import.

Code names are **not** renamed: the Solana program `conviction_markets`, its ID, folders and env vars stay the same, so nothing deployed breaks.
