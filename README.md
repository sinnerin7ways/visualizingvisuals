# Visualizing Visuals

Interactive creative-coding portfolio, generative Canvas 2D sketches, browser games, browser utilities, and live wildlife feeds at [visualizingvisuals.com](https://visualizingvisuals.com).

## Architecture

- **Astro + Vite + Strict TypeScript** — static site deployed automatically to GitHub Pages via `.github/workflows/deploy.yml` on push to `main`.
- **Single-Source Navigation (`src/data/projects.ts`)** — `siteTree` drives both the inline-expanding Home launcher (`ExpandableIconGrid.astro`) and all folder hub pages (`/visualizations/`, `/games/`, `/tools/`, `/videos/`).
- **Unified Layouts (`src/layouts/`)**:
  - `BaseLayout.astro` — shared head metadata (canonical, Open Graph, favicons), sticky header, and embed auto-sizing.
  - `SketchLayout.astro` — Canvas 2D visualizations (`src/sketches/`).
  - `GameLayout.astro` & `DailyGameLayout.astro` — browser games (`src/games/` + `src/game-engine/`).
  - `ToolLayout.astro` — browser utilities (`src/tools/` + `src/styles/tool-shell.css`).
- **Centralized Cloudflare Workers (`workers/` & `src/lib/workerClient.ts`)**:
  - `workers/pinball-leaderboard/` (`PUBLIC_PINBALL_LEADERBOARD_URL`) — KV-backed shared arcade leaderboards with rate limiting.
  - `workers/daily-games/` (`PUBLIC_DAILY_GAMES_URL`) — official daily validation for `Letters`, `Clusters`, and `Across`.
  - `workers/zoo-feeds/` (`PUBLIC_ZOO_FEEDS_URL`) — live wildlife stream harvester with YouTube oEmbed verification and Edge/KV caching.
  - `workers/x-gif-grabber/` (`PUBLIC_X_GIF_GRABBER_URL`) — public X GIF lookup and CORS-safe media proxy.
  - All Workers enforce strict `visualizingvisuals.com` / `localhost` CORS origin checks and `X-Content-Type-Options: nosniff`.

## Commands

| Command | Action |
| :--- | :--- |
| `npm run dev` | Start local dev server at `http://localhost:4321` |
| `npm run build` | Build production static site into `dist/` |
| `npm run preview` | Preview the built `dist/` site locally |

## Adding a New Visualization

1. Create `src/sketches/<name>.ts` exporting `mount<Name>(containerId: string): SketchHandle | null` (helpers in `src/sketches/utils.ts`, `prng.ts`, `noise.ts`).
2. Create `src/pages/visualizations/<slug>/index.astro` using `SketchLayout.astro` and call `mount<Name>('canvas-container')`.
3. Add a compact WebP or SVG icon in `public/assets/icons/apps/` and register the node under `code-visuals` in `src/data/projects.ts`.

## Adding a New Game

1. Create `src/pages/games/<slug>/index.astro` using `GameLayout.astro` (or `DailyGameLayout.astro` for daily puzzles).
2. Create `src/games/<slug>/index.ts` importing only the `src/game-engine/` modules you need (`loop`, `viewport`, `input`, `audio`, `overlay`, `leaderboard`, `physics2d`, and `render3d/` only if 3D).
3. Add its icon in `public/assets/icons/apps/` and register the node under `games` in `src/data/projects.ts`.

## Adding a New Tool

1. Create `src/tools/<slug>/index.ts` (and modular helpers as needed; use `src/lib/workerClient.ts` if backed by a Cloudflare Worker).
2. Create `src/pages/tools/<slug>/index.astro` using `ToolLayout.astro` (shared `.tool-card`, `.tool-btn`, `.tool-input`, `.tool-select`, `.tool-chip`, `.tool-error`, `.tool-toast` classes come from `src/styles/tool-shell.css`).
3. Add a monochrome SVG or WebP icon in `public/assets/icons/apps/` and register the node under `tools` in `src/data/projects.ts`.
4. Run `npm run build` to verify zero errors before pushing.
