import { debounce } from '../../sketches/utils';
import { createCropOverlay, type CropOverlayController } from './cropper';
import {
  buildOutputFilename,
  clampDimension,
  encodeResizedBlob,
  formatBytes,
  loadImageFile,
  triggerBlobDownload,
} from './processor';
import type { CropRect, LoadedImage, OutputFormat } from './types';

export function mountImageResizer(): { destroy: () => void } | null {
  const dropzone = document.getElementById('resizer-dropzone') as HTMLElement | null;
  const fileInput = document.getElementById('resizer-file') as HTMLInputElement | null;
  const errorEl = document.getElementById('resizer-error') as HTMLElement | null;
  const workspaceEl = document.getElementById('resizer-workspace') as HTMLElement | null;

  const previewImg = document.getElementById('resizer-preview') as HTMLImageElement | null;
  const cropOverlayEl = document.getElementById('resizer-crop-overlay') as HTMLElement | null;
  const cropBoxEl = document.getElementById('resizer-crop-box') as HTMLElement | null;
  const metaEl = document.getElementById('resizer-meta') as HTMLElement | null;
  const replaceBtn = document.getElementById('resizer-replace') as HTMLButtonElement | null;
  const clearBtn = document.getElementById('resizer-clear') as HTMLButtonElement | null;

  const widthInput = document.getElementById('resizer-width') as HTMLInputElement | null;
  const heightInput = document.getElementById('resizer-height') as HTMLInputElement | null;
  const aspectCheckbox = document.getElementById('resizer-aspect') as HTMLInputElement | null;
  const formatSelect = document.getElementById('resizer-format') as HTMLSelectElement | null;
  const qualityWrap = document.getElementById('resizer-quality-wrap') as HTMLElement | null;
  const qualityInput = document.getElementById('resizer-quality') as HTMLInputElement | null;
  const qualityValEl = document.getElementById('resizer-quality-val') as HTMLElement | null;

  const cropBtn = document.getElementById('resizer-crop-btn') as HTMLButtonElement | null;
  const cropResetBtn = document.getElementById('resizer-crop-reset') as HTMLButtonElement | null;
  const downloadBtn = document.getElementById('resizer-download') as HTMLButtonElement | null;
  const copyBtn = document.getElementById('resizer-copy') as HTMLButtonElement | null;
  const toastEl = document.getElementById('resizer-toast') as HTMLElement | null;

  if (!dropzone || !fileInput || !workspaceEl || !previewImg || !cropOverlayEl || !cropBoxEl) {
    return null;
  }

  let loaded: LoadedImage | null = null;
  let targetWidth = 0;
  let targetHeight = 0;
  let preserveAspect = aspectCheckbox ? aspectCheckbox.checked : true;
  let format: OutputFormat = 'png';
  let quality = 0.9;
  let cropMode = false;
  let estimateJobId = 0;
  let toastTimer: number | null = null;

  const showToast = (message: string): void => {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
      toastTimer = null;
    }, 2200);
  };

  const showError = (msg: string | null): void => {
    if (!errorEl) return;
    if (!msg) {
      errorEl.hidden = true;
      errorEl.textContent = '';
    } else {
      errorEl.textContent = msg;
      errorEl.hidden = false;
    }
  };

  const getCurrentCrop = (): CropRect | null => {
    if (!cropMode) return null;
    const r = cropper.getRect();
    if (r.x <= 0.001 && r.y <= 0.001 && r.w >= 0.999 && r.h >= 0.999) {
      return null;
    }
    return r;
  };

  const getActiveSourceRatio = (): number => {
    if (!loaded) return 1;
    const crop = getCurrentCrop();
    if (!crop) return loaded.naturalWidth / Math.max(1, loaded.naturalHeight);
    return (crop.w * loaded.naturalWidth) / Math.max(1, crop.h * loaded.naturalHeight);
  };

  const updateMetaText = (estimatedBytes?: number): void => {
    if (!metaEl || !loaded) return;
    const origDims = `${loaded.naturalWidth} × ${loaded.naturalHeight}`;
    const outDims = `${targetWidth} × ${targetHeight}`;
    const origSize = formatBytes(loaded.originalBytes);
    const outSize = typeof estimatedBytes === 'number' ? ` → ~${formatBytes(estimatedBytes)}` : '';
    metaEl.textContent = `${origDims} → ${outDims} · ${format.toUpperCase()} · ${origSize}${outSize}`;
  };

  const scheduleEstimate = debounce(() => {
    if (!loaded || targetWidth <= 0 || targetHeight <= 0) return;
    const job = ++estimateJobId;
    const current = loaded;
    updateMetaText();
    void encodeResizedBlob(current, {
      width: targetWidth,
      height: targetHeight,
      format,
      quality,
      crop: getCurrentCrop(),
    })
      .then((blob) => {
        if (job === estimateJobId && loaded === current) {
          updateMetaText(blob.size);
        }
      })
      .catch(() => {
        // Keep dimension metadata visible even if estimation fails
      });
  }, 160);

  const syncDimensionInputs = (): void => {
    if (widthInput) widthInput.value = String(targetWidth);
    if (heightInput) heightInput.value = String(targetHeight);
  };

  const syncQualityVisibility = (): void => {
    const isLossy = format === 'jpeg' || format === 'webp';
    if (qualityWrap) qualityWrap.hidden = !isLossy;
    if (qualityValEl) qualityValEl.textContent = `${Math.round(quality * 100)}%`;
  };

  const syncCropUi = (): void => {
    cropper.setActive(cropMode);
    if (cropBtn) {
      cropBtn.setAttribute('aria-pressed', String(cropMode));
      cropBtn.classList.toggle('is-active', cropMode);
      cropBtn.textContent = cropMode ? 'Crop Mode: On' : 'Crop Mode';
    }
    if (cropResetBtn) {
      cropResetBtn.hidden = !cropMode;
    }
  };

  const cropper: CropOverlayController = createCropOverlay(
    cropOverlayEl,
    cropBoxEl,
    () => {
      if (!loaded) return { locked: false, targetRatio: 1, naturalRatio: 1 };
      const naturalRatio = loaded.naturalWidth / Math.max(1, loaded.naturalHeight);
      const targetRatio = targetWidth / Math.max(1, targetHeight);
      return { locked: preserveAspect, targetRatio, naturalRatio };
    },
    (nextRect) => {
      if (!loaded) return;
      // Update target dimensions to reflect cropped pixels when user drags crop box
      targetWidth = clampDimension(nextRect.w * loaded.naturalWidth);
      targetHeight = clampDimension(nextRect.h * loaded.naturalHeight);
      syncDimensionInputs();
      scheduleEstimate();
    }
  );

  const detectDefaultFormat = (file: File): OutputFormat => {
    if (file.type === 'image/jpeg') return 'jpeg';
    if (file.type === 'image/webp') return 'webp';
    return 'png';
  };

  const handleFile = async (file: File): Promise<void> => {
    showError(null);
    try {
      const next = await loadImageFile(file);
      loaded?.dispose();
      loaded = next;

      targetWidth = next.naturalWidth;
      targetHeight = next.naturalHeight;
      format = detectDefaultFormat(file);
      cropMode = false;
      cropper.reset();

      previewImg.src = next.previewUrl;
      previewImg.alt = `Preview of ${file.name}`;

      if (formatSelect) formatSelect.value = format;
      syncDimensionInputs();
      syncQualityVisibility();
      syncCropUi();

      dropzone.hidden = true;
      workspaceEl.hidden = false;
      if (downloadBtn) downloadBtn.disabled = false;
      if (copyBtn) copyBtn.disabled = false;

      updateMetaText();
      scheduleEstimate();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not load image.');
    }
  };

  const resetAll = (): void => {
    scheduleEstimate.cancel();
    estimateJobId++;
    loaded?.dispose();
    loaded = null;
    cropMode = false;
    cropper.reset();
    syncCropUi();
    previewImg.removeAttribute('src');
    fileInput.value = '';
    workspaceEl.hidden = true;
    dropzone.hidden = false;
    if (downloadBtn) downloadBtn.disabled = true;
    if (copyBtn) copyBtn.disabled = true;
    showError(null);
  };

  const ac = new AbortController();
  const { signal } = ac;

  // Dropzone click & drag-and-drop
  dropzone.addEventListener('click', () => fileInput.click(), { signal });
  dropzone.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    },
    { signal }
  );

  const onDragOver = (e: DragEvent): void => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  };
  const onDragLeave = (): void => {
    dropzone.classList.remove('is-dragover');
  };
  const onDrop = (e: DragEvent): void => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) void handleFile(file);
  };

  dropzone.addEventListener('dragover', onDragOver, { signal });
  dropzone.addEventListener('dragleave', onDragLeave, { signal });
  dropzone.addEventListener('drop', onDrop, { signal });

  // Also allow dropping a new image directly onto the active workspace
  workspaceEl.addEventListener('dragover', (e) => e.preventDefault(), { signal });
  workspaceEl.addEventListener(
    'drop',
    (e) => {
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (file) void handleFile(file);
    },
    { signal }
  );

  // Paste an image from clipboard anywhere on the page
  window.addEventListener(
    'paste',
    (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void handleFile(file);
            return;
          }
        }
      }
    },
    { signal }
  );

  fileInput.addEventListener(
    'change',
    () => {
      const file = fileInput.files?.[0];
      if (file) void handleFile(file);
    },
    { signal }
  );

  replaceBtn?.addEventListener('click', () => fileInput.click(), { signal });
  clearBtn?.addEventListener('click', resetAll, { signal });

  // Dimension controls with bidirectional aspect sync
  widthInput?.addEventListener(
    'input',
    () => {
      if (!loaded) return;
      const parsed = parseInt(widthInput.value, 10);
      if (!Number.isFinite(parsed) || parsed < 1) return;
      targetWidth = clampDimension(parsed);
      if (preserveAspect) {
        const ratio = getActiveSourceRatio();
        targetHeight = clampDimension(targetWidth / ratio);
        if (heightInput) heightInput.value = String(targetHeight);
      }
      scheduleEstimate();
    },
    { signal }
  );

  heightInput?.addEventListener(
    'input',
    () => {
      if (!loaded) return;
      const parsed = parseInt(heightInput.value, 10);
      if (!Number.isFinite(parsed) || parsed < 1) return;
      targetHeight = clampDimension(parsed);
      if (preserveAspect) {
        const ratio = getActiveSourceRatio();
        targetWidth = clampDimension(targetHeight * ratio);
        if (widthInput) widthInput.value = String(targetWidth);
      }
      scheduleEstimate();
    },
    { signal }
  );

  aspectCheckbox?.addEventListener(
    'change',
    () => {
      preserveAspect = aspectCheckbox.checked;
      if (preserveAspect && loaded) {
        if (cropMode) {
          const next = cropper.constrainToAspect(
            targetWidth / Math.max(1, targetHeight),
            loaded.naturalWidth,
            loaded.naturalHeight
          );
          targetWidth = clampDimension(next.w * loaded.naturalWidth);
          targetHeight = clampDimension(next.h * loaded.naturalHeight);
        } else {
          const ratio = loaded.naturalWidth / Math.max(1, loaded.naturalHeight);
          targetHeight = clampDimension(targetWidth / ratio);
        }
        syncDimensionInputs();
        scheduleEstimate();
      }
    },
    { signal }
  );

  formatSelect?.addEventListener(
    'change',
    () => {
      const val = formatSelect.value;
      format = val === 'jpeg' || val === 'webp' ? val : 'png';
      syncQualityVisibility();
      scheduleEstimate();
    },
    { signal }
  );

  qualityInput?.addEventListener(
    'input',
    () => {
      const pct = parseInt(qualityInput.value, 10);
      if (!Number.isFinite(pct)) return;
      quality = Math.max(0.01, Math.min(1, pct / 100));
      if (qualityValEl) qualityValEl.textContent = `${pct}%`;
      scheduleEstimate();
    },
    { signal }
  );

  cropBtn?.addEventListener(
    'click',
    () => {
      if (!loaded) return;
      cropMode = !cropMode;
      if (cropMode) {
        if (preserveAspect) {
          cropper.constrainToAspect(
            targetWidth / Math.max(1, targetHeight),
            loaded.naturalWidth,
            loaded.naturalHeight
          );
        }
      } else {
        cropper.reset();
        targetWidth = loaded.naturalWidth;
        targetHeight = loaded.naturalHeight;
        syncDimensionInputs();
      }
      syncCropUi();
      scheduleEstimate();
    },
    { signal }
  );

  cropResetBtn?.addEventListener(
    'click',
    () => {
      if (!loaded) return;
      cropper.reset();
      targetWidth = loaded.naturalWidth;
      targetHeight = loaded.naturalHeight;
      syncDimensionInputs();
      scheduleEstimate();
    },
    { signal }
  );

  downloadBtn?.addEventListener(
    'click',
    async () => {
      if (!loaded || !downloadBtn) return;
      const prevText = downloadBtn.textContent;
      downloadBtn.disabled = true;
      downloadBtn.textContent = 'Resizing…';
      try {
        const blob = await encodeResizedBlob(loaded, {
          width: targetWidth,
          height: targetHeight,
          format,
          quality,
          crop: getCurrentCrop(),
        });
        const filename = buildOutputFilename(loaded.baseName, targetWidth, targetHeight, format);
        triggerBlobDownload(blob, filename);
        updateMetaText(blob.size);
        showToast(`Saved ${filename}`);
      } catch (err) {
        showError(err instanceof Error ? err.message : 'Resize failed.');
      } finally {
        downloadBtn.disabled = false;
        downloadBtn.textContent = prevText ?? 'Resize & Download';
      }
    },
    { signal }
  );

  copyBtn?.addEventListener(
    'click',
    async () => {
      if (!loaded || !copyBtn) return;
      if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
        showToast('Clipboard copy not supported in this browser');
        return;
      }
      copyBtn.disabled = true;
      try {
        // Clipboard API reliably supports image/png across browsers
        const pngBlob = await encodeResizedBlob(loaded, {
          width: targetWidth,
          height: targetHeight,
          format: 'png',
          quality: 1,
          crop: getCurrentCrop(),
        });
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        showToast('Copied resized image');
      } catch {
        showToast('Could not copy image to clipboard');
      } finally {
        copyBtn.disabled = false;
      }
    },
    { signal }
  );

  syncQualityVisibility();
  syncCropUi();

  return {
    destroy: () => {
      scheduleEstimate.cancel();
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      cropper.destroy();
      loaded?.dispose();
      ac.abort();
    },
  };
}
