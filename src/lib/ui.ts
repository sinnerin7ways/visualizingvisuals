/**
 * Shared browser UI & file utilities used across games, tools, and interactive pages.
 */

export interface ToastController {
  (message: string, durationMs?: number): void;
  cancel: () => void;
}

/** Shared toast notification controller with automatic timer replacement and `.cancel()`. */
export function createToastController(
  toastEl: HTMLElement | null,
  defaultDurationMs = 2000
): ToastController {
  let toastTimer: number | null = null;

  const cancel = (): void => {
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
  };

  const showToast = ((message: string, durationMs = defaultDurationMs): void => {
    if (!toastEl) return;
    cancel();
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    if (durationMs > 0) {
      toastTimer = window.setTimeout(() => {
        toastEl.classList.remove('is-visible');
        toastTimer = null;
      }, durationMs);
    }
  }) as ToastController;

  showToast.cancel = cancel;
  return showToast;
}

/** Formats a byte count into a compact human-readable label (B, KB, MB). */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 100 ? 1 : 0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/** Triggers a browser download for an existing URL (e.g., an already-managed object URL). */
export function triggerUrlDownload(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Triggers a browser download for a Blob and revokes the temporary object URL afterward. */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  triggerUrlDownload(url, filename);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
