(() => {
  "use strict";

  const STORAGE_KEYS = {
    theme: "vk.summery.theme.v3",
    completed: "cadence.completed.v1",
    sparks: "cadence.sparks.v1",
    progress: "cadence.progress.v1",
    speed: "cadence.speed.v1",
    animMode: "vk.summery.animMode.v1"
  };

  const SPEEDS = [1.0, 1.25, 1.5, 1.75, 0.85];

  const state = {
    books: [],
    currentBook: null,
    activeBeatIndex: 0,
    activeTab: "story",
    animMode: "all", // "all" | "orbital" | "wave" | "spotlight"
    isPlaying: false,
    playbackMode: "speech", // "mp3" | "speech"
    speedIndex: 0,
    autoFollow: true,
    beatWindows: [],
    totalEstimatedSeconds: 0,
    speechElapsedSeconds: 0,
    speechTicker: null,
    activeBlobUrl: null,
    mp3Ready: false,
    pendingSeekRatio: null,
    seekGuardUntil: 0,
    audioCtx: null,
    analyser: null,
    freqData: null,
    rafId: null,
    sentenceRanges: [],
    currentSentenceIdx: -1,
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
    editionView: document.getElementById("edition-view"),
    bookDate: document.getElementById("book-date"),
    bookCategory: document.getElementById("book-category"),
    bookDuration: document.getElementById("book-duration"),
    bookTitle: document.getElementById("book-title"),
    bookSubtitle: document.getElementById("book-subtitle"),
    bookYear: document.getElementById("book-year"),
    bookAuthor: document.getElementById("book-author"),
    bookAuthorShoutout: document.getElementById("book-author-shoutout"),
    bookHook: document.getElementById("book-hook"),
    bookThesis: document.getElementById("book-thesis"),
    bookCover: document.getElementById("book-cover"),
    coverTiltCard: document.getElementById("cover-tilt-card"),
    audioModeBadge: document.getElementById("audio-mode-badge"),
    visStatus: document.getElementById("vis-status"),
    visBeatLabel: document.getElementById("vis-beat-label"),
    orbitalCanvas: document.getElementById("orbital-canvas"),
    waveCanvas: document.getElementById("wave-canvas"),
    bgPlaybackHint: document.getElementById("background-playback-hint"),
    arcRail: document.getElementById("arc-rail"),
    spotlightReader: document.getElementById("spotlight-reader"),
    spotlightProgressFill: document.getElementById("spotlight-progress-fill"),
    activeBeatPhase: document.getElementById("active-beat-phase"),
    activeBeatTitle: document.getElementById("active-beat-title"),
    activeBeatProse: document.getElementById("active-beat-prose"),
    activeBeatInsight: document.getElementById("active-beat-insight"),
    prevBeatBtn: document.getElementById("prev-beat-btn"),
    nextBeatBtn: document.getElementById("next-beat-btn"),
    saveActiveSparkBtn: document.getElementById("save-active-spark-btn"),
    saveActiveSparkLabel: document.getElementById("save-active-spark-label"),
    takeawaysList: document.getElementById("takeaways-list"),
    applyList: document.getElementById("apply-list"),
    flashcardsGrid: document.getElementById("flashcards-grid"),
    learnedVerdict: document.getElementById("learned-verdict"),
    learnedLessonsList: document.getElementById("learned-lessons-list"),
    learnedWho: document.getElementById("learned-who"),
    buyAuthorName: document.getElementById("buy-author-name"),
    bookCopyrightNotice: document.getElementById("book-copyright-notice"),
    buyLinksList: document.getElementById("buy-links-list"),
    heroPlayBtn: document.getElementById("hero-play-btn"),
    heroPlayLabel: document.getElementById("hero-play-label"),
    markCompleteBtn: document.getElementById("mark-complete-btn"),
    markCompleteLabel: document.getElementById("mark-complete-label"),
    jumpBuyTabBtn: document.getElementById("jump-buy-tab-btn"),
    autoFollowToggle: document.getElementById("auto-follow-toggle"),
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
    saveCurrentSparkBtn: document.getElementById("save-current-spark-btn"),
    streakPill: document.getElementById("streak-pill"),
    streakCount: document.getElementById("streak-count"),
    sparksCount: document.getElementById("sparks-count"),
    openArchiveBtn: document.getElementById("open-archive-btn"),
    openSparksBtn: document.getElementById("open-sparks-btn"),
    openPrivacyBtn: document.getElementById("open-privacy-btn"),
    themeToggleBtn: document.getElementById("theme-toggle-btn"),
    themeIconSun: document.getElementById("theme-icon-sun"),
    themeIconMoon: document.getElementById("theme-icon-moon"),
    archiveDialog: document.getElementById("archive-dialog"),
    archiveSearchInput: document.getElementById("archive-search-input"),
    archiveList: document.getElementById("archive-list"),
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
    }, 2400);
  }

  function getAccentColor() {
    return getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#E0B038";
  }

  function applyTheme(theme) {
    const resolved = theme === "paper" ? "paper" : "dark";
    document.documentElement.setAttribute("data-theme", resolved);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", resolved === "paper" ? "#FAF8F2" : "#0D0D0B");
    }
    dom.themeIconSun.classList.toggle("hidden", resolved === "paper");
    dom.themeIconMoon.classList.toggle("hidden", resolved !== "paper");
    safeWriteJSON(STORAGE_KEYS.theme, resolved);
    drawStaticAnimations();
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

  function setAnimMode(mode) {
    state.animMode = mode;
    safeWriteJSON(STORAGE_KEYS.animMode, mode);
    document.querySelectorAll(".anim-pill").forEach((pill) => {
      pill.classList.toggle("active", pill.dataset.animMode === mode);
    });
    dom.activeBeatProse.classList.toggle("no-spotlight", !state.autoFollow || (mode !== "all" && mode !== "spotlight"));
    if (!state.isPlaying) {
      drawStaticAnimations();
    }
  }

  function computeStreak(completedIds) {
    if (!completedIds.length || !state.books.length) return 0;
    const completedDates = new Set(
      state.books.filter((b) => completedIds.includes(b.id)).map((b) => b.date)
    );
    let streak = 0;
    const sortedDates = [...new Set(state.books.map((b) => b.date))].sort().reverse();
    for (const d of sortedDates) {
      if (completedDates.has(d)) streak += 1;
      else break;
    }
    return streak;
  }

  function refreshStatsUI() {
    const completed = safeReadJSON(STORAGE_KEYS.completed, []);
    const sparks = safeReadJSON(STORAGE_KEYS.sparks, []);
    const streak = computeStreak(completed);
    dom.streakCount.textContent = `${streak}d streak`;
    dom.streakPill.classList.toggle("active-streak", streak > 0);
    dom.sparksCount.textContent = String(sparks.length);

    if (state.currentBook) {
      const done = completed.includes(state.currentBook.id);
      dom.markCompleteBtn.setAttribute("aria-pressed", String(done));
      dom.markCompleteLabel.textContent = done ? "Listened" : "Mark Listened";
      refreshActiveSparkBtn();
    }
  }

  function refreshActiveSparkBtn() {
    if (!state.currentBook) return;
    const beat = state.currentBook.beats[state.activeBeatIndex];
    if (!beat) return;
    const sparks = safeReadJSON(STORAGE_KEYS.sparks, []);
    const saved = sparks.some((s) => s.key === `${state.currentBook.id}:${beat.id}`);
    dom.saveActiveSparkBtn.classList.toggle("saved", saved);
    dom.saveActiveSparkLabel.textContent = saved ? "Spark Saved" : "Save Spark";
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

  function getMappedSeconds(sec) {
    const total = state.playbackMode === "mp3" && Number.isFinite(dom.audioEl.duration) && dom.audioEl.duration > 0
      ? dom.audioEl.duration
      : state.totalEstimatedSeconds;
    const ratio = total > 0 ? Math.min(0.9999, Math.max(0, sec / total)) : 0;
    return ratio * state.totalEstimatedSeconds;
  }

  function getActiveBeatForTime(sec) {
    const mapped = getMappedSeconds(sec);
    const match = state.beatWindows.find((w) => mapped >= w.start && mapped < w.end);
    return match ? match.index : Math.max(0, state.beatWindows.length - 1);
  }

  async function loadMp3Source(book, relativeUrl) {
    state.mp3Ready = false;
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
      state.mp3Ready = true;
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
    state.mp3Ready = false;
    state.pendingSeekRatio = null;
    computeBeatWindows(book);

    const sanitizedMp3 = sanitizeRelativeAsset(book.audioUrl || "");
    const hasMp3 = Boolean(sanitizedMp3);
    state.playbackMode = hasMp3 ? "mp3" : "speech";

    dom.bookDate.textContent = book.date;
    dom.bookCategory.textContent = book.category;
    dom.bookDuration.textContent = `${book.listenMinutes || 10}M REVIEW`;
    dom.bookTitle.textContent = book.title;
    dom.bookSubtitle.textContent = book.subtitle;
    dom.bookYear.textContent = book.publishedYear ? `(${book.publishedYear})` : "";
    dom.bookAuthor.textContent = book.author;
    dom.bookAuthorShoutout.textContent = book.authorShoutout || "";
    dom.bookHook.textContent = book.hook;
    dom.bookThesis.textContent = book.coreThesis;

    const cover = sanitizeRelativeAsset(book.coverPath) || "assets/icons/icon-512.png";
    dom.bookCover.src = cover;
    dom.bookCover.alt = `Cover artwork for ${book.title} by ${book.author}`;
    dom.dockCover.src = cover;
    dom.dockCover.alt = `${book.title} thumbnail`;
    dom.dockTitle.textContent = `${book.title} — ${book.author}`;

    if (hasMp3) {
      dom.audioModeBadge.textContent = "STUDIO MP3 · LOCK-SCREEN";
      dom.bgPlaybackHint.textContent = "Lock-screen & background playback ready via Media Session.";
      updateTimeUI(0, state.totalEstimatedSeconds);
      loadMp3Source(book, sanitizedMp3);
    } else {
      if (state.activeBlobUrl) {
        URL.revokeObjectURL(state.activeBlobUrl);
        state.activeBlobUrl = null;
      }
      dom.audioEl.removeAttribute("src");
      dom.audioEl.load();
      dom.audioModeBadge.textContent = "DEVICE VOICE FALLBACK";
      dom.bgPlaybackHint.textContent = "Built-in narrator active. Daily workflow generates full MP3 for lock-screen.";
      updateTimeUI(0, state.totalEstimatedSeconds);
    }

    renderArcRail(book);
    renderActiveBeat(0, false);
    renderLearnedAndApply(book);
    renderFlashcards(book);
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

  // Animation 3: Split beat narrative into live spotlight sentences
  function renderActiveBeat(index, animateEntrance) {
    if (!state.currentBook || !state.currentBook.beats[index]) return;
    state.activeBeatIndex = index;
    state.currentSentenceIdx = -1;

    const beat = state.currentBook.beats[index];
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

    // Build sentence spans for Animation 3 (Kinetic Spotlight Reader)
    const rawText = beat.narrative || "";
    const parts = rawText.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [rawText];
    dom.activeBeatProse.replaceChildren();
    state.sentenceRanges = [];

    let totalChars = 0;
    parts.forEach((s) => { totalChars += s.length; });
    totalChars = Math.max(1, totalChars);

    let cursor = 0;
    parts.forEach((sentence, sIdx) => {
      const span = document.createElement("span");
      span.className = "karaoke-sentence is-upcoming";
      span.textContent = sentence;
      span.dataset.sentenceIndex = String(sIdx);
      dom.activeBeatProse.appendChild(span);

      const startFrac = cursor / totalChars;
      cursor += sentence.length;
      const endFrac = cursor / totalChars;
      state.sentenceRanges.push({ el: span, startFrac, endFrac });
    });

    dom.activeBeatProse.classList.toggle(
      "no-spotlight",
      !state.autoFollow || (state.animMode !== "all" && state.animMode !== "spotlight")
    );

    if (animateEntrance && !state.reducedMotion) {
      dom.spotlightReader.classList.remove("beat-entering");
      void dom.spotlightReader.offsetWidth;
      dom.spotlightReader.classList.add("beat-entering");
    }

    updateKaraokeSpotlight(0);
    refreshActiveSparkBtn();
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
    const spotlightEnabled = state.autoFollow && (state.animMode === "all" || state.animMode === "spotlight");
    dom.activeBeatProse.classList.toggle("no-spotlight", !spotlightEnabled);
    if (!spotlightEnabled) return;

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
      review.reviewVerdict ||
      `This is my review of ${book.title} by ${book.author} — VK.`;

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

    dom.takeawaysList.replaceChildren();
    (book.takeaways || []).forEach((item) => {
      const row = document.createElement("div");
      row.className = "insight-row";
      const h3 = document.createElement("h3");
      h3.textContent = item.title;
      const p = document.createElement("p");
      p.textContent = item.explanation;
      row.append(h3, p);
      dom.takeawaysList.appendChild(row);
    });
  }

  function renderFlashcards(book) {
    dom.flashcardsGrid.replaceChildren();
    (book.flashcards || []).forEach((cardData, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "flashcard-btn";
      btn.setAttribute("aria-pressed", "false");

      const tag = document.createElement("span");
      tag.className = "flashcard-side-tag mono";
      tag.textContent = `CARD 0${idx + 1} · QUESTION`;

      const body = document.createElement("span");
      body.className = "flashcard-body";
      body.textContent = cardData.prompt;

      const cue = document.createElement("span");
      cue.className = "flashcard-cue";
      cue.textContent = "Tap to reveal insight";

      btn.append(tag, body, cue);
      btn.addEventListener("click", () => {
        const next = btn.getAttribute("aria-pressed") !== "true";
        btn.setAttribute("aria-pressed", String(next));
        tag.textContent = next ? `CARD 0${idx + 1} · ANSWER` : `CARD 0${idx + 1} · QUESTION`;
        body.textContent = next ? cardData.answer : cardData.prompt;
        cue.textContent = next ? "Tap to flip back" : "Tap to reveal insight";
      });

      dom.flashcardsGrid.appendChild(btn);
    });
  }

  function renderBuyLinks(book) {
    dom.buyAuthorName.textContent = book.author;
    dom.bookCopyrightNotice.textContent =
      book.copyrightNotice ||
      `This is my review of the book (VK) — an independent learning reflection. All original credit belongs to ${book.author}.`;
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
    dom.heroPlayLabel.textContent = playing ? "Pause Review" : "Listen to My Review";
    dom.visStatus.textContent = playing ? "LIVE AUDIO THEATRE" : "PAUSED";
    dom.coverTiltCard.classList.toggle("is-playing", playing);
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
      // Fallback to smooth harmonic oscillation
    }
  }

  function sampleAudioBands(ts) {
    if (!state.isPlaying) {
      return { bass: 0.12, mid: 0.1, treble: 0.08, bins: null };
    }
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
        treble: Math.min(1, (treble / Math.max(1, len * 0.35)) * 1.4),
        bins: state.freqData
      };
    }

    const b = 0.35 + 0.35 * Math.abs(Math.sin(ts * 0.0032));
    const m = 0.3 + 0.38 * Math.abs(Math.sin(ts * 0.0047 + 1.1));
    const t = 0.25 + 0.35 * Math.abs(Math.cos(ts * 0.0061));
    return { bass: b, mid: m, treble: t, bins: null };
  }

  // Animation 1: Orbital Resonance Rings + Orbiting Audio Nodes
  function drawOrbitalResonance(ts, bands) {
    const canvas = dom.orbitalCanvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const showOrbital = state.animMode === "all" || state.animMode === "orbital";
    const accent = getAccentColor();
    const cx = w / 2;
    const cy = h / 2;

    if (!showOrbital) return;

    const ringConfigs = [
      { baseR: 118, amp: 9 * bands.bass, speed: 0.0005, freq: 5, alpha: 0.55, width: 1.8 },
      { baseR: 142, amp: 12 * bands.mid, speed: -0.0007, freq: 7, alpha: 0.36, width: 1.4 },
      { baseR: 166, amp: 14 * bands.treble, speed: 0.0004, freq: 9, alpha: 0.22, width: 1.2 }
    ];

    ringConfigs.forEach((ring, rIdx) => {
      ctx.save();
      ctx.beginPath();
      const steps = 84;
      for (let i = 0; i <= steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const wobble = state.reducedMotion
          ? 0
          : Math.sin(angle * ring.freq + ts * ring.speed * 4) * ring.amp;
        const r = ring.baseR + wobble;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = state.isPlaying ? ring.alpha + 0.15 : ring.alpha * 0.55;
      ctx.lineWidth = ring.width;
      ctx.stroke();

      // Orbiting luminous nodes
      const nodeCount = 4;
      for (let n = 0; n < nodeCount; n++) {
        const nodeAngle = (n / nodeCount) * Math.PI * 2 + ts * ring.speed + rIdx;
        const nr = ring.baseR + (state.reducedMotion ? 0 : Math.sin(nodeAngle * ring.freq + ts * ring.speed * 4) * ring.amp);
        const nx = cx + Math.cos(nodeAngle) * nr;
        const ny = cy + Math.sin(nodeAngle) * nr;
        ctx.beginPath();
        ctx.arc(nx, ny, state.isPlaying ? 2.6 + bands.mid * 2.2 : 2.1, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.globalAlpha = state.isPlaying ? 0.85 : 0.35;
        ctx.fill();
      }
      ctx.restore();
    });
  }

  // Animation 2: Silk Harmonic Horizon + Golden Ember Constellation
  function drawSilkWaveAndParticles(ts, bands) {
    const canvas = dom.waveCanvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const showWave = state.animMode === "all" || state.animMode === "wave";
    const accent = getAccentColor();

    if (!showWave) {
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }

    // Floating golden ember particles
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
      ctx.globalAlpha = state.isPlaying ? 0.28 + bands.mid * 0.45 : 0.18;
      ctx.fill();
    });

    // 3 layered silk harmonic ribbons
    const layers = [
      { freq: 0.018, speed: 0.0038, amp: 10 + 22 * bands.bass, alpha: 0.9, width: 2.2 },
      { freq: 0.026, speed: -0.003, amp: 7 + 18 * bands.mid, alpha: 0.48, width: 1.6 },
      { freq: 0.034, speed: 0.0052, amp: 5 + 14 * bands.treble, alpha: 0.24, width: 1.2 }
    ];

    layers.forEach((layer, idx) => {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 6) {
        const envelope = Math.sin((x / w) * Math.PI);
        const phase = state.reducedMotion ? idx : ts * layer.speed + idx * 1.4;
        const amp = state.isPlaying ? layer.amp : 5;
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
    const idleBands = { bass: 0.14, mid: 0.12, treble: 0.1, bins: null };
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
      markBookCompleted(state.currentBook.id);
      showToast("Finished VK's book review!");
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
    utterance.pitch = 1.0;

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
    }, 400);

    window.speechSynthesis.speak(utterance);
  }

  function startPlayback() {
    if (!state.currentBook) return;
    state.isPlaying = true;
    updatePlayButtonIcons(true);

    if (state.playbackMode === "mp3") {
      setupWebAudioAnalyser();
      if (state.audioCtx && state.audioCtx.state === "suspended") {
        state.audioCtx.resume();
      }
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
    dom.visStatus.textContent = "READY TO LISTEN";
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
      if (!applyMp3SeekRatio(ratio)) {
        updateTimeUI(win.start, state.totalEstimatedSeconds);
      }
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
      if (beatIdx !== state.activeBeatIndex) {
        renderActiveBeat(beatIdx, true);
      }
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

  function updateMediaSessionMetadata(book) {
    if (!("mediaSession" in navigator)) return;
    const cover = sanitizeRelativeAsset(book.coverPath) || "assets/icons/icon-512.png";
    navigator.mediaSession.metadata = new MediaMetadata({
      title: book.title,
      artist: book.author,
      album: `VK Summery · ${book.category}`,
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
      try {
        navigator.mediaSession.setActionHandler(action, fn);
      } catch {
        // Ignore unsupported actions
      }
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
      } catch {
        // Ignore invalid position updates
      }
    }
  }

  function markBookCompleted(bookId) {
    const completed = safeReadJSON(STORAGE_KEYS.completed, []);
    if (!completed.includes(bookId)) {
      completed.push(bookId);
      safeWriteJSON(STORAGE_KEYS.completed, completed);
    }
    refreshStatsUI();
  }

  function toggleBookCompleted() {
    if (!state.currentBook) return;
    const completed = safeReadJSON(STORAGE_KEYS.completed, []);
    const exists = completed.includes(state.currentBook.id);
    const updated = exists
      ? completed.filter((id) => id !== state.currentBook.id)
      : [...completed, state.currentBook.id];
    safeWriteJSON(STORAGE_KEYS.completed, updated);
    refreshStatsUI();
    showToast(exists ? "Removed from listened list." : "Marked as listened!");
  }

  function saveCurrentBeatSpark() {
    if (!state.currentBook) return;
    const beat = state.currentBook.beats[state.activeBeatIndex] || state.currentBook.beats[0];
    const sparks = safeReadJSON(STORAGE_KEYS.sparks, []);
    const key = `${state.currentBook.id}:${beat.id}`;
    if (sparks.some((s) => s.key === key)) {
      showToast("Spark already in your notebook.");
      return;
    }

    sparks.unshift({
      key,
      bookId: state.currentBook.id,
      bookTitle: state.currentBook.title,
      author: state.currentBook.author,
      beatTitle: beat.title,
      insight: beat.keyInsight,
      savedAt: new Date().toISOString().slice(0, 10)
    });
    safeWriteJSON(STORAGE_KEYS.sparks, sparks);
    refreshStatsUI();
    showToast("Saved spark privately to your browser.");
  }

  function renderArchiveList(filterText = "") {
    const q = filterText.trim().toLowerCase();
    const completed = safeReadJSON(STORAGE_KEYS.completed, []);
    dom.archiveList.replaceChildren();

    const filtered = state.books.filter((b) =>
      `${b.title} ${b.author} ${b.category}`.toLowerCase().includes(q)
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
      sub.textContent = `${book.author} · ${book.date}`;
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

  function renderSparksList() {
    const sparks = safeReadJSON(STORAGE_KEYS.sparks, []);
    dom.sparksList.replaceChildren();

    if (!sparks.length) {
      const empty = document.createElement("p");
      empty.textContent = "No saved sparks yet. Tap 'Save Spark' while listening.";
      dom.sparksList.appendChild(empty);
      return;
    }

    sparks.forEach((spark) => {
      const card = document.createElement("div");
      card.className = "spark-item";

      const meta = document.createElement("span");
      meta.className = "mono";
      meta.textContent = `${spark.bookTitle} · ${spark.author}`;

      const text = document.createElement("p");
      text.textContent = spark.insight;

      const footer = document.createElement("div");
      footer.className = "spark-footer";

      const date = document.createElement("span");
      date.className = "mono";
      date.textContent = spark.savedAt;

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-action-btn";
      delBtn.textContent = "Remove";
      delBtn.addEventListener("click", () => {
        const remaining = safeReadJSON(STORAGE_KEYS.sparks, []).filter((s) => s.key !== spark.key);
        safeWriteJSON(STORAGE_KEYS.sparks, remaining);
        renderSparksList();
        refreshStatsUI();
      });

      footer.append(date, delBtn);
      card.append(meta, text, footer);
      dom.sparksList.appendChild(card);
    });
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
      } catch {
        // Use newest entry in books.json
      }

      renderBook(chosen);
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
    dom.markCompleteBtn.addEventListener("click", toggleBookCompleted);
    dom.retryLoadBtn.addEventListener("click", loadBooks);
    dom.saveActiveSparkBtn.addEventListener("click", saveCurrentBeatSpark);
    dom.saveCurrentSparkBtn.addEventListener("click", saveCurrentBeatSpark);

    dom.prevBeatBtn.addEventListener("click", () => jumpToBeat(state.activeBeatIndex - 1, state.isPlaying));
    dom.nextBeatBtn.addEventListener("click", () => jumpToBeat(state.activeBeatIndex + 1, state.isPlaying));

    dom.jumpBuyTabBtn.addEventListener("click", () => {
      switchTab("author");
      document.getElementById("panel-author").scrollIntoView({ behavior: state.reducedMotion ? "auto" : "smooth", block: "nearest" });
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll(".anim-pill").forEach((pill) => {
      pill.addEventListener("click", () => setAnimMode(pill.dataset.animMode));
    });

    dom.autoFollowToggle.addEventListener("change", (e) => {
      state.autoFollow = Boolean(e.target.checked);
      updateKaraokeSpotlight(
        state.playbackMode === "mp3"
          ? getBeatProgressForSec(dom.audioEl.currentTime || 0)
          : getBeatProgressForSec(state.speechElapsedSeconds)
      );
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
      const dur = Number.isFinite(dom.audioEl.duration) && dom.audioEl.duration > 0
        ? dom.audioEl.duration
        : state.totalEstimatedSeconds;
      updateTimeUI(cur, dur);
      const beatIdx = getActiveBeatForTime(cur);
      if (beatIdx !== state.activeBeatIndex) {
        renderActiveBeat(beatIdx, true);
      }
      updateKaraokeSpotlight(getBeatProgressForSec(cur));
      if (Math.floor(cur) % 4 === 0) {
        const progress = safeReadJSON(STORAGE_KEYS.progress, {});
        progress[state.currentBook.id] = cur;
        safeWriteJSON(STORAGE_KEYS.progress, progress);
        updateMediaSessionState(state.isPlaying ? "playing" : "paused");
      }
    });

    dom.audioEl.addEventListener("ended", () => {
      if (state.currentBook) markBookCompleted(state.currentBook.id);
      pausePlayback();
      showToast("Finished VK's book review!");
    });

    dom.themeToggleBtn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      applyTheme(current === "paper" ? "dark" : "paper");
    });

    dom.openArchiveBtn.addEventListener("click", () => {
      renderArchiveList("");
      dom.archiveDialog.showModal();
    });

    dom.archiveSearchInput.addEventListener("input", (e) => {
      renderArchiveList(e.target.value);
    });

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
        if (core) core.style.transform = `rotateY(${x * 14}deg) rotateX(${-y * 14}deg)`;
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
    setAnimMode(safeReadJSON(STORAGE_KEYS.animMode, "all"));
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
