export interface CalloutOptions {
  text: string;
  color: string;
  /** Optional pixel X inside the stage container; defaults to horizontal center. */
  px?: number;
  /** Optional pixel Y inside the stage container; defaults to upper-middle. */
  py?: number;
  major?: boolean;
}

export interface TouchHintConfig {
  top?: string;
  bottomLeft?: string;
  bottomRight?: string;
}

export interface StageOverlayOptions {
  showFullscreenButton?: boolean;
  /** Slot labels for the fullscreen mini-HUD pill (up to 3 items). */
  fullscreenHudSlots?: number;
  touchHints?: TouchHintConfig;
}

export interface StageOverlay {
  root: HTMLDivElement;
  fullscreenBtn: HTMLButtonElement | null;
  setFullscreenButtonActive: (active: boolean) => void;
  setFullscreenHud: (primary: string, ...meta: string[]) => void;
  spawnCallout: (callout: CalloutOptions) => void;
  flashEdge: (gradient?: string) => void;
  dismissHints: () => void;
  destroy: () => void;
}

/**
 * Genre-agnostic overlay layer mounted inside a game stage container:
 * fullscreen toggle + mini-HUD pill, floating score/event callouts,
 * edge flash feedback, and optional dismissible touch-zone hints.
 */
export function createStageOverlay(
  container: HTMLElement,
  options: StageOverlayOptions = {}
): StageOverlay {
  const { showFullscreenButton = true, fullscreenHudSlots = 3, touchHints } = options;

  const root = document.createElement('div');
  root.className = 'game-overlay';
  container.appendChild(root);

  const stageBar = document.createElement('div');
  stageBar.className = 'game-stage-bar';

  const fsHud = document.createElement('div');
  fsHud.className = 'game-fs-hud';
  fsHud.setAttribute('aria-hidden', 'true');

  const primaryHudEl = document.createElement('span');
  primaryHudEl.className = 'game-fs-hud__primary';
  fsHud.appendChild(primaryHudEl);

  const metaHudEls: HTMLSpanElement[] = [];
  for (let i = 1; i < fullscreenHudSlots; i++) {
    const el = document.createElement('span');
    el.className = 'game-fs-hud__meta';
    fsHud.appendChild(el);
    metaHudEls.push(el);
  }
  stageBar.appendChild(fsHud);

  let fullscreenBtn: HTMLButtonElement | null = null;
  if (showFullscreenButton) {
    fullscreenBtn = document.createElement('button');
    fullscreenBtn.type = 'button';
    fullscreenBtn.className = 'game-fs-btn';
    fullscreenBtn.setAttribute('aria-label', 'Toggle Fullscreen');
    fullscreenBtn.title = 'Fullscreen (F)';
    fullscreenBtn.textContent = '⛶';
    stageBar.appendChild(fullscreenBtn);
  }
  root.appendChild(stageBar);

  const edgeFlash = document.createElement('div');
  edgeFlash.className = 'game-edge-flash';
  edgeFlash.setAttribute('aria-hidden', 'true');
  root.appendChild(edgeFlash);

  let hintsEl: HTMLDivElement | null = null;
  let hintsDismissed = false;
  if (touchHints) {
    hintsEl = document.createElement('div');
    hintsEl.className = 'game-touch-hints';
    hintsEl.setAttribute('aria-hidden', 'true');

    if (touchHints.top) {
      const top = document.createElement('span');
      top.className = 'game-touch-hints__top';
      top.textContent = touchHints.top;
      hintsEl.appendChild(top);
    }

    if (touchHints.bottomLeft || touchHints.bottomRight) {
      const bottom = document.createElement('div');
      bottom.className = 'game-touch-hints__bottom';
      const left = document.createElement('span');
      left.textContent = touchHints.bottomLeft ?? '';
      const right = document.createElement('span');
      right.textContent = touchHints.bottomRight ?? '';
      bottom.append(left, right);
      hintsEl.appendChild(bottom);
    }

    root.appendChild(hintsEl);
  }

  return {
    root,
    fullscreenBtn,
    setFullscreenButtonActive(active: boolean) {
      if (!fullscreenBtn) return;
      fullscreenBtn.textContent = active ? '✕' : '⛶';
      fullscreenBtn.setAttribute(
        'aria-label',
        active ? 'Exit Fullscreen' : 'Enter Fullscreen'
      );
    },
    setFullscreenHud(primary: string, ...meta: string[]) {
      primaryHudEl.textContent = primary;
      for (let i = 0; i < metaHudEls.length; i++) {
        metaHudEls[i].textContent = meta[i] ?? '';
      }
    },
    spawnCallout(callout: CalloutOptions) {
      const el = document.createElement('div');
      el.className = callout.major
        ? 'game-callout game-callout--major'
        : 'game-callout';
      el.textContent = callout.text;
      el.style.color = callout.color;

      if (callout.px !== undefined && callout.py !== undefined && !callout.major) {
        const clampedX = Math.max(48, Math.min(container.clientWidth - 48, callout.px));
        const clampedY = Math.max(42, Math.min(container.clientHeight - 36, callout.py));
        el.style.left = `${clampedX}px`;
        el.style.top = `${clampedY}px`;
      } else {
        el.style.left = '50%';
        el.style.top = callout.major ? '34%' : '45%';
      }

      root.appendChild(el);
      window.setTimeout(() => {
        el.remove();
      }, callout.major ? 1250 : 820);
    },
    flashEdge(gradient?: string) {
      if (gradient) edgeFlash.style.background = gradient;
      edgeFlash.classList.remove('game-edge-flash--active');
      void edgeFlash.offsetWidth;
      edgeFlash.classList.add('game-edge-flash--active');
    },
    dismissHints() {
      if (hintsDismissed || !hintsEl) return;
      hintsDismissed = true;
      hintsEl.classList.add('game-touch-hints--hidden');
    },
    destroy() {
      root.remove();
    },
  };
}
