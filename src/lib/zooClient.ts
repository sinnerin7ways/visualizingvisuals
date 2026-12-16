import {
  FALLBACK_ZOO_FEEDS,
  HABITAT_FILTERS,
  HABITAT_LABELS,
  type ZooFeed,
  type ZooFeedsResponse,
  type ZooHabitat,
} from '../data/zooCams';
import { fetchWithTimeout, normalizeWorkerUrl } from './workerClient';

type ViewMode = 'spotlight' | 'wall';

interface HabitatClock {
  timeText: string;
  isDaylight: boolean;
}

const VALID_HABITATS = new Set<ZooHabitat>([
  'savanna',
  'ocean',
  'birds',
  'forest',
  'sanctuary',
]);

const TOUR_DURATION_MS = 45000;
const WALL_PAGE_SIZE = 4;

function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function buildEmbedSrc(baseUrl: string, autoplay: boolean): string {
  try {
    const url = new URL(baseUrl);
    url.searchParams.set('autoplay', autoplay ? '1' : '0');
    url.searchParams.set('mute', '1');
    url.searchParams.set('playsinline', '1');
    url.searchParams.set('rel', '0');
    url.searchParams.set('modestbranding', '1');
    return url.toString();
  } catch {
    return baseUrl;
  }
}

function getHabitatClock(timezone: string): HabitatClock {
  const now = new Date();
  let tz = timezone;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(now);
  } catch {
    tz = 'UTC';
  }

  const timeText = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(now);

  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    hour12: false,
  }).format(now);

  const hour = Number.parseInt(hourStr, 10);
  const isDaylight = !Number.isNaN(hour) && hour >= 6 && hour < 19;

  return { timeText, isDaylight };
}

function formatWatching(count: number | null): string {
  if (count === null || count <= 0) return '';
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k watching`;
  }
  return `${count} watching`;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function readCamFromHash(): string | null {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return null;
  const params = new URLSearchParams(hash);
  return params.get('cam');
}

function writeCamToHash(camId: string): void {
  if (!camId) return;
  const nextHash = `#cam=${encodeURIComponent(camId)}`;
  if (window.location.hash !== nextHash) {
    window.history.replaceState(null, '', nextHash);
  }
}

function sanitizeFeeds(raw: unknown): ZooFeed[] {
  if (!Array.isArray(raw)) return [];
  const valid: ZooFeed[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (!isSafeHttpsUrl(obj.embedUrl) || !isSafeHttpsUrl(obj.sourceUrl)) continue;
    if (typeof obj.id !== 'string' || typeof obj.title !== 'string') continue;

    const habitat: ZooHabitat =
      typeof obj.habitat === 'string' && VALID_HABITATS.has(obj.habitat as ZooHabitat)
        ? (obj.habitat as ZooHabitat)
        : 'sanctuary';

    valid.push({
      id: obj.id,
      videoId: typeof obj.videoId === 'string' ? obj.videoId : undefined,
      title: obj.title.trim() || 'Live Wildlife Cam',
      channel: typeof obj.channel === 'string' ? obj.channel.trim() : 'Live Cam',
      habitat,
      location: typeof obj.location === 'string' ? obj.location.trim() : 'Worldwide',
      timezone: typeof obj.timezone === 'string' ? obj.timezone : 'UTC',
      embedUrl: obj.embedUrl,
      sourceUrl: obj.sourceUrl,
      thumbnailUrl: isSafeHttpsUrl(obj.thumbnailUrl) ? obj.thumbnailUrl : undefined,
      watchingCount:
        typeof obj.watchingCount === 'number' && Number.isFinite(obj.watchingCount)
          ? obj.watchingCount
          : null,
      source:
        obj.source === 'youtube-live' || obj.source === 'webcamtaxi'
          ? obj.source
          : 'fallback',
    });
  }

  return valid;
}

export function initZooApp(root: HTMLElement): { destroy: () => void } | null {
  const workerUrl = normalizeWorkerUrl(root.dataset.workerUrl ?? '');

  const statusPill = root.querySelector<HTMLElement>('[data-zoo-status]');
  const filterBar = root.querySelector<HTMLElement>('[data-zoo-filters]');
  const daylightBtn = root.querySelector<HTMLButtonElement>('[data-zoo-daylight]');
  const viewModeBtn = root.querySelector<HTMLButtonElement>('[data-zoo-view-mode]');
  const tourBtn = root.querySelector<HTMLButtonElement>('[data-zoo-tour]');
  const shuffleBtn = root.querySelector<HTMLButtonElement>('[data-zoo-shuffle]');
  const refreshBtn = root.querySelector<HTMLButtonElement>('[data-zoo-refresh]');
  const prevBtn = root.querySelector<HTMLButtonElement>('[data-zoo-prev]');
  const nextBtn = root.querySelector<HTMLButtonElement>('[data-zoo-next]');

  const spotlightStage = root.querySelector<HTMLElement>('[data-zoo-spotlight]');
  const tourProgress = root.querySelector<HTMLElement>('[data-zoo-tour-progress]');
  const wallWrapper = root.querySelector<HTMLElement>('[data-zoo-wall-wrapper]');
  const wallStage = root.querySelector<HTMLElement>('[data-zoo-wall]');
  const wallPrevBtn = root.querySelector<HTMLButtonElement>('[data-zoo-wall-prev]');
  const wallNextBtn = root.querySelector<HTMLButtonElement>('[data-zoo-wall-next]');
  const wallCounterEl = root.querySelector<HTMLElement>('[data-zoo-wall-counter]');

  const railEl = root.querySelector<HTMLElement>('[data-zoo-rail]');
  const emptyStateEl = root.querySelector<HTMLElement>('[data-zoo-empty]');
  const counterEl = root.querySelector<HTMLElement>('[data-zoo-counter]');

  if (
    !statusPill ||
    !filterBar ||
    !daylightBtn ||
    !viewModeBtn ||
    !tourBtn ||
    !shuffleBtn ||
    !refreshBtn ||
    !prevBtn ||
    !nextBtn ||
    !spotlightStage ||
    !tourProgress ||
    !wallWrapper ||
    !wallStage ||
    !wallPrevBtn ||
    !wallNextBtn ||
    !wallCounterEl ||
    !railEl ||
    !emptyStateEl ||
    !counterEl
  ) {
    return null;
  }

  // Hide Refresh button when running purely on static fallback feeds
  if (!workerUrl) {
    refreshBtn.hidden = true;
  }

  let allFeeds: ZooFeed[] = [...FALLBACK_ZOO_FEEDS];
  let activeHabitat: ZooHabitat | 'all' = 'all';
  let daylightOnly = false;
  let viewMode: ViewMode = 'spotlight';
  let wallPage = 0;
  let tourActive = false;
  let tourTimerId: number | null = null;

  const initialHashCam = readCamFromHash();
  let selectedId =
    allFeeds.find((f) => f.id === initialHashCam || f.videoId === initialHashCam)?.id ??
    allFeeds[0]?.id ??
    '';

  let isLiveWorkerData = false;
  let lastUpdatedAt: string | null = null;
  let activeIframeId = '';
  let activeWallKey = '';

  const videoSlot = spotlightStage.querySelector<HTMLElement>('[data-zoo-video-slot]');

  function unmountSpotlightIframe(): void {
    if (videoSlot && activeIframeId) {
      videoSlot.textContent = '';
      activeIframeId = '';
    }
  }

  function unmountWallIframes(): void {
    if (activeWallKey) {
      wallStage!.textContent = '';
      activeWallKey = '';
    }
  }

  function getDaylightPool(): ZooFeed[] {
    return daylightOnly
      ? allFeeds.filter((feed) => getHabitatClock(feed.timezone).isDaylight)
      : allFeeds;
  }

  function getFilteredFeeds(): ZooFeed[] {
    const pool = getDaylightPool();
    if (activeHabitat === 'all') return pool;
    return pool.filter((feed) => feed.habitat === activeHabitat);
  }

  function ensureValidSelection(visible: ZooFeed[]): ZooFeed | null {
    if (visible.length === 0) return null;
    const found = visible.find((f) => f.id === selectedId);
    if (found) return found;
    selectedId = visible[0].id;
    return visible[0];
  }

  function setStatus(text: string, isLive: boolean): void {
    statusPill!.textContent = '';
    const dot = document.createElement('span');
    dot.className = isLive ? 'zoo-dot zoo-dot--live' : 'zoo-dot zoo-dot--fallback';
    dot.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = text;
    statusPill!.append(dot, label);
  }

  function renderFilterBar(): void {
    const daylightPool = getDaylightPool();
    filterBar!.textContent = '';

    for (const filter of HABITAT_FILTERS) {
      const totalInHabitat =
        filter.id === 'all'
          ? allFeeds.length
          : allFeeds.filter((f) => f.habitat === filter.id).length;
      if (filter.id !== 'all' && totalInHabitat === 0) continue;

      const count =
        filter.id === 'all'
          ? daylightPool.length
          : daylightPool.filter((f) => f.habitat === filter.id).length;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        filter.id === activeHabitat ? 'zoo-pill zoo-pill--active' : 'zoo-pill';
      btn.setAttribute('aria-pressed', String(filter.id === activeHabitat));
      btn.disabled = count === 0 && filter.id !== activeHabitat;
      btn.textContent = `${filter.label} (${count})`;
      btn.addEventListener('click', () => {
        activeHabitat = filter.id;
        wallPage = 0;
        renderAll();
      });
      filterBar!.appendChild(btn);
    }
  }

  function createDayNightBadge(clock: HabitatClock): HTMLElement {
    const badge = document.createElement('span');
    badge.className = clock.isDaylight
      ? 'zoo-clock-badge zoo-clock-badge--day'
      : 'zoo-clock-badge zoo-clock-badge--night';
    badge.textContent = `${clock.isDaylight ? '☀' : '☾'} ${clock.timeText}`;
    return badge;
  }

  function restartTourProgress(): void {
    tourProgress!.classList.remove('zoo-tour-progress--running');
    if (!tourActive || viewMode !== 'spotlight') {
      tourProgress!.hidden = true;
      return;
    }
    tourProgress!.hidden = false;
    // Force reflow so the CSS animation restarts cleanly on every enclosure change
    void tourProgress!.offsetWidth;
    tourProgress!.style.setProperty('--tour-duration', `${TOUR_DURATION_MS}ms`);
    tourProgress!.classList.add('zoo-tour-progress--running');
  }

  function stopTour(): void {
    tourActive = false;
    if (tourTimerId !== null) {
      window.clearInterval(tourTimerId);
      tourTimerId = null;
    }
    restartTourProgress();
    updateToggleStates();
  }

  function startTour(): void {
    if (viewMode === 'wall') {
      viewMode = 'spotlight';
    }
    tourActive = true;
    if (tourTimerId !== null) {
      window.clearInterval(tourTimerId);
    }
    tourTimerId = window.setInterval(() => {
      if (document.hidden || !tourActive) return;
      stepFeed(1, true);
    }, TOUR_DURATION_MS);
    updateToggleStates();
    renderAll();
    restartTourProgress();
  }

  function renderSpotlight(feed: ZooFeed, index: number, total: number): void {
    unmountWallIframes();
    spotlightStage!.hidden = false;
    wallWrapper!.hidden = true;
    counterEl!.textContent = `${index + 1} / ${total}`;
    prevBtn!.disabled = total <= 1;
    nextBtn!.disabled = total <= 1;

    const titleEl = spotlightStage!.querySelector<HTMLElement>('[data-zoo-title]');
    const metaEl = spotlightStage!.querySelector<HTMLElement>('[data-zoo-meta]');
    const sourceLink = spotlightStage!.querySelector<HTMLAnchorElement>('[data-zoo-source]');

    if (!videoSlot || !titleEl || !metaEl || !sourceLink) return;

    if (activeIframeId !== feed.id) {
      videoSlot.textContent = '';
      const iframe = document.createElement('iframe');
      iframe.src = buildEmbedSrc(feed.embedUrl, true);
      iframe.title = `${feed.title} — ${feed.channel}`;
      iframe.allow =
        'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.allowFullscreen = true;
      videoSlot.appendChild(iframe);
      activeIframeId = feed.id;
      writeCamToHash(feed.videoId ?? feed.id);
      if (tourActive) restartTourProgress();
    }

    titleEl.textContent = feed.title;
    sourceLink.href = feed.sourceUrl;
    sourceLink.textContent =
      feed.source === 'webcamtaxi' ? 'Source: WebcamTaxi ↗' : `Watch on ${feed.channel} ↗`;

    const clock = getHabitatClock(feed.timezone);
    metaEl.textContent = '';

    const liveChip = document.createElement('span');
    liveChip.className = 'zoo-live-chip';
    const dot = document.createElement('span');
    dot.className = 'zoo-dot zoo-dot--live';
    dot.setAttribute('aria-hidden', 'true');
    const liveText = document.createElement('span');
    liveText.textContent = feed.watchingCount
      ? `LIVE · ${formatWatching(feed.watchingCount)}`
      : 'LIVE';
    liveChip.append(dot, liveText);

    const habitatChip = document.createElement('span');
    habitatChip.className = `zoo-habitat-chip zoo-habitat-chip--${feed.habitat}`;
    habitatChip.textContent = HABITAT_LABELS[feed.habitat];

    const locationSpan = document.createElement('span');
    locationSpan.className = 'zoo-meta-location';
    locationSpan.textContent = feed.location;

    const clockSlot = document.createElement('span');
    clockSlot.dataset.spotlightClock = feed.id;
    clockSlot.appendChild(createDayNightBadge(clock));

    metaEl.append(liveChip, habitatChip, locationSpan, clockSlot);
  }

  function refreshSpotlightClock(feed: ZooFeed): void {
    const slot = spotlightStage!.querySelector<HTMLElement>('[data-spotlight-clock]');
    if (!slot) return;
    slot.textContent = '';
    slot.appendChild(createDayNightBadge(getHabitatClock(feed.timezone)));
  }

  function renderWall(visible: ZooFeed[]): void {
    unmountSpotlightIframe();
    if (tourActive) stopTour();

    spotlightStage!.hidden = true;
    wallWrapper!.hidden = false;

    const totalPages = Math.max(1, Math.ceil(visible.length / WALL_PAGE_SIZE));
    if (wallPage >= totalPages) wallPage = 0;

    const start = wallPage * WALL_PAGE_SIZE;
    const wallFeeds = visible.slice(start, start + WALL_PAGE_SIZE);
    const nextWallKey = wallFeeds.map((f) => f.id).join('|');

    wallCounterEl!.textContent = `Page ${wallPage + 1} / ${totalPages} (${wallFeeds.length} live)`;
    wallPrevBtn!.disabled = totalPages <= 1;
    wallNextBtn!.disabled = totalPages <= 1;

    // Avoid tearing down and reloading 4 live iframes if the same 4 feeds are already mounted
    if (activeWallKey === nextWallKey) {
      const clockSlots = wallStage!.querySelectorAll<HTMLElement>('[data-wall-clock]');
      wallFeeds.forEach((feed, i) => {
        const slot = clockSlots[i];
        if (!slot) return;
        const clock = getHabitatClock(feed.timezone);
        slot.textContent = '';
        slot.appendChild(createDayNightBadge(clock));
      });
      return;
    }

    activeWallKey = nextWallKey;
    wallStage!.textContent = '';

    for (const feed of wallFeeds) {
      const tile = document.createElement('article');
      tile.className = 'zoo-wall-tile';

      const frame = document.createElement('div');
      frame.className = 'zoo-video-frame';
      const iframe = document.createElement('iframe');
      iframe.src = buildEmbedSrc(feed.embedUrl, true);
      iframe.title = `${feed.title} — ${feed.channel}`;
      iframe.allow =
        'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.allowFullscreen = true;
      frame.appendChild(iframe);

      const footer = document.createElement('div');
      footer.className = 'zoo-wall-tile__footer';

      const info = document.createElement('div');
      info.className = 'zoo-wall-tile__info';

      const h3 = document.createElement('h3');
      h3.textContent = feed.title;

      const sub = document.createElement('div');
      sub.className = 'zoo-wall-tile__sub';
      const loc = document.createElement('span');
      loc.textContent = feed.location;
      const clockSlot = document.createElement('span');
      clockSlot.dataset.wallClock = feed.id;
      clockSlot.appendChild(createDayNightBadge(getHabitatClock(feed.timezone)));
      sub.append(loc, clockSlot);

      info.append(h3, sub);

      const focusBtn = document.createElement('button');
      focusBtn.type = 'button';
      focusBtn.className = 'zoo-mini-btn';
      focusBtn.textContent = 'Focus';
      focusBtn.addEventListener('click', () => {
        selectedId = feed.id;
        viewMode = 'spotlight';
        updateToggleStates();
        renderAll();
      });

      footer.append(info, focusBtn);
      tile.append(frame, footer);
      wallStage!.appendChild(tile);
    }
  }

  function renderRail(visible: ZooFeed[]): void {
    railEl!.textContent = '';

    const activeWallIds =
      viewMode === 'wall'
        ? new Set(
            visible
              .slice(wallPage * WALL_PAGE_SIZE, wallPage * WALL_PAGE_SIZE + WALL_PAGE_SIZE)
              .map((f) => f.id)
          )
        : null;

    for (const feed of visible) {
      const isSelected =
        viewMode === 'spotlight'
          ? feed.id === selectedId
          : Boolean(activeWallIds?.has(feed.id));

      const card = document.createElement('button');
      card.type = 'button';
      card.className = isSelected
        ? `zoo-card zoo-card--active zoo-card--${feed.habitat}`
        : `zoo-card zoo-card--${feed.habitat}`;
      card.setAttribute('aria-pressed', String(isSelected));

      const thumb = document.createElement('div');
      thumb.className = `zoo-card__thumb zoo-card__thumb--${feed.habitat}`;

      const appendPlaceholder = () => {
        const placeholder = document.createElement('span');
        placeholder.className = 'zoo-card__placeholder';
        placeholder.textContent = HABITAT_LABELS[feed.habitat];
        thumb.appendChild(placeholder);
      };

      if (feed.thumbnailUrl) {
        const img = document.createElement('img');
        img.src = feed.thumbnailUrl;
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.addEventListener('error', () => {
          img.remove();
          appendPlaceholder();
        });
        thumb.appendChild(img);
      } else {
        appendPlaceholder();
      }

      const liveTag = document.createElement('span');
      liveTag.className = 'zoo-card__live';
      liveTag.textContent = feed.watchingCount
        ? `● ${formatWatching(feed.watchingCount)}`
        : '● LIVE';
      thumb.appendChild(liveTag);

      const habitatTag = document.createElement('span');
      habitatTag.className = `zoo-card__habitat zoo-habitat-chip--${feed.habitat}`;
      habitatTag.textContent = HABITAT_LABELS[feed.habitat];
      thumb.appendChild(habitatTag);

      const body = document.createElement('div');
      body.className = 'zoo-card__body';

      const name = document.createElement('span');
      name.className = 'zoo-card__title';
      name.textContent = feed.title;

      const meta = document.createElement('div');
      meta.className = 'zoo-card__meta';
      const loc = document.createElement('span');
      loc.className = 'zoo-card__loc';
      loc.textContent = feed.location;
      const clockSlot = document.createElement('span');
      clockSlot.dataset.railClock = feed.id;
      clockSlot.appendChild(createDayNightBadge(getHabitatClock(feed.timezone)));
      meta.append(loc, clockSlot);

      body.append(name, meta);
      card.append(thumb, body);

      card.addEventListener('click', () => {
        if (tourActive) stopTour();
        selectedId = feed.id;
        if (viewMode === 'wall') {
          viewMode = 'spotlight';
          updateToggleStates();
        }
        renderAll();
        spotlightStage!.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });

      railEl!.appendChild(card);
    }
  }

  function updateToggleStates(): void {
    daylightBtn!.classList.toggle('zoo-pill--active', daylightOnly);
    daylightBtn!.setAttribute('aria-pressed', String(daylightOnly));

    viewModeBtn!.classList.toggle('zoo-pill--active', viewMode === 'wall');
    viewModeBtn!.setAttribute('aria-pressed', String(viewMode === 'wall'));
    viewModeBtn!.textContent = viewMode === 'wall' ? 'Spotlight View' : '2×2 Wall';

    tourBtn!.classList.toggle('zoo-pill--active', tourActive);
    tourBtn!.setAttribute('aria-pressed', String(tourActive));
    tourBtn!.textContent = tourActive ? '❚❚ Stop Tour' : '▶ Safari Tour';
  }

  function refreshRailClocks(visible: ZooFeed[]): void {
    const feedById = new Map(visible.map((f) => [f.id, f]));
    railEl!.querySelectorAll<HTMLElement>('[data-rail-clock]').forEach((slot) => {
      const feed = feedById.get(slot.dataset.railClock ?? '');
      if (!feed) return;
      slot.textContent = '';
      slot.appendChild(createDayNightBadge(getHabitatClock(feed.timezone)));
    });
  }

  function renderAll(): void {
    renderFilterBar();
    updateToggleStates();

    const visible = getFilteredFeeds();
    const active = ensureValidSelection(visible);

    if (!active) {
      unmountSpotlightIframe();
      unmountWallIframes();
      if (tourActive) stopTour();
      spotlightStage!.hidden = true;
      wallWrapper!.hidden = true;
      emptyStateEl!.hidden = false;
      railEl!.textContent = '';
      counterEl!.textContent = '0 / 0';
      return;
    }

    emptyStateEl!.hidden = true;
    const activeIndex = visible.findIndex((f) => f.id === active.id);

    if (viewMode === 'wall') {
      renderWall(visible);
    } else {
      renderSpotlight(active, activeIndex, visible.length);
    }

    renderRail(visible);
  }

  function stepFeed(delta: number, fromTour = false): void {
    if (!fromTour && tourActive) stopTour();

    const visible = getFilteredFeeds();
    if (visible.length <= 1) return;

    if (viewMode === 'wall') {
      const totalPages = Math.max(1, Math.ceil(visible.length / WALL_PAGE_SIZE));
      wallPage = (wallPage + delta + totalPages) % totalPages;
      renderAll();
      return;
    }

    const idx = visible.findIndex((f) => f.id === selectedId);
    const nextIdx = (idx + delta + visible.length) % visible.length;
    selectedId = visible[nextIdx].id;
    renderAll();
  }

  function shuffleFeed(): void {
    if (tourActive) stopTour();
    const visible = getFilteredFeeds();
    if (visible.length <= 1) return;

    if (viewMode === 'wall') {
      allFeeds = shuffleArray(allFeeds);
      wallPage = 0;
      renderAll();
      return;
    }

    const others = visible.filter((f) => f.id !== selectedId);
    const pick = others[Math.floor(Math.random() * others.length)];
    if (pick) {
      selectedId = pick.id;
      renderAll();
    }
  }

  async function loadWorkerFeeds(forceRefresh = false): Promise<void> {
    if (!workerUrl) {
      isLiveWorkerData = false;
      setStatus(`Live Curated Feeds · ${allFeeds.length} active`, true);
      renderAll();
      return;
    }

    refreshBtn!.disabled = true;
    refreshBtn!.textContent = 'Refreshing…';
    setStatus(forceRefresh ? 'Refreshing live feeds…' : 'Scanning live cams…', false);

    try {
      const endpoint = `${workerUrl}/api/feeds${forceRefresh ? '?refresh=1' : ''}`;
      const res = await fetchWithTimeout(
        endpoint,
        { headers: { Accept: 'application/json' } },
        8000
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = (await res.json()) as ZooFeedsResponse;
      const sanitized = sanitizeFeeds(data.feeds);

      if (sanitized.length > 0) {
        allFeeds = sanitized;
        isLiveWorkerData = true;
        lastUpdatedAt = data.updatedAt ?? new Date().toISOString();
        const timeLabel = new Intl.DateTimeFormat('en-US', {
          hour: 'numeric',
          minute: '2-digit',
        }).format(new Date(lastUpdatedAt));
        setStatus(`Live Worker · ${sanitized.length} active cams (${timeLabel})`, true);
      } else {
        allFeeds = [...FALLBACK_ZOO_FEEDS];
        isLiveWorkerData = false;
        setStatus(`Live Curated Feeds · ${allFeeds.length} active`, true);
      }
    } catch {
      if (!isLiveWorkerData) {
        allFeeds = [...FALLBACK_ZOO_FEEDS];
      }
      setStatus(
        isLiveWorkerData
          ? `Cached Worker Feeds (${allFeeds.length})`
          : `Live Curated Feeds · ${allFeeds.length} active`,
        true
      );
    } finally {
      refreshBtn!.disabled = false;
      refreshBtn!.textContent = 'Refresh';
      renderAll();
    }
  }

  daylightBtn.addEventListener('click', () => {
    daylightOnly = !daylightOnly;
    wallPage = 0;
    renderAll();
  });

  viewModeBtn.addEventListener('click', () => {
    viewMode = viewMode === 'spotlight' ? 'wall' : 'spotlight';
    wallPage = 0;
    renderAll();
  });

  tourBtn.addEventListener('click', () => {
    if (tourActive) {
      stopTour();
    } else {
      startTour();
    }
  });

  shuffleBtn.addEventListener('click', shuffleFeed);
  prevBtn.addEventListener('click', () => stepFeed(-1));
  nextBtn.addEventListener('click', () => stepFeed(1));
  wallPrevBtn.addEventListener('click', () => stepFeed(-1));
  wallNextBtn.addEventListener('click', () => stepFeed(1));
  refreshBtn.addEventListener('click', () => {
    void loadWorkerFeeds(true);
  });

  const resetEmptyBtn = emptyStateEl.querySelector<HTMLButtonElement>('[data-zoo-reset-filters]');
  resetEmptyBtn?.addEventListener('click', () => {
    activeHabitat = 'all';
    daylightOnly = false;
    wallPage = 0;
    renderAll();
  });

  // Automatically exit 2x2 Wall mode if viewport shrinks below desktop breakpoint
  const desktopQuery = window.matchMedia('(min-width: 960px)');
  const onDesktopChange = (event: MediaQueryListEvent) => {
    if (!event.matches && viewMode === 'wall') {
      viewMode = 'spotlight';
      renderAll();
    }
  };
  desktopQuery.addEventListener('change', onDesktopChange);

  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT')
    ) {
      return;
    }
    if (event.key === 'ArrowRight') {
      stepFeed(1);
    } else if (event.key === 'ArrowLeft') {
      stepFeed(-1);
    } else if (event.key.toLowerCase() === 'r' && !event.metaKey && !event.ctrlKey) {
      shuffleFeed();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  // Update local habitat clocks every 30 seconds without reloading iframes or rebuilding metadata/rail cards
  const clockTimerId = window.setInterval(() => {
    if (document.hidden) return;
    const visible = getFilteredFeeds();
    const active = ensureValidSelection(visible);
    if (!active) return;
    if (viewMode === 'spotlight') {
      refreshSpotlightClock(active);
    } else {
      renderWall(visible);
    }
    refreshRailClocks(visible);
  }, 30000);

  // Initial render + async live worker load
  renderAll();
  void loadWorkerFeeds(false);

  return {
    destroy() {
      stopTour();
      window.clearInterval(clockTimerId);
      desktopQuery.removeEventListener('change', onDesktopChange);
      window.removeEventListener('keydown', onKeyDown);
    },
  };
}
