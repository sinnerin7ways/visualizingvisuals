# Space Pinball Live Leaderboard (Cloudflare Worker + KV)

Serverless API backing the shared Top 10 leaderboard for Space Pinball.

## Endpoints
- `GET /scores` — returns `{ entries }` (Top 10).
- `POST /scores` — validates a 3–4 character uppercase alphanumeric `tag` + `score`, enforces per-IP rate limiting (5/min), updates KV, and returns `{ entry, entries }`.

## Deploy Steps

1. Install dependencies and authenticate Wrangler:
   ```bash
   cd workers/pinball-leaderboard
   npm install
   npx wrangler login
   ```
2. Create the KV namespace:
   ```bash
   npx wrangler kv namespace create LEADERBOARD_KV
   ```
   Paste the returned `id` into `wrangler.toml` (replacing `REPLACE_WITH_KV_NAMESPACE_ID`).
3. Deploy the Worker:
   ```bash
   npm run deploy
   ```
4. Connect the Astro site:
   - **Local dev:** Create `.env` in the repo root (see `.env.example`) and set `PUBLIC_PINBALL_LEADERBOARD_URL` to your Worker URL.
   - **Production (GitHub Pages):** In GitHub repository settings under Actions Variables, add `PUBLIC_PINBALL_LEADERBOARD_URL` with your Worker URL. The leaderboard badge will automatically switch from **Local Board** to **Live Global**.
