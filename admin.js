(() => {
  const THEME_KEY = "cadence_theme_v2";
  const THEMES = ["midnight", "dark", "paper"];
  const THEME_LABELS = { midnight: "Midnight Paper", dark: "Obsidian", paper: "Warm Paper" };

  let auth = null;
  let adminState = {
    activeTab: "overview",
    rawData: null,
    books: [],
    soundMode: "off",
    soundVol: 0.22,
    audioCtx: null,
    soundGain: null,
    soundNodes: [],
    rainAnimId: null,
    rainDrops: [],
    vocalWarmth: true,
    ttsMode: "mp3",
    speedList: [1.0, 1.25, 1.5, 0.9],
    speedIndex: 0,
    selectedBook: null,
    eqCtx: null,
    eqLow: null,
    eqMid: null,
    ttsSpeaking: false,
  };

  function el(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function formatDate(iso) {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      });
    } catch {
      return String(iso);
    }
  }

  function formatInr(val) {
    return `₹${Number(val || 0).toLocaleString("en-IN")}`;
  }

  /* ── Circadian Theme (matching main website) ── */
  function applyTheme(theme) {
    const t = THEMES.includes(theme) ? theme : "midnight";
    if (t === "midnight") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", t);
    const label = el("admin-theme-label");
    if (label) label.textContent = THEME_LABELS[t];
    try {
      localStorage.setItem(THEME_KEY, JSON.stringify(t));
    } catch { /* ignore */ }
  }

  function initTheme() {
    let saved = "midnight";
    try {
      const raw = localStorage.getItem(THEME_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch { /* ignore */ }
    applyTheme(saved);
    const btn = el("admin-theme-btn");
    if (btn) {
      btn.addEventListener("click", () => {
        const cur = document.documentElement.getAttribute("data-theme") || "midnight";
        const idx = THEMES.indexOf(cur);
        applyTheme(THEMES[(idx + 1) % THEMES.length]);
      });
    }
  }

  function showAuthStatus(msg, isErr = true) {
    const box = el("admin-auth-status");
    if (!box) return;
    if (!msg) {
      box.classList.add("hidden");
      box.textContent = "";
      return;
    }
    box.textContent = msg;
    box.classList.remove("hidden");
    box.classList.toggle("is-error", isErr);
  }

  /* ── Segregated Section Tabs ── */
  function switchTab(tabName) {
    const allowed = ["overview", "payments", "users", "audio"];
    const next = allowed.includes(tabName) ? tabName : "overview";
    adminState.activeTab = next;

    document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
      const isMatch = btn.dataset.adminTab === next;
      btn.classList.toggle("is-active", isMatch);
      btn.setAttribute("aria-selected", isMatch ? "true" : "false");
    });

    allowed.forEach((name) => {
      const panel = el(`admin-panel-${name}`);
      if (panel) panel.classList.toggle("hidden", name !== next);
    });

    if (next === "audio" && adminState.soundMode === "rain") {
      resizeRainCanvas();
    }
  }

  /* ── Studio Rainy Effect (Web Audio + Visual Canvas) ── */
  function stopSoundNodes() {
    adminState.soundNodes.forEach((node) => {
      try {
        if (typeof node.stop === "function") node.stop();
        if (typeof node.disconnect === "function") node.disconnect();
      } catch { /* ignore */ }
    });
    adminState.soundNodes = [];
    adminState.soundGain = null;
  }

  function resizeRainCanvas() {
    const canvas = el("admin-rain-canvas");
    const stage = el("admin-rain-stage");
    if (!canvas || !stage) return;
    const rect = stage.getBoundingClientRect();
    const width = Math.max(300, Math.floor(rect.width || 680));
    const height = Math.max(160, Math.floor(rect.height || 200));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const count = Math.min(85, Math.max(40, Math.floor(width / 10)));
    adminState.rainDrops = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      len: 10 + Math.random() * 14,
      speed: 4.5 + Math.random() * 4.5,
      alpha: 0.16 + Math.random() * 0.28,
    }));
  }

  function drawRainFrame() {
    const canvas = el("admin-rain-canvas");
    if (!canvas || adminState.soundMode !== "rain") {
      adminState.rainAnimId = null;
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);

    const isPaper = document.documentElement.getAttribute("data-theme") === "paper";
    const strokeBase = isPaper ? "138, 93, 27" : "229, 179, 86";

    ctx.lineWidth = 1.25;
    ctx.lineCap = "round";

    for (const drop of adminState.rainDrops) {
      ctx.strokeStyle = `rgba(${strokeBase}, ${drop.alpha})`;
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - 1.6, drop.y + drop.len);
      ctx.stroke();

      drop.y += drop.speed;
      drop.x -= 0.45;
      if (drop.y > height + 10) {
        drop.y = -drop.len;
        drop.x = Math.random() * (width + 24);
      }
    }

    adminState.rainAnimId = requestAnimationFrame(drawRainFrame);
  }

  function startRainVisuals(active) {
    const stage = el("admin-rain-stage");
    if (stage) stage.classList.toggle("is-raining", active);

    if (adminState.rainAnimId) {
      cancelAnimationFrame(adminState.rainAnimId);
      adminState.rainAnimId = null;
    }
    const canvas = el("admin-rain-canvas");
    if (!active) {
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    resizeRainCanvas();
    if (!reducedMotion) {
      drawRainFrame();
    }
  }

  async function setAdminSoundscape(mode) {
    const allowed = ["off", "rain", "vinyl", "brown"];
    const next = allowed.includes(mode) ? mode : "off";
    adminState.soundMode = next;

    document.querySelectorAll("[data-admin-sound]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.adminSound === next);
    });

    const labels = {
      off: "Soundscape Off",
      rain: "Library Rain Active",
      vinyl: "Warm Vinyl Active",
      brown: "Deep Brown Active",
    };
    const badge = el("admin-rain-status");
    if (badge) {
      badge.textContent = labels[next];
      badge.classList.toggle("is-pro", next !== "off");
    }

    const quickBtn = el("admin-quick-rain-btn");
    if (quickBtn) {
      quickBtn.textContent = next === "rain" ? "🌧 Rainy Effect: On" : "🌧 Rainy Effect: Off";
      quickBtn.classList.toggle("is-active", next === "rain");
    }

    const ovRain = el("ov-rain-val");
    if (ovRain) {
      ovRain.textContent = next === "off" ? "Studio Sound" : labels[next];
    }

    stopSoundNodes();
    startRainVisuals(next === "rain");
    if (next === "off") return;

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!adminState.audioCtx) adminState.audioCtx = new AudioCtx();
      const ctx = adminState.audioCtx;
      if (ctx.state === "suspended") await ctx.resume();

      const masterGain = ctx.createGain();
      masterGain.gain.value = Math.max(0.04, Number(adminState.soundVol || 0.22));
      masterGain.connect(ctx.destination);
      adminState.soundGain = masterGain;

      const sampleRate = ctx.sampleRate;
      const length = sampleRate * 4;
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);

      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        if (next === "brown") {
          lastOut = (lastOut + 0.032 * white) / 1.032;
          data[i] = Math.max(-0.9, Math.min(0.9, lastOut * 5.2));
        } else if (next === "rain") {
          lastOut = (lastOut + 0.085 * white) / 1.085;
          const drop = Math.random() > 0.992 ? white * 0.44 : 0;
          data[i] = Math.max(-0.9, Math.min(0.9, lastOut * 2.9 + drop));
        } else if (next === "vinyl") {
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
      filter.type = "lowpass";
      filter.frequency.value = next === "rain" ? 1850 : next === "vinyl" ? 1350 : 480;

      src.connect(filter);
      filter.connect(masterGain);
      src.start(0);
      adminState.soundNodes.push(src, filter, masterGain);
    } catch { /* ignore Web Audio block */ }
  }

  /* ── Segregated Payments Rendering (Sorted + Filtered) ── */
  function renderPaymentsSection() {
    const tbody = el("admin-payments-tbody");
    if (!tbody || !adminState.rawData) return;

    const allPayments = Array.isArray(adminState.rawData.payments) ? adminState.rawData.payments : [];
    const searchQ = (el("admin-payments-search")?.value || "").trim().toLowerCase();
    const filterVal = el("admin-payments-filter")?.value || "all";
    const sortVal = el("admin-payments-sort")?.value || "date_desc";

    const filtered = allPayments.filter((p) => {
      const plan = String(p.plan || "").toLowerCase();
      const status = String(p.status || "").toLowerCase();
      if (filterVal === "weekly" && !plan.includes("weekly")) return false;
      if (filterVal === "annual" && !plan.includes("annual")) return false;
      if (filterVal === "lifetime" && !plan.includes("lifetime") && !plan.includes("founding")) return false;
      if (filterVal === "captured" && status !== "captured" && status !== "charged") return false;
      if (searchQ) {
        const hay = `${p.username || ""} ${p.email || ""} ${p.paymentId || ""} ${p.plan || ""} ${p.userId || ""}`.toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const ta = Date.parse(a.timestamp || 0) || 0;
      const tb = Date.parse(b.timestamp || 0) || 0;
      const aa = Number(a.amountInr || 0);
      const ab = Number(b.amountInr || 0);
      switch (sortVal) {
        case "date_asc":
          return ta - tb;
        case "amount_desc":
          return ab - aa;
        case "amount_asc":
          return aa - ab;
        case "plan_asc":
          return String(a.plan || "").localeCompare(String(b.plan || ""));
        case "email_asc":
          return String(a.email || "").localeCompare(String(b.email || ""));
        case "date_desc":
        default:
          return tb - ta;
      }
    });

    const shownRevenue = filtered.reduce((sum, p) => sum + Number(p.amountInr || 0), 0);
    const avg = filtered.length ? Math.round(shownRevenue / filtered.length) : 0;
    const latest = filtered.length ? formatDate(filtered[0].timestamp) : "—";

    if (el("pay-sum-count")) el("pay-sum-count").textContent = String(filtered.length);
    if (el("pay-sum-amount")) el("pay-sum-amount").textContent = formatInr(shownRevenue);
    if (el("pay-sum-avg")) el("pay-sum-avg").textContent = formatInr(avg);
    if (el("pay-sum-latest")) el("pay-sum-latest").textContent = latest;

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted-cell">No matching payments found.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered
      .map(
        (p) => `
      <tr>
        <td class="mono">${escapeHtml(formatDate(p.timestamp))}</td>
        <td>
          <div>${escapeHtml(p.username ? `@${p.username}` : p.email || "—")}</div>
          ${p.username && p.email && p.email !== "—" ? `<div class="mono admin-kpi-sub">${escapeHtml(p.email)}</div>` : ""}
        </td>
        <td class="mono">${escapeHtml(p.plan || "—")}</td>
        <td class="mono">${escapeHtml(formatInr(p.amountInr))}</td>
        <td><span class="admin-badge is-pro">${escapeHtml(p.status || "captured")}</span></td>
        <td class="mono">${escapeHtml(p.paymentId || "—")}</td>
      </tr>`,
      )
      .join("");
  }

  /* ── Segregated Registered Users Rendering (Sorted + Filtered) ── */
  function renderUsersSection() {
    const tbody = el("admin-users-tbody");
    if (!tbody || !adminState.rawData) return;

    const allUsers = Array.isArray(adminState.rawData.users) ? adminState.rawData.users : [];
    const searchQ = (el("admin-users-search")?.value || "").trim().toLowerCase();
    const filterVal = el("admin-users-filter")?.value || "all";
    const sortVal = el("admin-users-sort")?.value || "updated_desc";

    const filtered = allUsers.filter((u) => {
      const isPro = Boolean(u.isPro);
      const isExpired =
        String(u.status || "").toLowerCase() === "cancelled" ||
        String(u.status || "").toLowerCase() === "inactive" ||
        (u.expiresAt && Date.parse(u.expiresAt) <= Date.now());

      if (filterVal === "pro" && !isPro) return false;
      if (filterVal === "free" && isPro) return false;
      if (filterVal === "founding" && !u.foundingBadge) return false;
      if (filterVal === "expired" && !isExpired) return false;
      if (searchQ) {
        const hay = `${u.username || ""} ${u.email || ""} ${u.uid || ""} ${u.tier || ""}`.toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const ua = Date.parse(a.updatedAt || 0) || 0;
      const ub = Date.parse(b.updatedAt || 0) || 0;
      const ra = Number(a.booksListenedCount || 0);
      const rb = Number(b.booksListenedCount || 0);
      const pa = a.foundingBadge ? 2 : a.isPro ? 1 : 0;
      const pb = b.foundingBadge ? 2 : b.isPro ? 1 : 0;

      switch (sortVal) {
        case "tier_pro_first":
          return pb - pa || ub - ua;
        case "tier_free_first":
          return pa - pb || ub - ua;
        case "reads_desc":
          return rb - ra || ub - ua;
        case "email_asc":
          return String(a.email || "").localeCompare(String(b.email || ""));
        case "updated_desc":
        default:
          return ub - ua;
      }
    });

    const proCount = allUsers.filter((u) => Boolean(u.isPro)).length;
    const freeCount = allUsers.length - proCount;

    if (el("usr-sum-total")) el("usr-sum-total").textContent = String(allUsers.length);
    if (el("usr-sum-pro")) el("usr-sum-pro").textContent = String(proCount);
    if (el("usr-sum-free")) el("usr-sum-free").textContent = String(freeCount);
    if (el("usr-sum-shown")) el("usr-sum-shown").textContent = String(filtered.length);

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted-cell">No matching registered users found.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered
      .map((u) => {
        const spotSuffix = u.foundingBadge && u.foundingSpotNumber ? ` · Spot #${u.foundingSpotNumber}` : "";
        const badgeCls = u.isPro ? "is-pro" : "is-free";
        const primaryIdentity = u.username ? `@${u.username}` : (u.email || "Guest session");
        const secondaryIdentity = u.username && u.email && u.email !== "Guest session" ? `${u.email} · ${u.uid || ""}` : (u.uid || "");
        return `
      <tr>
        <td>
          <div>${escapeHtml(primaryIdentity)}</div>
          <div class="mono admin-kpi-sub">${escapeHtml(secondaryIdentity)}</div>
        </td>
        <td><span class="admin-badge ${badgeCls}">${escapeHtml(`${u.tier || "free"}${spotSuffix}`)}</span></td>
        <td>${escapeHtml(u.status || "active")}</td>
        <td class="mono">${escapeHtml(String(u.booksListenedCount || 0))}</td>
        <td class="mono">${escapeHtml(u.expiresAt ? formatDate(u.expiresAt) : u.isPro ? "Lifetime" : "—")}</td>
        <td class="mono">${escapeHtml(formatDate(u.updatedAt))}</td>
      </tr>`;
      })
      .join("");
  }

  function renderOverviewAndCounts(data) {
    const m = data.metrics || {};
    const totalRegistered = (m.freeUsers || 0) + (m.proUsers || 0);
    const totalUsersCount = Array.isArray(data.users) ? data.users.length : totalRegistered;
    const totalPayments = Array.isArray(data.payments) ? data.payments.length : m.totalPaymentsCount || 0;
    const convPct = totalUsersCount ? Math.round(((m.proUsers || 0) / totalUsersCount) * 100) : 0;

    if (el("admin-owner-badge")) el("admin-owner-badge").textContent = `OWNER · ${data.adminEmail}`;
    if (el("kpi-revenue")) el("kpi-revenue").textContent = formatInr(m.totalRevenueInr || 0);
    if (el("kpi-payments-count")) el("kpi-payments-count").textContent = `${m.totalPaymentsCount || 0} payments captured`;
    if (el("kpi-registered-total")) el("kpi-registered-total").textContent = String(totalUsersCount);
    if (el("kpi-users-ratio")) el("kpi-users-ratio").textContent = `${m.freeUsers || 0} Free · ${m.proUsers || 0} Pro`;
    if (el("kpi-subs")) el("kpi-subs").textContent = String(m.activeSubscriptions || 0);
    if (el("kpi-subs-expired")) el("kpi-subs-expired").textContent = `${m.expiredOrCancelled || 0} expired / cancelled`;
    if (el("kpi-founding")) {
      el("kpi-founding").textContent = `${m.foundingSpotsRemaining ?? 100} / ${m.foundingSpotsTotal ?? 100}`;
    }

    if (el("tab-count-payments")) el("tab-count-payments").textContent = String(totalPayments);
    if (el("tab-count-users")) el("tab-count-users").textContent = String(totalUsersCount);
    if (el("ov-payments-val")) el("ov-payments-val").textContent = `${totalPayments} Orders`;
    if (el("ov-users-val")) el("ov-users-val").textContent = `${totalUsersCount} Accounts`;
    if (el("ov-conv-val")) el("ov-conv-val").textContent = `${convPct}%`;
  }

  function renderAllSections(data) {
    adminState.rawData = data;
    renderOverviewAndCounts(data);
    renderPaymentsSection();
    renderUsersSection();
  }

  /* ── Embedded Book Audio Player (Warm Studio Tone + Human TTS Parity) ── */
  function selectAdminNaturalVoice() {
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

  function applyAdminVocalEQValues() {
    if (!adminState.eqLow || !adminState.eqMid || !adminState.eqCtx) return;
    const now = adminState.eqCtx.currentTime;
    adminState.eqLow.gain.setValueAtTime(adminState.vocalWarmth ? 1.8 : 0, now);
    adminState.eqMid.gain.setValueAtTime(adminState.vocalWarmth ? 2.2 : 0, now);
  }

  function setupAdminVocalEQ(audioEl) {
    if (!audioEl) return;
    if (adminState.eqCtx) {
      if (adminState.eqCtx.state === "suspended") adminState.eqCtx.resume().catch(() => {});
      applyAdminVocalEQValues();
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audioEl);

      const highpass = ctx.createBiquadFilter();
      highpass.type = "highpass";
      highpass.frequency.value = 75;

      const lowShelf = ctx.createBiquadFilter();
      lowShelf.type = "lowshelf";
      lowShelf.frequency.value = 160;
      lowShelf.gain.value = adminState.vocalWarmth ? 1.8 : 0;

      const presence = ctx.createBiquadFilter();
      presence.type = "peaking";
      presence.frequency.value = 3500;
      presence.Q.value = 1.1;
      presence.gain.value = adminState.vocalWarmth ? 2.2 : 0;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -19;
      comp.knee.value = 16;
      comp.ratio.value = 2.8;
      comp.attack.value = 0.005;
      comp.release.value = 0.18;

      source.connect(highpass);
      highpass.connect(lowShelf);
      lowShelf.connect(presence);
      presence.connect(comp);
      comp.connect(ctx.destination);

      adminState.eqCtx = ctx;
      adminState.eqLow = lowShelf;
      adminState.eqMid = presence;
    } catch { /* fallback if Web Audio unavailable */ }
  }

  function stopAdminTts() {
    adminState.ttsSpeaking = false;
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  function playAdminBookTts(book, beatIdx = 0) {
    if (!("speechSynthesis" in window) || !book?.beats?.length) return;
    if (beatIdx >= book.beats.length) {
      stopAdminTts();
      const nowLabel = el("admin-now-playing-label");
      if (nowLabel) nowLabel.textContent = `Finished (Human Voice TTS): ${book.title}`;
      return;
    }
    window.speechSynthesis.cancel();
    adminState.ttsSpeaking = true;
    const beat = book.beats[beatIdx];
    const utt = new SpeechSynthesisUtterance(`${beat.title}. ${beat.narrative} Key spark: ${beat.keyInsight}`);
    const v = selectAdminNaturalVoice();
    if (v) utt.voice = v;
    utt.rate = adminState.speedList[adminState.speedIndex];
    utt.pitch = 0.94;
    utt.onend = () => {
      if (adminState.ttsSpeaking && adminState.ttsMode === "tts") {
        playAdminBookTts(book, beatIdx + 1);
      }
    };
    const nowLabel = el("admin-now-playing-label");
    if (nowLabel) {
      const vTag = v ? ` (${v.name.split(" ")[1] || "Natural"})` : "";
      nowLabel.textContent = `Voice TTS${vTag}: ${book.title} · Beat ${beatIdx + 1}/${book.beats.length}`;
    }
    window.speechSynthesis.speak(utt);
  }

  function playSelectedAdminBook(book) {
    const audioEl = el("admin-audio-player");
    const nowLabel = el("admin-now-playing-label");
    if (!book || !audioEl) return;
    adminState.selectedBook = book;
    stopAdminTts();

    const useTts = adminState.ttsMode === "tts" || !book.audioUrl;
    if (useTts) {
      audioEl.pause();
      playAdminBookTts(book, 0);
      return;
    }

    setupAdminVocalEQ(audioEl);
    audioEl.src = book.audioUrl;
    audioEl.playbackRate = adminState.speedList[adminState.speedIndex];
    audioEl.play().catch(() => {});
    if (nowLabel) {
      nowLabel.textContent = `Playing${adminState.vocalWarmth ? " (Studio Warm Tone)" : ""}: ${book.title} — ${book.author}`;
    }
  }

  async function loadEmbeddedAudioLibrary() {
    const listEl = el("admin-books-list");
    const audioEl = el("admin-audio-player");
    if (!listEl || !audioEl) return;

    try {
      const res = await fetch(`./data/books.json?v=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load books catalog");
      const json = await res.json();
      const books = (Array.isArray(json.books) ? json.books : []).slice().sort((a, b) =>
        String(b.date || "").localeCompare(String(a.date || "")),
      );
      adminState.books = books;
      if (el("tab-count-books")) el("tab-count-books").textContent = String(books.length);

      listEl.innerHTML = books
        .map(
          (book, idx) => `
        <div class="admin-book-row">
          <div class="admin-book-meta">
            <strong>${escapeHtml(book.title)}</strong>
            <span class="mono admin-kpi-sub">${escapeHtml(book.author)} · ${escapeHtml(book.date || "")} · ${escapeHtml(String(book.listenMinutes || 12))} min</span>
          </div>
          <button type="button" class="quiet-nav-btn admin-play-book-btn" data-book-index="${idx}">
            ▶ Play
          </button>
        </div>`,
        )
        .join("");

      listEl.querySelectorAll(".admin-play-book-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const b = books[Number(btn.dataset.bookIndex)];
          if (b) playSelectedAdminBook(b);
        });
      });
    } catch (err) {
      listEl.innerHTML = `<p class="muted-cell">Could not load audio library: ${escapeHtml(err.message)}</p>`;
    }
  }

  async function fetchAdminDashboard(user) {
    const token = await user.getIdToken(true);
    const res = await fetch(`/api/admin-data?_t=${Date.now()}`, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Access denied (${res.status}).`);
    }
    return data;
  }

  function setRefreshButtonsLoading(isLoading) {
    document.querySelectorAll("[data-admin-refresh]").forEach((btn) => {
      if (isLoading) {
        if (!btn.dataset.origText) btn.dataset.origText = btn.textContent;
        btn.textContent = "↻ Refreshing...";
        btn.disabled = true;
      } else {
        btn.textContent = btn.dataset.origText || "↻ Refresh Data";
        btn.disabled = false;
      }
    });
  }

  function updateSyncedTimestamp() {
    const stampEl = el("admin-last-updated");
    if (stampEl) {
      stampEl.textContent = `Last updated: ${new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
    }
  }

  async function refreshAdminDataOnly() {
    if (!auth?.currentUser) return;
    setRefreshButtonsLoading(true);
    try {
      const data = await fetchAdminDashboard(auth.currentUser);
      renderAllSections(data);
      updateSyncedTimestamp();
    } catch (err) {
      const stampEl = el("admin-last-updated");
      if (stampEl) stampEl.textContent = `Refresh failed: ${err.message || "Try again"}`;
    } finally {
      setRefreshButtonsLoading(false);
    }
  }

  async function onUserSignedIn(user) {
    showAuthStatus("");
    try {
      const data = await fetchAdminDashboard(user);
      el("admin-auth-gate")?.classList.add("hidden");
      el("admin-dashboard")?.classList.remove("hidden");
      el("admin-signout-btn")?.classList.remove("hidden");
      el("admin-topbar-refresh-btn")?.classList.remove("hidden");
      renderAllSections(data);
      updateSyncedTimestamp();
      if (!adminState.books.length) loadEmbeddedAudioLibrary();
    } catch (err) {
      el("admin-dashboard")?.classList.add("hidden");
      el("admin-topbar-refresh-btn")?.classList.add("hidden");
      el("admin-auth-gate")?.classList.remove("hidden");
      showAuthStatus(err.message || "Forbidden: this account is not ADMIN_EMAIL.");
    }
  }

  async function initAdmin() {
    initTheme();

    // Wire Segregated Tab Navigation & Jump Cards
    document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.adminTab));
    });
    document.querySelectorAll("[data-jump-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.jumpTab));
    });

    // Wire Segregated Sorting & Filtering
    ["admin-payments-search", "admin-payments-filter", "admin-payments-sort"].forEach((id) => {
      el(id)?.addEventListener("input", renderPaymentsSection);
      el(id)?.addEventListener("change", renderPaymentsSection);
    });
    ["admin-users-search", "admin-users-filter", "admin-users-sort"].forEach((id) => {
      el(id)?.addEventListener("input", renderUsersSection);
      el(id)?.addEventListener("change", renderUsersSection);
    });

    // Wire Owner Rainy Lounge Controls
    document.querySelectorAll("[data-admin-sound]").forEach((btn) => {
      btn.addEventListener("click", () => setAdminSoundscape(btn.dataset.adminSound));
    });
    el("admin-quick-rain-btn")?.addEventListener("click", () => {
      if (adminState.soundMode === "rain") {
        setAdminSoundscape("off");
      } else {
        switchTab("audio");
        setAdminSoundscape("rain");
      }
    });
    el("admin-rain-volume")?.addEventListener("input", (e) => {
      const vol = Number(e.target.value || 0.22);
      adminState.soundVol = vol;
      if (adminState.soundGain && adminState.audioCtx) {
        adminState.soundGain.gain.setValueAtTime(vol, adminState.audioCtx.currentTime);
      }
      if (el("admin-rain-vol-label")) {
        el("admin-rain-vol-label").textContent = `${Math.round((vol / 0.5) * 100)}%`;
      }
    });

    window.addEventListener("resize", () => {
      if (adminState.soundMode === "rain") resizeRainCanvas();
    });

    // Wire Embedded Player Tone, Voice Mode & Speed Controls
    el("admin-voice-tone-btn")?.addEventListener("click", () => {
      adminState.vocalWarmth = !adminState.vocalWarmth;
      const btn = el("admin-voice-tone-btn");
      if (btn) {
        btn.classList.toggle("is-active", adminState.vocalWarmth);
        btn.setAttribute("aria-pressed", String(adminState.vocalWarmth));
        btn.textContent = `🎙 Studio Warmth: ${adminState.vocalWarmth ? "On" : "Off"}`;
      }
      applyAdminVocalEQValues();
    });

    el("admin-tts-mode-btn")?.addEventListener("click", () => {
      adminState.ttsMode = adminState.ttsMode === "mp3" ? "tts" : "mp3";
      const btn = el("admin-tts-mode-btn");
      if (btn) {
        const isTts = adminState.ttsMode === "tts";
        btn.classList.toggle("is-active", isTts);
        btn.setAttribute("aria-pressed", String(isTts));
        btn.textContent = isTts ? "Voice: Human TTS" : "Voice: Studio MP3";
      }
      if (adminState.selectedBook) {
        playSelectedAdminBook(adminState.selectedBook);
      }
    });

    el("admin-speed-btn")?.addEventListener("click", () => {
      adminState.speedIndex = (adminState.speedIndex + 1) % adminState.speedList.length;
      const spd = adminState.speedList[adminState.speedIndex];
      const btn = el("admin-speed-btn");
      if (btn) btn.textContent = `${spd}x`;
      const audioEl = el("admin-audio-player");
      if (audioEl) audioEl.playbackRate = spd;
      if (adminState.ttsSpeaking && adminState.selectedBook) {
        playAdminBookTts(adminState.selectedBook, 0);
      }
    });

    if ("speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.addEventListener?.("voiceschanged", () => window.speechSynthesis.getVoices());
    }

    // Bootstrap Firebase Web Auth
    try {
      const cfgRes = await fetch("/api/public-config", { cache: "no-store" });
      const cfg = await cfgRes.json();
      if (!cfg.firebaseWebConfig) {
        showAuthStatus(
          "Firebase Web Auth config (NEXT_PUBLIC_FIREBASE_API_KEY / AUTH_DOMAIN / PROJECT_ID) is not configured yet in Vercel.",
        );
        return;
      }

      if (!window.firebase?.apps?.length) {
        window.firebase.initializeApp(cfg.firebaseWebConfig);
      }
      auth = window.firebase.auth();

      auth.onAuthStateChanged((user) => {
        if (user) {
          onUserSignedIn(user);
        } else {
          el("admin-dashboard")?.classList.add("hidden");
          el("admin-signout-btn")?.classList.add("hidden");
          el("admin-topbar-refresh-btn")?.classList.add("hidden");
          el("admin-auth-gate")?.classList.remove("hidden");
        }
      });

      el("admin-google-btn")?.addEventListener("click", async () => {
        showAuthStatus("");
        try {
          const provider = new window.firebase.auth.GoogleAuthProvider();
          await auth.signInWithPopup(provider);
        } catch (err) {
          showAuthStatus(err.message || "Google sign-in failed.");
        }
      });

      el("admin-email-form")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        showAuthStatus("");
        const email = el("admin-email-input")?.value?.trim();
        const pass = el("admin-pass-input")?.value;
        try {
          await auth.signInWithEmailAndPassword(email, pass);
        } catch (err) {
          showAuthStatus(err.message || "Email sign-in failed.");
        }
      });

      el("admin-signout-btn")?.addEventListener("click", async () => {
        await auth.signOut();
        showAuthStatus("Signed out.", false);
      });

      document.querySelectorAll("[data-admin-refresh]").forEach((btn) => {
        btn.addEventListener("click", refreshAdminDataOnly);
      });
    } catch (err) {
      showAuthStatus(err.message || "Could not initialize owner authentication.");
    }
  }

  document.addEventListener("DOMContentLoaded", initAdmin);
})();
