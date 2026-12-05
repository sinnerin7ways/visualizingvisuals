# Visualizing Visuals

Interactive creative-coding portfolio, generative Canvas 2D sketches, and browser games at [visualizingvisuals.com](https://visualizingvisuals.com).

## Stack

- **Astro + Vite + TypeScript** — static site deployed automatically to GitHub Pages via `.github/workflows/deploy.yml` on push to `main`.
- **Native HTML5 Canvas 2D** — all 12 visualizations run directly on `<canvas>` (`src/sketches/utils.ts` + `src/sketches/noise.ts`).
- **Modular Game Engine (`src/game-engine/`)** — opt-in, genre-agnostic building blocks (`loop`, `viewport`, `input`, `audio`, `overlay`, `leaderboard`, `physics2d`, and opt-in `render3d/`).
- **Cloudflare Worker + KV** — multi-game leaderboard backend in `workers/pinball-leaderboard/` (supports `?game=<slug>`).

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
3. Add a `.webp` icon in `public/assets/canvas-icons/` and register it in `src/data/projects.ts`.

## Adding a New Game

1. Create `src/pages/games/<slug>/index.astro` using `GameLayout.astro` (pass `aspectRatio`, optional `leaderboard={true}`, and `slot="hud"` / `slot="actions"`).
2. Create `src/games/<slug>/index.ts` importing only the `src/game-engine/` modules you need (`loop`, `viewport`, `input`, `audio`, `overlay`, `leaderboard`, `physics2d`, and `render3d/` only if 3D).
3. Add its icon and route entry to `games` in `src/data/projects.ts`.
4. Run `npm run build` to verify zero errors before pushing.
