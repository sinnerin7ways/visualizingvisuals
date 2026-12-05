export interface GameViewportOptions {
  onResize: (width: number, height: number) => void;
  onFullscreenChange?: (active: boolean) => void;
  fullscreenButtons?: (HTMLElement | null | undefined)[];
}

export interface GameViewport {
  isFullscreen: () => boolean;
  toggleFullscreen: () => Promise<void>;
  exitFullscreen: () => Promise<void>;
  destroy: () => void;
}

/**
 * Manages stage ResizeObserver + native Fullscreen API with iOS/mobile CSS fallback.
 * Works for any Canvas 2D, WebGL, or DOM game container.
 */
export function createGameViewport(
  container: HTMLElement,
  options: GameViewportOptions
): GameViewport {
  let isCssFullscreen = false;

  const isFullscreen = (): boolean =>
    isCssFullscreen || document.fullscreenElement === container;

  const syncFullscreenUI = (): void => {
    const active = isFullscreen();
    container.classList.toggle('game-stage--fullscreen', active);
    document.body.classList.toggle('game-body-lock', active);
    options.onFullscreenChange?.(active);
    window.requestAnimationFrame(() => {
      options.onResize(container.clientWidth, container.clientHeight);
    });
  };

  const exitFullscreen = async (): Promise<void> => {
    if (document.fullscreenElement === container) {
      isCssFullscreen = false;
      try {
        await document.exitFullscreen();
      } catch {
        // Fallback already handled
      }
      syncFullscreenUI();
      return;
    }
    if (isCssFullscreen) {
      isCssFullscreen = false;
      syncFullscreenUI();
    }
  };

  const toggleFullscreen = async (): Promise<void> => {
    if (isFullscreen()) {
      await exitFullscreen();
      return;
    }

    if (typeof container.requestFullscreen === 'function') {
      try {
        await container.requestFullscreen();
        syncFullscreenUI();
        return;
      } catch {
        // Fall through to CSS viewport fullscreen (e.g. iOS Safari)
      }
    }
    isCssFullscreen = true;
    syncFullscreenUI();
  };

  const onNativeFullscreenChange = (): void => {
    if (document.fullscreenElement !== container) {
      isCssFullscreen = false;
    }
    syncFullscreenUI();
  };

  document.addEventListener('fullscreenchange', onNativeFullscreenChange);

  const buttonCleanups: (() => void)[] = [];
  for (const btn of options.fullscreenButtons ?? []) {
    if (!btn) continue;
    const handler = (e: Event): void => {
      e.stopPropagation();
      void toggleFullscreen();
    };
    btn.addEventListener('click', handler);
    buttonCleanups.push(() => btn.removeEventListener('click', handler));
  }

  const ro = new ResizeObserver(() => {
    options.onResize(container.clientWidth, container.clientHeight);
  });
  ro.observe(container);

  return {
    isFullscreen,
    toggleFullscreen,
    exitFullscreen,
    destroy() {
      ro.disconnect();
      document.removeEventListener('fullscreenchange', onNativeFullscreenChange);
      document.body.classList.remove('game-body-lock');
      for (const cleanup of buttonCleanups) cleanup();
    },
  };
}
