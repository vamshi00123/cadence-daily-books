(() => {
  "use strict";

  const STORAGE_KEYS = {
    theme: "vk.summary.theme.v2",
    completed: "cadence.completed.v1",
    sparks: "cadence.sparks.v1",
    progress: "cadence.progress.v1",
    speed: "cadence.speed.v1",
    sensory: "vk.summary.sensory.v1",
    streakCount: "vk.summary.streakCount.v1",
    listenDates: "vk.summary.listenDates.v1",
    lastCheckInDate: "vk.summary.lastCheckInDate.v1",
    lastReviewedBookId: "vk.summary.lastBookId.v1",
    activePlay: "vk.summary.activePlay.v1"
  };

  const TAB_ID = `tab_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
  const playbackChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("vk_summary_playback_sync") : null;
  let lastProgressSaveSec = -1;

  const SPEEDS = [1.0, 1.25, 1.5, 1.75, 0.85];
  const THEMES = ["midnight", "dark", "paper"];
  const THEME_LABELS = {
    midnight: "Midnight Paper",
    dark: "Obsidian",
    paper: "Warm Paper"
  };
  const RING_CIRCUMFERENCE = 2 * Math.PI * 126;

  const state = {
    books: [],
    currentBook: null,
    activeBeatIndex: 0,
    activeTab: "story",
    sensory: "aura",
    theme: "midnight",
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
    lastFrameTs: 0,
    vinylAngle: 0,
    isScratching: false,
    sentenceRanges: [],
    currentSentenceIdx: -1,
    // 3D Recall Deck
    deckQueue: [],
    deckDoneCount: 0,
    deckTotal: 0,
    // Spatial Binaural Ambience Mixer
    ambienceMode: "off",
    ambienceVol: 0.28,
    binauralEnabled: true,
    ambienceCtx: null,
    ambienceGain: null,
    ambiencePanner: null,
    ambienceFilter: null,
    ambienceNodes: [],
    // 3D WebGL Mind Palace
    selectedConcept: null,
    palaceCamYaw: 0.35,
    palaceCamPitch: 0.22,
    palaceZoom: 1.0,
    palaceRafId: null,
    palaceGl: null,
    palaceProgram: null,
    palaceNodes: [],
    palaceEdges: [],
    palaceHudMap: new Map(),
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
    gateBookTitle: document.getElementById("gate-book-title"),
    gatePrompt: document.getElementById("gate-prompt"),
    gateAnswerBox: document.getElementById("gate-answer-box"),
    gateAnswerText: document.getElementById("gate-answer-text"),
    gateRevealBtn: document.getElementById("gate-reveal-btn"),
    gateEnterBtn: document.getElementById("gate-enter-btn"),
    gateSkipBtn: document.getElementById("gate-skip-btn"),
    editionView: document.getElementById("edition-view"),
    bookMetaLine: document.getElementById("book-meta-line"),
    bookTitle: document.getElementById("book-title"),
    bookSubtitle: document.getElementById("book-subtitle"),
    bookYear: document.getElementById("book-year"),
    bookAuthor: document.getElementById("book-author"),
    bookAuthorShoutout: document.getElementById("book-author-shoutout"),
    bookHook: document.getElementById("book-hook"),
    bookThesis: document.getElementById("book-thesis"),
    bookCover: document.getElementById("book-cover"),
    vinylDial: document.getElementById("vinyl-dial"),
    vinylPlatter: document.getElementById("vinyl-platter"),
    vinylRingFill: document.getElementById("vinyl-ring-fill"),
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
    binauralToggle: document.getElementById("binaural-toggle"),
    ambienceVolume: document.getElementById("ambience-volume"),
    sparksCount: document.getElementById("sparks-count"),
    openArchiveBtn: document.getElementById("open-archive-btn"),
    openSparksBtn: document.getElementById("open-sparks-btn"),
    openPrivacyBtn: document.getElementById("open-privacy-btn"),
    themeToggleBtn: document.getElementById("theme-toggle-btn"),
    themeLabel: document.getElementById("theme-label"),
    themeIconSun: document.getElementById("theme-icon-sun"),
    themeIconMoon: document.getElementById("theme-icon-moon"),
    archiveDialog: document.getElementById("archive-dialog"),
    libViewPalace: document.getElementById("lib-view-palace"),
    libViewGrid: document.getElementById("lib-view-grid"),
    archivePalacePane: document.getElementById("archive-palace-pane"),
    archiveGridPane: document.getElementById("archive-grid-pane"),
    archiveSearchInput: document.getElementById("archive-search-input"),
    archiveList: document.getElementById("archive-list"),
    palaceWebglCanvas: document.getElementById("palace-webgl-canvas"),
    palaceHud: document.getElementById("palace-hud"),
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
    } catch { /* ignore quota */ }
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

  // Feature 5: Midnight Paper Circadian Mode + Analog Patina Aging
  function applyJournalPatina(streakDays) {
    const age = Math.min(14, Math.max(0, streakDays));
    if (state.theme === "midnight") {
      const grainOpacity = (0.04 + age * 0.0055).toFixed(3);
      const vigAlpha = (0.16 + age * 0.018).toFixed(3);
      document.documentElement.style.setProperty("--patina-opacity", grainOpacity);
      document.documentElement.style.setProperty("--patina-vignette", `rgba(116, 74, 20, ${vigAlpha})`);
    } else if (state.theme === "paper") {
      const grainOpacity = (0.025 + age * 0.004).toFixed(3);
      document.documentElement.style.setProperty("--patina-opacity", grainOpacity);
      document.documentElement.style.setProperty("--patina-vignette", `rgba(154, 103, 8, ${(0.05 + age * 0.01).toFixed(3)})`);
    } else {
      document.documentElement.style.setProperty("--patina-opacity", "0.015");
      document.documentElement.style.setProperty("--patina-vignette", "transparent");
    }
  }

  function applyTheme(theme) {
    const resolved = THEMES.includes(theme) ? theme : "midnight";
    state.theme = resolved;
    if (resolved === "midnight") {
      document.documentElement.removeAttribute("data-theme");
    } else {
      document.documentElement.setAttribute("data-theme", resolved);
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", resolved === "paper" ? "#F7F4EB" : (resolved === "dark" ? "#0C0C0B" : "#12100C"));
    }
    if (dom.themeLabel) dom.themeLabel.textContent = THEME_LABELS[resolved];
    dom.themeIconSun?.classList.toggle("hidden", resolved === "paper");
    dom.themeIconMoon?.classList.toggle("hidden", resolved !== "paper");
    safeWriteJSON(STORAGE_KEYS.theme, resolved);
    refreshStatsUI();
    drawStaticAnimations();
  }

  function setSensoryState(mode) {
    state.sensory = ["aura", "wave", "focus"].includes(mode) ? mode : "aura";
    safeWriteJSON(STORAGE_KEYS.sensory, state.sensory);
    document.body.classList.remove("state-aura", "state-wave", "state-focus");
    document.body.classList.add(`state-${state.sensory}`);
    const focusBtn = document.getElementById("focus-toggle-btn");
    if (focusBtn) {
      const isFocus = state.sensory === "focus";
      focusBtn.classList.toggle("active", isFocus);
      focusBtn.setAttribute("aria-pressed", String(isFocus));
    }
    document.querySelectorAll(".sensory-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.sensory === state.sensory);
    });
    if (!state.isPlaying) drawStaticAnimations();
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const isMatch = btn.dataset.tab === tabName;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-selected", String(isMatch));
    });
    document.getElementById("panel-story")?.classList.toggle("hidden", tabName !== "story");
    document.getElementById("panel-learned")?.classList.toggle("hidden", tabName !== "learned");
    document.getElementById("panel-author")?.classList.toggle("hidden", tabName !== "author");
  }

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
    } catch { /* keep default palette */ }
  }

  function computeLegacyStreak(completedIds) {
    const listenDates = new Set(safeReadJSON(STORAGE_KEYS.listenDates, []));
    state.books.filter((b) => completedIds.includes(b.id)).forEach((b) => {
      if (b.date) listenDates.add(b.date);
    });
    if (!listenDates.size) return 0;

    const today = new Date();
    const toIso = (d) => d.toISOString().slice(0, 10);
    const todayIso = toIso(today);
    const yesterday = new Date(today.getTime() - 86400000);
    const yesterdayIso = toIso(yesterday);

    let cursor = listenDates.has(todayIso) ? today : (listenDates.has(yesterdayIso) ? yesterday : null);
    if (!cursor) {
      return Number(safeReadJSON(STORAGE_KEYS.streakCount, 0)) || 0;
    }

    let streak = 0;
    while (listenDates.has(toIso(cursor))) {
      streak += 1;
      cursor = new Date(cursor.getTime() - 86400000);
    }
    return streak;
  }

  function refreshStatsUI() {
    const completed = safeReadJSON(STORAGE_KEYS.completed, []);
    const sparks = safeReadJSON(STORAGE_KEYS.sparks, []);
    const streakCount = Math.max(
      computeLegacyStreak(completed),
      Number(safeReadJSON(STORAGE_KEYS.streakCount, 0)) || 0
    );
    dom.sparksCount.textContent = String(sparks.length);
    const patinaLabel = streakCount >= 7 ? "Aged Leather" : (streakCount >= 2 ? "Warm Patina" : "Fresh Vellum");
    dom.footerStreakLabel.textContent = `${streakCount} day streak · ${patinaLabel}`;
    applyJournalPatina(streakCount);

    if (state.currentBook) {
      dom.autoListenedBadge.classList.toggle("hidden", !completed.includes(state.currentBook.id));
    }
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

  function computeWeightedSpokenTimeline(book, totalSec) {
    const beats = Array.isArray(book.beats) ? book.beats : [];
    const safeTotal = Math.max(1, totalSec || 600);

    // 1. Use exact segment timings captured during MP3 generation when present
    const recorded = book.audioTimings;
    if (recorded && Array.isArray(recorded.beats) && recorded.beats.length === beats.length && recorded.totalSec > 0) {
      const scale = safeTotal / recorded.totalSec;
      const mappedBeats = recorded.beats.map((b, idx) => ({
        index: idx,
        start: (b.startSec || 0) * scale,
        titleEnd: (b.titleEndSec || b.startSec || 0) * scale,
        narrEnd: (b.narrEndSec || b.sparkStartSec || b.sparkEndSec || 0) * scale,
        sparkStart: (b.sparkStartSec || b.narrEndSec || 0) * scale,
        end: (b.sparkEndSec || b.narrEndSec || 0) * scale,
        duration: Math.max(1, ((b.sparkEndSec || b.narrEndSec || 0) - (b.startSec || 0)) * scale),
        sentenceStarts: Array.isArray(b.sentenceStartsSec) ? b.sentenceStartsSec.map((s) => s * scale) : null
      }));
      return {
        totalSec: safeTotal,
        introEnd: (recorded.introEndSec || 0) * scale,
        outroStart: (recorded.outroStartSec || safeTotal) * scale,
        beats: mappedBeats
      };
    }

    // 2. Otherwise mirror scripts/daily_book.py build_spoken_segments() weights + pauses accurately
    const CHARS_PER_SEC = 15.8;
    const estSegSec = (txt, rateMult = 1.0, pauseSec = 0.5) => {
      const cleanedLen = String(txt || "").replace(/\s+/g, " ").trim().length;
      if (!cleanedLen) return 0;
      return (cleanedLen / (CHARS_PER_SEC * rateMult)) + pauseSec;
    };

    const introSecRaw =
      estSegSec(`Welcome to VK Summary. Reviewed and narrated by VK. Today we are exploring ${book.title || ""}, originally written by ${book.author || ""}.`, 1.0, 0.65) +
      estSegSec(book.authorShoutout || "", 1.0, 0.55) +
      estSegSec(book.hook || "", 1.0, 0.65) +
      estSegSec(`Here is the central idea. ${book.coreThesis || ""}`, 1.0, 0.75);

    const beatRawList = beats.map((beat) => {
      const titleStr = `${beat.title || ""}.`;
      const narrStr = beat.narrative || "";
      const titleSec = titleStr.length / CHARS_PER_SEC;
      const narrSec = narrStr.length / CHARS_PER_SEC;
      const narrPause = 0.55;
      const sparkSec = estSegSec(`Key spark: ${beat.keyInsight || ""}`, 0.94, 0.8);
      return {
        titleSec,
        narrSec,
        narrPause,
        sparkSec,
        total: titleSec + narrSec + narrPause + sparkSec
      };
    });

    const review = book.whatILearned || {};
    let outroSecRaw = estSegSec("Here are practical habits you can test today.", 1.0, 0.45);
    (book.learnAndApply || []).forEach((item) => {
      outroSecRaw += estSegSec(`${item.action || ""}. ${item.whyItWorks || ""}`, 1.0, 0.55);
    });
    outroSecRaw += estSegSec("Before we wrap up, here is my honest review and what I personally learned from this book.", 0.97, 0.5);
    if (review.reviewVerdict) outroSecRaw += estSegSec(review.reviewVerdict, 0.98, 0.55);
    (review.personalLessons || []).forEach((lesson) => {
      outroSecRaw += estSegSec(lesson, 1.0, 0.45);
    });
    outroSecRaw += estSegSec(
      `Remember, this is my review of the book by VK, an independent personal learning reflection, not a replacement for the original work. All credit belongs to ${book.author || ""}. If these lessons helped you think sharper today, support the author by purchasing the full book using the direct link on this page.`,
      0.97,
      0.3
    );

    const beatsSum = beatRawList.reduce((sum, b) => sum + b.total, 0);
    const estGrandTotal = Math.max(1, introSecRaw + beatsSum + outroSecRaw);
    const scale = safeTotal / estGrandTotal;

    let cursor = introSecRaw * scale;
    const introEnd = cursor;
    const mappedBeats = beatRawList.map((b, idx) => {
      const start = cursor;
      const titleEnd = start + b.titleSec * scale;
      const narrEnd = titleEnd + b.narrSec * scale;
      const sparkStart = narrEnd + b.narrPause * scale;
      const end = start + b.total * scale;
      cursor = end;
      return {
        index: idx,
        start,
        titleEnd,
        narrEnd,
        sparkStart,
        end,
        duration: Math.max(1, end - start)
      };
    });

    return {
      totalSec: safeTotal,
      introEnd,
      outroStart: cursor,
      beats: mappedBeats
    };
  }

  function computeBeatWindows(book) {
    const beats = Array.isArray(book.beats) ? book.beats : [];
    const CHARS_PER_SEC = 15.8;
    let cursor = 0;
    state.beatWindows = beats.map((beat, idx) => {
      const speechLen = `${beat.title || ""}. ${beat.narrative || ""} Key spark: ${beat.keyInsight || ""}`.length;
      const dur = Math.max(15, Math.round(speechLen / CHARS_PER_SEC) || Number(beat.estimatedSeconds) || 95);
      const titleDur = ((beat.title || "").length + 2) / CHARS_PER_SEC;
      const narrDur = (beat.narrative || "").length / CHARS_PER_SEC;
      const win = {
        index: idx,
        start: cursor,
        titleEnd: cursor + titleDur,
        narrEnd: cursor + titleDur + narrDur,
        sparkStart: cursor + titleDur + narrDur,
        end: cursor + dur,
        duration: dur
      };
      cursor += dur;
      return win;
    });
    state.totalEstimatedSeconds = cursor || 600;
    state.mp3Timeline = computeWeightedSpokenTimeline(book, state.totalEstimatedSeconds);
  }

  function getActiveTimeline(durSec = null) {
    if (!state.currentBook) return { introEnd: 0, outroStart: 0, beats: state.beatWindows };
    if (state.playbackMode !== "mp3") {
      return { introEnd: 0, outroStart: state.totalEstimatedSeconds, beats: state.beatWindows };
    }
    const targetDur = durSec || getTotalAudioDuration();
    if (!state.mp3Timeline || Math.abs(state.mp3Timeline.totalSec - targetDur) > 0.4) {
      state.mp3Timeline = computeWeightedSpokenTimeline(state.currentBook, targetDur);
    }
    return state.mp3Timeline;
  }

  function getTotalAudioDuration() {
    if (state.playbackMode === "mp3" && Number.isFinite(dom.audioEl.duration) && dom.audioEl.duration > 0) {
      return dom.audioEl.duration;
    }
    return state.totalEstimatedSeconds;
  }

  function getActiveBeatForTime(sec) {
    const tl = getActiveTimeline();
    const beats = tl.beats;
    if (!beats.length) return 0;
    if (sec < tl.introEnd) return 0;
    if (sec >= tl.outroStart) return beats.length - 1;
    const match = beats.find((w) => sec >= w.start && sec < w.end);
    return match ? match.index : beats.length - 1;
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
    state.vinylAngle = 0;
    if (dom.vinylPlatter) dom.vinylPlatter.style.transform = "rotate(0deg)";
    computeBeatWindows(book);
    safeWriteJSON(STORAGE_KEYS.lastReviewedBookId, book.id);

    const sanitizedMp3 = sanitizeRelativeAsset(book.audioUrl || "");
    const hasMp3 = Boolean(sanitizedMp3);
    state.playbackMode = hasMp3 ? "mp3" : "speech";

    dom.bookMetaLine.textContent = `${book.date} · ${book.category} · ${book.listenMinutes || 10} min`;
    dom.bookTitle.textContent = book.title;
    if (dom.bookSubtitle) dom.bookSubtitle.textContent = book.subtitle;
    dom.bookYear.textContent = book.publishedYear ? `(${book.publishedYear})` : "";
    dom.bookAuthor.textContent = book.author;
    if (dom.bookAuthorShoutout) dom.bookAuthorShoutout.textContent = book.authorShoutout || "";
    dom.bookHook.textContent = book.hook;
    if (dom.bookThesis) dom.bookThesis.textContent = book.coreThesis;

    const cover = sanitizeRelativeAsset(book.coverPath) || "assets/icons/icon-512.png";
    dom.bookCover.onload = () => extractCoverPalette(dom.bookCover);
    dom.bookCover.src = cover;
    dom.bookCover.alt = `Vinyl label cover for ${book.title} by ${book.author}`;
    dom.dockCover.src = cover;
    dom.dockCover.alt = `${book.title} thumbnail`;
    dom.dockTitle.textContent = `${book.title} — ${book.author}`;

    if (hasMp3) {
      if (dom.audioModeBadge) dom.audioModeBadge.textContent = "STUDIO MP3 · LOCK-SCREEN";
      updateTimeUI(0, state.totalEstimatedSeconds);
      loadMp3Source(book, sanitizedMp3);
    } else {
      if (state.activeBlobUrl) {
        URL.revokeObjectURL(state.activeBlobUrl);
        state.activeBlobUrl = null;
      }
      dom.audioEl.removeAttribute("src");
      dom.audioEl.load();
      if (dom.audioModeBadge) dom.audioModeBadge.textContent = "VOICE NARRATOR";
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
    if (!dom.arcRail) return;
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

  function renderActiveBeat(index, animateEntrance) {
    if (!state.currentBook || !state.currentBook.beats[index]) return;
    state.activeBeatIndex = index;
    state.currentSentenceIdx = -1;

    const beat = state.currentBook.beats[index];
    const win = state.beatWindows[index];
    if (dom.visBeatLabel) dom.visBeatLabel.textContent = beat.phaseLabel || `BEAT 0${index + 1}`;
    dom.dockBeatNow.textContent = `${beat.phaseLabel} — ${beat.title}`;
    dom.activeBeatPhase.textContent = `${beat.phaseLabel} · ~${Math.max(1, Math.round((beat.estimatedSeconds || 90) / 60))} MIN`;
    dom.activeBeatTitle.textContent = beat.title;
    dom.activeBeatInsight.textContent = beat.keyInsight;

    if (dom.arcRail) {
      dom.arcRail.querySelectorAll(".arc-step").forEach((el, idx) => {
        el.classList.toggle("is-active", idx === index);
        el.classList.toggle("is-done", idx < index);
      });
    }

    dom.prevBeatBtn.disabled = index === 0;
    dom.nextBeatBtn.disabled = index >= state.currentBook.beats.length - 1;

    const rawText = beat.narrative || "";
    const splitNarrativeSentences = (text) => {
      const chunks = [];
      let buf = "";
      for (let i = 0; i < text.length; i++) {
        buf += text[i];
        const ch = text[i];
        if ((ch === "." || ch === "!" || ch === "?") && (!text[i + 1] || /\s/.test(text[i + 1]))) {
          while (text[i + 1] && /\s/.test(text[i + 1])) {
            i++;
            buf += text[i];
          }
          const trimmed = buf.trim();
          const isAbbrev = /(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|No|Fig|Ch|Vol|[A-Z]|U\.S|U\.K|D\.C|e\.g|i\.e)\.$/i.test(trimmed);
          if (!isAbbrev) {
            chunks.push(buf);
            buf = "";
          }
        }
      }
      if (buf) chunks.push(buf);
      return chunks.length ? chunks : [text];
    };
    const parts = splitNarrativeSentences(rawText);
    const savedSparks = safeReadJSON(STORAGE_KEYS.sparks, []);
    dom.activeBeatProse.replaceChildren();
    state.sentenceRanges = [];

    const sentenceWeight = (str) => {
      const commas = (str.match(/,|—|;/g) || []).length;
      return str.length + commas * 4 + 10;
    };
    let totalChars = 0;
    parts.forEach((s) => { totalChars += sentenceWeight(s); });
    totalChars = Math.max(1, totalChars);

    let cursor = 0;
    parts.forEach((sentence, sIdx) => {
      const startFrac = cursor / totalChars;
      cursor += sentenceWeight(sentence);
      const endFrac = cursor / totalChars;

      const span = document.createElement("span");
      span.className = "karaoke-sentence is-upcoming";
      span.textContent = sentence;
      span.tabIndex = 0;
      span.setAttribute("role", "button");
      span.setAttribute("aria-label", `Clip quote to 3D Mind Palace: ${sentence.trim()}`);

      const cleanQuote = sentence.trim();
      const clipKey = `${state.currentBook.id}:${beat.id}:s${sIdx}`;
      if (savedSparks.some((s) => s.key === clipKey)) span.classList.add("is-clipped");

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

    state.lastExactSentenceIdx = null;
    updateKaraokeSpotlight(0, 0);
  }

  function clipSentenceSpark(book, beat, clipKey, quoteText, beatIndex, timestampSec, spanEl) {
    const sparks = safeReadJSON(STORAGE_KEYS.sparks, []);
    if (sparks.some((s) => s.key === clipKey)) {
      showToast(`Already orbiting (${formatTime(timestampSec)}).`);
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
    showToast(`Spark added to Mind Palace (${formatTime(timestampSec)})`);
  }

  function getBeatSyncStateForSec(sec) {
    const tl = getActiveTimeline();
    if (state.playbackMode === "mp3" && sec < tl.introEnd) {
      return { progress: -1, phase: "intro", exactIdx: -1 };
    }
    if (state.playbackMode === "mp3" && sec >= tl.outroStart) {
      return { progress: 1.0, phase: "outro", exactIdx: state.sentenceRanges.length };
    }
    const win = tl.beats[state.activeBeatIndex];
    if (!win) return { progress: 0, phase: "narrative", exactIdx: 0 };
    if (sec >= win.sparkStart) {
      return { progress: 1.0, phase: "spark", exactIdx: state.sentenceRanges.length };
    }
    if (sec < win.titleEnd - 0.15) {
      return { progress: 0, phase: "narrative", exactIdx: -1 };
    }
    if (Array.isArray(win.sentenceStarts) && win.sentenceStarts.length && win.sentenceStarts.length === state.sentenceRanges.length) {
      const probe = sec + 0.14;
      let idx = 0;
      for (let i = 0; i < win.sentenceStarts.length; i++) {
        if (probe >= win.sentenceStarts[i]) idx = i;
        else break;
      }
      const nextBoundary = idx + 1 < win.sentenceStarts.length ? win.sentenceStarts[idx + 1] : win.narrEnd;
      const curStart = win.sentenceStarts[idx];
      const fracWithinSent = Math.min(1, Math.max(0, (probe - curStart) / Math.max(0.4, nextBoundary - curStart)));
      const nCount = Math.max(1, win.sentenceStarts.length);
      return {
        progress: Math.min(1, Math.max(0, (idx + fracWithinSent) / nCount)),
        phase: "narrative",
        exactIdx: idx
      };
    }
    if (sec <= win.titleEnd) {
      return { progress: 0, phase: "narrative", exactIdx: 0 };
    }
    const narrSpan = Math.max(0.5, win.narrEnd - win.titleEnd);
    return {
      progress: Math.min(1, Math.max(0, (sec - win.titleEnd) / narrSpan)),
      phase: "narrative",
      exactIdx: null
    };
  }

  function updateSectionStatusLabel(phase) {
    if (!state.currentBook) return;
    const beat = state.currentBook.beats[state.activeBeatIndex];
    const sparkBox = dom.activeBeatInsight?.closest(".key-spark-quote");
    sparkBox?.classList.toggle("is-speaking", phase === "spark" && state.isPlaying);
    if (phase === "intro") {
      if (dom.visBeatLabel) dom.visBeatLabel.textContent = "INTRO · HOOK & THESIS";
      if (dom.dockBeatNow) dom.dockBeatNow.textContent = "Intro — Hook & Core Thesis";
    } else if (phase === "outro") {
      if (dom.visBeatLabel) dom.visBeatLabel.textContent = "OUTRO · APPLY & REVIEW";
      if (dom.dockBeatNow) dom.dockBeatNow.textContent = "Outro — Takeaways & Review";
    } else if (beat) {
      if (dom.visBeatLabel) dom.visBeatLabel.textContent = beat.phaseLabel || `BEAT 0${state.activeBeatIndex + 1}`;
      if (dom.dockBeatNow) dom.dockBeatNow.textContent = `${beat.phaseLabel} — ${beat.title}`;
    }
  }

  function getBeatProgressForSec(sec) {
    const sync = getBeatSyncStateForSec(sec);
    updateSectionStatusLabel(sync.phase);
    state.lastExactSentenceIdx = sync.exactIdx;
    return sync.progress;
  }

  function updateKaraokeSpotlight(beatProgress, explicitIdx = undefined) {
    const clampedPct = beatProgress < 0 ? 0 : Math.min(100, Math.round(beatProgress * 100));
    dom.spotlightProgressFill.style.width = `${clampedPct}%`;
    if (!state.sentenceRanges.length) return;

    const exactIdx = explicitIdx !== undefined ? explicitIdx : state.lastExactSentenceIdx;
    if (beatProgress < 0 || exactIdx === -1) {
      if (state.currentSentenceIdx !== -1 || state.sentenceRanges[0]?.el.classList.contains("is-current")) {
        state.currentSentenceIdx = -1;
        state.sentenceRanges.forEach((r) => {
          r.el.classList.remove("is-spoken", "is-current");
          r.el.classList.add("is-upcoming");
        });
      }
      return;
    }

    let activeIdx = typeof exactIdx === "number"
      ? exactIdx
      : (beatProgress >= 1.0
        ? state.sentenceRanges.length
        : state.sentenceRanges.findIndex((r) => beatProgress >= r.startFrac && beatProgress <= r.endFrac));
    if (activeIdx === -1) activeIdx = beatProgress >= 0.99 ? state.sentenceRanges.length - 1 : 0;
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
    if (!dom.learnedVerdict) return;
    dom.learnedVerdict.textContent = review.reviewVerdict || `Reviewed & narrated by VK — ${book.coreThesis}`;
    const lessons = Array.isArray(review.personalLessons) && review.personalLessons.length
      ? review.personalLessons
      : fallbackLessons;

    dom.learnedLessonsList.replaceChildren();
    lessons.forEach((line) => {
      const li = document.createElement("li");
      li.textContent = line;
      dom.learnedLessonsList.appendChild(li);
    });

    dom.learnedWho.textContent = review.whoShouldRead ||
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

  // Physical 3D Stacked Recall Deck
  function initRecallDeck(book) {
    const cards = Array.isArray(book.flashcards) ? book.flashcards : [];
    state.deckQueue = cards.map((c, idx) => ({ ...c, idx }));
    state.deckTotal = state.deckQueue.length;
    state.deckDoneCount = 0;
    renderDeckCard();
  }

  function renderDeckCard() {
    if (!dom.recallCardWrap) return;
    dom.recallCardWrap.classList.remove("is-flipped");
    dom.recallCardWrap.style.transform = "";
    dom.recallCardWrap.style.opacity = "";

    if (!state.deckQueue.length) {
      if (!dom.deckCounter) return;
    dom.deckCounter.textContent = `${state.deckTotal} / ${state.deckTotal}`;
      dom.deckFrontText.textContent = "Deck complete. All key ideas locked in.";
      dom.deckBackText.textContent = "Tap 'Review again' below to reshuffle this book's index cards.";
      return;
    }

    const active = state.deckQueue[0];
    if (!dom.deckCounter) return;
    dom.deckCounter.textContent = `${Math.min(state.deckTotal, state.deckDoneCount + 1)} / ${state.deckTotal}`;
    dom.deckFrontText.textContent = active.prompt;
    dom.deckBackText.textContent = active.answer;
  }

  function flipDeckCard() {
    if (!dom.recallCardWrap) return;
    dom.recallCardWrap.classList.toggle("is-flipped");
  }

  function swipeDeckCard(direction) {
    if (!dom.recallCardWrap) return;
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
        showToast("Moved card to back of deck.");
      } else {
        state.deckDoneCount += 1;
        if (!state.deckQueue.length) showToast("Recall deck completed!");
      }
      renderDeckCard();
    }, state.reducedMotion ? 10 : 190);
  }

  function bindDeckGestures() {
    if (!dom.recallCardWrap) return;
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
      if (dx > 75) swipeDeckCard("right");
      else if (dx < -75) swipeDeckCard("left");
      else {
        if (!dom.recallCardWrap) return;
    dom.recallCardWrap.style.transform = "";
        if (!moved) flipDeckCard();
      }
    };

    dom.recallCardWrap.addEventListener("pointerup", endDrag);
    dom.recallCardWrap.addEventListener("pointercancel", () => {
      dragging = false;
      dom.recallCardWrap.style.transition = "";
      if (!dom.recallCardWrap) return;
    dom.recallCardWrap.style.transform = "";
    });
    dom.recallCardWrap.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        flipDeckCard();
      } else if (e.key === "ArrowRight") swipeDeckCard("right");
      else if (e.key === "ArrowLeft") swipeDeckCard("left");
    });
  }

  function renderBuyLinks(book) {
    if (dom.buyAuthorName) dom.buyAuthorName.textContent = book.author;
    if (dom.bookCopyrightNotice) dom.bookCopyrightNotice.textContent =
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
      if (!btn) return;
      btn.querySelector(".icon-play")?.classList.toggle("hidden", playing);
      btn.querySelector(".icon-pause")?.classList.toggle("hidden", !playing);
    });
    if (dom.heroPlayLabel) dom.heroPlayLabel.textContent = playing ? "Pause Edition" : "Play Today's Edition";
    if (dom.visStatus) dom.visStatus.textContent = playing ? "NOW PLAYING · SPIN TO SCRUB" : "SPIN DIAL TO SCRUB";
    dom.audioDock?.classList.toggle("is-playing", playing);
    const statusEl = document.getElementById("capsule-status");
    if (statusEl) {
      const modeLabel = state.playbackMode === "speech" ? "Voice TTS" : "Studio MP3";
      statusEl.textContent = `${playing ? "Playing" : "Paused"} · ${modeLabel}`;
    }
  }

  function updateTimeUI(currentSec, totalSec) {
    const safeTotal = Math.max(1, totalSec || 1);
    const ratio = Math.min(1, Math.max(0, currentSec / safeTotal));
    const pct = ratio * 100;
    dom.seekSlider.value = String(pct);
    dom.timeReadout.textContent = `${formatTime(currentSec)} / ${formatTime(safeTotal)}`;
    if (dom.vinylRingFill) dom.vinylRingFill.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
    dom.vinylDial?.setAttribute("aria-valuenow", String(Math.round(pct)));
  }

  // Feature 4: Tactile Liquid-Glass Vinyl Dial + Micro Haptic Clicks
  function triggerHapticClick() {
    if (navigator.vibrate) {
      try { navigator.vibrate(6); } catch { /* ignore */ }
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!state.ambienceCtx) state.ambienceCtx = new AudioCtx();
      const ctx = state.ambienceCtx;
      if (ctx.state === "suspended") return;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1100, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.015);
      g.gain.setValueAtTime(0.03, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.018);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.02);
    } catch { /* ignore audio click errors */ }
  }

  function bindVinylDial() {
    if (!dom.vinylDial) return;
    let lastAngle = 0;
    let accumClickDeg = 0;

    const getPointerAngle = (e) => {
      const rect = dom.vinylDial.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      return Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI);
    };

    dom.vinylDial.addEventListener("pointerdown", (e) => {
      state.isScratching = true;
      lastAngle = getPointerAngle(e);
      accumClickDeg = 0;
      dom.vinylDial.setPointerCapture(e.pointerId);
    });

    dom.vinylDial.addEventListener("pointermove", (e) => {
      if (!state.isScratching || !state.currentBook) return;
      const curAngle = getPointerAngle(e);
      let delta = curAngle - lastAngle;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      lastAngle = curAngle;

      state.vinylAngle += delta;
      if (dom.vinylPlatter) dom.vinylPlatter.style.transform = `rotate(${state.vinylAngle.toFixed(1)}deg)`;

      accumClickDeg += Math.abs(delta);
      if (accumClickDeg >= 16) {
        accumClickDeg = 0;
        triggerHapticClick();
      }

      const secDelta = (delta / 360) * 55;
      if (state.playbackMode === "mp3" && Number.isFinite(dom.audioEl.duration) && dom.audioEl.duration > 0) {
        const dur = dom.audioEl.duration;
        const next = Math.max(0, Math.min(dur - 0.5, dom.audioEl.currentTime + secDelta));
        state.seekGuardUntil = Date.now() + 300;
        dom.audioEl.currentTime = next;
        updateTimeUI(next, dur);
        const beatIdx = getActiveBeatForTime(next);
        if (beatIdx !== state.activeBeatIndex) renderActiveBeat(beatIdx, false);
        updateKaraokeSpotlight(getBeatProgressForSec(next));
      }
    });

    const stopScratch = () => {
      if (!state.isScratching) return;
      state.isScratching = false;
      if (state.playbackMode === "speech" && Math.abs(accumClickDeg) > 10) {
        jumpToBeat(state.activeBeatIndex + 1, state.isPlaying);
      }
    };

    dom.vinylDial.addEventListener("pointerup", stopScratch);
    dom.vinylDial.addEventListener("pointercancel", stopScratch);
    dom.vinylDial.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        triggerHapticClick();
        seekRelative(5);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        triggerHapticClick();
        seekRelative(-5);
      }
    });
  }

  function setupWebAudioAnalyser() {
    if (state.audioCtx || state.playbackMode !== "mp3") return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(dom.audioEl);

      // Crystal-clear Studio Broadcast Vocal Polish (matches /admin owner player)
      const highpass = ctx.createBiquadFilter();
      highpass.type = "highpass";
      highpass.frequency.value = 75;

      const warmthFilter = ctx.createBiquadFilter();
      warmthFilter.type = "lowshelf";
      warmthFilter.frequency.value = 160;
      warmthFilter.gain.value = 1.8;

      const presenceFilter = ctx.createBiquadFilter();
      presenceFilter.type = "peaking";
      presenceFilter.frequency.value = 3500;
      presenceFilter.Q.value = 1.1;
      presenceFilter.gain.value = 2.2;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -19;
      compressor.knee.value = 16;
      compressor.ratio.value = 2.8;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.18;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.82;

      source.connect(highpass);
      highpass.connect(warmthFilter);
      warmthFilter.connect(presenceFilter);
      presenceFilter.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(ctx.destination);

      state.audioCtx = ctx;
      state.analyser = analyser;
      state.freqData = new Uint8Array(analyser.frequencyBinCount);
    } catch { /* fallback */ }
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

  // Feature 3: Voice-Reactive Variable Typography Energy Update
  function updateVocalEnergy(bands) {
    if (state.reducedMotion || !state.isPlaying) {
      document.documentElement.style.setProperty("--vocal-energy", "0");
      return;
    }
    const energy = Math.min(1, bands.bass * 0.4 + bands.mid * 0.72);
    document.documentElement.style.setProperty("--vocal-energy", energy.toFixed(3));
  }

  function drawOrbitalResonance(ts, bands) {
    const canvas = dom.orbitalCanvas;
    if (!canvas) return;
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
      { baseR: 138, amp: 8 * bands.bass, speed: 0.0005, freq: 5, alpha: 0.55, width: 1.8 },
      { baseR: 158, amp: 11 * bands.mid, speed: -0.0007, freq: 7, alpha: 0.34, width: 1.4 },
      { baseR: 176, amp: 13 * bands.treble, speed: 0.0004, freq: 9, alpha: 0.2, width: 1.1 }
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
      ctx.restore();
    });
  }

  function drawSilkWaveAndParticles(ts, bands) {
    const canvas = dom.waveCanvas;
    if (!canvas) return;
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
          { freq: 0.018, speed: 0.0038, amp: 10 + 19 * bands.bass, alpha: 0.9, width: 2.1 },
          { freq: 0.026, speed: -0.003, amp: 7 + 15 * bands.mid, alpha: 0.48, width: 1.5 },
          { freq: 0.034, speed: 0.0052, amp: 5 + 11 * bands.treble, alpha: 0.24, width: 1.1 }
        ]
      : [
          { freq: 0.016, speed: 0.0024, amp: 6 + 9 * bands.bass, alpha: 0.65, width: 1.8 },
          { freq: 0.024, speed: -0.002, amp: 4 + 7 * bands.mid, alpha: 0.3, width: 1.2 }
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
    updateVocalEnergy(idleBands);
    drawOrbitalResonance(0, idleBands);
    drawSilkWaveAndParticles(0, idleBands);
  }

  function startAnimationLoop() {
    window.cancelAnimationFrame(state.rafId);
    state.lastFrameTs = performance.now();
    if (state.reducedMotion) {
      drawStaticAnimations();
      return;
    }
    const tick = (ts) => {
      if (!state.isPlaying) {
        drawStaticAnimations();
        return;
      }
      const dt = Math.min(60, ts - (state.lastFrameTs || ts));
      state.lastFrameTs = ts;
      if (!state.isScratching) {
        state.vinylAngle = (state.vinylAngle + dt * 0.028) % 36000;
        if (dom.vinylPlatter) dom.vinylPlatter.style.transform = `rotate(${state.vinylAngle.toFixed(1)}deg)`;
      }
      const bands = sampleAudioBands(ts);
      updateVocalEnergy(bands);
      drawOrbitalResonance(ts, bands);
      drawSilkWaveAndParticles(ts, bands);
      state.rafId = window.requestAnimationFrame(tick);
    };
    state.rafId = window.requestAnimationFrame(tick);
  }

  function selectNaturalEnglishVoice() {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const enVoices = voices.filter((v) => /^en[-_]/i.test(v.lang || ""));
    const pool = enVoices.length ? enVoices : voices;
    const femaleRe = /\b(?:ava|emma|aria|jenny|samantha|victoria|karen|zira|hazel|susan|heera|neerja|kate|serena|moira|tessa|fiona|sonia|libby|natasha|clara|yan|michelle|ana|maisie|molly|rosa|asha|kavya|raveena|aditi|kathy|vicki|salli|joanna|kimberly|kendra|ivy|nicole|amy|veena|lekha|sangeeta|female|woman|girl)\b|google us english$/i;
    const nonFemalePool = pool.filter((v) => !femaleRe.test(v.name || ""));
    const searchPool = nonFemalePool.length ? nonFemalePool : pool;
    return (
      searchPool.find((v) => /\b(?:andrew|brian|guy|christopher|eric|steffan|ryan|roger|william|liam|connor|mitchell|prabhat)\b.*(?:natural|neural|online)/i.test(v.name || "")) ||
      searchPool.find((v) => /\b(?:andrew|brian|guy|christopher|ryan|david|mark|george|daniel|alex|fred|rishi|male)\b|google uk english male/i.test(v.name || "")) ||
      searchPool.find((v) => /natural|neural/i.test(v.name || "")) ||
      searchPool[0] ||
      null
    );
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

    const spokenTitle = `${beat.title}. `;
    const spokenNarr = `${beat.narrative || ""}`;
    const fullSpeech = `${spokenTitle}${spokenNarr} Key spark: ${beat.keyInsight || ""}`;
    const utterance = new SpeechSynthesisUtterance(fullSpeech);
    const preferredVoice = selectNaturalEnglishVoice();
    if (preferredVoice) utterance.voice = preferredVoice;
    utterance.rate = SPEEDS[state.speedIndex];
    utterance.pitch = 0.94;

    let sawBoundary = false;
    const narrStartChar = spokenTitle.length;
    const narrEndChar = narrStartChar + Math.max(1, spokenNarr.length);

    utterance.onboundary = (ev) => {
      if (!state.isPlaying || state.playbackMode !== "speech") return;
      if (typeof ev.charIndex !== "number") return;
      sawBoundary = true;
      if (ev.charIndex < narrStartChar) {
        updateSectionStatusLabel("narrative");
        updateKaraokeSpotlight(0, -1);
      } else if (ev.charIndex >= narrEndChar) {
        updateSectionStatusLabel("spark");
        updateKaraokeSpotlight(1.0, state.sentenceRanges.length);
      } else {
        updateSectionStatusLabel("narrative");
        const frac = Math.min(1, Math.max(0, (ev.charIndex - narrStartChar) / Math.max(1, spokenNarr.length)));
        updateKaraokeSpotlight(frac, null);
      }
    };

    utterance.onend = () => {
      updateSectionStatusLabel("narrative");
      if (state.isPlaying && state.playbackMode === "speech") speakBeat(index + 1);
    };
    utterance.onerror = () => { if (state.isPlaying) stopPlayback(); };

    state.speechTicker = window.setInterval(() => {
      if (!state.isPlaying) return;
      state.speechElapsedSeconds = Math.min(win.end, state.speechElapsedSeconds + 0.4 * SPEEDS[state.speedIndex]);
      updateTimeUI(state.speechElapsedSeconds, state.totalEstimatedSeconds);
      if (!sawBoundary) {
        updateKaraokeSpotlight(getBeatProgressForSec(state.speechElapsedSeconds));
      }
      if (state.speechElapsedSeconds / Math.max(1, state.totalEstimatedSeconds) >= 0.85) {
        autoMarkCompleted(state.currentBook.id);
      }
    }, 400);

    window.speechSynthesis.speak(utterance);
  }

  function savePlaybackProgressNow(explicitTimeSec = null) {
    if (!state.currentBook) return;
    const dur = getTotalAudioDuration();
    const cur = explicitTimeSec !== null
      ? Number(explicitTimeSec)
      : state.playbackMode === "mp3"
        ? (dom.audioEl.currentTime || 0)
        : (state.speechElapsedSeconds || 0);
    if (!Number.isFinite(cur) || cur < 0) return;
    const progress = safeReadJSON(STORAGE_KEYS.progress, {});
    progress[state.currentBook.id] = dur > 0 ? Math.min(dur, cur) : cur;
    safeWriteJSON(STORAGE_KEYS.progress, progress);
  }

  function broadcastActiveTabPlay() {
    if (!state.currentBook) return;
    const payload = { type: "PLAYING", tabId: TAB_ID, bookId: state.currentBook.id, ts: Date.now() };
    try { playbackChannel?.postMessage(payload); } catch { /* ignore */ }
    safeWriteJSON(STORAGE_KEYS.activePlay, payload);
  }

  function syncProgressFromStorage() {
    if (state.isPlaying || !state.currentBook || state.playbackMode !== "mp3") return;
    const savedPos = Number(safeReadJSON(STORAGE_KEYS.progress, {})[state.currentBook.id] || 0);
    const dur = getTotalAudioDuration();
    if (!Number.isFinite(savedPos) || savedPos <= 0 || !Number.isFinite(dur) || dur <= 0) return;
    const target = Math.min(dur, savedPos);
    if (Math.abs((dom.audioEl.currentTime || 0) - target) > 1.5) {
      try {
        dom.audioEl.currentTime = Math.min(dur - 0.5, target);
      } catch { /* ignore if not seekable */ }
      updateTimeUI(target, dur);
      const beatIdx = getActiveBeatForTime(target);
      if (beatIdx !== state.activeBeatIndex) renderActiveBeat(beatIdx, false);
      updateKaraokeSpotlight(getBeatProgressForSec(target));
    }
  }

  if (playbackChannel) {
    playbackChannel.addEventListener("message", (ev) => {
      const msg = ev.data;
      if (msg && msg.type === "PLAYING" && msg.tabId !== TAB_ID && state.isPlaying) {
        pausePlayback();
        showToast("Paused here — audio playing in another tab.");
      }
    });
  }

  window.addEventListener("storage", (ev) => {
    if (ev.key === STORAGE_KEYS.activePlay && ev.newValue) {
      try {
        const msg = JSON.parse(ev.newValue);
        if (msg && msg.tabId !== TAB_ID && state.isPlaying) {
          pausePlayback();
          showToast("Paused here — audio playing in another tab.");
        }
      } catch { /* ignore */ }
    } else if (ev.key === STORAGE_KEYS.progress && !state.isPlaying) {
      syncProgressFromStorage();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      savePlaybackProgressNow();
    } else if (document.visibilityState === "visible") {
      syncProgressFromStorage();
    }
  });

  window.addEventListener("pagehide", () => savePlaybackProgressNow());

  function startPlayback() {
    if (!state.currentBook) return;
    if (!requestBookAccess(state.currentBook)) return;
    syncProgressFromStorage();
    state.isPlaying = true;
    broadcastActiveTabPlay();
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
    savePlaybackProgressNow();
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
    if (dom.visStatus) dom.visStatus.textContent = "SPIN DIAL TO SCRUB";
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
    if (clamped > 0 && !requestBookAccess(state.currentBook)) {
      const bs = document.getElementById("beat-select");
      if (bs) bs.value = String(state.activeBeatIndex || 0);
      return;
    }

    renderActiveBeat(clamped, true);
    if (state.playbackMode === "mp3") {
      const dur = getTotalAudioDuration();
      const tl = getActiveTimeline(dur);
      const win = tl.beats[clamped] || state.beatWindows[clamped];
      const ratio = tl.totalSec > 0 ? win.start / tl.totalSec : 0;
      if (!applyMp3SeekRatio(ratio)) updateTimeUI(win.start, dur);
    } else {
      const win = state.beatWindows[clamped];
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
    if (dom.speedBtn) dom.speedBtn.textContent = `${speed}x`;
    safeWriteJSON(STORAGE_KEYS.speed, state.speedIndex);

    if (state.playbackMode === "mp3") dom.audioEl.playbackRate = speed;
    else if (state.isPlaying) speakBeat(state.activeBeatIndex);
  }

  function autoMarkCompleted(bookId) {
    const completed = safeReadJSON(STORAGE_KEYS.completed, []);
    const todayIso = new Date().toISOString().slice(0, 10);
    const listenDates = safeReadJSON(STORAGE_KEYS.listenDates, []);
    if (!listenDates.includes(todayIso)) {
      listenDates.push(todayIso);
      safeWriteJSON(STORAGE_KEYS.listenDates, listenDates);
    }
    if (!completed.includes(bookId)) {
      completed.push(bookId);
      safeWriteJSON(STORAGE_KEYS.completed, completed);
      const computed = computeLegacyStreak(completed);
      safeWriteJSON(STORAGE_KEYS.streakCount, Math.max(1, computed));
      safeWriteJSON(STORAGE_KEYS.lastCheckInDate, todayIso);
      refreshStatsUI();
    }
  }

  // Feature 2: Spatial Binaural Studio Soundscapes Shifting with Scroll
  function stopAmbienceAudio() {
    state.ambienceNodes.forEach((n) => {
      try { if (n.stop) n.stop(); n.disconnect(); } catch { /* ignore */ }
    });
    state.ambienceNodes = [];
    state.ambiencePanner = null;
    state.ambienceFilter = null;
  }

  function updateScrollSpatialPan() {
    if (!state.ambienceCtx || !state.ambiencePanner || !state.binauralEnabled) return;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    const pan = (ratio - 0.5) * 0.72; // -0.36 left -> +0.36 right
    try {
      state.ambiencePanner.pan.setTargetAtTime(pan, state.ambienceCtx.currentTime, 0.08);
      if (state.ambienceFilter) {
        const baseFreq = state.ambienceMode === "rain" ? 760 : (state.ambienceMode === "vinyl" ? 380 : 210);
        state.ambienceFilter.frequency.setTargetAtTime(baseFreq + ratio * 220, state.ambienceCtx.currentTime, 0.12);
      }
    } catch { /* ignore */ }
  }

  async function startAmbienceAudio(mode) {
    stopAmbienceAudio();
    if (mode === "off") return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        showToast("Web Audio is not supported in this browser.");
        return;
      }
      if (!state.ambienceCtx) state.ambienceCtx = new AudioCtx();
      const ctx = state.ambienceCtx;
      if (ctx.state === "suspended") await ctx.resume();

      const masterGain = ctx.createGain();
      const baseVol = Math.max(0.05, Number(state.ambienceVol || 0.28));
      masterGain.gain.value = baseVol;
      masterGain.connect(ctx.destination);
      state.ambienceGain = masterGain;

      const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (panner) {
        panner.connect(masterGain);
        state.ambiencePanner = panner;
      }
      const destNode = panner || masterGain;

      const sampleRate = ctx.sampleRate;
      const length = sampleRate * 4;
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);

      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        if (mode === "brown") {
          // Warm audible Brownian noise boosted for phone/laptop speakers
          lastOut = (lastOut + 0.032 * white) / 1.032;
          data[i] = Math.max(-0.9, Math.min(0.9, lastOut * 5.4));
        } else if (mode === "rain") {
          // Smooth rainfall body + crisp raindrop patters
          lastOut = (lastOut + 0.085 * white) / 1.085;
          const drop = Math.random() > 0.992 ? white * 0.42 : 0;
          data[i] = Math.max(-0.9, Math.min(0.9, lastOut * 2.9 + drop));
        } else if (mode === "vinyl") {
          // Analog tape warmth + authentic vinyl crackles & soft hum
          lastOut = (lastOut + 0.025 * white) / 1.025;
          const crackle = Math.random() > 0.9965 ? (Math.random() * 0.85 - 0.42) : 0;
          const hum = Math.sin((2 * Math.PI * 55 * i) / sampleRate) * 0.04;
          data[i] = Math.max(-0.9, Math.min(0.9, lastOut * 2.3 + crackle + hum));
        }
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      if (mode === "rain") {
        filter.type = "lowpass";
        filter.frequency.value = 1850;
      } else if (mode === "vinyl") {
        filter.type = "lowpass";
        filter.frequency.value = 1350;
      } else {
        filter.type = "lowpass";
        filter.frequency.value = 480;
      }
      state.ambienceFilter = filter;

      src.connect(filter);
      filter.connect(destNode);
      src.start(0);
      state.ambienceNodes.push(src, filter, masterGain);
      if (panner) state.ambienceNodes.push(panner);

      // Gentle 6 Hz Theta Binaural Focus Bed (174 Hz L / 180 Hz R)
      if (state.binauralEnabled && ctx.createChannelMerger) {
        const merger = ctx.createChannelMerger(2);
        const oscL = ctx.createOscillator();
        const oscR = ctx.createOscillator();
        const binGain = ctx.createGain();
        oscL.frequency.value = 174;
        oscR.frequency.value = 180;
        binGain.gain.value = 0.055;
        oscL.connect(merger, 0, 0);
        oscR.connect(merger, 0, 1);
        merger.connect(binGain);
        binGain.connect(masterGain);
        oscL.start(0);
        oscR.start(0);
        state.ambienceNodes.push(oscL, oscR, merger, binGain);
      }

      updateScrollSpatialPan();
    } catch {
      showToast("Spatial ambience unavailable in this browser.");
    }
  }

  function setAmbienceMode(mode) {
    state.ambienceMode = mode;
    document.querySelectorAll(".ambience-opt").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.ambience === mode);
    });
    dom.ambienceToggleBtn?.classList.toggle("active", mode !== "off");
    const labels = { off: "Soundscape Off", rain: "Library Rain On", vinyl: "Warm Vinyl On", brown: "Deep Brown On" };
    showToast(labels[mode] || "Soundscape updated");
    startAmbienceAudio(mode);
  }

  // Export Spark PNG Card
  function exportSparkCardPng(spark) {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#12100C";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const grad = ctx.createRadialGradient(840, 220, 40, 840, 220, 650);
    grad.addColorStop(0, "rgba(224, 176, 56, 0.24)");
    grad.addColorStop(1, "rgba(18, 16, 12, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "#E0B038";
    ctx.lineWidth = 3;
    ctx.strokeRect(56, 56, canvas.width - 112, canvas.height - 112);

    ctx.fillStyle = "#E0B038";
    ctx.font = "600 26px Consolas, monospace";
    ctx.fillText("VK SUMMARY · SAVED SPARK", 110, 145);

    ctx.fillStyle = "#F0E6D2";
    ctx.font = "italic 52px Georgia, serif";
    const words = `"${spark.insight}"`.split(" ");
    const lines = [];
    let line = "";
    const maxW = canvas.width - 220;
    for (const word of words) {
      const test = `${line} ${word}`.trim();
      if (ctx.measureText(test).width <= maxW || !line) line = test;
      else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);

    let y = 310;
    for (const l of lines.slice(0, 10)) {
      ctx.fillText(l, 110, y);
      y += 74;
    }

    ctx.strokeStyle = "rgba(240, 230, 210, 0.16)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(110, 1090);
    ctx.lineTo(canvas.width - 110, 1090);
    ctx.stroke();

    ctx.fillStyle = "#F0E6D2";
    ctx.font = "bold 34px Georgia, serif";
    ctx.fillText(spark.bookTitle, 110, 1155);

    ctx.fillStyle = "#B0A38B";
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
      empty.textContent = "Tap any sentence while listening to orbit it in your 3D Mind Palace and clip it here.";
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
            if (!requestBookAccess(targetBook)) return;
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
        if (!requestBookAccess(book)) return;
        renderBook(book);
        window.scrollTo({ top: 0, behavior: state.reducedMotion ? "auto" : "smooth" });
      });

      dom.archiveList.appendChild(item);
    });
  }

  // Feature 1: 3D WebGL "Mind Palace" Constellation
  function initWebGLPalace() {
    if (state.palaceGl) return true;
    const canvas = dom.palaceWebglCanvas;
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
    if (!gl) return false;

    const vsSrc = `
      attribute vec3 aPos;
      attribute vec4 aCol;
      attribute float aSize;
      varying vec4 vCol;
      void main() {
        gl_Position = vec4(aPos, 1.0);
        gl_PointSize = aSize;
        vCol = aCol;
      }
    `;
    const fsSrc = `
      precision mediump float;
      varying vec4 vCol;
      uniform float uIsPoint;
      void main() {
        if (uIsPoint > 0.5) {
          float d = distance(gl_PointCoord, vec2(0.5, 0.5));
          if (d > 0.5) discard;
          float glow = smoothstep(0.5, 0.08, d);
          gl_FragColor = vec4(vCol.rgb, vCol.a * glow);
        } else {
          gl_FragColor = vCol;
        }
      }
    `;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    state.palaceGl = gl;
    state.palaceProgram = {
      prog,
      posBuf: gl.createBuffer(),
      colBuf: gl.createBuffer(),
      sizeBuf: gl.createBuffer(),
      aPos: gl.getAttribLocation(prog, "aPos"),
      aCol: gl.getAttribLocation(prog, "aCol"),
      aSize: gl.getAttribLocation(prog, "aSize"),
      uIsPoint: gl.getUniformLocation(prog, "uIsPoint")
    };
    return true;
  }

  function buildMindPalaceGraph() {
    const books = state.books.slice(0, 8);
    const sparks = safeReadJSON(STORAGE_KEYS.sparks, []);
    const conceptMap = new Map();

    books.forEach((b) => {
      (b.mentalModels || [b.category]).forEach((m) => {
        if (!conceptMap.has(m)) conceptMap.set(m, []);
        conceptMap.get(m).push(b.id);
      });
    });

    const concepts = [...conceptMap.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 6)
      .map(([name]) => name);

    const nodes = [];
    const edges = [];
    const nodeById = new Map();

    // Central concept anchors in 3D sphere
    concepts.forEach((name, idx) => {
      const phi = Math.acos(1 - (2 * (idx + 0.5)) / Math.max(1, concepts.length));
      const theta = Math.PI * (1 + Math.sqrt(5)) * idx;
      const r = 0.52;
      const node = {
        id: `concept:${name}`,
        kind: "concept",
        label: name,
        x: r * Math.sin(phi) * Math.cos(theta),
        y: r * Math.cos(phi) * 0.75,
        z: r * Math.sin(phi) * Math.sin(theta),
        color: [0.92, 0.72, 0.25, 0.92],
        size: 16,
        concepts: [name]
      };
      nodes.push(node);
      nodeById.set(node.id, node);
    });

    // Book planets in outer 3D ring
    books.forEach((book, idx) => {
      const ang = (idx / Math.max(1, books.length)) * Math.PI * 2;
      const elev = Math.sin(idx * 1.7) * 0.45;
      const node = {
        id: `book:${book.id}`,
        kind: "book",
        label: book.title,
        book,
        x: Math.cos(ang) * 1.05,
        y: elev,
        z: Math.sin(ang) * 1.05,
        color: [0.96, 0.92, 0.84, 1.0],
        size: 24,
        concepts: book.mentalModels || []
      };
      nodes.push(node);
      nodeById.set(node.id, node);

      (book.mentalModels || []).forEach((m) => {
        const cNode = nodeById.get(`concept:${m}`);
        if (cNode) edges.push([node, cNode, m]);
      });
    });

    // Saved Sparks physically orbiting their parent Book Planet
    sparks.slice(0, 14).forEach((spark, idx) => {
      const parent = nodeById.get(`book:${spark.bookId}`);
      if (!parent) return;
      const node = {
        id: `spark:${spark.key}`,
        kind: "spark",
        label: spark.insight.slice(0, 26) + (spark.insight.length > 26 ? "…" : ""),
        spark,
        parent,
        orbitRadius: 0.26 + (idx % 3) * 0.07,
        orbitSpeed: 0.0007 + (idx % 4) * 0.00025,
        orbitPhase: idx * 1.35,
        x: parent.x,
        y: parent.y,
        z: parent.z,
        color: [0.94, 0.75, 0.24, 0.95],
        size: 12,
        concepts: parent.concepts
      };
      nodes.push(node);
      edges.push([node, parent, null]);
    });

    state.palaceNodes = nodes;
    state.palaceEdges = edges;

    // Render Concept Filter Chips + HUD buttons
    dom.constellationLegend.replaceChildren();
    concepts.forEach((name) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `concept-chip${state.selectedConcept === name ? " active" : ""}`;
      chip.textContent = `${name} (${conceptMap.get(name).length})`;
      chip.addEventListener("click", () => {
        state.selectedConcept = state.selectedConcept === name ? null : name;
        buildMindPalaceGraph();
      });
      dom.constellationLegend.appendChild(chip);
    });

    dom.palaceHud.replaceChildren();
    state.palaceHudMap.clear();
    nodes.forEach((n) => {
      if (n.kind === "concept") return;
      const tag = document.createElement("button");
      tag.type = "button";
      tag.className = `palace-node-tag${n.kind === "spark" ? " is-spark" : ""}`;
      tag.textContent = n.label;
      tag.addEventListener("click", () => {
        dom.archiveDialog.close();
        if (n.kind === "book") {
          if (!requestBookAccess(n.book)) return;
          renderBook(n.book);
        } else if (n.kind === "spark") {
          const target = state.books.find((b) => b.id === n.spark.bookId);
          if (target && state.currentBook?.id !== target.id) {
            if (!requestBookAccess(target)) return;
            renderBook(target);
          }
          if (state.playbackMode === "mp3") {
            applyMp3SeekRatio((n.spark.timestampSec || 0) / Math.max(1, getTotalAudioDuration()));
            startPlayback();
          } else {
            jumpToBeat(n.spark.beatIndex || 0, true);
          }
        }
      });
      dom.palaceHud.appendChild(tag);
      state.palaceHudMap.set(n.id, tag);
    });
  }

  function project3D(x, y, z) {
    const cy = Math.cos(state.palaceCamYaw);
    const sy = Math.sin(state.palaceCamYaw);
    const cp = Math.cos(state.palaceCamPitch);
    const sp = Math.sin(state.palaceCamPitch);

    const rx = x * cy - z * sy;
    const rz1 = x * sy + z * cy;
    const ry = y * cp - rz1 * sp;
    const rz = y * sp + rz1 * cp;

    const camDist = 2.9 / state.palaceZoom;
    const denom = Math.max(0.4, camDist + rz);
    const scale = 2.15 / denom;
    return { ndcX: rx * scale * 0.62, ndcY: ry * scale, depth: denom, scale };
  }

  function renderMindPalaceLoop(ts) {
    if (!dom.archiveDialog.open || dom.archivePalacePane.classList.contains("hidden")) {
      state.palaceRafId = null;
      return;
    }

    if (!state.reducedMotion) {
      state.palaceCamYaw += 0.0018;
    }

    state.palaceNodes.forEach((n) => {
      if (n.kind === "spark" && n.parent) {
        const a = n.orbitPhase + (state.reducedMotion ? 0 : ts * n.orbitSpeed);
        n.x = n.parent.x + Math.cos(a) * n.orbitRadius;
        n.y = n.parent.y + Math.sin(a * 1.4) * (n.orbitRadius * 0.45);
        n.z = n.parent.z + Math.sin(a) * n.orbitRadius;
      }
      n.proj = project3D(n.x, n.y, n.z);
    });

    if (initWebGLPalace()) {
      const gl = state.palaceGl;
      const p = state.palaceProgram;
      const isPaper = state.theme === "paper";
      const edgeRgb = isPaper ? [0.6, 0.4, 0.03] : [0.88, 0.69, 0.22];
      const bookRgb = isPaper ? [0.14, 0.11, 0.08] : [0.96, 0.92, 0.84];
      const conceptRgb = isPaper ? [0.6, 0.4, 0.03] : [0.92, 0.72, 0.25];
      const sparkRgb = isPaper ? [0.76, 0.45, 0.04] : [0.95, 0.79, 0.3];

      gl.viewport(0, 0, dom.palaceWebglCanvas.width, dom.palaceWebglCanvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      // Draw Magnetic Edges
      const linePos = [];
      const lineCol = [];
      state.palaceEdges.forEach(([a, b, concept]) => {
        const highlighted = !state.selectedConcept || (concept && state.selectedConcept === concept) ||
          (a.concepts && a.concepts.includes(state.selectedConcept));
        const alpha = highlighted ? (state.selectedConcept ? 0.82 : 0.42) : 0.1;
        linePos.push(a.proj.ndcX, a.proj.ndcY, 0, b.proj.ndcX, b.proj.ndcY, 0);
        lineCol.push(edgeRgb[0], edgeRgb[1], edgeRgb[2], alpha, edgeRgb[0], edgeRgb[1], edgeRgb[2], alpha);
      });

      if (linePos.length) {
        gl.uniform1f(p.uIsPoint, 0.0);
        gl.bindBuffer(gl.ARRAY_BUFFER, p.posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(linePos), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(p.aPos);
        gl.vertexAttribPointer(p.aPos, 3, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, p.colBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lineCol), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(p.aCol);
        gl.vertexAttribPointer(p.aCol, 4, gl.FLOAT, false, 0, 0);

        gl.disableVertexAttribArray(p.aSize);
        gl.vertexAttrib1f(p.aSize, 1.0);
        gl.drawArrays(gl.LINES, 0, linePos.length / 3);
      }

      // Draw 3D Nodes
      const ptPos = [];
      const ptCol = [];
      const ptSize = [];
      state.palaceNodes.forEach((n) => {
        const active = !state.selectedConcept || (n.concepts && n.concepts.includes(state.selectedConcept));
        const rgb = n.kind === "book" ? bookRgb : (n.kind === "spark" ? sparkRgb : conceptRgb);
        ptPos.push(n.proj.ndcX, n.proj.ndcY, 0);
        ptCol.push(rgb[0], rgb[1], rgb[2], active ? 1.0 : 0.22);
        ptSize.push(n.size * n.proj.scale * 1.65);
      });

      gl.uniform1f(p.uIsPoint, 1.0);
      gl.bindBuffer(gl.ARRAY_BUFFER, p.posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ptPos), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(p.aPos);
      gl.vertexAttribPointer(p.aPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, p.colBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ptCol), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(p.aCol);
      gl.vertexAttribPointer(p.aCol, 4, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, p.sizeBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ptSize), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(p.aSize);
      gl.vertexAttribPointer(p.aSize, 1, gl.FLOAT, false, 0, 0);

      gl.drawArrays(gl.POINTS, 0, state.palaceNodes.length);
    }

    // Update interactive HTML HUD tag coordinates
    state.palaceNodes.forEach((n) => {
      const tag = state.palaceHudMap.get(n.id);
      if (!tag || !n.proj) return;
      const leftPct = (n.proj.ndcX * 0.5 + 0.5) * 100;
      const topPct = (-n.proj.ndcY * 0.5 + 0.5) * 100;
      tag.style.left = `${leftPct.toFixed(1)}%`;
      tag.style.top = `${topPct.toFixed(1)}%`;
      tag.style.zIndex = String(Math.round(100 - n.proj.depth * 10));
      const active = !state.selectedConcept || (n.concepts && n.concepts.includes(state.selectedConcept));
      tag.classList.toggle("is-dimmed", !active);
    });

    state.palaceRafId = window.requestAnimationFrame(renderMindPalaceLoop);
  }

  function bindMindPalaceOrbit() {
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    dom.palaceWebglCanvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      dom.palaceWebglCanvas.setPointerCapture(e.pointerId);
    });

    dom.palaceWebglCanvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      state.palaceCamYaw += dx * 0.008;
      state.palaceCamPitch = Math.max(-1.1, Math.min(1.1, state.palaceCamPitch + dy * 0.008));
    });

    const stopOrbit = () => { dragging = false; };
    dom.palaceWebglCanvas.addEventListener("pointerup", stopOrbit);
    dom.palaceWebglCanvas.addEventListener("pointercancel", stopOrbit);
    dom.palaceWebglCanvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      state.palaceZoom = Math.max(0.65, Math.min(1.65, state.palaceZoom - e.deltaY * 0.001));
    }, { passive: false });
  }

  // 24-Hour Spaced-Repetition Streak Gate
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
    safeWriteJSON(STORAGE_KEYS.lastCheckInDate, new Date().toISOString().slice(0, 10));
    if (incrementStreak) {
      const current = Number(safeReadJSON(STORAGE_KEYS.streakCount, 0)) || 0;
      safeWriteJSON(STORAGE_KEYS.streakCount, current + 1);
      refreshStatsUI();
      showToast("Journal aged & streak ignited!");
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
      } catch { /* default newest */ }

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
    dom.speedBtn?.addEventListener("click", cycleSpeed);
    dom.retryLoadBtn.addEventListener("click", loadBooks);

    dom.prevBeatBtn.addEventListener("click", () => jumpToBeat(state.activeBeatIndex - 1, state.isPlaying));
    dom.nextBeatBtn.addEventListener("click", () => jumpToBeat(state.activeBeatIndex + 1, state.isPlaying));

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll(".sensory-pill").forEach((btn) => {
      btn.addEventListener("click", () => setSensoryState(btn.dataset.sensory));
    });

    dom.deckFlipBtn?.addEventListener("click", flipDeckCard);
    dom.deckAgainBtn?.addEventListener("click", () => swipeDeckCard("left"));
    dom.deckGotBtn?.addEventListener("click", () => swipeDeckCard("right"));
    bindDeckGestures();
    bindVinylDial();
    bindMindPalaceOrbit();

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

    dom.ambienceToggleBtn?.addEventListener("click", () => dom.ambiencePopover.classList.toggle("hidden"));
    dom.closeAmbienceBtn.addEventListener("click", () => dom.ambiencePopover.classList.add("hidden"));
    document.querySelectorAll(".ambience-opt").forEach((btn) => {
      btn.addEventListener("click", () => setAmbienceMode(btn.dataset.ambience));
    });
    dom.binauralToggle.addEventListener("change", (e) => {
      state.binauralEnabled = Boolean(e.target.checked);
      if (state.ambienceMode !== "off") startAmbienceAudio(state.ambienceMode);
    });
    dom.ambienceVolume.addEventListener("input", (e) => {
      state.ambienceVol = Number(e.target.value);
      if (state.ambienceGain) state.ambienceGain.gain.value = state.ambienceVol;
    });

    window.addEventListener("scroll", updateScrollSpatialPan, { passive: true });

    dom.libViewPalace.addEventListener("click", () => {
      dom.libViewPalace.classList.add("active");
      dom.libViewGrid.classList.remove("active");
      dom.archivePalacePane.classList.remove("hidden");
      dom.archiveGridPane.classList.add("hidden");
      buildMindPalaceGraph();
      window.cancelAnimationFrame(state.palaceRafId);
      state.palaceRafId = window.requestAnimationFrame(renderMindPalaceLoop);
    });

    dom.libViewGrid.addEventListener("click", () => {
      dom.libViewGrid.classList.add("active");
      dom.libViewPalace.classList.remove("active");
      dom.archiveGridPane.classList.remove("hidden");
      dom.archivePalacePane.classList.add("hidden");
      window.cancelAnimationFrame(state.palaceRafId);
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

      if (dur > 0 && cur / dur >= 0.85) autoMarkCompleted(state.currentBook.id);

      const wholeSec = Math.floor(cur);
      if (wholeSec !== lastProgressSaveSec) {
        lastProgressSaveSec = wholeSec;
        savePlaybackProgressNow(cur);
        if (wholeSec % 4 === 0) updateMediaSessionState(state.isPlaying ? "playing" : "paused");
      }
    });

    dom.audioEl.addEventListener("seeked", () => savePlaybackProgressNow());

    dom.audioEl.addEventListener("ended", () => {
      if (state.currentBook) {
        savePlaybackProgressNow(getTotalAudioDuration());
        autoMarkCompleted(state.currentBook.id);
      }
      pausePlayback();
      showToast("Finished today's edition!");
    });

    dom.themeToggleBtn.addEventListener("click", () => {
      const nextIdx = (THEMES.indexOf(state.theme) + 1) % THEMES.length;
      applyTheme(THEMES[nextIdx]);
    });

    dom.openArchiveBtn.addEventListener("click", () => {
      renderArchiveList("");
      dom.archiveDialog.showModal();
      if (!dom.archivePalacePane.classList.contains("hidden")) {
        buildMindPalaceGraph();
        window.cancelAnimationFrame(state.palaceRafId);
        state.palaceRafId = window.requestAnimationFrame(renderMindPalaceLoop);
      }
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

    document.getElementById("footer-privacy-btn")?.addEventListener("click", () => {
      dom.privacyStatusMsg.textContent = "";
      dom.privacyDialog.showModal();
    });

    document.getElementById("footer-archive-btn")?.addEventListener("click", () => {
      dom.openArchiveBtn.click();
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
      if (!dlg) return;
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg) dlg.close();
      });
    });
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let reloaded = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (hadController && !reloaded) {
          reloaded = true;
          window.location.reload();
        }
      });
      navigator.serviceWorker.register("./sw.js").then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
    }
  }

  function init() {
    applyTheme(safeReadJSON(STORAGE_KEYS.theme, "midnight"));
    setSensoryState(safeReadJSON(STORAGE_KEYS.sensory, "aura"));
    const savedSpeedIdx = safeReadJSON(STORAGE_KEYS.speed, 0);
    if (Number.isInteger(savedSpeedIdx) && savedSpeedIdx >= 0 && savedSpeedIdx < SPEEDS.length) {
      state.speedIndex = savedSpeedIdx;
      if (dom.speedBtn) dom.speedBtn.textContent = `${SPEEDS[savedSpeedIdx]}x`;
    }
    bindEvents();
    registerServiceWorker();
    loadBooks();
  }

  init();

  function formatSpeedLabel(speed) {
    return `${speed}x`;
  }

  /* Reusable 1-Book Free Entitlement Gate & Editorial Upgrade Modal */
  const ENTITLEMENT_KEY = "vk_entitlement_v1";
  const FREE_BOOK_CAP = 1;

  function readEntitlementState() {
    const fallback = {
      userId: `vk_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`,
      tier: "free",
      status: "active",
      unlimitedAccess: false,
      foundingBadge: false,
      foundingSpotNumber: null,
      unlockedBookIds: [],
      expiresAt: null,
    };
    const stored = safeReadJSON(ENTITLEMENT_KEY, null);
    if (!stored || typeof stored !== "object") {
      safeWriteJSON(ENTITLEMENT_KEY, fallback);
      return fallback;
    }
    return { ...fallback, ...stored };
  }

  function getIstWeekWindow() {
    const istNow = new Date(Date.now() + 5.5 * 3600 * 1000);
    const day = istNow.getUTCDay();
    const offsetToMon = day === 0 ? -6 : 1 - day;
    const monday = new Date(istNow);
    monday.setUTCDate(istNow.getUTCDate() + offsetToMon);
    const friday = new Date(monday);
    friday.setUTCDate(monday.getUTCDate() + 4);
    const fmt = (d) => d.toISOString().slice(0, 10);
    return { isWeekday: day >= 1 && day <= 5, mondayStr: fmt(monday), fridayStr: fmt(friday) };
  }

  function hasProEntitlement(ent) {
    if (!ent) return false;
    if (ent.tier === "founding_lifetime" && ent.status === "active") return true;
    if (ent.tier === "annual" && ent.status === "active") {
      if (!ent.expiresAt) return true;
      return Date.parse(ent.expiresAt) > Date.now();
    }
    if (ent.tier === "weekly" && ent.status === "active") {
      if (!ent.expiresAt) return true;
      return Date.parse(ent.expiresAt) > Date.now();
    }
    return Boolean(ent.unlimitedAccess);
  }

  function isWeeklyRestrictedBook(ent, book) {
    if (!ent || ent.tier !== "weekly" || ent.status !== "active") return null;
    const win = getIstWeekWindow();
    if (!win.isWeekday) {
      return "Weekly Pass is active Mon–Fri only. Upgrade to Annual Pro or Lifetime for Saturday/Sunday access.";
    }
    const bDate = typeof book?.date === "string" ? book.date.slice(0, 10) : "";
    if (bDate && (bDate < win.mondayStr || bDate > win.fridayStr)) {
      return "Weekly Pass includes this week's books only. Past weeks expire automatically—upgrade for the full archive.";
    }
    return null;
  }

  function syncEntitlementBadgeUI() {
    const ent = readEntitlementState();
    const badgeEl = document.getElementById("menu-tier-badge");
    const unamePill = document.getElementById("menu-username-pill");
    const profileBadge = document.getElementById("profile-plan-badge");
    const profileMeta = document.getElementById("profile-plan-meta");
    const profileInput = document.getElementById("profile-username-input");
    const upgradeInput = document.getElementById("upgrade-username-input");
    const profileUpgradeBtn = document.getElementById("profile-upgrade-btn");

    const proActive = hasProEntitlement(ent);
    if (badgeEl) {
      if (ent.foundingBadge) badgeEl.textContent = "★ FOUNDING";
      else if (proActive) badgeEl.textContent = "PRO";
      else badgeEl.textContent = "FREE";
    }
    if (unamePill) {
      unamePill.textContent = ent.username ? `@${ent.username}` : "Set Username";
    }
    if (profileInput && ent.username && !profileInput.value) profileInput.value = ent.username;
    if (upgradeInput && ent.username && !upgradeInput.value) upgradeInput.value = ent.username;

    if (profileBadge) {
      if (ent.foundingBadge) {
        profileBadge.textContent = `★ FOUNDING LISTENER${ent.foundingSpotNumber ? ` #${ent.foundingSpotNumber}` : ""}`;
      } else if (proActive) {
        profileBadge.textContent = `PRO · ${String(ent.tier || "active").toUpperCase()}`;
      } else {
        const used = Array.isArray(ent.unlockedBookIds) ? ent.unlockedBookIds.length : 0;
        profileBadge.textContent = `FREE TIER · ${Math.min(used, 1)} / 1 BOOK USED`;
      }
    }
    if (profileMeta) {
      if (ent.foundingBadge) {
        profileMeta.textContent = "Lifetime Pro active across all daily and past audio editions.";
      } else if (proActive) {
        profileMeta.textContent = ent.expiresAt
          ? `Active until ${new Date(ent.expiresAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}.`
          : "Pro membership active.";
      } else {
        profileMeta.textContent = "Includes today's 1 free edition. Upgrade anytime for past editions & archive.";
      }
    }
    if (profileUpgradeBtn) {
      profileUpgradeBtn.classList.toggle("hidden", Boolean(proActive));
    }
  }

  async function claimUsernameOnServer(rawName, statusEl = null) {
    const clean = String(rawName || "").trim().replace(/^@+/, "");
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(clean)) {
      const msg = "Username must be 3–20 characters (letters, numbers, or _).";
      if (statusEl) {
        statusEl.textContent = msg;
        statusEl.style.color = "var(--danger, #e06c75)";
      }
      throw new Error(msg);
    }

    const ent = readEntitlementState();
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: ent.userId, username: clean }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      const msg = data.error || "This username is already taken. Please choose another.";
      if (statusEl) {
        statusEl.textContent = msg;
        statusEl.style.color = "var(--danger, #e06c75)";
      }
      throw new Error(msg);
    }

    const updated = {
      ...ent,
      ...data.profile,
      username: data.profile.username,
      unlimitedAccess: Boolean(data.profile.isPro),
    };
    safeWriteJSON(ENTITLEMENT_KEY, updated);
    const profileInput = document.getElementById("profile-username-input");
    const upgradeInput = document.getElementById("upgrade-username-input");
    if (profileInput) profileInput.value = data.profile.username;
    if (upgradeInput) upgradeInput.value = data.profile.username;
    syncEntitlementBadgeUI();

    if (statusEl) {
      statusEl.textContent = `Saved unique username @${data.profile.username}`;
      statusEl.style.color = "var(--accent)";
    }
    return data.profile.username;
  }

  // Profile Modal Setup & Wiring
  const profileDlg = document.getElementById("profile-dialog");
  document.getElementById("open-profile-btn")?.addEventListener("click", () => {
    syncEntitlementBadgeUI();
    const msgEl = document.getElementById("profile-status-msg");
    if (msgEl) msgEl.textContent = "";
    if (profileDlg && typeof profileDlg.showModal === "function") {
      profileDlg.showModal();
      profileDlg.scrollTop = 0;
    }
  });
  document.getElementById("profile-upgrade-btn")?.addEventListener("click", () => {
    profileDlg?.close();
    openUpgradeModal(state.currentBook);
  });
  document.getElementById("profile-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("profile-username-input");
    const statusEl = document.getElementById("profile-status-msg");
    const btn = document.getElementById("profile-save-btn");
    if (btn) btn.disabled = true;
    try {
      await claimUsernameOnServer(input?.value || "", statusEl);
    } catch { /* error shown in statusEl */ } finally {
      if (btn) btn.disabled = false;
    }
  });
  if (profileDlg && !("closedBy" in HTMLDialogElement.prototype)) {
    const out = (ev) => {
      const r = profileDlg.getBoundingClientRect();
      return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    };
    let downOut = false;
    profileDlg.addEventListener("pointerdown", (ev) => { downOut = out(ev); });
    profileDlg.addEventListener("pointerup", (ev) => { if (downOut && out(ev)) profileDlg.close(); });
  }
  profileDlg?.addEventListener("close", () => { profileDlg.returnValue = ""; });

  let pendingBlockedBookForPay = null;

  function loadRazorpaySdkForModal() {
    if (window.Razorpay) return Promise.resolve(true);
    return new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.body.appendChild(s);
    });
  }

  function openUpgradeModal(blockedBook) {
    pendingBlockedBookForPay = blockedBook || null;
    const archiveDlg = document.getElementById("archive-dialog");
    if (archiveDlg?.open) archiveDlg.close();
    const dlg = document.getElementById("upgrade-dialog");
    const titleEl = document.getElementById("upgrade-blocked-title");
    const errEl = document.getElementById("upgrade-error-msg");
    if (errEl) errEl.classList.add("hidden");
    if (titleEl) {
      titleEl.textContent = blockedBook?.title ? `"${blockedBook.title}"` : "unlimited editions";
    }
    if (dlg && typeof dlg.showModal === "function") {
      dlg.showModal();
    } else {
      window.location.href = "pricing.html";
    }
  }

  async function launchModalRazorpayCheckout(tierId, triggerBtn = null) {
    const errEl = document.getElementById("upgrade-error-msg");
    if (errEl) errEl.classList.add("hidden");
    let ent = readEntitlementState();

    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.style.opacity = "0.7";
    }

    try {
      const uInput = document.getElementById("upgrade-username-input");
      const rawName = uInput ? uInput.value.trim() : (ent.username || "");
      const verifiedUsername = await claimUsernameOnServer(rawName);
      ent = readEntitlementState();

      const [loaded, orderRes] = await Promise.all([
        loadRazorpaySdkForModal(),
        fetch("/api/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tierId, userId: ent.userId, username: verifiedUsername }),
        }),
      ]);
      if (!loaded) throw new Error("Could not load Razorpay Checkout.");
      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.ok) {
        throw new Error(orderData.error || "Unable to start Razorpay checkout.");
      }

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        name: "VK Summary",
        description: orderData.planName,
        ...(orderData.mode === "subscription"
          ? { subscription_id: orderData.subscriptionId }
          : { order_id: orderData.orderId, amount: orderData.amountPaise, currency: orderData.currency || "INR" }),
        theme: { color: "#e0b038" },
        handler: async (resp) => {
          try {
            const verifyRes = await fetch("/api/verify-payment", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ tierId, userId: ent.userId, username: ent.username || verifiedUsername, ...resp }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData.ok) throw new Error(verifyData.error || "Payment verification failed.");

            const nextEnt = {
              ...ent,
              ...(verifyData.entitlement || {}),
              isPro: true,
              unlimitedAccess: true,
              status: "active",
            };
            safeWriteJSON(ENTITLEMENT_KEY, nextEnt);
            syncEntitlementBadgeUI();
            document.getElementById("upgrade-dialog")?.close();
            showToast(`Unlocked ${orderData.planName}!`);

            if (pendingBlockedBookForPay) {
              const b = pendingBlockedBookForPay;
              pendingBlockedBookForPay = null;
              renderBook(b);
              startPlayback();
            }
          } catch (vErr) {
            if (errEl) {
              errEl.textContent = vErr.message;
              errEl.classList.remove("hidden");
            }
            document.getElementById("upgrade-dialog")?.showModal();
          }
        },
      });
      rzp.on("payment.failed", (fail) => {
        if (errEl) {
          errEl.textContent = fail?.error?.description || "Payment failed. Try another method.";
          errEl.classList.remove("hidden");
        }
        document.getElementById("upgrade-dialog")?.showModal();
      });
      // Close native <dialog> top-layer so Razorpay Checkout appears in front
      document.getElementById("upgrade-dialog")?.close();
      rzp.open();
    } catch (err) {
      if (errEl) {
        errEl.textContent = err.message || "Checkout unavailable.";
        errEl.classList.remove("hidden");
      }
      showToast(err.message || "Checkout unavailable.");
    } finally {
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.style.opacity = "";
      }
    }
  }

  const upgradeDlgEl = document.getElementById("upgrade-dialog");
  upgradeDlgEl?.addEventListener("click", (e) => {
    if (e.target === upgradeDlgEl) {
      upgradeDlgEl.close();
      return;
    }
    const tierBtn = e.target.closest("[data-upgrade-tier]");
    if (tierBtn && tierBtn.dataset.upgradeTier) {
      launchModalRazorpayCheckout(tierBtn.dataset.upgradeTier, tierBtn);
    }
  });

  function syncBookListenWithServer(userId, bookId) {
    fetch("/api/entitlement", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, bookId, bookDate: state.currentBook?.date || "" }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.ok) return;
        const cur = readEntitlementState();
        safeWriteJSON(ENTITLEMENT_KEY, {
          ...cur,
          username: data.username || cur.username || null,
          tier: data.tier || cur.tier,
          isPro: Boolean(data.isPro),
          unlimitedAccess: Boolean(data.isPro),
          unlockedBookIds: Array.isArray(data.allowedBookIds) ? data.allowedBookIds : cur.unlockedBookIds,
        });
        syncEntitlementBadgeUI();
        if (data.allowed === false) {
          pausePlayback();
          openUpgradeModal(state.currentBook);
        }
      })
      .catch(() => {});
  }

  function requestBookAccess(book) {
    const bookId = typeof book === "string" ? book : book?.id;
    if (!bookId) return true;
    const ent = readEntitlementState();

    // Enforce Mon-Fri + current-week-only rule on Weekly Pass
    const weeklyBlockMsg = isWeeklyRestrictedBook(ent, typeof book === "object" ? book : null);
    if (weeklyBlockMsg) {
      showToast(weeklyBlockMsg);
      openUpgradeModal(typeof book === "object" ? book : { id: bookId });
      return false;
    }

    if (hasProEntitlement(ent)) return true;

    const list = Array.isArray(ent.unlockedBookIds) ? ent.unlockedBookIds : [];
    if (list.includes(bookId)) {
      syncBookListenWithServer(ent.userId, bookId);
      return true;
    }

    if (list.length < FREE_BOOK_CAP) {
      ent.unlockedBookIds = [...list, bookId];
      safeWriteJSON(ENTITLEMENT_KEY, ent);
      syncBookListenWithServer(ent.userId, bookId);
      return true;
    }

    openUpgradeModal(typeof book === "object" ? book : { id: bookId });
    return false;
  }

  syncEntitlementBadgeUI();
  (() => {
    const ent = readEntitlementState();
    fetch(`/api/entitlement?userId=${encodeURIComponent(ent.userId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.ok) return;
        safeWriteJSON(ENTITLEMENT_KEY, {
          ...ent,
          username: data.username || ent.username || null,
          tier: data.tier || ent.tier,
          status: data.status || ent.status,
          isPro: Boolean(data.isPro),
          unlimitedAccess: Boolean(data.isPro),
          foundingBadge: Boolean(data.foundingBadge),
          foundingSpotNumber: data.foundingSpotNumber || ent.foundingSpotNumber,
          unlockedBookIds: Array.isArray(data.allowedBookIds) && data.allowedBookIds.length
            ? data.allowedBookIds
            : ent.unlockedBookIds,
          expiresAt: data.expiresAt || ent.expiresAt,
        });
        syncEntitlementBadgeUI();
      })
      .catch(() => {});
  })();
  fetch("/api/public-config", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((cfg) => {
      if (!cfg?.foundingListener) return;
      const fl = cfg.foundingListener;
      const left = Math.max(0, Number(fl.remainingSpots ?? 100));
      const priceInr = Number(fl.currentAmountInr || 1999);
      const badge = document.getElementById("upgrade-spots-badge");
      if (badge) badge.textContent = left > 0 ? `${fl.tierLabel || "Spots 1–25"} · ${left}/100 Left` : "Sold Out";
      const priceEl = document.getElementById("upgrade-lifetime-price");
      if (priceEl) priceEl.textContent = left > 0 ? `₹${priceInr.toLocaleString("en-IN")}` : "Sold Out";
      const link = document.getElementById("upgrade-lifetime-link");
      if (link && left <= 0) {
        link.style.opacity = "0.5";
        link.style.pointerEvents = "none";
      }
    })
    .catch(() => {});

  /* Expandable Floating Glass Audio Capsule Controls */
  const capsuleToggleBtn = document.getElementById("capsule-toggle-btn");
  const capsuleMetaTrigger = document.getElementById("capsule-meta-trigger");
  const toggleCapsuleExpanded = () => {
    if (!dom.audioDock) return;
    const expanded = dom.audioDock.classList.toggle("is-expanded");
    capsuleToggleBtn?.setAttribute("aria-expanded", String(expanded));
    capsuleToggleBtn?.setAttribute("aria-label", expanded ? "Collapse audio player controls" : "Expand audio player controls");
  };
  capsuleToggleBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleCapsuleExpanded();
  });
  capsuleMetaTrigger?.addEventListener("click", toggleCapsuleExpanded);

  const ttsToggleBtn = document.getElementById("tts-toggle-btn");
  const syncTtsPill = () => {
    if (!ttsToggleBtn) return;
    const isTts = state.playbackMode === "speech";
    ttsToggleBtn.classList.toggle("active", isTts);
    ttsToggleBtn.setAttribute("aria-pressed", String(isTts));
    const statusEl = document.getElementById("capsule-status");
    if (statusEl) {
      const modeLabel = isTts ? "Voice TTS" : "Studio MP3";
      statusEl.textContent = `${state.isPlaying ? "Playing" : "Paused"} · ${modeLabel}`;
    }
  };
  ttsToggleBtn?.addEventListener("click", () => {
    if (!state.currentBook) return;
    const wasPlaying = state.isPlaying;
    const hasMp3 = Boolean(sanitizeRelativeAsset(state.currentBook.audioUrl || ""));
    if (state.playbackMode === "mp3") {
      if (!("speechSynthesis" in window)) {
        showToast("Voice TTS not supported in this browser.");
        return;
      }
      if (wasPlaying) dom.audioEl.pause();
      state.playbackMode = "speech";
      showToast("Switched to Voice TTS");
    } else if (hasMp3) {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        window.clearInterval(state.speechTicker);
      }
      state.playbackMode = "mp3";
      showToast("Switched to Studio MP3");
    } else {
      showToast("Only Voice TTS is available for this edition.");
      return;
    }
    syncTtsPill();
    if (wasPlaying) startPlayback();
  });

  const focusToggleBtn = document.getElementById("focus-toggle-btn");
  focusToggleBtn?.addEventListener("click", () => {
    const next = state.sensory === "focus" ? "aura" : "focus";
    setSensoryState(next);
    showToast(next === "focus" ? "Focus mode enabled" : "Focus mode off");
  });

  const openRecallModal = () => {
    const dlg = document.getElementById("recall-dialog");
    if (dlg && typeof dlg.showModal === "function") dlg.showModal();
  };
  document.getElementById("open-recall-btn")?.addEventListener("click", openRecallModal);
  document.getElementById("inline-recall-btn")?.addEventListener("click", openRecallModal);

  /* ==========================================================================
     ULTRA-MINIMALIST READER WIRING
     ========================================================================== */
  const menuBtn = document.getElementById("quiet-menu-btn");
  const menuDropdown = document.getElementById("quiet-menu-dropdown");
  if (menuBtn && menuDropdown) {
    menuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isHidden = menuDropdown.classList.toggle("hidden");
      menuBtn.setAttribute("aria-expanded", String(!isHidden));
    });
    document.addEventListener("click", (e) => {
      if (!menuDropdown.contains(e.target) && e.target !== menuBtn) {
        menuDropdown.classList.add("hidden");
        menuBtn.setAttribute("aria-expanded", "false");
      }
    });
    menuDropdown.querySelectorAll("button, a").forEach((item) => {
      item.addEventListener("click", () => {
        if (!item.classList.contains("theme-cycle-btn")) {
          menuDropdown.classList.add("hidden");
          menuBtn.setAttribute("aria-expanded", "false");
        }
      });
    });
  }

  const menuAmbienceBtn = document.getElementById("menu-ambience-btn");
  const ambiencePopover = document.getElementById("ambience-popover");
  if (menuAmbienceBtn && ambiencePopover) {
    menuAmbienceBtn.addEventListener("click", () => {
      ambiencePopover.classList.toggle("hidden");
    });
  }

  const menuBuyBtn = document.getElementById("menu-buy-btn");
  const buySection = document.getElementById("buy-section");
  if (menuBuyBtn && buySection) {
    menuBuyBtn.addEventListener("click", () => {
      buySection.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  const beatSelect = document.getElementById("beat-select");
  const beatDotsRail = document.getElementById("beat-dots-rail");
  const phaseEl = document.getElementById("active-beat-phase");
  const titleEl = document.getElementById("active-beat-title");
  if (beatSelect && titleEl) {
    const syncBeatSelect = () => {
      const book = state?.currentBook;
      if (!book?.beats?.length) return;
      const activeIdx = Number(state.activeBeatIndex || 0);
      if (beatSelect.dataset.bookId !== book.id || beatSelect.options.length !== book.beats.length) {
        beatSelect.dataset.bookId = book.id;
        beatSelect.innerHTML = "";
        book.beats.forEach((b, idx) => {
          const opt = document.createElement("option");
          opt.value = String(idx);
          opt.textContent = `0${idx + 1} · ${b.title}`;
          beatSelect.appendChild(opt);
        });

        if (beatDotsRail) {
          beatDotsRail.replaceChildren();
          book.beats.forEach((b, idx) => {
            const dotBtn = document.createElement("button");
            dotBtn.type = "button";
            dotBtn.className = "beat-dot-btn";
            dotBtn.dataset.beatDot = String(idx);
            dotBtn.textContent = `0${idx + 1}`;
            dotBtn.setAttribute("aria-label", `Chapter ${idx + 1}: ${b.title}`);
            dotBtn.title = b.title;
            dotBtn.addEventListener("click", () => {
              if (typeof jumpToBeat === "function") {
                jumpToBeat(idx, state.isPlaying);
              }
            });
            beatDotsRail.appendChild(dotBtn);
          });
        }
      }
      beatSelect.value = String(activeIdx);
      if (beatDotsRail) {
        beatDotsRail.querySelectorAll(".beat-dot-btn").forEach((btn, idx) => {
          btn.classList.toggle("is-active", idx === activeIdx);
          btn.classList.toggle("is-done", idx < activeIdx);
          btn.setAttribute("aria-current", idx === activeIdx ? "step" : "false");
        });
      }
    };

    beatSelect.addEventListener("change", () => {
      const idx = Number(beatSelect.value);
      if (Number.isFinite(idx) && typeof jumpToBeat === "function") {
        jumpToBeat(idx, state.isPlaying);
      }
    });

    const observer = new MutationObserver(syncBeatSelect);
    if (phaseEl) observer.observe(phaseEl, { childList: true, characterData: true, subtree: true });
    observer.observe(titleEl, { childList: true, characterData: true, subtree: true });
    setTimeout(syncBeatSelect, 400);
  }

  /* Seasonal Feature (Jan 2027): Lazy-loaded Lock-Screen Wallpaper Generator */
  const wp27Btn = document.getElementById("open-wallpaper-2027-btn");
  if (wp27Btn) {
    if (Date.now() >= Date.parse("2027-02-01T00:00:00+05:30")) {
      wp27Btn.remove();
    } else {
      let wp27Promise = null;
      wp27Btn.addEventListener("click", async () => {
        try {
          if (!wp27Promise) {
            wp27Promise = new Promise((resolve, reject) => {
              if (!document.getElementById("wp27-css")) {
                const link = document.createElement("link");
                link.id = "wp27-css";
                link.rel = "stylesheet";
                link.href = "features/wallpaper-2027/wallpaper-2027.css?v=20261231-2";
                document.head.appendChild(link);
              }
              const script = document.createElement("script");
              script.src = "features/wallpaper-2027/wallpaper-2027.js?v=20261231-2";
              script.onload = resolve;
              script.onerror = () => reject(new Error("Could not load wallpaper studio."));
              document.head.appendChild(script);
            });
          }
          await wp27Promise;
          const b = state.currentBook || {};
          window.VKWallpaper2027?.open({
            quote: dom.activeBeatInsight?.textContent || b.coreThesis || "",
            title: b.title || "VK Summary",
            author: b.author || "Morning Edition",
          });
        } catch (err) {
          wp27Promise = null;
          showToast(err?.message || "Wallpaper studio unavailable.");
        }
      });
    }
  }
})();
