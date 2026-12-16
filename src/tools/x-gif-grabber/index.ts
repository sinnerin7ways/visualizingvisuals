import { fetchProxiedMp4, lookupPostGifs } from './api';
import { convertMp4BlobToGif } from './converter';
import {
  clearGifHistory,
  deleteGifHistoryEntry,
  loadGifHistory,
  MAX_HISTORY_ITEMS,
  saveGifHistoryEntry,
} from './history';
import type { ConvertedGif, GifHistoryEntry, GifLookupResult } from './types';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null;

interface ActiveGifState {
  key: string;
  filename: string;
  authorHandle?: string;
  width: number;
  height: number;
  mp4Url: string;
  blob: Blob;
  objectUrl: string;
  dataUrl: string | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 100 ? 1 : 0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not encode GIF data URL'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'));
    reader.readAsDataURL(blob);
  });
}

function supportsNativeGifClipboard(): boolean {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    return false;
  }
  const supportsFn = (
    ClipboardItem as unknown as { supports?: (type: string) => boolean }
  ).supports;
  return typeof supportsFn === 'function' && supportsFn('image/gif');
}

/**
 * Synchronously copies a standalone animated GIF <img> via DOM selection.
 * Contains ONLY the image element (no surrounding text), preserving the
 * click gesture token on iOS Safari / mobile browsers.
 */
function copyGifViaDomSelection(dataUrl: string): boolean {
  const host = document.createElement('div');
  host.setAttribute('contenteditable', 'true');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-9999px';
  host.style.top = '0';
  host.style.width = '1px';
  host.style.height = '1px';
  host.style.opacity = '0.01';
  host.style.overflow = 'hidden';
  host.style.userSelect = 'text';
  (host.style as unknown as { webkitUserSelect?: string }).webkitUserSelect = 'text';

  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = 'GIF';
  host.appendChild(img);
  document.body.appendChild(host);

  const selection = window.getSelection();
  let copied = false;

  try {
    if (selection) {
      const range = document.createRange();
      range.selectNode(img);
      selection.removeAllRanges();
      selection.addRange(range);
      copied = document.execCommand('copy');
      selection.removeAllRanges();
    }
  } catch {
    copied = false;
  } finally {
    host.remove();
  }

  return copied;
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
  const historyWrap = $('xgif-history');
  const historyCountEl = $('xgif-history-count');
  const historyClearBtn = $<HTMLButtonElement>('xgif-history-clear');
  const historyGrid = $('xgif-history-grid');
  const toastEl = $('xgif-toast');

  if (!form || !input || !submitBtn || !resultWrap || !previewImg || !saveBtn || !copyBtn) {
    return;
  }

  let activeController: AbortController | null = null;
  let currentLookup: GifLookupResult | null = null;
  let currentPostUrl = '';
  let currentWorkerBase = '';
  let currentIndex = 0;
  let convertedCache = new Map<number, ConvertedGif>();
  let activeGif: ActiveGifState | null = null;
  let activeStandaloneUrl: string | null = null;
  let historyItems: GifHistoryEntry[] = [];
  let historyThumbUrls = new Map<string, string>();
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

  function revokeStandaloneUrl(): void {
    if (activeStandaloneUrl) {
      URL.revokeObjectURL(activeStandaloneUrl);
      activeStandaloneUrl = null;
    }
  }

  function revokeHistoryThumbUrls(): void {
    for (const url of historyThumbUrls.values()) {
      URL.revokeObjectURL(url);
    }
    historyThumbUrls = new Map();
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

  function setActiveGif(next: Omit<ActiveGifState, 'dataUrl'>, isStandaloneUrl = false): void {
    if (isStandaloneUrl) {
      revokeStandaloneUrl();
      activeStandaloneUrl = next.objectUrl;
    } else {
      revokeStandaloneUrl();
    }

    const state: ActiveGifState = { ...next, dataUrl: null };
    activeGif = state;

    previewImg!.src = state.objectUrl;
    previewImg!.alt = state.authorHandle
      ? `GIF from @${state.authorHandle}`
      : 'Converted GIF preview';

    if (metaEl) {
      const author = state.authorHandle ? `@${state.authorHandle} · ` : '';
      metaEl.textContent = `${author}${state.width}×${state.height} · ${formatBytes(state.blob.size)}`;
    }

    saveBtn!.disabled = false;
    copyBtn!.disabled = false;
    resultWrap!.hidden = false;
    syncHistoryActiveState();

    // Eagerly prepare base64 data URL so Copy stays 100% synchronous on tap
    void blobToDataUrl(state.blob)
      .then((dataUrl) => {
        if (activeGif === state) {
          state.dataUrl = dataUrl;
        }
      })
      .catch(() => {});
  }

  function syncHistoryActiveState(): void {
    if (!historyGrid) return;
    const activeKey = activeGif?.key ?? '';
    historyGrid
      .querySelectorAll<HTMLElement>('.xgif-history__item')
      .forEach((item) => {
        item.classList.toggle('is-active', item.dataset.historyKey === activeKey);
      });
  }

  function renderHistory(items: GifHistoryEntry[]): void {
    historyItems = items;
    if (!historyWrap || !historyGrid) return;

    // Revoke URLs for removed entries; reuse URLs for existing entries
    const nextKeys = new Set(items.map((item) => item.key));
    for (const [key, url] of historyThumbUrls.entries()) {
      if (!nextKeys.has(key)) {
        URL.revokeObjectURL(url);
        historyThumbUrls.delete(key);
      }
    }

    if (items.length === 0) {
      historyWrap.hidden = true;
      historyGrid.replaceChildren();
      if (historyCountEl) historyCountEl.textContent = '';
      return;
    }

    historyWrap.hidden = false;
    if (historyCountEl) {
      historyCountEl.textContent = `${items.length}/${MAX_HISTORY_ITEMS}`;
    }

    const fragment = document.createDocumentFragment();
    for (const entry of items) {
      let thumbUrl = historyThumbUrls.get(entry.key);
      if (!thumbUrl) {
        thumbUrl = URL.createObjectURL(entry.blob);
        historyThumbUrls.set(entry.key, thumbUrl);
      }

      const card = document.createElement('div');
      card.className = 'xgif-history__item';
      card.dataset.historyKey = entry.key;
      if (activeGif?.key === entry.key) {
        card.classList.add('is-active');
      }

      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'xgif-history__select';
      selectBtn.setAttribute(
        'aria-label',
        entry.authorHandle
          ? `Load GIF from @${entry.authorHandle}`
          : 'Load saved GIF'
      );

      const img = document.createElement('img');
      img.className = 'xgif-history__thumb';
      img.src = thumbUrl;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';

      const caption = document.createElement('span');
      caption.className = 'xgif-history__caption';
      caption.textContent = entry.authorHandle
        ? `@${entry.authorHandle}`
        : formatBytes(entry.sizeBytes);

      selectBtn.append(img, caption);
      selectBtn.addEventListener('click', () => loadFromHistory(entry));

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'xgif-history__remove';
      removeBtn.setAttribute('aria-label', 'Remove GIF from history');
      removeBtn.title = 'Remove';
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', async (event) => {
        event.stopPropagation();
        const updated = await deleteGifHistoryEntry(entry.key);
        renderHistory(updated);
      });

      card.append(selectBtn, removeBtn);
      fragment.appendChild(card);
    }

    historyGrid.replaceChildren(fragment);
  }

  function loadFromHistory(entry: GifHistoryEntry): void {
    activeController?.abort();
    setError(null);
    setLoading(null);

    if (pickerEl) {
      pickerEl.hidden = true;
      pickerEl.replaceChildren();
    }

    if (entry.postUrl) {
      input!.value = entry.postUrl;
    }

    const objectUrl = URL.createObjectURL(entry.blob);
    setActiveGif(
      {
        key: entry.key,
        filename: `x-gif-${entry.key}.gif`,
        authorHandle: entry.authorHandle,
        width: entry.width,
        height: entry.height,
        mp4Url: entry.mp4Url,
        blob: entry.blob,
        objectUrl,
      },
      true
    );

    resultWrap!.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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

    const suffix = currentLookup.gifs.length > 1 ? `-${index + 1}` : '';
    const key = `${currentLookup.id}${suffix}`;
    const filename = `x-gif-${key}.gif`;

    const cached = convertedCache.get(index);
    if (cached) {
      setError(null);
      setLoading(null);
      setActiveGif({
        key,
        filename,
        authorHandle: currentLookup.authorHandle,
        width: cached.width,
        height: cached.height,
        mp4Url: cached.mp4Url,
        blob: cached.blob,
        objectUrl: cached.objectUrl,
      });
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
      setActiveGif({
        key,
        filename,
        authorHandle: currentLookup.authorHandle,
        width: converted.width,
        height: converted.height,
        mp4Url: converted.mp4Url,
        blob: converted.blob,
        objectUrl: converted.objectUrl,
      });

      const entry: GifHistoryEntry = {
        key,
        postId: currentLookup.id,
        postUrl: currentPostUrl,
        authorHandle: currentLookup.authorHandle,
        width: converted.width,
        height: converted.height,
        sizeBytes: converted.blob.size,
        mp4Url: converted.mp4Url,
        blob: converted.blob,
        createdAt: Date.now(),
      };
      const updated = await saveGifHistoryEntry(entry);
      renderHistory(updated);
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
    currentPostUrl = raw;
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
    if (!activeGif) return;

    const link = document.createElement('a');
    link.href = activeGif.objectUrl;
    link.download = activeGif.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast('Saved GIF');
  });

  copyBtn.addEventListener('click', async () => {
    const active = activeGif;
    if (!active) return;

    const gifFile = new File([active.blob], active.filename, {
      type: 'image/gif',
    });

    // 1. Native animated GIF clipboard write (only when browser explicitly supports image/gif)
    if (supportsNativeGifClipboard()) {
      try {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/gif': active.blob }),
        ]);
        showToast('Copied GIF');
        return;
      } catch {
        // Fall through
      }
    }

    // 2. Synchronous DOM selection copy of standalone <img src="data:image/gif;base64,...">
    // Works cleanly on iOS Safari without burning the user gesture or copying extra text.
    if (active.dataUrl && copyGifViaDomSelection(active.dataUrl)) {
      showToast('Copied GIF');
      return;
    }

    // 3. Mobile native Share sheet (called without any prior rejected await so gesture stays valid)
    if (navigator.canShare?.({ files: [gifFile] })) {
      try {
        await navigator.share({ files: [gifFile] });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }

    // 4. Async HTML ClipboardItem fallback (desktop browsers that accept rich image/html paste)
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      try {
        const dataUrl = active.dataUrl ?? (await blobToDataUrl(active.blob));
        const htmlBlob = new Blob(
          [`<img src="${dataUrl}" alt="GIF" />`],
          { type: 'text/html' }
        );
        await navigator.clipboard.write([
          new ClipboardItem({ 'text/html': htmlBlob }),
        ]);
        showToast('Copied GIF');
        return;
      } catch {
        // Fall through
      }
    }

    // 5. Final fallback: direct media link
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(active.mp4Url);
        showToast('Copied direct media link', 2800);
        return;
      } catch {
        // Fall through
      }
    }

    showToast('Use Save to download the GIF file', 2800);
  });

  historyClearBtn?.addEventListener('click', async () => {
    if (historyItems.length === 0) return;
    await clearGifHistory();
    renderHistory([]);
    showToast('Cleared history');
  });

  // Load saved local history on mount
  void loadGifHistory().then((items) => {
    renderHistory(items);
  });

  window.addEventListener('pagehide', () => {
    activeController?.abort();
    clearCache();
    revokeStandaloneUrl();
    revokeHistoryThumbUrls();
  });
}
