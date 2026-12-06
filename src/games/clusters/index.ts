import {
  copyShareText,
  createModalController,
  createToastController,
  formatCountdownToMidnight,
  getLocalDateString,
  isFocusedOnInteractiveControl,
  setDailyHeaderMeta,
  syncMuteButton,
} from '../dailyShared';
import { fetchClustersMeta, submitClustersGuess } from './api';
import { ClustersAudio } from './audio';
import {
  buildShareText,
  GROUP_SIZE,
  MAX_MISTAKES,
  normalizeGuessKey,
  normalizeWord,
  shuffleCards,
} from './engine';
import {
  getOrCreateDailyProgress,
  loadStore,
  recordGameResult,
  saveStore,
} from './storage';
import type { ClusterGroup, ClustersProgress, ClustersStore } from './types';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null;

const WIN_PRAISE = ['Flawless!', 'Sharp!', 'Nice Work!', 'Phew!'];

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function mountClustersGame(): Promise<void> {
  const root = $('clusters-app');
  const solvedEl = $('clusters-solved');
  const gridEl = $('clusters-grid');
  const pipsEl = $('clusters-pips');
  if (!root || !solvedEl || !gridEl || !pipsEl) return;

  const showToast = createToastController($('clusters-toast'));
  const puzzleMetaEl = $('clusters-puzzle-meta');
  const sourceBadgeEl = $('clusters-source-badge');
  const muteBtn = $('clusters-mute-btn');
  const shuffleBtn = $<HTMLButtonElement>('clusters-shuffle-btn');
  const deselectBtn = $<HTMLButtonElement>('clusters-deselect-btn');
  const submitBtn = $<HTMLButtonElement>('clusters-submit-btn');
  const controlsEl = $('clusters-controls');
  const mistakesBarEl = $('clusters-mistakes-bar');
  const helpModal = $('clusters-help-modal');
  const statsModal = $('clusters-stats-modal');
  const shareBtn = $('clusters-share-btn');
  const countdownEl = $('clusters-countdown');
  const resultBannerEl = $('clusters-result-banner');

  const modals = createModalController([helpModal, statsModal]);

  const store: ClustersStore = loadStore();
  const audio = new ClustersAudio();
  audio.setMuted(store.settings.muted);

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  let progress: ClustersProgress | null = null;
  let selected: string[] = [];
  let isBusy = false;

  const cardButtons = new Map<string, HTMLButtonElement>();

  function renderLoadingSkeleton(): void {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 16; i++) {
      const tile = document.createElement('div');
      tile.className = 'clusters-card clusters-card--skeleton daily-skeleton';
      tile.setAttribute('aria-hidden', 'true');
      frag.appendChild(tile);
    }
    gridEl!.replaceChildren(frag);
    gridEl!.hidden = false;
  }

  function updateControlButtons(): void {
    const loaded = Boolean(progress);
    const playing = progress?.status === 'playing';
    if (controlsEl) controlsEl.hidden = loaded && !playing;
    if (mistakesBarEl) mistakesBarEl.hidden = loaded && !playing;
    if (deselectBtn) deselectBtn.disabled = !playing || isBusy || selected.length === 0;
    if (submitBtn) submitBtn.disabled = !playing || isBusy || selected.length !== GROUP_SIZE;
    if (shuffleBtn) {
      shuffleBtn.disabled = !playing || isBusy || (progress?.remainingCards.length ?? 0) <= 1;
    }
  }

  function renderMistakePips(): void {
    if (!progress) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < MAX_MISTAKES; i++) {
      const pip = document.createElement('span');
      pip.className =
        i < progress.mistakesLeft
          ? 'clusters-pip clusters-pip--active'
          : 'clusters-pip';
      frag.appendChild(pip);
    }
    pipsEl!.replaceChildren(frag);
    pipsEl!.setAttribute(
      'aria-label',
      `${progress.mistakesLeft} of ${MAX_MISTAKES} mistakes remaining`
    );
  }

  function createSolvedBanner(group: ClusterGroup, animate = false): HTMLDivElement {
    const banner = document.createElement('div');
    banner.className = `clusters-banner clusters-banner--tier-${group.level}`;
    if (animate && !reducedMotion) banner.classList.add('clusters-banner--pop');

    const title = document.createElement('div');
    title.className = 'clusters-banner__title';
    title.textContent = group.title;

    const words = document.createElement('div');
    words.className = 'clusters-banner__words';
    words.textContent = group.words.join(', ');

    banner.append(title, words);
    return banner;
  }

  function renderSolvedGroups(animateLast = false): void {
    if (!progress) return;
    const frag = document.createDocumentFragment();
    progress.solvedGroups.forEach((group, idx) => {
      const isLast = animateLast && idx === progress!.solvedGroups.length - 1;
      frag.appendChild(createSolvedBanner(group, isLast));
    });
    solvedEl!.replaceChildren(frag);
  }

  function renderCardGrid(): void {
    if (!progress) return;
    cardButtons.clear();
    const frag = document.createDocumentFragment();
    const selectedSet = new Set(selected.map(normalizeWord));

    for (const card of progress.remainingCards) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'clusters-card';
      btn.textContent = card;

      // Keep long words/phrases crisp inside square mobile tiles
      const longestWord = Math.max(...card.split(/\s+/).map((w) => w.length));
      if (card.length >= 13 || longestWord >= 10) {
        btn.classList.add('clusters-card--compact');
      }

      const norm = normalizeWord(card);
      const isSelected = selectedSet.has(norm);
      btn.setAttribute('aria-pressed', String(isSelected));
      if (isSelected) btn.classList.add('clusters-card--selected');

      btn.addEventListener('click', () => {
        if (isBusy || progress?.status !== 'playing') return;
        audio.unlock();
        toggleCard(card);
      });

      frag.appendChild(btn);
      cardButtons.set(norm, btn);
    }

    gridEl!.replaceChildren(frag);
    gridEl!.hidden = progress.remainingCards.length === 0;
    updateControlButtons();
  }

  function toggleCard(card: string): void {
    const norm = normalizeWord(card);
    const existingIdx = selected.findIndex((w) => normalizeWord(w) === norm);
    const btn = cardButtons.get(norm);

    if (existingIdx !== -1) {
      selected.splice(existingIdx, 1);
      audio.playDeselect();
      if (btn) {
        btn.classList.remove('clusters-card--selected');
        btn.setAttribute('aria-pressed', 'false');
      }
    } else if (selected.length < GROUP_SIZE) {
      selected.push(card);
      audio.playSelect(selected.length);
      if (btn) {
        btn.classList.add('clusters-card--selected');
        btn.setAttribute('aria-pressed', 'true');
      }
    } else {
      audio.playWrong();
      return;
    }

    updateControlButtons();
  }

  function deselectAll(): void {
    if (selected.length === 0) return;
    selected = [];
    audio.playDeselect();
    for (const btn of cardButtons.values()) {
      btn.classList.remove('clusters-card--selected');
      btn.setAttribute('aria-pressed', 'false');
    }
    updateControlButtons();
  }

  async function animateSelectedHop(): Promise<void> {
    if (reducedMotion) return;
    const btns = selected
      .map((w) => cardButtons.get(normalizeWord(w)))
      .filter((b): b is HTMLButtonElement => Boolean(b));

    btns.forEach((btn, idx) => {
      window.setTimeout(() => {
        btn.classList.remove('clusters-card--hop');
        void btn.offsetWidth;
        btn.classList.add('clusters-card--hop');
      }, idx * 75);
    });
    await wait(btns.length * 75 + 260);
  }

  async function animateSelectedShake(): Promise<void> {
    if (reducedMotion) return;
    const btns = selected
      .map((w) => cardButtons.get(normalizeWord(w)))
      .filter((b): b is HTMLButtonElement => Boolean(b));

    for (const btn of btns) {
      btn.classList.remove('clusters-card--shake');
      void btn.offsetWidth;
      btn.classList.add('clusters-card--shake');
    }
    await wait(380);
  }

  function updateStatsModal(): void {
    const { stats } = store;
    const winPct = stats.played > 0 ? Math.round((stats.won / stats.played) * 100) : 0;

    const pairs: [string, string | number][] = [
      ['clusters-stat-played', stats.played],
      ['clusters-stat-winpct', `${winPct}%`],
      ['clusters-stat-streak', stats.currentStreak],
      ['clusters-stat-perfect', stats.perfectGames],
    ];
    for (const [id, val] of pairs) {
      const el = $(id);
      if (el) el.textContent = String(val);
    }

    if (resultBannerEl) {
      if (progress?.status === 'won') {
        const mistakesUsed = MAX_MISTAKES - progress.mistakesLeft;
        const strong = document.createElement('strong');
        strong.textContent =
          mistakesUsed === 0
            ? '0 mistakes'
            : `${mistakesUsed} ${mistakesUsed === 1 ? 'mistake' : 'mistakes'}`;
        resultBannerEl.replaceChildren(
          document.createTextNode('Solved with '),
          strong
        );
        resultBannerEl.hidden = false;
      } else if (progress?.status === 'lost') {
        const strong = document.createElement('strong');
        strong.textContent = 'Next time!';
        resultBannerEl.replaceChildren(
          document.createTextNode('Out of mistakes — '),
          strong
        );
        resultBannerEl.hidden = false;
      } else {
        resultBannerEl.hidden = true;
      }
    }

    if (shareBtn) shareBtn.hidden = progress?.status === 'playing';
    if (countdownEl) countdownEl.textContent = formatCountdownToMidnight();
  }

  async function revealRemainingGroupsOnLoss(allGroups: ClusterGroup[]): Promise<void> {
    if (!progress) return;
    const alreadySolved = new Set(progress.solvedGroups.map((g) => g.level));
    const missing = [...allGroups]
      .filter((g) => !alreadySolved.has(g.level))
      .sort((a, b) => a.level - b.level);

    for (const group of missing) {
      progress.solvedGroups.push(group);
      const groupSet = new Set(group.words.map(normalizeWord));
      progress.remainingCards = progress.remainingCards.filter(
        (c) => !groupSet.has(normalizeWord(c))
      );
      renderSolvedGroups(true);
      renderCardGrid();
      if (!reducedMotion) await wait(420);
    }
    saveStore(store);
  }

  async function handleSubmit(): Promise<void> {
    if (!progress || progress.status !== 'playing' || isBusy || selected.length !== GROUP_SIZE) {
      return;
    }

    const guessKey = normalizeGuessKey(selected);
    const alreadyGuessed = progress.guessHistory.some(
      (prior) => normalizeGuessKey(prior) === guessKey
    );
    if (alreadyGuessed) {
      audio.playWrong();
      await animateSelectedShake();
      showToast('Already guessed!');
      return;
    }

    isBusy = true;
    updateControlButtons();

    const wordsToCheck = [...selected];
    const mistakesUsed = MAX_MISTAKES - progress.mistakesLeft;

    try {
      const [result] = await Promise.all([
        submitClustersGuess(
          progress.date,
          wordsToCheck,
          mistakesUsed,
          progress.solvedGroups.length,
          progress.source
        ),
        animateSelectedHop(),
      ]);

      progress.guessHistory.push(wordsToCheck);

      if (result.matched && result.group) {
        const matchedSet = new Set(result.group.words.map(normalizeWord));
        progress.solvedGroups.push(result.group);
        progress.remainingCards = progress.remainingCards.filter(
          (c) => !matchedSet.has(normalizeWord(c))
        );
        selected = [];

        if (result.solved) {
          progress.status = 'won';
          progress.allGroups = result.allGroups ?? [...progress.solvedGroups];
          recordGameResult(store, progress.date, true, progress.mistakesLeft);
          audio.playWin();
          const mistakesCount = MAX_MISTAKES - progress.mistakesLeft;
          showToast(WIN_PRAISE[Math.min(WIN_PRAISE.length - 1, mistakesCount)], 2400);
        } else {
          audio.playMatch(result.group.level);
        }

        saveStore(store);
        renderSolvedGroups(true);
        renderCardGrid();
        renderMistakePips();

        if (progress.status === 'won') {
          window.setTimeout(() => modals.openModal(statsModal, updateStatsModal), 1000);
        }
      } else {
        progress.mistakesLeft = Math.max(0, progress.mistakesLeft - 1);
        saveStore(store);
        renderMistakePips();

        if (result.oneAway && progress.mistakesLeft > 0) {
          audio.playOneAway();
          await animateSelectedShake();
          showToast('One away…');
        } else {
          audio.playWrong();
          await animateSelectedShake();
          if (progress.mistakesLeft > 0) {
            showToast('Not a group');
          }
        }

        if (progress.mistakesLeft === 0) {
          progress.status = 'lost';
          progress.allGroups = result.allGroups;
          selected = [];
          recordGameResult(store, progress.date, false, 0);
          saveStore(store);
          showToast('Out of mistakes', 2400);

          if (result.allGroups) {
            await wait(350);
            await revealRemainingGroupsOnLoss(result.allGroups);
          }
          window.setTimeout(() => modals.openModal(statsModal, updateStatsModal), 900);
        }
      }
    } catch (err) {
      audio.playWrong();
      showToast(err instanceof Error ? err.message : 'Unable to check selection');
    } finally {
      isBusy = false;
      updateControlButtons();
    }
  }

  renderLoadingSkeleton();
  syncMuteButton(muteBtn, audio.isMuted());
  updateControlButtons();

  shuffleBtn?.addEventListener('click', () => {
    if (!progress || isBusy) return;
    audio.unlock();
    audio.playShuffle();
    progress.remainingCards = shuffleCards(progress.remainingCards);
    saveStore(store);
    renderCardGrid();
  });

  deselectBtn?.addEventListener('click', () => {
    if (isBusy) return;
    audio.unlock();
    deselectAll();
  });

  submitBtn?.addEventListener('click', () => {
    audio.unlock();
    void handleSubmit();
  });

  $('clusters-help-btn')?.addEventListener('click', () => modals.openModal(helpModal));
  $('clusters-stats-btn')?.addEventListener('click', () =>
    modals.openModal(statsModal, updateStatsModal)
  );

  muteBtn?.addEventListener('click', () => {
    store.settings.muted = audio.toggleMute();
    saveStore(store);
    syncMuteButton(muteBtn, audio.isMuted());
  });

  shareBtn?.addEventListener('click', () => {
    if (!progress) return;
    void copyShareText(buildShareText(progress), showToast);
  });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      if (modals.isAnyOpen()) {
        modals.closeAll();
      } else {
        deselectAll();
      }
      return;
    }
    if (modals.isAnyOpen()) return;
    if (e.key === 'Enter' && selected.length === GROUP_SIZE && !isBusy) {
      if (isFocusedOnInteractiveControl(e.target)) return;
      e.preventDefault();
      audio.unlock();
      void handleSubmit();
    }
  });

  window.setInterval(() => {
    if (countdownEl && statsModal && !statsModal.hidden) {
      countdownEl.textContent = formatCountdownToMidnight();
    }
  }, 1000);

  // Load today's puzzle
  const today = getLocalDateString();
  const meta = await fetchClustersMeta(today);
  progress = getOrCreateDailyProgress(store, meta);

  // If a prior session closed mid-loss reveal, finish populating missed groups
  if (progress.status === 'lost' && progress.allGroups && progress.remainingCards.length > 0) {
    const shown = new Set(progress.solvedGroups.map((g) => g.level));
    for (const g of [...progress.allGroups].sort((a, b) => a.level - b.level)) {
      if (!shown.has(g.level)) progress.solvedGroups.push(g);
    }
    progress.remainingCards = [];
    saveStore(store);
  }

  renderSolvedGroups(false);
  renderCardGrid();
  renderMistakePips();
  setDailyHeaderMeta(puzzleMetaEl, sourceBadgeEl, progress.puzzleNumber, progress.date, progress.source);

  if (progress.status !== 'playing') {
    window.setTimeout(() => modals.openModal(statsModal, updateStatsModal), 450);
  }
}
