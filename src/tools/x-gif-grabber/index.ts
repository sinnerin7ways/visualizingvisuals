import {
  createToastController,
  formatBytes,
  triggerBlobDownload,
  triggerUrlDownload,
} from '../../lib/ui';
import { fetchProxiedMp4, lookupPostGifs, parsePostId } from './api';
import {
  computeOutputDimensions,
  convertMp4BlobToGif,
  DEFAULT_FPS,
  DEFAULT_MAX_WIDTH,
  MAX_DURATION_SEC,
} from './converter';
import {
  clearGifHistory,
  deleteGifHistoryEntry,
  loadGifHistory,
  MAX_HISTORY_ITEMS,
  saveGifHistoryEntry,
} from './history';
import type {
  ConvertedGif,
  ExtractedGif,
  GifConvertSettings,
  GifHistoryEntry,
  GifLookupResult,
} from './types';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null;

interface ActiveGifState {
  key: string;
  filename: string;
  authorHandle?: string;
  width: number;
  height: number;
  fps?: number;
  isVideoSource: boolean;
  mp4Url: string;
  blob: Blob;
  objectUrl: string;
  dataUrl: string | null;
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
  const statusRow = $('xgif-status-row');
  const statusEl = $('xgif-status');
  const cancelBtn = $<HTMLButtonElement>('xgif-cancel');
  const progressWrap = $('xgif-progress');
  const progressFill = $('xgif-progress-fill');
  const errorEl = $('xgif-error');
  const pickerEl = $('xgif-picker');

  const videoCard = $('xgif-video-card');
  const videoStage = $('xgif-video-stage');
  const videoPoster = $<HTMLImageElement>('xgif-video-poster');
  const videoMetaEl = $('xgif-video-meta');
  const fpsSelect = $<HTMLSelectElement>('xgif-fps');
  const resolutionSelect = $<HTMLSelectElement>('xgif-resolution');
  const convertBtn = $<HTMLButtonElement>('xgif-convert');
  const downloadVideoBtn = $<HTMLButtonElement>('xgif-download-video');

  const resultWrap = $('xgif-result');
  const previewImg = $<HTMLImageElement>('xgif-preview');
  const metaEl = $('xgif-meta');
  const saveBtn = $<HTMLButtonElement>('xgif-save');
  const copyBtn = $<HTMLButtonElement>('xgif-copy');
  const adjustBtn = $<HTMLButtonElement>('xgif-adjust');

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
  let mp4BlobCache = new Map<number, Blob>();
  let convertedCache = new Map<string, ConvertedGif>();
  let activeGif: ActiveGifState | null = null;
  let activeStandaloneUrl: string | null = null;
  let historyItems: GifHistoryEntry[] = [];
  let historyThumbUrls = new Map<string, string>();
  const showToast = createToastController(toastEl, 2400);

  function getSettings(): GifConvertSettings {
    const parsedFps = Number(fpsSelect?.value ?? DEFAULT_FPS);
    const parsedWidth = Number(resolutionSelect?.value ?? DEFAULT_MAX_WIDTH);
    return {
      fps: Number.isFinite(parsedFps) && parsedFps > 0 ? parsedFps : DEFAULT_FPS,
      maxWidth:
        Number.isFinite(parsedWidth) && parsedWidth >= 0
          ? parsedWidth
          : DEFAULT_MAX_WIDTH,
    };
  }

  function clearCache(): void {
    for (const item of convertedCache.values()) {
      URL.revokeObjectURL(item.objectUrl);
    }
    convertedCache = new Map();
    mp4BlobCache = new Map();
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
    if (convertBtn) convertBtn.disabled = busy;
    if (downloadVideoBtn) downloadVideoBtn.disabled = busy;
    if (statusRow) statusRow.hidden = !busy;
    if (statusEl) statusEl.textContent = label ?? '';
    if (cancelBtn) cancelBtn.hidden = !busy || !activeController;
    if (progressWrap && progressFill) {
      const showBar = busy && typeof percent === 'number';
      progressWrap.hidden = !showBar;
      progressFill.style.width = showBar ? `${percent}%` : '0%';
    }
  }

  function updateVideoMeta(target: ExtractedGif): void {
    if (!videoMetaEl) return;
    const { fps, maxWidth } = getSettings();
    const parts: string[] = [];
    if (currentLookup?.authorHandle) {
      parts.push(`@${currentLookup.authorHandle}`);
    }
    parts.push('Video');

    if (target.width && target.height) {
      const out = computeOutputDimensions(target.width, target.height, maxWidth);
      parts.push(`${out.width}×${out.height}`);
    }
    parts.push(`${fps} fps`);

    if (typeof target.durationSec === 'number' && target.durationSec > 0) {
      const capped = target.durationSec > MAX_DURATION_SEC;
      parts.push(
        capped
          ? `${target.durationSec.toFixed(1)}s (first ${MAX_DURATION_SEC}s)`
          : `${target.durationSec.toFixed(1)}s`
      );
    }

    videoMetaEl.textContent = parts.join(' · ');
  }

  function showVideoOptions(index: number): void {
    if (!currentLookup || !currentLookup.gifs[index] || !videoCard) return;
    currentIndex = index;
    syncPickerSelection();

    const target = currentLookup.gifs[index];
    resultWrap!.hidden = true;
    setError(null);
    setLoading(null);

    if (videoStage && videoPoster) {
      if (target.posterUrl) {
        videoPoster.src = target.posterUrl;
        videoStage.hidden = false;
      } else {
        videoPoster.removeAttribute('src');
        videoStage.hidden = true;
      }
    }

    updateVideoMeta(target);
    videoCard.hidden = false;
  }

  function setActiveGif(
    next: Omit<ActiveGifState, 'dataUrl'>,
    isStandaloneUrl = false
  ): void {
    if (isStandaloneUrl) {
      revokeStandaloneUrl();
      activeStandaloneUrl = next.objectUrl;
    } else {
      revokeStandaloneUrl();
    }

    const state: ActiveGifState = { ...next, dataUrl: null };
    activeGif = state;

    if (videoCard) videoCard.hidden = true;

    previewImg!.src = state.objectUrl;
    previewImg!.alt = state.authorHandle
      ? `GIF from @${state.authorHandle}`
      : 'Converted GIF preview';

    if (metaEl) {
      const parts: string[] = [];
      if (state.authorHandle) parts.push(`@${state.authorHandle}`);
      parts.push(`${state.width}×${state.height}`);
      if (state.isVideoSource && state.fps) parts.push(`${state.fps} fps`);
      parts.push(formatBytes(state.blob.size));
      metaEl.textContent = parts.join(' · ');
    }

    saveBtn!.disabled = false;
    copyBtn!.disabled = false;
    if (adjustBtn) {
      adjustBtn.hidden = !(state.isVideoSource && currentLookup !== null);
    }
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
    activeController = null;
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
        fps: entry.fps,
        isVideoSource: false,
        mp4Url: entry.mp4Url,
        blob: entry.blob,
        objectUrl,
      },
      true
    );

    resultWrap!.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderPicker(items: ExtractedGif[]): void {
    if (!pickerEl) return;
    if (items.length <= 1) {
      pickerEl.hidden = true;
      pickerEl.replaceChildren();
      return;
    }

    pickerEl.hidden = false;
    pickerEl.replaceChildren();

    items.forEach((item, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'xgif-pill';
      btn.textContent = item.kind === 'video' ? `Video ${i + 1}` : `GIF ${i + 1}`;
      btn.setAttribute('aria-pressed', String(i === currentIndex));
      btn.addEventListener('click', () => {
        if (i === currentIndex) return;
        selectItemAtIndex(i);
      });
      pickerEl.appendChild(btn);
    });
  }

  function syncPickerSelection(): void {
    if (!pickerEl) return;
    const buttons = pickerEl.querySelectorAll<HTMLButtonElement>('.xgif-pill');
    buttons.forEach((btn, idx) => {
      btn.setAttribute('aria-pressed', String(idx === currentIndex));
    });
  }

  function selectItemAtIndex(index: number): void {
    if (!currentLookup || !currentLookup.gifs[index]) return;
    const target = currentLookup.gifs[index];
    if (target.kind === 'video') {
      showVideoOptions(index);
    } else {
      void convertAtIndex(index, { fps: DEFAULT_FPS, maxWidth: DEFAULT_MAX_WIDTH });
    }
  }

  async function convertAtIndex(
    index: number,
    settings: GifConvertSettings
  ): Promise<void> {
    if (!currentLookup || !currentLookup.gifs[index]) return;
    currentIndex = index;
    syncPickerSelection();

    const target = currentLookup.gifs[index];
    const isVideo = target.kind === 'video';
    const { fps, maxWidth } = settings;
    const suffix = currentLookup.gifs.length > 1 ? `-${index + 1}` : '';
    const key = `${currentLookup.id}${suffix}`;
    const cacheKey = `${index}:${fps}:${maxWidth}`;
    const filename = `x-gif-${key}.gif`;

    const cached = convertedCache.get(cacheKey);
    if (cached) {
      setError(null);
      setLoading(null);
      setActiveGif({
        key,
        filename,
        authorHandle: currentLookup.authorHandle,
        width: cached.width,
        height: cached.height,
        fps: cached.fps,
        isVideoSource: isVideo,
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

    try {
      let mp4Blob = mp4BlobCache.get(index);
      if (!mp4Blob) {
        setLoading(isVideo ? 'Fetching video…' : 'Fetching GIF…');
        mp4Blob = await fetchProxiedMp4(
          currentWorkerBase,
          target.mp4Url,
          controller.signal
        );
        mp4BlobCache.set(index, mp4Blob);
      }

      setLoading('Converting to GIF… 0%', 0);
      const converted = await convertMp4BlobToGif(mp4Blob, target.mp4Url, {
        fps,
        maxWidth,
        signal: controller.signal,
        onProgress: ({ percent }) => {
          setLoading(`Converting to GIF… ${percent}%`, percent);
        },
      });

      convertedCache.set(cacheKey, converted);
      setLoading(null);
      setActiveGif({
        key,
        filename,
        authorHandle: currentLookup.authorHandle,
        width: converted.width,
        height: converted.height,
        fps: converted.fps,
        isVideoSource: isVideo,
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
        fps: converted.fps,
        sizeBytes: converted.blob.size,
        mp4Url: converted.mp4Url,
        blob: converted.blob,
        createdAt: Date.now(),
      };
      const updated = await saveGifHistoryEntry(entry);
      renderHistory(updated);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setLoading(null);
        return;
      }
      setLoading(null);
      setError(
        err instanceof Error ? err.message : 'Could not convert this media to GIF.'
      );
    } finally {
      if (activeController === controller) {
        activeController = null;
        if (cancelBtn) cancelBtn.hidden = true;
      }
    }
  }

  async function runLookup(raw: string): Promise<void> {
    const trimmed = raw.trim();
    if (!trimmed) {
      setError('Paste an X post link first.');
      input!.focus();
      return;
    }

    activeController?.abort();
    activeController = null;
    clearCache();
    currentLookup = null;
    currentPostUrl = trimmed;
    resultWrap!.hidden = true;
    if (videoCard) videoCard.hidden = true;
    if (pickerEl) {
      pickerEl.hidden = true;
      pickerEl.replaceChildren();
    }
    setError(null);
    setLoading('Checking link…');

    try {
      const { data, workerBase } = await lookupPostGifs(trimmed);
      currentLookup = data;
      currentWorkerBase = workerBase;
      currentIndex = 0;
      renderPicker(data.gifs);
      selectItemAtIndex(0);
    } catch (err) {
      setLoading(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not find a GIF or video in that post.'
      );
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void runLookup(input.value);
  });

  // Auto-check as soon as a valid X/Twitter post link is pasted
  input.addEventListener('paste', (event) => {
    const pasted = event.clipboardData?.getData('text')?.trim() ?? '';
    if (!pasted || !parsePostId(pasted)) return;
    window.setTimeout(() => {
      if (input.value.trim() === pasted) {
        void runLookup(pasted);
      }
    }, 0);
  });

  fpsSelect?.addEventListener('change', () => {
    const target = currentLookup?.gifs[currentIndex];
    if (target) updateVideoMeta(target);
  });

  resolutionSelect?.addEventListener('change', () => {
    const target = currentLookup?.gifs[currentIndex];
    if (target) updateVideoMeta(target);
  });

  async function downloadVideoAtIndex(index: number): Promise<void> {
    if (!currentLookup || !currentLookup.gifs[index]) return;
    const target = currentLookup.gifs[index];
    const suffix = currentLookup.gifs.length > 1 ? `-${index + 1}` : '';
    const filename = `x-video-${currentLookup.id}${suffix}.mp4`;

    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;
    setError(null);

    try {
      let mp4Blob = mp4BlobCache.get(index);
      if (!mp4Blob) {
        setLoading('Downloading video…');
        mp4Blob = await fetchProxiedMp4(
          currentWorkerBase,
          target.mp4Url,
          controller.signal
        );
        mp4BlobCache.set(index, mp4Blob);
      }
      setLoading(null);
      triggerBlobDownload(mp4Blob, filename);
      showToast('Saved video');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setLoading(null);
        return;
      }
      setLoading(null);
      setError(err instanceof Error ? err.message : 'Could not download this video.');
    } finally {
      if (activeController === controller) {
        activeController = null;
        if (cancelBtn) cancelBtn.hidden = true;
      }
    }
  }

  convertBtn?.addEventListener('click', () => {
    if (!currentLookup) return;
    void convertAtIndex(currentIndex, getSettings());
  });

  downloadVideoBtn?.addEventListener('click', () => {
    if (!currentLookup) return;
    void downloadVideoAtIndex(currentIndex);
  });

  adjustBtn?.addEventListener('click', () => {
    if (!currentLookup) return;
    showVideoOptions(currentIndex);
  });

  cancelBtn?.addEventListener('click', () => {
    activeController?.abort();
    activeController = null;
    setLoading(null);
    showToast('Cancelled');
  });

  saveBtn.addEventListener('click', () => {
    if (!activeGif) return;

    triggerUrlDownload(activeGif.objectUrl, activeGif.filename);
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
    if (active.dataUrl && copyGifViaDomSelection(active.dataUrl)) {
      showToast('Copied GIF');
      return;
    }

    // 3. Mobile native Share sheet
    if (navigator.canShare?.({ files: [gifFile] })) {
      try {
        await navigator.share({ files: [gifFile] });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }

    // 4. Async HTML ClipboardItem fallback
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
    if (active.mp4Url && navigator.clipboard?.writeText) {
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
