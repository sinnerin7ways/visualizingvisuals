import { fetchProxiedMp4, lookupPostGifs } from './api';
import { convertMp4BlobToGif } from './converter';
import type { ConvertedGif, GifLookupResult } from './types';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 100 ? 1 : 0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function mountXGifGrabber(): void {
  const form = $<HTMLFormElement>('xgif-form');
  const input = $<HTMLInputElement>('xgif-input');
  const submitBtn = $<HTMLButtonElement>('xgif-submit');
  const statusEl = $('xgif-status');
  const progressWrap = $('xgif-progress');
  const progressFill = $('xgif-progress-fill');
  const errorEl = $('xgif-error');
  const resultWrap = $('xgif-result');
  const pickerEl = $('xgif-picker');
  const previewImg = $<HTMLImageElement>('xgif-preview');
  const metaEl = $('xgif-meta');
  const saveBtn = $<HTMLButtonElement>('xgif-save');
  const copyBtn = $<HTMLButtonElement>('xgif-copy');
  const toastEl = $('xgif-toast');

  if (!form || !input || !submitBtn || !resultWrap || !previewImg || !saveBtn || !copyBtn) {
    return;
  }

  let activeController: AbortController | null = null;
  let currentLookup: GifLookupResult | null = null;
  let currentWorkerBase = '';
  let currentIndex = 0;
  let convertedCache = new Map<number, ConvertedGif>();
  let toastTimer: number | null = null;

  function showToast(message: string, durationMs = 2400): void {
    if (!toastEl) return;
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
      toastTimer = null;
    }, durationMs);
  }

  function clearCache(): void {
    for (const item of convertedCache.values()) {
      URL.revokeObjectURL(item.objectUrl);
    }
    convertedCache = new Map();
  }

  function setError(message: string | null): void {
    if (!errorEl) return;
    if (message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    } else {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
  }

  function setLoading(label: string | null, percent?: number): void {
    const busy = label !== null;
    submitBtn!.disabled = busy;
    if (statusEl) {
      statusEl.textContent = label ?? '';
      statusEl.hidden = !busy;
    }
    if (progressWrap && progressFill) {
      const showBar = busy && typeof percent === 'number';
      progressWrap.hidden = !showBar;
      progressFill.style.width = showBar ? `${percent}%` : '0%';
    }
  }

  function renderConvertedGif(gif: ConvertedGif): void {
    previewImg!.src = gif.objectUrl;
    previewImg!.alt = currentLookup?.authorHandle
      ? `GIF from @${currentLookup.authorHandle}`
      : 'Converted GIF preview';

    if (metaEl) {
      const author = currentLookup?.authorHandle ? `@${currentLookup.authorHandle} · ` : '';
      metaEl.textContent = `${author}${gif.width}×${gif.height} · ${formatBytes(gif.blob.size)}`;
    }

    saveBtn!.disabled = false;
    copyBtn!.disabled = false;
    resultWrap!.hidden = false;
  }

  function renderPicker(count: number): void {
    if (!pickerEl) return;
    if (count <= 1) {
      pickerEl.hidden = true;
      pickerEl.replaceChildren();
      return;
    }

    pickerEl.hidden = false;
    pickerEl.replaceChildren();

    for (let i = 0; i < count; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'xgif-pill';
      btn.textContent = `GIF ${i + 1}`;
      btn.setAttribute('aria-pressed', String(i === currentIndex));
      btn.addEventListener('click', () => {
        if (i === currentIndex) return;
        void loadAndConvertAtIndex(i);
      });
      pickerEl.appendChild(btn);
    }
  }

  function syncPickerSelection(): void {
    if (!pickerEl) return;
    const buttons = pickerEl.querySelectorAll<HTMLButtonElement>('.xgif-pill');
    buttons.forEach((btn, idx) => {
      btn.setAttribute('aria-pressed', String(idx === currentIndex));
    });
  }

  async function loadAndConvertAtIndex(index: number): Promise<void> {
    if (!currentLookup || !currentLookup.gifs[index]) return;
    currentIndex = index;
    syncPickerSelection();

    const cached = convertedCache.get(index);
    if (cached) {
      setError(null);
      setLoading(null);
      renderConvertedGif(cached);
      return;
    }

    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    saveBtn!.disabled = true;
    copyBtn!.disabled = true;
    setError(null);
    setLoading('Fetching GIF media…');

    try {
      const target = currentLookup.gifs[index];
      const mp4Blob = await fetchProxiedMp4(
        currentWorkerBase,
        target.mp4Url,
        controller.signal
      );

      setLoading('Converting to GIF… 0%', 0);
      const converted = await convertMp4BlobToGif(mp4Blob, target.mp4Url, {
        signal: controller.signal,
        onProgress: ({ percent }) => {
          setLoading(`Converting to GIF… ${percent}%`, percent);
        },
      });

      convertedCache.set(index, converted);
      setLoading(null);
      renderConvertedGif(converted);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setLoading(null);
      setError(err instanceof Error ? err.message : 'Could not convert this GIF.');
    } finally {
      if (activeController === controller) {
        activeController = null;
      }
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const raw = input.value.trim();
    if (!raw) {
      setError('Paste an X post link first.');
      input.focus();
      return;
    }

    activeController?.abort();
    clearCache();
    currentLookup = null;
    resultWrap.hidden = true;
    setError(null);
    setLoading('Finding GIF in post…');

    try {
      const { data, workerBase } = await lookupPostGifs(raw);
      currentLookup = data;
      currentWorkerBase = workerBase;
      currentIndex = 0;
      renderPicker(data.gifs.length);
      await loadAndConvertAtIndex(0);
    } catch (err) {
      setLoading(null);
      setError(err instanceof Error ? err.message : 'Could not find a GIF in that post.');
    }
  });

  saveBtn.addEventListener('click', () => {
    const active = convertedCache.get(currentIndex);
    if (!active || !currentLookup) return;

    const suffix = currentLookup.gifs.length > 1 ? `-${currentIndex + 1}` : '';
    const link = document.createElement('a');
    link.href = active.objectUrl;
    link.download = `x-gif-${currentLookup.id}${suffix}.gif`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast('Saved GIF');
  });

  copyBtn.addEventListener('click', async () => {
    const active = convertedCache.get(currentIndex);
    if (!active || !currentLookup) return;

    // 1. Try native animated GIF clipboard write where supported
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      try {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/gif': active.blob }),
        ]);
        showToast('Copied GIF to clipboard');
        return;
      } catch {
        // Most browsers restrict ClipboardItem image writes to PNG; fall through cleanly.
      }
    }

    // 2. On mobile browsers with file-sharing support, open native Share sheet (supports Copy / Save)
    const suffix = currentLookup.gifs.length > 1 ? `-${currentIndex + 1}` : '';
    const gifFile = new File(
      [active.blob],
      `x-gif-${currentLookup.id}${suffix}.gif`,
      { type: 'image/gif' }
    );
    if (navigator.canShare?.({ files: [gifFile] })) {
      try {
        await navigator.share({ files: [gifFile] });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }

    // 3. Desktop fallback: copy direct media link for pasting into chat apps
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(active.mp4Url);
        showToast('Browser blocked GIF clipboard — copied media link instead', 3200);
        return;
      } catch {
        // Fall through
      }
    }

    showToast('Use Save to download the GIF file', 2800);
  });

  window.addEventListener('pagehide', () => {
    activeController?.abort();
    clearCache();
  });
}
