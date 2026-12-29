(() => {
  const THEME_KEY = "cadence_theme_v2";
  try {
    const saved = JSON.parse(localStorage.getItem(THEME_KEY) || '"midnight"');
    if (saved && saved !== "midnight") document.documentElement.setAttribute("data-theme", saved);
  } catch { /* ignore */ }

  const authGate = document.getElementById("admin-auth-gate");
  const dashboard = document.getElementById("admin-dashboard");
  const errorBox = document.getElementById("admin-error-box");
  const errorText = document.getElementById("admin-error-text");
  const authControls = document.getElementById("admin-auth-controls");
  const signoutBtn = document.getElementById("admin-signout-btn");
  const googleBtn = document.getElementById("admin-google-signin-btn");
  const emailForm = document.getElementById("admin-email-form");
  const refreshBtn = document.getElementById("admin-refresh-btn");

  let firebaseAuth = null;

  function showError(msg) {
    if (errorText) errorText.textContent = msg;
    errorBox?.classList.remove("hidden");
  }

  function clearError() {
    errorBox?.classList.add("hidden");
  }

  function loadFirebaseCompatSdk() {
    if (window.firebase?.auth) return Promise.resolve(true);
    const load = (src) =>
      new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = src;
        s.async = false;
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
    return load("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js")
      .then(() => load("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js"))
      .then(() => true)
      .catch(() => false);
  }

  function formatDate(iso) {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
    } catch {
      return iso;
    }
  }

  function renderAdminData(data) {
    const m = data.metrics || {};
    document.getElementById("admin-owner-badge").textContent = `VERIFIED OWNER · ${data.adminEmail}`;
    document.getElementById("kpi-revenue").textContent = `₹${Number(m.totalRevenueInr || 0).toLocaleString("en-IN")}`;
    document.getElementById("kpi-payments-count").textContent = `${m.totalPaymentsCount || 0} verified payments`;
    document.getElementById("kpi-subs").textContent = String(m.activeSubscriptions || 0);
    document.getElementById("kpi-subs-expired").textContent = `${m.expiredOrCancelled || 0} expired / cancelled`;
    document.getElementById("kpi-users-ratio").textContent = `${m.proUsers || 0} / ${m.freeUsers || 0}`;
    document.getElementById("kpi-founding").textContent = `${m.foundingSpotsRemaining ?? 100} / ${m.foundingSpotsTotal ?? 100}`;

    const payBody = document.getElementById("admin-payments-tbody");
    payBody.replaceChildren();
    if (!data.payments?.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 6;
      td.className = "muted-cell";
      td.textContent = "No payments recorded yet.";
      tr.appendChild(td);
      payBody.appendChild(tr);
    } else {
      data.payments.forEach((p) => {
        const tr = document.createElement("tr");
        [
          p.email && p.email !== "—" ? p.email : p.userId,
          `₹${p.amountInr}`,
          p.plan,
          p.status,
          p.paymentId,
          formatDate(p.timestamp),
        ].forEach((val) => {
          const td = document.createElement("td");
          td.textContent = String(val ?? "—");
          tr.appendChild(td);
        });
        payBody.appendChild(tr);
      });
    }

    const userBody = document.getElementById("admin-users-tbody");
    userBody.replaceChildren();
    if (!data.users?.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 6;
      td.className = "muted-cell";
      td.textContent = "No users recorded yet.";
      tr.appendChild(td);
      userBody.appendChild(tr);
    } else {
      data.users.forEach((u) => {
        const tr = document.createElement("tr");
        const label = u.email && u.email !== "Guest session" ? `${u.email} (${u.uid.slice(0, 8)})` : u.uid;
        [
          label,
          u.foundingBadge ? `Founding #${u.foundingSpotNumber || 1}` : u.tier,
          u.status,
          u.isPro ? "PRO" : "FREE",
          String(u.booksListenedCount || 0),
          formatDate(u.expiresAt || u.updatedAt),
        ].forEach((val) => {
          const td = document.createElement("td");
          td.textContent = String(val ?? "—");
          tr.appendChild(td);
        });
        userBody.appendChild(tr);
      });
    }
  }

  async function loadEmbeddedAudioLibrary() {
    const listEl = document.getElementById("admin-books-list");
    const playerEl = document.getElementById("admin-audio-player");
    const nowPlaying = document.getElementById("admin-now-playing-label");
    if (!listEl || !playerEl) return;

    try {
      const res = await fetch("data/books.json", { cache: "no-cache" });
      if (!res.ok) return;
      const payload = await res.json();
      listEl.replaceChildren();

      (payload.books || []).forEach((book) => {
        const row = document.createElement("div");
        row.className = "admin-book-row";

        const meta = document.createElement("div");
        meta.className = "admin-book-meta";
        const title = document.createElement("strong");
        title.textContent = book.title;
        const sub = document.createElement("span");
        sub.className = "mono";
        sub.style.fontSize = "0.75rem";
        sub.style.color = "var(--text-muted)";
        sub.textContent = `${book.date} · ${book.author} · ${book.listenMinutes || 10} min`;
        meta.append(title, sub);

        const playBtn = document.createElement("button");
        playBtn.type = "button";
        playBtn.className = book.audioUrl ? "mini-action-btn" : "mini-action-btn";
        playBtn.textContent = book.audioUrl ? "▶ Play Audio" : "No MP3";
        playBtn.disabled = !book.audioUrl;
        playBtn.addEventListener("click", () => {
          if (!book.audioUrl) return;
          playerEl.src = book.audioUrl;
          playerEl.play().catch(() => {});
          if (nowPlaying) nowPlaying.textContent = `Playing: ${book.title} — ${book.author}`;
        });

        row.append(meta, playBtn);
        listEl.appendChild(row);
      });
    } catch { /* ignore */ }
  }

  async function fetchProtectedAdminData(user) {
    clearError();
    if (!user) {
      authGate.classList.remove("hidden");
      dashboard.classList.add("hidden");
      signoutBtn?.classList.add("hidden");
      return;
    }

    try {
      const idToken = await user.getIdToken(true);
      const res = await fetch("/api/admin-data", {
        headers: { Authorization: `Bearer ${idToken}` },
        cache: "no-store",
      });
      const data = await res.json();

      if (res.status === 403 || res.status === 401) {
        authGate.classList.remove("hidden");
        dashboard.classList.add("hidden");
        signoutBtn?.classList.remove("hidden");
        showError(`${res.status}: ${data.error || "Access denied. Only ADMIN_EMAIL is allowed."}`);
        return;
      }

      if (!res.ok || !data.ok) {
        showError(data.error || "Could not load admin metrics.");
        return;
      }

      authGate.classList.add("hidden");
      dashboard.classList.remove("hidden");
      signoutBtn?.classList.remove("hidden");
      renderAdminData(data);
      loadEmbeddedAudioLibrary();
    } catch (err) {
      showError(err.message || "Network error while authenticating admin.");
    }
  }

  async function init() {
    let cfg = null;
    try {
      const res = await fetch("/api/public-config", { cache: "no-store" });
      if (res.ok) cfg = await res.json();
    } catch { /* ignore */ }

    if (!cfg?.firebaseWebConfig) {
      authControls?.classList.add("hidden");
      showError("Firebase Web Auth config (NEXT_PUBLIC_FIREBASE_API_KEY / AUTH_DOMAIN / PROJECT_ID) is not configured yet.");
      return;
    }
    if (!cfg?.adminConfigured) {
      showError("ADMIN_EMAIL is not configured in Vercel Environment Variables.");
    }

    const ok = await loadFirebaseCompatSdk();
    if (!ok || !window.firebase) {
      showError("Could not load Firebase Auth SDK.");
      return;
    }

    if (!window.firebase.apps.length) {
      window.firebase.initializeApp(cfg.firebaseWebConfig);
    }
    firebaseAuth = window.firebase.auth();

    firebaseAuth.onAuthStateChanged((user) => {
      fetchProtectedAdminData(user);
    });

    googleBtn?.addEventListener("click", async () => {
      clearError();
      try {
        const provider = new window.firebase.auth.GoogleAuthProvider();
        await firebaseAuth.signInWithPopup(provider);
      } catch (err) {
        showError(err.message || "Google Sign-In cancelled or failed.");
      }
    });

    emailForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearError();
      const email = document.getElementById("admin-email-input")?.value?.trim();
      const pwd = document.getElementById("admin-password-input")?.value;
      if (!email || !pwd) return;
      try {
        await firebaseAuth.signInWithEmailAndPassword(email, pwd);
      } catch (err) {
        showError(err.message || "Invalid owner credentials.");
      }
    });

    signoutBtn?.addEventListener("click", async () => {
      await firebaseAuth?.signOut();
      authGate.classList.remove("hidden");
      dashboard.classList.add("hidden");
      clearError();
    });

    refreshBtn?.addEventListener("click", () => {
      if (firebaseAuth?.currentUser) fetchProtectedAdminData(firebaseAuth.currentUser);
    });
  }

  init();
})();
