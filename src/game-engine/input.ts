export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface InputManagerOptions {
  /** Return true when a modal or text input owns keyboard focus. */
  isBlocked?: () => boolean;
  /** Optional handler invoked first while blocked (e.g. arcade modal keyboard nav). */
  onBlockedKeyDown?: (e: KeyboardEvent) => boolean;
  onKeyDown?: (e: KeyboardEvent, repeat: boolean) => void;
  onKeyUp?: (e: KeyboardEvent) => void;
  onClear?: () => void;
}

export interface InputManager {
  isKeyDown: (code: string) => boolean;
  isAnyKeyDown: (...codes: string[]) => boolean;
  getNormalizedPoint: (e: PointerEvent, el: HTMLElement) => NormalizedPoint;
  clear: () => void;
  destroy: () => void;
}

/**
 * Lightweight keyboard & pointer input manager:
 * tracks held keys, prevents stuck keys on blur, guards against modal focus,
 * and normalizes pointer coordinates to [0..1] inside any element.
 */
export function createInputManager(options: InputManagerOptions = {}): InputManager {
  const heldKeys = new Set<string>();

  const clear = (): void => {
    if (heldKeys.size > 0) heldKeys.clear();
    options.onClear?.();
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (options.isBlocked?.()) {
      options.onBlockedKeyDown?.(e);
      return;
    }
    const repeat = heldKeys.has(e.code);
    heldKeys.add(e.code);
    options.onKeyDown?.(e, repeat);
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    heldKeys.delete(e.code);
    options.onKeyUp?.(e);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clear);

  return {
    isKeyDown: (code: string) => heldKeys.has(code),
    isAnyKeyDown: (...codes: string[]) => codes.some((c) => heldKeys.has(c)),
    getNormalizedPoint(e: PointerEvent, el: HTMLElement): NormalizedPoint {
      const rect = el.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) / Math.max(1, rect.width),
        y: (e.clientY - rect.top) / Math.max(1, rect.height),
      };
    },
    clear,
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clear);
    },
  };
}
