import type { SeededRandom } from '../../prng';
import type { WallpaperRecipe, WallpaperStyle } from '../../wallpaperRecipe';
import type { VectorField2D } from '../field';
import { renderArchitectural } from './architectural';
import { renderBiological } from './biological';
import { renderCosmic } from './cosmic';
import { renderDreamy } from './dreamy';
import { renderMathematical } from './mathematical';
import { renderTrippy } from './trippy';

export type WallpaperEngineRenderer = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  field: VectorField2D,
  recipe: WallpaperRecipe,
  rng: SeededRandom
) => void;

export const WALLPAPER_ENGINES: Record<WallpaperStyle, WallpaperEngineRenderer> = {
  biological: renderBiological,
  cosmic: renderCosmic,
  dreamy: renderDreamy,
  architectural: renderArchitectural,
  mathematical: renderMathematical,
  trippy: renderTrippy,
};
