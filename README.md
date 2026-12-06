# Visualizing Visuals

Interactive creative-coding portfolio, generative Canvas 2D sketches, browser games, and live wildlife feeds at [visualizingvisuals.com](https://visualizingvisuals.com).

## Stack

- **Astro + Vite + Strict TypeScript** — static site deployed automatically to GitHub Pages via `.github/workflows/deploy.yml` on push to `main`.
- **Inline-Expanding Home Launcher** — `src/components/ExpandableIconGrid.astro` + `src/data/projects.ts` (`siteTree`) expand folders and open every subpage inline on the Home page via seamless embed mode (`html.is-embedded` + `ResizeObserver` auto-sizing).
- **Native HTML5 Canvas 2D** — all 12 visualizations run directly on `<canvas>` (`src/sketches/utils.ts` + `src/sketches/noise.ts`).
- **Modular Game Engine (`src/game-engine/`)** — opt-in, genre-agnostic building blocks (`loop`, `viewport`, `input`, `audio`, `overlay`, `leaderboard`, `physics2d`, and opt-in `render3d/` with Three.js code-split into `vendor-three`).
- **Cloudflare Workers (`workers/`)**:
  - `workers/pinball-leaderboard/` (`PUBLIC_PINBALL_LEADERBOARD_URL`) — KV-backed shared arcade leaderboards.
  - `workers/daily-games/` (`PUBLIC_DAILY_GAMES_URL`) — official daily validation for `Letters`, `Clusters`, and `Across`.
  - `workers/zoo-feeds/` (`PUBLIC_ZOO_FEEDS_URL`) — live wildlife & aquarium stream harvester with YouTube oEmbed verification and Edge/KV caching.

## Commands

| Command | Action |
| :--- | :--- |
| `npm run dev` | Start local dev server at `http://localhost:4321` |
| `npm run build` | Build production static site into `dist/` |
| `npm run preview` | Preview the built `dist/` site locally |

## Adding a New Visualization

1. Create `src/sketches/<name>.ts` exporting `mount<Name>(containerId: string): SketchHandle | null`.
   - Use `createSketchCanvas`, `createAnimationLoop`, and `bindSaveCanvas` from `./utils`, and `createPerlin2D` / `createFbmNoise2D` from `./noise`.
2. Create `src/pages/visualizations/<slug>/index.astro` using `SketchLayout.astro` and call `mount<Name>('canvas-container')`.
3. Add an icon in `public/assets/icons/apps/` and register the node under `code-visuals` in `src/data/projects.ts`.

## Adding a New Game

1. Create `src/pages/games/<slug>/index.astro` using `GameLayout.astro` (pass `aspectRatio`, optional `leaderboard={true}`, and `slot="hud"` / `slot="actions"`).
2. Create `src/games/<slug>/index.ts` importing only the `src/game-engine/` modules you need (`loop`, `viewport`, `input`, `audio`, `overlay`, `leaderboard`, `physics2d`, and `render3d/` only if 3D).
3. Add its icon in `public/assets/icons/apps/` and register the node under `games` in `src/data/projects.ts`.
4. Run `npm run build` to verify zero errors before pushing.
