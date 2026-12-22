(() => {
  "use strict";

  const STORAGE_KEYS = {
    theme: "vk.summary.theme.v1",
    completed: "cadence.completed.v1",
    sparks: "cadence.sparks.v1",
    progress: "cadence.progress.v1",
    speed: "cadence.speed.v1",
    sensory: "vk.summary.sensory.v1",
    streakCount: "vk.summary.streakCount.v1",
    lastCheckInDate: "vk.summary.lastCheckInDate.v1",
    lastReviewedBookId: "vk.summary.lastBookId.v1"
  };

  const SPEEDS = [1.0, 1.25, 1.5, 1.75, 0.85];

  const state = {
    books: [],
    currentBook: null,
    activeBeatIndex: 0,
    activeTab: "story",
    sensory: "aura", // "aura" | "wave" | "focus"
    coverPalette: ["#E0B038", "#9A6708"],
    isPlaying: false,
    playbackMode: "speech",
    speedIndex: 0,
    beatWindows: [],
    totalEstimatedSeconds: 0,
    speechElapsedSeconds: 0,
    speechTicker: null,
    activeBlobUrl: null,
    pendingSeekRatio: null,
    seekGuardUntil: 0,
    audioCtx: null,
    analyser: null,
    freqData: null,
    rafId: null,
    sentenceRanges: [],
    currentSentenceIdx: -1,
    // 3D Recall Deck
    deckQueue: [],
    deckDoneCount: 0,
    deckTotal: 0,
    // Ambience Mixer
    ambienceMode: "off",
    ambienceVol: 0.18,
    ambienceCtx: null,
    ambienceGain: null,
    ambienceNodes: [],
    // Constellation
    selectedConcept: null,
    particles: Array.from({ length: 28 }, (_, i) => ({
      x: ((i * 37) % 100) / 100,
      y: ((i * 53) % 100) / 100,
      r: 1.1 + (i % 4) * 0.55,
      speed: 0.00018 + (i % 5) * 0.00007,
      phase: i * 0.9
    })),
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches
  };

  const dom = {
    loadingState: document.getElementById("loading-state"),
    errorState: document.getElementById("error-state"),
    errorMessage: document.getElementById("error-message"),
    retryLoadBtn: document.getElementById("retry-load-btn"),
    streakGate: document.getElementById("streak-gate"),
    gateKicker: document.getElementById("gate-kicker"),
    gateBookTitle: document.getElementById("gate-book-title"),
    gatePrompt: document.getElementById("gate-prompt"),
    gateAnswerBox: document.getElementById("gate-answer-box"),
    gateAnswerText: document.getElementById("gate-answer-text"),
    gateRevealBtn: document.getElementById("gate-reveal-btn"),
    gateEnterBtn: document.getElementById("gate-enter-btn"),
    gateSkipBtn: document.getElementById("gate-skip-btn"),
    editionView: document.getElementById("edition-view"),
    auraMesh: document.getElementById("aura-mesh"),
    bookMetaLine: document.getElementById("book-meta-line"),
    bookTitle: document.getElementById("book-title"),
    bookSubtitle: document.getElementById("book-subtitle"),
    bookYear: document.getElementById("book-year"),
    bookAuthor: document.getElementById("book-author"),
    bookAuthorShoutout: document.getElementById("book-author-shoutout"),
    bookHook: document.getElementById("book-hook"),
    bookThesis: document.getElementById("book-thesis"),
    bookCover: document.getElementById("book-cover"),
    coverTiltCard: document.getElementById("cover-tilt-card"),
    autoListenedBadge: document.getElementById("auto-listened-badge"),
    audioModeBadge: document.getElementById("audio-mode-badge"),
    visStatus: document.getElementById("vis-status"),
    visBeatLabel: document.getElementById("vis-beat-label"),
    orbitalCanvas: document.getElementById("orbital-canvas"),
    waveCanvas: document.getElementById("wave-canvas"),
    arcRail: document.getElementById("arc-rail"),
    spotlightReader: document.getElementById("spotlight-reader"),
    spotlightProgressFill: document.getElementById("spotlight-progress-fill"),
    activeBeatPhase: document.getElementById("active-beat-phase"),
    activeBeatTitle: document.getElementById("active-beat-title"),
    activeBeatProse: document.getElementById("active-beat-prose"),
    activeBeatInsight: document.getElementById("active-beat-insight"),
    prevBeatBtn: document.getElementById("prev-beat-btn"),
    nextBeatBtn: document.getElementById("next-beat-btn"),
    applyList: document.getElementById("apply-list"),
    learnedVerdict: document.getElementById("learned-verdict"),
    learnedLessonsList: document.getElementById("learned-lessons-list"),
    learnedWho: document.getElementById("learned-who"),
    deckCounter: document.getElementById("deck-counter"),
    recallCardWrap: document.getElementById("recall-card-wrap"),
    deckFrontText: document.getElementById("deck-front-text"),
    deckBackText: document.getElementById("deck-back-text"),
    deckAgainBtn: document.getElementById("deck-again-btn"),
    deckFlipBtn: document.getElementById("deck-flip-btn"),
    deckGotBtn: document.getElementById("deck-got-btn"),
    buyAuthorName: document.getElementById("buy-author-name"),
    bookCopyrightNotice: document.getElementById("book-copyright-notice"),
    buyLinksList: document.getElementById("buy-links-list"),
    footerStreakLabel: document.getElementById("footer-streak-label"),
    heroPlayBtn: document.getElementById("hero-play-btn"),
    heroPlayLabel: document.getElementById("hero-play-label"),
    audioDock: document.getElementById("audio-dock"),
    audioEl: document.getElementById("audio-element"),
    seekSlider: document.getElementById("seek-slider"),
    dockCover: document.getElementById("dock-cover"),
    dockTitle: document.getElementById("dock-title"),
    dockBeatNow: document.getElementById("dock-beat-now"),
    dockPlayBtn: document.getElementById("dock-play-btn"),
    skipBackBtn: document.getElementById("skip-back-btn"),
    skipFwdBtn: document.getElementById("skip-fwd-btn"),
    timeReadout: document.getElementById("time-readout"),
    speedBtn: document.getElementById("speed-btn"),
    ambienceToggleBtn: document.getElementById("ambience-toggle-btn"),
    ambiencePopover: document.getElementById("ambience-popover"),
    closeAmbienceBtn: document.getElementById("close-ambience-btn"),
    ambienceVolume: document.getElementById("ambience-volume"),
    sparksCount: document.getElementById("sparks-count"),
    openArchiveBtn: document.getElementById("open-archive-btn"),
    openSparksBtn: document.getElementById("open-sparks-btn"),
    openPrivacyBtn: document.getElementById("open-privacy-btn"),
    themeToggleBtn: document.getElementById("theme-toggle-btn"),
    themeIconSun: document.getElementById("theme-icon-sun"),
    themeIconMoon: document.getElementById("theme-icon-moon"),
    archiveDialog: document.getElementById("archive-dialog"),
    libViewGrid: document.getElementById("lib-view-grid"),
    libViewConstellation: document.getElementById("lib-view-constellation"),
    archiveGridPane: document.getElementById("archive-grid-pane"),
    archiveConstellationPane: document.getElementById("archive-constellation-pane"),
    archiveSearchInput: document.getElementById("archive-search-input"),
    archiveList: document.getElementById("archive-list"),
    constellationSvg: document.getElementById("constellation-svg"),
    constellationLegend: document.getElementById("constellation-legend"),
    testStreakGateBtn: document.getElementById("test-streak-gate-btn"),
    sparksDialog: document.getElementById("sparks-dialog"),
    sparksList: document.getElementById("sparks-list"),
    privacyDialog: document.getElementById("privacy-dialog"),
    clearLocalDataBtn: document.getElementById("clear-local-data-btn"),
    privacyStatusMsg: document.getElementById("privacy-status-msg"),
    toastLive: document.getElementById("toast-live")
  };

  function safeReadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function safeWriteJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota errors
    }
  }

  function sanitizeExternalHttpsUrl(rawUrl) {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      if (parsed.protocol === "https:") return parsed.href;
    } catch {
      return null;
    }
    return null;
  }

  function sanitizeRelativeAsset(path) {
    if (typeof path !== "string") return "";
    const trimmed = path.trim();
    if (/^(assets|audio)\/[a-zA-Z0-9._\-\/]+$/.test(trimmed)) return trimmed;
    return "";
  }

  function formatTime(totalSec) {
    const sec = Math.max(0, Math.floor(totalSec || 0));
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}:${String(rem).padStart(2, "0")}`;
  }

  function showToast(message) {
    dom.toastLive.textContent = message;
    dom.toastLive.classList.remove("hidden");
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => {
      dom.toastLive.classList.add("hidden");
    }, 2500);
  }

  function getAccentColor() {
    return getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#E0B038";
  }

  function applyTheme(theme) {
    const resolved = theme === "paper" ? "paper" : "dark";
    document.documentElement.setAttribute("data-theme", resolved);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", resolved === "paper" ? "#F7F4EB" : "#0E0D0B");
    }
    dom.themeIconSun.classList.toggle("hidden", resolved === "paper");
    dom.themeIconMoon.classList.toggle("hidden", resolved !== "paper");
    safeWriteJSON(STORAGE_KEYS.theme, resolved);
    drawStaticAnimations();
  }

  function setSensoryState(mode) {
    state.sensory = ["aura", "wave", "focus"].includes(mode) ? mode : "aura";
    safeWriteJSON(STORAGE_KEYS.sensory, state.sensory);
    document.body.classList.remove("state-aura", "state-wave", "state-focus");
    document.body.classList.add(`state-${state.sensory}`);
    document.querySelectorAll(".sensory-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.sensory === state.sensory);
    });
    if (!state.isPlaying) {
      drawStaticAnimations();
    }
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const isMatch = btn.dataset.tab === tabName;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-selected", String(isMatch));
    });
    document.getElementById("panel-story").classList.toggle("hidden", tabName !== "story");
    document.getElementById("panel-learned").classList.toggle("hidden", tabName !== "learned");
    document.getElementById("panel-author").classList.toggle("hidden", tabName !== "author");
  }

  // Feature 1: Cover-Driven Palette Extraction
  function extractCoverPalette(imgEl) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 24;
      canvas.height = 24;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(imgEl, 0, 0, 24, 24);
      const data = ctx.getImageData(0, 0, 24, 24).data;
      const buckets = new Map();
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (lum < 28 || lum > 232) continue;
        const key = `${Math.round(r / 32) * 32},${Math.round(g / 32) * 32},${Math.round(b / 32) * 32}`;
        buckets.set(key, (buckets.get(key) || 0) + 1);
      }
      const sorted = [...buckets.entries()].sort((a, b) => b[1] - a[1]);
      if (sorted.length >= 1) {
        const [r1, g1, b1] = sorted[0][0].split(",").map(Number);
        const [r2, g2, b2] = (sorted[1]?.[0] || sorted[0][0]).split(",").map(Number);
        document.documentElement.style.setProperty("--aura-c1", `rgba(${r1}, ${g1}, ${b1}, 0.28)`);
        document.documentElement.style.setProperty("--aura-c2", `rgba(${r2}, ${g2}, ${b2}, 0.2)`);
        state.coverPalette = [`rgb(${r1}, ${g1}, ${b1})`, `rgb(${r2}, ${g2}, ${b2})`];
        if (!state.isPlaying) drawStaticAnimations();
      }
    } catch {
      // Keep default warm gold aura palette
    }
  }

  function refreshStatsUI() {
    const completed = safeReadJSON(STORAGE_KEYS.completed, []);
    const sparks = safeReadJSON(STORAGE_KEYS.sparks, []);
    const streakCount = Number(safeReadJSON(STORAGE_KEYS.streakCount, 0)) || computeLegacyStreak(completed);
    dom.sparksCount.textContent = String(sparks.length);
    dom.footerStreakLabel.textContent = `${streakCount} day streak`;

    if (state.currentBook) {
      const done = completed.includes(state.currentBook.id);
      dom.autoListenedBadge.classList.toggle("hidden", !done);
    }
  }

  function computeLegacyStreak(completedIds) {
    if (!completedIds.length || !state.books.length) return 0;
    const dates = new Set(state.books.filter((b) => completedIds.includes(b.id)).map((b) => b.date));
    let streak = 0;
    for (const d of [...new Set(state.books.map((b) => b.date))].sort().reverse()) {
      if (dates.has(d)) streak += 1;
      else break;
    }
    return streak;
  }

  function buildSvgIcon(pathD, width = 16) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(width));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.9");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", pathD);
    svg.appendChild(path);
    return svg;
  }

  function computeBeatWindows(book) {
    const beats = Array.isArray(book.beats) ? book.beats : [];
    let cursor = 0;
    state.beatWindows = beats.map((beat, idx) => {
      const dur = Number(beat.estimatedSeconds) > 0 ? Number(beat.estimatedSeconds) : 95;
      const win = { index: idx, start: cursor, end: cursor + dur, duration: dur };
      cursor += dur;
      return win;
    });
    state.totalEstimatedSeconds = cursor || 600;
  }

  function getTotalAudioDuration() {
    if (state.playbackMode === "mp3" && Number.isFinite(dom.audioEl.duration) && dom.audioEl.duration > 0) {
      return dom.audioEl.duration;
    }
    return state.totalEstimatedSeconds;
  }

  function getMappedSeconds(sec) {
    const total = getTotalAudioDuration();
    const ratio = total > 0 ? Math.min(0.9999, Math.max(0, sec / total)) : 0;
    return ratio * state.totalEstimatedSeconds;
  }

  function getActiveBeatForTime(sec) {
    const mapped = getMappedSeconds(sec);
    const match = state.beatWindows.find((w) => mapped >= w.start && mapped < w.end);
    return match ? match.index : Math.max(0, state.beatWindows.length - 1);
  }

  async function loadMp3Source(book, relativeUrl) {
    state.pendingSeekRatio = null;
    if (state.activeBlobUrl) {
      URL.revokeObjectURL(state.activeBlobUrl);
      state.activeBlobUrl = null;
    }
    const savedPos = safeReadJSON(STORAGE_KEYS.progress, {})[book.id] || 0;

    try {
      const response = await fetch(relativeUrl);
      if (!response.ok) throw new Error("MP3 fetch failed");
      const blob = await response.blob();
      if (state.currentBook?.id !== book.id) return;
      state.activeBlobUrl = URL.createObjectURL(blob);
      dom.audioEl.src = state.activeBlobUrl;
    } catch {
      if (state.currentBook?.id !== book.id) return;
      dom.audioEl.src = relativeUrl;
    }

    dom.audioEl.load();
    dom.audioEl.addEventListener("loadedmetadata", () => {
      if (state.currentBook?.id !== book.id) return;
      const dur = dom.audioEl.duration;
      if (Number.isFinite(dur) && dur > 0) {
        if (state.pendingSeekRatio !== null) {
          const target = Math.min(dur - 0.5, Math.max(0, state.pendingSeekRatio * dur));
          dom.audioEl.currentTime = target;
          state.pendingSeekRatio = null;
          updateTimeUI(target, dur);
          updateKaraokeSpotlight(getBeatProgressForSec(target));
        } else if (savedPos > 2 && savedPos < dur - 5) {
          dom.audioEl.currentTime = savedPos;
          updateTimeUI(savedPos, dur);
          renderActiveBeat(getActiveBeatForTime(savedPos), false);
          updateKaraokeSpotlight(getBeatProgressForSec(savedPos));
        } else {
          updateTimeUI(0, dur);
        }
      }
    }, { once: true });
  }

  function renderBook(book) {
    stopPlayback();
    state.currentBook = book;
    state.activeBeatIndex = 0;
    state.speechElapsedSeconds = 0;
    state.pendingSeekRatio = null;
    computeBeatWindows(book);
    safeWriteJSON(STORAGE_KEYS.lastReviewedBookId, book.id);

    const sanitizedMp3 = sanitizeRelativeAsset(book.audioUrl || "");
    const hasMp3 = Boolean(sanitizedMp3);
    state.playbackMode = hasMp3 ? "mp3" : "speech";

    dom.bookMetaLine.textContent = `${book.date} · ${book.category} · ${book.listenMinutes || 10} min`;
    dom.bookTitle.textContent = book.title;
    dom.bookSubtitle.textContent = book.subtitle;
    dom.bookYear.textContent = book.publishedYear ? `(${book.publishedYear})` : "";
    dom.bookAuthor.textContent = book.author;
    dom.bookAuthorShoutout.textContent = book.authorShoutout || "";
    dom.bookHook.textContent = book.hook;
    dom.bookThesis.textContent = book.coreThesis;

    const cover = sanitizeRelativeAsset(book.coverPath) || "assets/icons/icon-512.png";
    dom.bookCover.onload = () => extractCoverPalette(dom.bookCover);
    dom.bookCover.src = cover;
    dom.bookCover.alt = `Cover artwork for ${book.title} by ${book.author}`;
    dom.dockCover.src = cover;
    dom.dockCover.alt = `${book.title} thumbnail`;
    dom.dockTitle.textContent = `${book.title} — ${book.author}`;

    if (hasMp3) {
      dom.audioModeBadge.textContent = "STUDIO MP3 · LOCK-SCREEN";
      updateTimeUI(0, state.totalEstimatedSeconds);
      loadMp3Source(book, sanitizedMp3);
    } else {
      if (state.activeBlobUrl) {
        URL.revokeObjectURL(state.activeBlobUrl);
        state.activeBlobUrl = null;
      }
      dom.audioEl.removeAttribute("src");
      dom.audioEl.load();
      dom.audioModeBadge.textContent = "VOICE NARRATOR";
      updateTimeUI(0, state.totalEstimatedSeconds);
    }

    renderArcRail(book);
    renderActiveBeat(0, false);
    renderLearnedAndApply(book);
    initRecallDeck(book);
    renderBuyLinks(book);

    dom.audioDock.classList.remove("hidden");
    dom.loadingState.classList.add("hidden");
    dom.errorState.classList.add("hidden");
    dom.editionView.classList.remove("hidden");

    updateMediaSessionMetadata(book);
    refreshStatsUI();
    drawStaticAnimations();
  }

  function renderArcRail(book) {
    dom.arcRail.replaceChildren();
    book.beats.forEach((beat, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "arc-step";
      btn.setAttribute("role", "listitem");
      btn.dataset.beatIndex = String(idx);

      const phase = document.createElement("span");
      phase.className = "arc-step-phase";
      phase.textContent = `0${idx + 1}`;

      const title = document.createElement("span");
      title.className = "arc-step-title";
      title.textContent = beat.title;

      btn.append(phase, title);
      btn.addEventListener("click", () => jumpToBeat(idx, true));
      dom.arcRail.appendChild(btn);
    });
  }

  // Feature 2: Audio-Synced Tap-to-Spark Highlighting
  function renderActiveBeat(index, animateEntrance) {
    if (!state.currentBook || !state.currentBook.beats[index]) return;
    state.activeBeatIndex = index;
    state.currentSentenceIdx = -1;

    const beat = state.currentBook.beats[index];
    const win = state.beatWindows[index];
    dom.visBeatLabel.textContent = beat.phaseLabel || `BEAT 0${index + 1}`;
    dom.dockBeatNow.textContent = `${beat.phaseLabel} — ${beat.title}`;
    dom.activeBeatPhase.textContent = `${beat.phaseLabel} · ~${Math.max(1, Math.round((beat.estimatedSeconds || 90) / 60))} MIN`;
    dom.activeBeatTitle.textContent = beat.title;
    dom.activeBeatInsight.textContent = beat.keyInsight;

    dom.arcRail.querySelectorAll(".arc-step").forEach((el, idx) => {
      el.classList.toggle("is-active", idx === index);
      el.classList.toggle("is-done", idx < index);
    });

    dom.prevBeatBtn.disabled = index === 0;
    dom.nextBeatBtn.disabled = index >= state.currentBook.beats.length - 1;

    const rawText = beat.narrative || "";
    const parts = rawText.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [rawText];
    const savedSparks = safeReadJSON(STORAGE_KEYS.sparks, []);
    dom.activeBeatProse.replaceChildren();
    state.sentenceRanges = [];

    let totalChars = 0;
    parts.forEach((s) => { totalChars += s.length; });
    totalChars = Math.max(1, totalChars);

    let cursor = 0;
    parts.forEach((sentence, sIdx) => {
      const startFrac = cursor / totalChars;
      cursor += sentence.length;
      const endFrac = cursor / totalChars;

      const span = document.createElement("span");
      span.className = "karaoke-sentence is-upcoming";
      span.textContent = sentence;
      span.tabIndex = 0;
      span.setAttribute("role", "button");
      span.setAttribute("aria-label", `Clip quote to Sparks: ${sentence.trim()}`);

      const cleanQuote = sentence.trim();
      const clipKey = `${state.currentBook.id}:${beat.id}:s${sIdx}`;
      if (savedSparks.some((s) => s.key === clipKey)) {
        span.classList.add("is-clipped");
      }

      const handleClip = () => {
        const totalDur = getTotalAudioDuration();
        const mappedStart = win.start + startFrac * win.duration;
        const tsSec = Math.round((mappedStart / Math.max(1, state.totalEstimatedSeconds)) * totalDur);
        clipSentenceSpark(state.currentBook, beat, clipKey, cleanQuote, index, tsSec, span);
      };

      span.addEventListener("click", handleClip);
      span.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleClip();
        }
      });

      dom.activeBeatProse.appendChild(span);
      state.sentenceRanges.push({ el: span, startFrac, endFrac });
    });

    if (animateEntrance && !state.reducedMotion) {
      dom.spotlightReader.classList.remove("beat-entering");
      void dom.spotlightReader.offsetWidth;
      dom.spotlightReader.classList.add("beat-entering");
    }

    updateKaraokeSpotlight(0);
  }

  function clipSentenceSpark(book, beat, clipKey, quoteText, beatIndex, timestampSec, spanEl) {
    const sparks = safeReadJSON(STORAGE_KEYS.sparks, []);
    if (sparks.some((s) => s.key === clipKey)) {
      showToast(`Already clipped (${formatTime(timestampSec)}).`);
      return;
    }
    sparks.unshift({
      key: clipKey,
      bookId: book.id,
      bookTitle: book.title,
      author: book.author,
      beatTitle: beat.title,
      beatIndex,
      timestampSec,
      insight: quoteText,
      savedAt: new Date().toISOString().slice(0, 10)
    });
    safeWriteJSON(STORAGE_KEYS.sparks, sparks);
    if (spanEl) spanEl.classList.add("is-clipped");
    refreshStatsUI();
    showToast(`Spark clipped at ${formatTime(timestampSec)}`);
  }

  function getBeatProgressForSec(sec) {
    const win = state.beatWindows[state.activeBeatIndex];
    if (!win || win.duration <= 0) return 0;
    const mapped = getMappedSeconds(sec);
    return Math.min(1, Math.max(0, (mapped - win.start) / win.duration));
  }

  function updateKaraokeSpotlight(beatProgress) {
    dom.spotlightProgressFill.style.width = `${Math.round(beatProgress * 100)}%`;
    if (!state.sentenceRanges.length) return;

    let activeIdx = state.sentenceRanges.findIndex(
      (r) => beatProgress >= r.startFrac && beatProgress <= r.endFrac
    );
    if (activeIdx === -1) {
      activeIdx = beatProgress >= 0.99 ? state.sentenceRanges.length - 1 : 0;
    }
    if (activeIdx === state.currentSentenceIdx && state.isPlaying) return;
    state.currentSentenceIdx = activeIdx;

    state.sentenceRanges.forEach((r, idx) => {
      r.el.classList.toggle("is-spoken", idx < activeIdx);
      r.el.classList.toggle("is-current", idx === activeIdx);
      r.el.classList.toggle("is-upcoming", idx > activeIdx);
    });
  }

  function renderLearnedAndApply(book) {
    const review = book.whatILearned || {};
    const fallbackLessons = (book.takeaways || []).slice(0, 3).map((t) => `${t.title}: ${t.explanation}`);

    dom.learnedVerdict.textContent =
      review.reviewVerdict || `Reviewed & narrated by VK — ${book.coreThesis}`;

    const lessons = Array.isArray(review.personalLessons) && review.personalLessons.length
      ? review.personalLessons
      : fallbackLessons;

    dom.learnedLessonsList.replaceChildren();
    lessons.forEach((line) => {
      const li = document.createElement("li");
      li.textContent = line;
      dom.learnedLessonsList.appendChild(li);
    });

    dom.learnedWho.textContent =
      review.whoShouldRead ||
      `Recommended if you want to explore ${book.category} directly in ${book.author}'s full voice.`;

    dom.applyList.replaceChildren();
    (book.learnAndApply || []).forEach((item) => {
      const row = document.createElement("div");
      row.className = "insight-row";
      const h3 = document.createElement("h3");
      h3.textContent = item.action;
      const p = document.createElement("p");
      p.textContent = item.whyItWorks;
      row.append(h3, p);
      dom.applyList.appendChild(row);
    });
  }

  // Feature: Physical 3D Stacked Index-Card Recall Deck
  function initRecallDeck(book) {
    const cards = Array.isArray(book.flashcards) ? book.flashcards : [];
    state.deckQueue = cards.map((c, idx) => ({ ...c, idx }));
    state.deckTotal = state.deckQueue.length;
    state.deckDoneCount = 0;
    renderDeckCard();
  }

  function renderDeckCard() {
    dom.recallCardWrap.classList.remove("is-flipped");
    dom.recallCardWrap.style.transform = "";
    dom.recallCardWrap.style.opacity = "";

    if (!state.deckQueue.length) {
      dom.deckCounter.textContent = `${state.deckTotal} / ${state.deckTotal}`;
      dom.deckFrontText.textContent = "Deck complete. All key ideas locked in.";
      dom.deckBackText.textContent = "Tap 'Review again' below to reshuffle this book's index cards.";
      return;
    }

    const active = state.deckQueue[0];
    dom.deckCounter.textContent = `${Math.min(state.deckTotal, state.deckDoneCount + 1)} / ${state.deckTotal}`;
    dom.deckFrontText.textContent = active.prompt;
    dom.deckBackText.textContent = active.answer;
  }

  function flipDeckCard() {
    dom.recallCardWrap.classList.toggle("is-flipped");
  }

  function swipeDeckCard(direction) {
    if (!state.deckQueue.length) {
      initRecallDeck(state.currentBook);
      return;
    }
    const offset = direction === "right" ? 180 : -180;
    if (!state.reducedMotion) {
      dom.recallCardWrap.style.transform = `translateX(${offset}px) rotate(${direction === "right" ? 9 : -9}deg)`;
      dom.recallCardWrap.style.opacity = "0";
    }

    window.setTimeout(() => {
      const current = state.deckQueue.shift();
      if (direction === "left" && current) {
        state.deckQueue.push(current);
        showToast("Moved card to end of deck for another pass.");
      } else {
        state.deckDoneCount += 1;
        if (!state.deckQueue.length) showToast("Recall deck completed!");
      }
      renderDeckCard();
    }, state.reducedMotion ? 10 : 190);
  }

  function bindDeckGestures() {
    let startX = 0;
    let dragging = false;
    let moved = false;

    dom.recallCardWrap.addEventListener("pointerdown", (e) => {
      startX = e.clientX;
      dragging = true;
      moved = false;
      dom.recallCardWrap.style.transition = "none";
    });

    dom.recallCardWrap.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 8) moved = true;
      if (moved && !state.reducedMotion) {
        dom.recallCardWrap.style.transform = `translateX(${dx}px) rotate(${dx * 0.055}deg)`;
      }
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      dom.recallCardWrap.style.transition = "";
      const dx = e.clientX - startX;
      if (dx > 75) {
        swipeDeckCard("right");
      } else if (dx < -75) {
        swipeDeckCard("left");
      } else {
        dom.recallCardWrap.style.transform = "";
        if (!moved) flipDeckCard();
      }
    };

    dom.recallCardWrap.addEventListener("pointerup", endDrag);
    dom.recallCardWrap.addEventListener("pointercancel", () => {
      dragging = false;
      dom.recallCardWrap.style.transition = "";
      dom.recallCardWrap.style.transform = "";
    });
    dom.recallCardWrap.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        flipDeckCard();
      } else if (e.key === "ArrowRight") {
        swipeDeckCard("right");
      } else if (e.key === "ArrowLeft") {
        swipeDeckCard("left");
      }
    });
  }

  function renderBuyLinks(book) {
    dom.buyAuthorName.textContent = book.author;
    dom.bookCopyrightNotice.textContent =
      book.copyrightNotice ||
      `Reviewed & narrated by VK. Independent commentary & reflection — original work belongs to ${book.author}.`;
    dom.buyLinksList.replaceChildren();

    (book.buyLinks || []).forEach((link) => {
      const safeHref = sanitizeExternalHttpsUrl(link.url);
      if (!safeHref) return;

      const a = document.createElement("a");
      a.className = "buy-link-btn";
      a.href = safeHref;
      a.target = "_blank";
      a.rel = "noopener noreferrer nofollow";

      const label = document.createElement("span");
      label.textContent = link.label;

      a.append(label, buildSvgIcon("M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3", 16));
      dom.buyLinksList.appendChild(a);
    });
  }

  function updatePlayButtonIcons(playing) {
    [dom.heroPlayBtn, dom.dockPlayBtn].forEach((btn) => {
      btn.querySelector(".icon-play").classList.toggle("hidden", playing);
      btn.querySelector(".icon-pause").classList.toggle("hidden", !playing);
    });
    dom.heroPlayLabel.textContent = playing ? "Pause Edition" : "Play Today's Edition";
    dom.visStatus.textContent = playing ? "NOW PLAYING" : "LOUNGE READY";
  }

  function updateTimeUI(currentSec, totalSec) {
    const safeTotal = Math.max(1, totalSec || 1);
    const pct = Math.min(100, Math.max(0, (currentSec / safeTotal) * 100));
    dom.seekSlider.value = String(pct);
    dom.timeReadout.textContent = `${formatTime(currentSec)} / ${formatTime(safeTotal)}`;
  }

  function setupWebAudioAnalyser() {
    if (state.audioCtx || state.playbackMode !== "mp3") return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(dom.audioEl);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.82;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      state.audioCtx = ctx;
      state.analyser = analyser;
      state.freqData = new Uint8Array(analyser.frequencyBinCount);
    } catch {
      // Fallback to smooth harmonic cadence
    }
  }

  function sampleAudioBands(ts) {
    if (!state.isPlaying) return { bass: 0.12, mid: 0.1, treble: 0.08 };
    if (state.analyser && state.freqData && state.playbackMode === "mp3") {
      state.analyser.getByteFrequencyData(state.freqData);
      const len = state.freqData.length || 1;
      let bass = 0;
      let mid = 0;
      let treble = 0;
      for (let i = 0; i < len; i++) {
        const v = state.freqData[i] / 255;
        if (i < len * 0.25) bass += v;
        else if (i < len * 0.65) mid += v;
        else treble += v;
      }
      return {
        bass: Math.min(1, (bass / Math.max(1, len * 0.25)) * 1.2),
        mid: Math.min(1, (mid / Math.max(1, len * 0.4)) * 1.3),
        treble: Math.min(1, (treble / Math.max(1, len * 0.35)) * 1.4)
      };
    }
    return {
      bass: 0.35 + 0.35 * Math.abs(Math.sin(ts * 0.0032)),
      mid: 0.3 + 0.38 * Math.abs(Math.sin(ts * 0.0047 + 1.1)),
      treble: 0.25 + 0.35 * Math.abs(Math.cos(ts * 0.0061))
    };
  }

  function drawOrbitalResonance(ts, bands) {
    const canvas = dom.orbitalCanvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (state.sensory === "focus") return;
    const accent = state.sensory === "aura" ? state.coverPalette[0] : getAccentColor();
    const cx = w / 2;
    const cy = h / 2;

    const ringConfigs = [
      { baseR: 118, amp: 9 * bands.bass, speed: 0.0005, freq: 5, alpha: 0.55, width: 1.8 },
      { baseR: 142, amp: 12 * bands.mid, speed: -0.0007, freq: 7, alpha: 0.34, width: 1.4 },
      { baseR: 166, amp: 14 * bands.treble, speed: 0.0004, freq: 9, alpha: 0.2, width: 1.1 }
    ];

    ringConfigs.forEach((ring, rIdx) => {
      ctx.save();
      ctx.beginPath();
      const steps = 80;
      for (let i = 0; i <= steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const wobble = state.reducedMotion ? 0 : Math.sin(angle * ring.freq + ts * ring.speed * 4) * ring.amp;
        const r = ring.baseR + wobble;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = rIdx === 0 ? getAccentColor() : accent;
      ctx.globalAlpha = state.isPlaying ? ring.alpha + 0.14 : ring.alpha * 0.5;
      ctx.lineWidth = ring.width;
      ctx.stroke();

      for (let n = 0; n < 4; n++) {
        const nodeAngle = (n / 4) * Math.PI * 2 + ts * ring.speed + rIdx;
        const nr = ring.baseR + (state.reducedMotion ? 0 : Math.sin(nodeAngle * ring.freq + ts * ring.speed * 4) * ring.amp);
        ctx.beginPath();
        ctx.arc(cx + Math.cos(nodeAngle) * nr, cy + Math.sin(nodeAngle) * nr, state.isPlaying ? 2.5 + bands.mid * 2 : 2, 0, Math.PI * 2);
        ctx.fillStyle = getAccentColor();
        ctx.globalAlpha = state.isPlaying ? 0.85 : 0.35;
        ctx.fill();
      }
      ctx.restore();
    });
  }

  function drawSilkWaveAndParticles(ts, bands) {
    const canvas = dom.waveCanvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (state.sensory === "focus") return;
    const accent = getAccentColor();

    if (state.sensory === "wave") {
      state.particles.forEach((p) => {
        if (state.isPlaying && !state.reducedMotion) {
          p.y -= p.speed * (1 + bands.bass * 3.5) * 16;
          if (p.y < -0.05) p.y = 1.05;
        }
        const px = (p.x + (state.reducedMotion ? 0 : Math.sin(ts * 0.001 + p.phase) * 0.02)) * w;
        const py = p.y * h;
        ctx.beginPath();
        ctx.arc(px, py, p.r * (state.isPlaying ? 1 + bands.treble * 0.7 : 0.8), 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.globalAlpha = state.isPlaying ? 0.3 + bands.mid * 0.45 : 0.16;
        ctx.fill();
      });
    }

    const layers = state.sensory === "wave"
      ? [
          { freq: 0.018, speed: 0.0038, amp: 10 + 20 * bands.bass, alpha: 0.9, width: 2.1 },
          { freq: 0.026, speed: -0.003, amp: 7 + 16 * bands.mid, alpha: 0.48, width: 1.5 },
          { freq: 0.034, speed: 0.0052, amp: 5 + 12 * bands.treble, alpha: 0.24, width: 1.1 }
        ]
      : [
          { freq: 0.016, speed: 0.0024, amp: 6 + 10 * bands.bass, alpha: 0.65, width: 1.8 },
          { freq: 0.024, speed: -0.002, amp: 4 + 8 * bands.mid, alpha: 0.3, width: 1.2 }
        ];

    layers.forEach((layer, idx) => {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 6) {
        const envelope = Math.sin((x / w) * Math.PI);
        const phase = state.reducedMotion ? idx : ts * layer.speed + idx * 1.4;
        const amp = state.isPlaying ? layer.amp : 4;
        const y = h / 2 + Math.sin(x * layer.freq + phase) * amp * envelope;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = accent;
      ctx.globalAlpha = state.isPlaying ? layer.alpha : layer.alpha * 0.45;
      ctx.lineWidth = layer.width;
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  function drawStaticAnimations() {
    const idleBands = { bass: 0.14, mid: 0.12, treble: 0.1 };
    drawOrbitalResonance(0, idleBands);
    drawSilkWaveAndParticles(0, idleBands);
  }

  function startAnimationLoop() {
    window.cancelAnimationFrame(state.rafId);
    if (state.reducedMotion) {
      drawStaticAnimations();
      return;
    }
    const tick = (ts) => {
      if (!state.isPlaying) {
        drawStaticAnimations();
        return;
      }
      const bands = sampleAudioBands(ts);
      drawOrbitalResonance(ts, bands);
      drawSilkWaveAndParticles(ts, bands);
      state.rafId = window.requestAnimationFrame(tick);
    };
    state.rafId = window.requestAnimationFrame(tick);
  }

  function speakBeat(index) {
    if (!("speechSynthesis" in window) || !state.currentBook) {
      showToast("Speech synthesis not supported in this browser.");
      return;
    }
    const beats = state.currentBook.beats;
    if (index >= beats.length) {
      stopPlayback();
      autoMarkCompleted(state.currentBook.id);
      showToast("Finished today's edition!");
      return;
    }

    window.speechSynthesis.cancel();
    window.clearInterval(state.speechTicker);

    const beat = beats[index];
    const win = state.beatWindows[index];
    state.speechElapsedSeconds = win.start;
    renderActiveBeat(index, true);

    const utterance = new SpeechSynthesisUtterance(`${beat.title}. ${beat.narrative} Key spark: ${beat.keyInsight}`);
    utterance.rate = SPEEDS[state.speedIndex];

    utterance.onend = () => {
      if (state.isPlaying && state.playbackMode === "speech") {
        speakBeat(index + 1);
      }
    };
    utterance.onerror = () => {
      if (state.isPlaying) stopPlayback();
    };

    state.speechTicker = window.setInterval(() => {
      if (!state.isPlaying) return;
      state.speechElapsedSeconds = Math.min(win.end, state.speechElapsedSeconds + 0.4 * SPEEDS[state.speedIndex]);
      updateTimeUI(state.speechElapsedSeconds, state.totalEstimatedSeconds);
      const frac = Math.min(1, Math.max(0, (state.speechElapsedSeconds - win.start) / Math.max(1, win.duration)));
      updateKaraokeSpotlight(frac);
      if (state.speechElapsedSeconds / Math.max(1, state.totalEstimatedSeconds) >= 0.85) {
        autoMarkCompleted(state.currentBook.id);
      }
    }, 400);

    window.speechSynthesis.speak(utterance);
  }

  function startPlayback() {
    if (!state.currentBook) return;
    state.isPlaying = true;
    updatePlayButtonIcons(true);

    if (state.playbackMode === "mp3") {
      setupWebAudioAnalyser();
      if (state.audioCtx && state.audioCtx.state === "suspended") state.audioCtx.resume();
      dom.audioEl.playbackRate = SPEEDS[state.speedIndex];
      dom.audioEl.play().catch(() => {
        state.playbackMode = "speech";
        speakBeat(state.activeBeatIndex);
      });
    } else {
      speakBeat(state.activeBeatIndex);
    }

    updateMediaSessionState("playing");
    startAnimationLoop();
  }

  function pausePlayback() {
    state.isPlaying = false;
    updatePlayButtonIcons(false);
    if (state.playbackMode === "mp3") {
      dom.audioEl.pause();
    } else if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      window.clearInterval(state.speechTicker);
    }
    updateMediaSessionState("paused");
    window.cancelAnimationFrame(state.rafId);
    drawStaticAnimations();
  }

  function stopPlayback() {
    pausePlayback();
    dom.visStatus.textContent = "LOUNGE READY";
  }

  function togglePlayback() {
    if (state.isPlaying) pausePlayback();
    else startPlayback();
  }

  function applyMp3SeekRatio(ratio) {
    const clampedRatio = Math.min(0.995, Math.max(0, ratio));
    const dur = dom.audioEl.duration;
    if (Number.isFinite(dur) && dur > 0) {
      const targetTime = clampedRatio * dur;
      state.seekGuardUntil = Date.now() + 450;
      dom.audioEl.currentTime = targetTime;
      updateTimeUI(targetTime, dur);
      updateKaraokeSpotlight(getBeatProgressForSec(targetTime));
      return true;
    }
    state.pendingSeekRatio = clampedRatio;
    return false;
  }

  function jumpToBeat(index, autoplay) {
    if (!state.currentBook) return;
    const clamped = Math.max(0, Math.min(state.currentBook.beats.length - 1, index));
    const win = state.beatWindows[clamped];
    const ratio = state.totalEstimatedSeconds > 0 ? win.start / state.totalEstimatedSeconds : 0;

    renderActiveBeat(clamped, true);
    if (state.playbackMode === "mp3") {
      if (!applyMp3SeekRatio(ratio)) updateTimeUI(win.start, state.totalEstimatedSeconds);
    } else {
      state.speechElapsedSeconds = win.start;
      updateTimeUI(win.start, state.totalEstimatedSeconds);
    }

    if (autoplay) {
      if (state.playbackMode === "speech") {
        state.isPlaying = true;
        updatePlayButtonIcons(true);
        speakBeat(clamped);
        startAnimationLoop();
      } else {
        startPlayback();
      }
    }
  }

  function seekRelative(deltaSec) {
    if (!state.currentBook) return;
    if (state.playbackMode === "mp3") {
      const dur = dom.audioEl.duration;
      if (!Number.isFinite(dur) || dur <= 0) {
        showToast("Audio loading, one second...");
        return;
      }
      const next = Math.max(0, Math.min(dur - 0.5, dom.audioEl.currentTime + deltaSec));
      state.seekGuardUntil = Date.now() + 450;
      dom.audioEl.currentTime = next;
      updateTimeUI(next, dur);
      const beatIdx = getActiveBeatForTime(next);
      if (beatIdx !== state.activeBeatIndex) renderActiveBeat(beatIdx, true);
      updateKaraokeSpotlight(getBeatProgressForSec(next));
      updateMediaSessionState(state.isPlaying ? "playing" : "paused");
    } else {
      const nextBeat = deltaSec > 0 ? state.activeBeatIndex + 1 : state.activeBeatIndex - 1;
      jumpToBeat(nextBeat, state.isPlaying);
    }
  }

  function cycleSpeed() {
    state.speedIndex = (state.speedIndex + 1) % SPEEDS.length;
    const speed = SPEEDS[state.speedIndex];
    dom.speedBtn.textContent = `${speed}x`;
    safeWriteJSON(STORAGE_KEYS.speed, state.speedIndex);

    if (state.playbackMode === "mp3") {
      dom.audioEl.playbackRate = speed;
    } else if (state.isPlaying) {
      speakBeat(state.activeBeatIndex);
    }
  }

  // Automatic 85% completion trigger
  function autoMarkCompleted(bookId) {
    const completed = safeReadJSON(STORAGE_KEYS.completed, []);
    if (!completed.includes(bookId)) {
      completed.push(bookId);
      safeWriteJSON(STORAGE_KEYS.completed, completed);
      const currentStreak = Number(safeReadJSON(STORAGE_KEYS.streakCount, 0)) || 0;
      safeWriteJSON(STORAGE_KEYS.streakCount, Math.max(1, currentStreak));
      safeWriteJSON(STORAGE_KEYS.lastCheckInDate, new Date().toISOString().slice(0, 10));
      refreshStatsUI();
    }
  }

  // Feature 4: Procedural Studio Soundscape Mixer (Web Audio API, 0 KB external audio)
  function stopAmbienceAudio() {
    state.ambienceNodes.forEach((n) => {
      try { if (n.stop) n.stop(); n.disconnect(); } catch { /* ignore */ }
    });
    state.ambienceNodes = [];
  }

  function startAmbienceAudio(mode) {
    stopAmbienceAudio();
    if (mode === "off") return;
    try {
      const AudioCtx = window.AudioCtx || window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!state.ambienceCtx) state.ambienceCtx = new AudioCtx();
      const ctx = state.ambienceCtx;
      if (ctx.state === "suspended") ctx.resume();

      const gain = ctx.createGain();
      gain.gain.value = state.ambienceVol;
      gain.connect(ctx.destination);
      state.ambienceGain = gain;

      const sampleRate = ctx.sampleRate;
      const length = sampleRate * 3;
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);

      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        if (mode === "brown") {
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = lastOut * 3.2;
        } else if (mode === "rain") {
          lastOut = (lastOut + 0.05 * white) / 1.05;
          data[i] = lastOut * 2.1 + (Math.random() > 0.996 ? white * 0.35 : 0);
        } else if (mode === "vinyl") {
          lastOut = (lastOut + 0.015 * white) / 1.015;
          const pop = Math.random() > 0.9988 ? (Math.random() * 0.65 - 0.32) : 0;
          data[i] = lastOut * 1.4 + pop;
        }
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = mode === "rain" ? "bandpass" : "lowpass";
      filter.frequency.value = mode === "rain" ? 880 : (mode === "vinyl" ? 420 : 240);
      if (mode === "rain") filter.Q.value = 0.6;

      src.connect(filter);
      filter.connect(gain);
      src.start();
      state.ambienceNodes.push(src, filter, gain);
    } catch {
      showToast("Ambience mixer unavailable in this browser.");
    }
  }

  function setAmbienceMode(mode) {
    state.ambienceMode = mode;
    document.querySelectorAll(".ambience-opt").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.ambience === mode);
    });
    dom.ambienceToggleBtn.classList.toggle("active", mode !== "off");
    startAmbienceAudio(mode);
  }

  // Feature 2b: Export Typography-Led Spark Card PNG
  function exportSparkCardPng(spark) {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Warm obsidian card background
    ctx.fillStyle = "#12110E";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle radial top accent from book cover palette
    const grad = ctx.createRadialGradient(840, 220, 40, 840, 220, 650);
    grad.addColorStop(0, "rgba(224, 176, 56, 0.22)");
    grad.addColorStop(1, "rgba(18, 17, 14, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Editorial gold border
    ctx.strokeStyle = "#E0B038";
    ctx.lineWidth = 3;
    ctx.strokeRect(56, 56, canvas.width - 112, canvas.height - 112);

    ctx.fillStyle = "#E0B038";
    ctx.font = "600 26px Consolas, monospace";
    ctx.fillText("VK SUMMARY · SAVED SPARK", 110, 145);

    // Large quote text wrapping
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "italic 52px Georgia, serif";
    const words = `"${spark.insight}"`.split(" ");
    const lines = [];
    let line = "";
    const maxW = canvas.width - 220;
    for (const word of words) {
      const test = `${line} ${word}`.trim();
      if (ctx.measureText(test).width <= maxW || !line) line = test;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);

    let y = 310;
    for (const l of lines.slice(0, 10)) {
      ctx.fillText(l, 110, y);
      y += 74;
    }

    // Footer attribution
    ctx.strokeStyle = "rgba(244, 239, 230, 0.16)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(110, 1090);
    ctx.lineTo(canvas.width - 110, 1090);
    ctx.stroke();

    ctx.fillStyle = "#F4EFE6";
    ctx.font = "bold 34px Georgia, serif";
    ctx.fillText(spark.bookTitle, 110, 1155);

    ctx.fillStyle = "#A69F91";
    ctx.font = "28px Segoe UI, sans-serif";
    ctx.fillText(`By ${spark.author}`, 110, 1200);

    ctx.fillStyle = "#E0B038";
    ctx.font = "600 24px Consolas, monospace";
    ctx.fillText("Reviewed & narrated by VK", 110, 1255);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `vk-spark-${spark.bookId || "quote"}.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast("Exported Spark Card PNG!");
    }, "image/png");
  }

  function renderSparksList() {
    const sparks = safeReadJSON(STORAGE_KEYS.sparks, []);
    dom.sparksList.replaceChildren();

    if (!sparks.length) {
      const empty = document.createElement("p");
      empty.textContent = "Tap any sentence while reading or listening to clip a quote and timestamp here.";
      dom.sparksList.appendChild(empty);
      return;
    }

    sparks.forEach((spark) => {
      const card = document.createElement("div");
      card.className = "spark-item";

      const meta = document.createElement("span");
      meta.className = "mono";
      const tsTag = typeof spark.timestampSec === "number" ? ` · ${formatTime(spark.timestampSec)}` : "";
      meta.textContent = `${spark.bookTitle} · ${spark.author}${tsTag}`;

      const text = document.createElement("p");
      text.className = "spark-quote-body";
      text.textContent = `"${spark.insight}"`;

      const footer = document.createElement("div");
      footer.className = "spark-footer";

      const date = document.createElement("span");
      date.className = "mono";
      date.textContent = spark.savedAt;

      const btnGroup = document.createElement("div");
      btnGroup.className = "spark-btn-group";

      if (typeof spark.timestampSec === "number") {
        const playClipBtn = document.createElement("button");
        playClipBtn.type = "button";
        playClipBtn.className = "mini-action-btn";
        playClipBtn.textContent = "Play Clip";
        playClipBtn.addEventListener("click", () => {
          dom.sparksDialog.close();
          const targetBook = state.books.find((b) => b.id === spark.bookId);
          if (targetBook && state.currentBook?.id !== targetBook.id) {
            renderBook(targetBook);
          }
          if (state.playbackMode === "mp3") {
            const total = getTotalAudioDuration();
            applyMp3SeekRatio(spark.timestampSec / Math.max(1, total));
            startPlayback();
          } else {
            jumpToBeat(spark.beatIndex || 0, true);
          }
        });
        btnGroup.appendChild(playClipBtn);
      }

      const exportBtn = document.createElement("button");
      exportBtn.type = "button";
      exportBtn.className = "mini-action-btn";
      exportBtn.textContent = "Export Card";
      exportBtn.addEventListener("click", () => exportSparkCardPng(spark));

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-action-btn";
      delBtn.textContent = "Remove";
      delBtn.addEventListener("click", () => {
        const remaining = safeReadJSON(STORAGE_KEYS.sparks, []).filter((s) => s.key !== spark.key);
        safeWriteJSON(STORAGE_KEYS.sparks, remaining);
        renderSparksList();
        refreshStatsUI();
        if (state.currentBook) renderActiveBeat(state.activeBeatIndex, false);
      });

      btnGroup.append(exportBtn, delBtn);
      footer.append(date, btnGroup);
      card.append(meta, text, footer);
      dom.sparksList.appendChild(card);
    });
  }

  function renderArchiveList(filterText = "") {
    const q = filterText.trim().toLowerCase();
    const completed = safeReadJSON(STORAGE_KEYS.completed, []);
    dom.archiveList.replaceChildren();

    const filtered = state.books.filter((b) =>
      `${b.title} ${b.author} ${b.category} ${(b.mentalModels || []).join(" ")}`.toLowerCase().includes(q)
    );

    if (!filtered.length) {
      const empty = document.createElement("p");
      empty.textContent = "No matching books found.";
      dom.archiveList.appendChild(empty);
      return;
    }

    filtered.forEach((book) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "archive-item";

      const meta = document.createElement("div");
      meta.className = "archive-item-meta";

      const img = document.createElement("img");
      img.className = "archive-thumb";
      img.src = sanitizeRelativeAsset(book.coverPath) || "assets/icons/icon-192.png";
      img.alt = "";
      img.width = 42;
      img.height = 58;

      const textWrap = document.createElement("div");
      const title = document.createElement("span");
      title.className = "archive-item-title";
      title.textContent = book.title;
      const sub = document.createElement("span");
      sub.className = "archive-item-sub";
      sub.textContent = `${book.author} · ${(book.mentalModels || []).slice(0, 2).join(" · ")}`;
      textWrap.append(title, sub);

      meta.append(img, textWrap);

      const badge = document.createElement("span");
      badge.className = "mono";
      badge.textContent = completed.includes(book.id) ? "LISTENED" : `${book.listenMinutes || 10}M`;

      item.append(meta, badge);
      item.addEventListener("click", () => {
        dom.archiveDialog.close();
        renderBook(book);
        window.scrollTo({ top: 0, behavior: state.reducedMotion ? "auto" : "smooth" });
      });

      dom.archiveList.appendChild(item);
    });
  }

  // Feature 5: Cross-Book Idea Constellation
  function renderConstellation() {
    const svg = dom.constellationSvg;
    const ns = "http://www.w3.org/2000/svg";
    svg.replaceChildren();
    dom.constellationLegend.replaceChildren();

    const books = state.books.slice(0, 8);
    const conceptMap = new Map();
    books.forEach((b) => {
      (b.mentalModels || [b.category]).forEach((m) => {
        if (!conceptMap.has(m)) conceptMap.set(m, []);
        conceptMap.get(m).push(b.id);
      });
    });

    // Prioritize concepts shared across books
    const concepts = [...conceptMap.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 6)
      .map(([name]) => name);

    const cx = 320;
    const cy = 170;
    const conceptCoords = new Map();
    concepts.forEach((name, idx) => {
      const ang = (idx / Math.max(1, concepts.length)) * Math.PI * 2 - Math.PI / 2;
      conceptCoords.set(name, { x: cx + Math.cos(ang) * 78, y: cy + Math.sin(ang) * 62 });
    });

    const bookCoords = new Map();
    books.forEach((b, idx) => {
      const ang = (idx / Math.max(1, books.length)) * Math.PI * 2 - Math.PI / 4;
      bookCoords.set(b.id, { x: cx + Math.cos(ang) * 215, y: cy + Math.sin(ang) * 124, book: b });
    });

    const accent = getAccentColor();

    // Draw connection lines
    books.forEach((b) => {
      const bp = bookCoords.get(b.id);
      (b.mentalModels || []).forEach((m) => {
        const cp = conceptCoords.get(m);
        if (!cp) return;
        const highlighted = !state.selectedConcept || state.selectedConcept === m;
        const line = document.createElementNS(ns, "line");
        line.setAttribute("x1", String(bp.x));
        line.setAttribute("y1", String(bp.y));
        line.setAttribute("x2", String(cp.x));
        line.setAttribute("y2", String(cp.y));
        line.setAttribute("stroke", highlighted ? accent : "#555");
        line.setAttribute("stroke-opacity", highlighted ? (state.selectedConcept === m ? "0.85" : "0.35") : "0.1");
        line.setAttribute("stroke-width", state.selectedConcept === m ? "2" : "1.2");
        svg.appendChild(line);
      });
    });

    // Draw concept nodes
    concepts.forEach((name) => {
      const pos = conceptCoords.get(name);
      const isSelected = state.selectedConcept === name;
      const g = document.createElementNS(ns, "g");
      g.style.cursor = "pointer";

      const circle = document.createElementNS(ns, "circle");
      circle.setAttribute("cx", String(pos.x));
      circle.setAttribute("cy", String(pos.y));
      circle.setAttribute("r", isSelected ? "10" : "7");
      circle.setAttribute("fill", isSelected ? accent : "#1F1C17");
      circle.setAttribute("stroke", accent);
      circle.setAttribute("stroke-width", "1.6");

      const label = document.createElementNS(ns, "text");
      label.setAttribute("x", String(pos.x));
      label.setAttribute("y", String(pos.y - 12));
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("fill", isSelected ? accent : "#A69F91");
      label.setAttribute("font-size", "10");
      label.setAttribute("font-family", "Consolas, monospace");
      label.textContent = name;

      g.append(circle, label);
      g.addEventListener("click", () => {
        state.selectedConcept = state.selectedConcept === name ? null : name;
        renderConstellation();
      });
      svg.appendChild(g);

      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `concept-chip${isSelected ? " active" : ""}`;
      chip.textContent = `${name} (${conceptMap.get(name).length})`;
      chip.addEventListener("click", () => {
        state.selectedConcept = state.selectedConcept === name ? null : name;
        renderConstellation();
      });
      dom.constellationLegend.appendChild(chip);
    });

    // Draw book nodes
    books.forEach((b) => {
      const bp = bookCoords.get(b.id);
      const connected = !state.selectedConcept || (b.mentalModels || []).includes(state.selectedConcept);
      const g = document.createElementNS(ns, "g");
      g.style.cursor = "pointer";
      g.setAttribute("opacity", connected ? "1" : "0.28");

      const rect = document.createElementNS(ns, "rect");
      rect.setAttribute("x", String(bp.x - 56));
      rect.setAttribute("y", String(bp.y - 16));
      rect.setAttribute("width", "112");
      rect.setAttribute("height", "32");
      rect.setAttribute("rx", "16");
      rect.setAttribute("fill", "#161411");
      rect.setAttribute("stroke", connected ? accent : "#444");
      rect.setAttribute("stroke-width", "1.4");

      const label = document.createElementNS(ns, "text");
      label.setAttribute("x", String(bp.x));
      label.setAttribute("y", String(bp.y + 4));
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("fill", "#F4EFE6");
      label.setAttribute("font-size", "11");
      label.setAttribute("font-family", "Georgia, serif");
      label.textContent = b.title.length > 16 ? `${b.title.slice(0, 15)}…` : b.title;

      g.append(rect, label);
      g.addEventListener("click", () => {
        dom.archiveDialog.close();
        renderBook(b);
      });
      svg.appendChild(g);
    });
  }

  // Feature 3: 24-Hour Spaced-Repetition Streak Gate
  function openStreakGate(targetBook) {
    const card = (targetBook.flashcards && targetBook.flashcards[0]) || {
      prompt: `What is one idea from "${targetBook.title}" you can still recall today?`,
      answer: targetBook.coreThesis
    };

    dom.gateBookTitle.textContent = `Yesterday's Check-In · ${targetBook.title}`;
    dom.gatePrompt.textContent = card.prompt;
    dom.gateAnswerText.textContent = card.answer;
    dom.gateAnswerBox.classList.add("hidden");
    dom.gateRevealBtn.classList.remove("hidden");
    dom.gateEnterBtn.classList.add("hidden");
    dom.streakGate.classList.remove("hidden");
    dom.editionView.classList.add("hidden");
  }

  function closeStreakGate(incrementStreak) {
    dom.streakGate.classList.add("hidden");
    dom.editionView.classList.remove("hidden");
    const todayIso = new Date().toISOString().slice(0, 10);
    safeWriteJSON(STORAGE_KEYS.lastCheckInDate, todayIso);
    if (incrementStreak) {
      const current = Number(safeReadJSON(STORAGE_KEYS.streakCount, 0)) || 0;
      safeWriteJSON(STORAGE_KEYS.streakCount, current + 1);
      refreshStatsUI();
      showToast("Streak ignited! Today's edition unlocked.");
    }
  }

  function checkStreakGate(todayBook) {
    const lastDate = safeReadJSON(STORAGE_KEYS.lastCheckInDate, null);
    const lastBookId = safeReadJSON(STORAGE_KEYS.lastReviewedBookId, null);
    const todayIso = new Date().toISOString().slice(0, 10);

    if (lastDate && lastDate !== todayIso && state.books.length > 1) {
      const prevBook = state.books.find((b) => b.id === lastBookId) || state.books[1];
      if (prevBook && prevBook.id !== todayBook.id) {
        openStreakGate(prevBook);
        return true;
      }
    }
    return false;
  }

  function updateMediaSessionMetadata(book) {
    if (!("mediaSession" in navigator)) return;
    const cover = sanitizeRelativeAsset(book.coverPath) || "assets/icons/icon-512.png";
    navigator.mediaSession.metadata = new MediaMetadata({
      title: book.title,
      artist: book.author,
      album: `VK Summary · ${book.category}`,
      artwork: [{ src: cover, sizes: "512x512", type: "image/png" }]
    });

    const handlers = [
      ["play", () => startPlayback()],
      ["pause", () => pausePlayback()],
      ["seekbackward", () => seekRelative(-15)],
      ["seekforward", () => seekRelative(15)],
      ["previoustrack", () => jumpToBeat(state.activeBeatIndex - 1, state.isPlaying)],
      ["nexttrack", () => jumpToBeat(state.activeBeatIndex + 1, state.isPlaying)],
      ["seekto", (details) => {
        if (state.playbackMode === "mp3" && typeof details.seekTime === "number" && Number.isFinite(dom.audioEl.duration)) {
          state.seekGuardUntil = Date.now() + 450;
          dom.audioEl.currentTime = Math.min(dom.audioEl.duration - 0.5, Math.max(0, details.seekTime));
        }
      }]
    ];

    handlers.forEach(([action, fn]) => {
      try { navigator.mediaSession.setActionHandler(action, fn); } catch { /* ignore */ }
    });
  }

  function updateMediaSessionState(playbackState) {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = playbackState;
    if (
      state.playbackMode === "mp3" &&
      Number.isFinite(dom.audioEl.duration) &&
      dom.audioEl.duration > 0 &&
      "setPositionState" in navigator.mediaSession
    ) {
      try {
        navigator.mediaSession.setPositionState({
          duration: dom.audioEl.duration,
          playbackRate: dom.audioEl.playbackRate || 1,
          position: Math.min(dom.audioEl.currentTime || 0, dom.audioEl.duration)
        });
      } catch { /* ignore */ }
    }
  }

  async function loadBooks() {
    dom.loadingState.classList.remove("hidden");
    dom.errorState.classList.add("hidden");
    try {
      const res = await fetch("data/books.json", { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      if (!payload || !Array.isArray(payload.books) || !payload.books.length) {
        throw new Error("No book editions available yet.");
      }
      state.books = payload.books;

      let chosen = state.books[0];
      try {
        const todayRes = await fetch("data/today.json", { cache: "no-cache" });
        if (todayRes.ok) {
          const todayData = await todayRes.json();
          const found = state.books.find((b) => b.id === todayData.bookId);
          if (found) chosen = found;
        }
      } catch { /* default to newest */ }

      renderBook(chosen);
      checkStreakGate(chosen);
    } catch (err) {
      dom.loadingState.classList.add("hidden");
      dom.errorState.classList.remove("hidden");
      dom.errorMessage.textContent = `Could not load daily editions (${err.message}).`;
    }
  }

  function bindEvents() {
    dom.heroPlayBtn.addEventListener("click", togglePlayback);
    dom.dockPlayBtn.addEventListener("click", togglePlayback);
    dom.skipBackBtn.addEventListener("click", () => seekRelative(-15));
    dom.skipFwdBtn.addEventListener("click", () => seekRelative(15));
    dom.speedBtn.addEventListener("click", cycleSpeed);
    dom.retryLoadBtn.addEventListener("click", loadBooks);

    dom.prevBeatBtn.addEventListener("click", () => jumpToBeat(state.activeBeatIndex - 1, state.isPlaying));
    dom.nextBeatBtn.addEventListener("click", () => jumpToBeat(state.activeBeatIndex + 1, state.isPlaying));

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll(".sensory-pill").forEach((btn) => {
      btn.addEventListener("click", () => setSensoryState(btn.dataset.sensory));
    });

    // Deck controls
    dom.deckFlipBtn.addEventListener("click", flipDeckCard);
    dom.deckAgainBtn.addEventListener("click", () => swipeDeckCard("left"));
    dom.deckGotBtn.addEventListener("click", () => swipeDeckCard("right"));
    bindDeckGestures();

    // Streak Gate controls
    dom.gateRevealBtn.addEventListener("click", () => {
      dom.gateAnswerBox.classList.remove("hidden");
      dom.gateRevealBtn.classList.add("hidden");
      dom.gateEnterBtn.classList.remove("hidden");
    });
    dom.gateEnterBtn.addEventListener("click", () => closeStreakGate(true));
    dom.gateSkipBtn.addEventListener("click", () => closeStreakGate(false));
    dom.testStreakGateBtn.addEventListener("click", () => {
      dom.archiveDialog.close();
      const sample = state.books[1] || state.books[0];
      if (sample) openStreakGate(sample);
    });

    // Ambience Mixer
    dom.ambienceToggleBtn.addEventListener("click", () => {
      dom.ambiencePopover.classList.toggle("hidden");
    });
    dom.closeAmbienceBtn.addEventListener("click", () => {
      dom.ambiencePopover.classList.add("hidden");
    });
    document.querySelectorAll(".ambience-opt").forEach((btn) => {
      btn.addEventListener("click", () => setAmbienceMode(btn.dataset.ambience));
    });
    dom.ambienceVolume.addEventListener("input", (e) => {
      state.ambienceVol = Number(e.target.value);
      if (state.ambienceGain) state.ambienceGain.gain.value = state.ambienceVol;
    });

    // Library Grid / Constellation toggle
    dom.libViewGrid.addEventListener("click", () => {
      dom.libViewGrid.classList.add("active");
      dom.libViewConstellation.classList.remove("active");
      dom.archiveGridPane.classList.remove("hidden");
      dom.archiveConstellationPane.classList.add("hidden");
    });
    dom.libViewConstellation.addEventListener("click", () => {
      dom.libViewConstellation.classList.add("active");
      dom.libViewGrid.classList.remove("active");
      dom.archiveGridPane.classList.add("hidden");
      dom.archiveConstellationPane.classList.remove("hidden");
      renderConstellation();
    });

    dom.seekSlider.addEventListener("input", (e) => {
      if (!state.currentBook) return;
      const pct = Number(e.target.value) / 100;
      if (state.playbackMode === "mp3") {
        applyMp3SeekRatio(pct);
        if (Number.isFinite(dom.audioEl.duration)) {
          const t = pct * dom.audioEl.duration;
          const idx = getActiveBeatForTime(t);
          if (idx !== state.activeBeatIndex) renderActiveBeat(idx, false);
          updateKaraokeSpotlight(getBeatProgressForSec(t));
        }
      } else {
        const targetBeat = Math.min(state.currentBook.beats.length - 1, Math.floor(pct * state.currentBook.beats.length));
        jumpToBeat(targetBeat, state.isPlaying);
      }
    });

    dom.audioEl.addEventListener("timeupdate", () => {
      if (state.playbackMode !== "mp3" || !state.currentBook) return;
      if (Date.now() < state.seekGuardUntil) return;
      const cur = dom.audioEl.currentTime || 0;
      const dur = getTotalAudioDuration();
      updateTimeUI(cur, dur);
      const beatIdx = getActiveBeatForTime(cur);
      if (beatIdx !== state.activeBeatIndex) renderActiveBeat(beatIdx, true);
      updateKaraokeSpotlight(getBeatProgressForSec(cur));

      // Automatic 85% completion trigger
      if (dur > 0 && cur / dur >= 0.85) {
        autoMarkCompleted(state.currentBook.id);
      }

      if (Math.floor(cur) % 4 === 0) {
        const progress = safeReadJSON(STORAGE_KEYS.progress, {});
        progress[state.currentBook.id] = cur;
        safeWriteJSON(STORAGE_KEYS.progress, progress);
        updateMediaSessionState(state.isPlaying ? "playing" : "paused");
      }
    });

    dom.audioEl.addEventListener("ended", () => {
      if (state.currentBook) autoMarkCompleted(state.currentBook.id);
      pausePlayback();
      showToast("Finished today's edition!");
    });

    dom.themeToggleBtn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      applyTheme(current === "paper" ? "dark" : "paper");
    });

    dom.openArchiveBtn.addEventListener("click", () => {
      renderArchiveList("");
      dom.archiveDialog.showModal();
    });

    dom.archiveSearchInput.addEventListener("input", (e) => renderArchiveList(e.target.value));

    dom.openSparksBtn.addEventListener("click", () => {
      renderSparksList();
      dom.sparksDialog.showModal();
    });

    dom.openPrivacyBtn.addEventListener("click", () => {
      dom.privacyStatusMsg.textContent = "";
      dom.privacyDialog.showModal();
    });

    dom.clearLocalDataBtn.addEventListener("click", () => {
      Object.values(STORAGE_KEYS).forEach((k) => {
        try { localStorage.removeItem(k); } catch { /* ignore */ }
      });
      refreshStatsUI();
      dom.privacyStatusMsg.textContent = "All local browser data cleared.";
    });

    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dlg = document.getElementById(btn.dataset.closeDialog);
        if (dlg) dlg.close();
      });
    });

    [dom.archiveDialog, dom.sparksDialog, dom.privacyDialog].forEach((dlg) => {
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg) dlg.close();
      });
    });

    if (!state.reducedMotion) {
      dom.coverTiltCard.addEventListener("pointermove", (e) => {
        const rect = dom.coverTiltCard.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        const core = dom.coverTiltCard.querySelector(".cover-core");
        if (core) core.style.transform = `rotateY(${x * 12}deg) rotateX(${-y * 12}deg)`;
      });
      dom.coverTiltCard.addEventListener("pointerleave", () => {
        const core = dom.coverTiltCard.querySelector(".cover-core");
        if (core) core.style.transform = "";
      });
    }
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  function init() {
    applyTheme(safeReadJSON(STORAGE_KEYS.theme, "dark"));
    setSensoryState(safeReadJSON(STORAGE_KEYS.sensory, "aura"));
    const savedSpeedIdx = safeReadJSON(STORAGE_KEYS.speed, 0);
    if (Number.isInteger(savedSpeedIdx) && savedSpeedIdx >= 0 && savedSpeedIdx < SPEEDS.length) {
      state.speedIndex = savedSpeedIdx;
      dom.speedBtn.textContent = `${SPEEDS[savedSpeedIdx]}x`;
    }
    bindEvents();
    registerServiceWorker();
    loadBooks();
  }

  init();
})();
