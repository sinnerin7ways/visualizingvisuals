export interface GameLoopOptions {
  /** Called once per fixed physics/logic step (when `fixedStep` is set) or once per frame. */
  onUpdate: (dt: number) => void;
  /** Called once per animation frame with raw clamped dt (seconds). */
  onRender: (dt: number) => void;
  /** Optional fixed timestep in seconds (e.g. `1 / 60`). Omit for variable-dt games. */
  fixedStep?: number;
  /** Maximum frame delta in seconds to prevent huge jumps after tab switches. Defaults to 0.05. */
  maxFrameDt?: number;
  /** Called when the document becomes hidden or window loses focus. */
  onPause?: () => void;
}

export interface GameLoop {
  start: () => void;
  stop: () => void;
  isRunning: () => boolean;
  destroy: () => void;
}

/**
 * Genre-agnostic requestAnimationFrame loop supporting both variable-dt
 * and fixed-timestep updates, with automatic tab-visibility clamping.
 */
export function createGameLoop(options: GameLoopOptions): GameLoop {
  const { fixedStep, maxFrameDt = 0.05, onUpdate, onRender, onPause } = options;

  let rafId = 0;
  let running = false;
  let lastTime = 0;
  let accumulator = 0;

  const onVisibilityChange = (): void => {
    if (document.hidden) {
      onPause?.();
    }
    lastTime = performance.now();
    accumulator = 0;
  };

  document.addEventListener('visibilitychange', onVisibilityChange);

  const tick = (now: number): void => {
    if (!running) return;
    const rawDt = Math.min(maxFrameDt, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    if (fixedStep && fixedStep > 0) {
      accumulator += rawDt;
      while (accumulator >= fixedStep) {
        onUpdate(fixedStep);
        accumulator -= fixedStep;
      }
    } else {
      onUpdate(rawDt);
    }

    onRender(rawDt);
    rafId = window.requestAnimationFrame(tick);
  };

  const stop = (): void => {
    running = false;
    if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  return {
    start() {
      if (running) return;
      running = true;
      lastTime = performance.now();
      accumulator = 0;
      rafId = window.requestAnimationFrame(tick);
    },
    stop,
    isRunning: () => running,
    destroy() {
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    },
  };
}
