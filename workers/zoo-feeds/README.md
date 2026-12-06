# Zoo Live Feeds Worker (`vv-zoo-feeds`)

Cloudflare Worker that dynamically harvests currently live wildlife and zoo streams from curated 24/7 YouTube wildlife channels (`@NamibiaCam`, `@africamvideos`, `@ExploreOceans`, `@ExploreAfrica`, `@ExploreLiveNatureCams`, `@CornellBirdCams`, `@MontereyBayAquarium`, `@VancouverAquarium`) plus WebcamTaxi's Animals directory, and serves them as clean JSON for `/visualizations/zoo/`.

## Endpoints

- `GET /api/feeds` — returns cached live feeds (15-minute TTL via Cloudflare Edge Cache, plus optional KV).
  - `?refresh=1` — bypasses cache and harvests fresh live streams.
  - `?habitat=savanna|ocean|birds|forest|sanctuary` — filters by habitat.
- `GET /api/health` — returns worker health and KV status.

## Local Development & Deployment

```bash
cd workers/zoo-feeds
npm install
npm run dev      # local preview at http://localhost:8787
npm run deploy   # deploys to Cloudflare Workers
```

After deploying, set `PUBLIC_ZOO_FEEDS_URL` in your root `.env` (for local dev) and in GitHub repository Variables (for GitHub Pages deploys):

```env
PUBLIC_ZOO_FEEDS_URL=https://vv-zoo-feeds.<your-subdomain>.workers.dev
```
