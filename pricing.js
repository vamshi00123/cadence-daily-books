(() => {
  const ENTITLEMENT_KEY = "vk_entitlement_v1";
  const THEME_KEY = "cadence_theme_v2";
  const THEMES = ["midnight", "dark", "paper"];
  const THEME_LABELS = { midnight: "Midnight Paper", dark: "Obsidian", paper: "Warm Paper" };

  let runtimeConfig = {
    appUrl: window.location.origin,
    supportEmail: "vamshithink@gmail.com",
    foundingListener: { totalSpots: 100, remainingSpots: 100, claimedSpots: 0, soldOut: false },
  };
  let lastFailedTier = null;

  function readEntitlement() {
    try {
      const raw = localStorage.getItem(ENTITLEMENT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.userId) return parsed;
      }
    } catch { /* ignore */ }
    const created = {
      userId: `vk_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`,
      username: null,
      tier: "free",
      status: "active",
      unlimitedAccess: false,
      foundingBadge: false,
      foundingSpotNumber: null,
      unlockedBookIds: [],
      expiresAt: null,
    };
    try { localStorage.setItem(ENTITLEMENT_KEY, JSON.stringify(created)); } catch { /* ignore */ }
    return created;
  }

  function writeEntitlement(next) {
    try { localStorage.setItem(ENTITLEMENT_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  }

  function applyTheme(theme) {
    const t = THEMES.includes(theme) ? theme : "midnight";
    if (t === "midnight") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", t);
    const label = document.getElementById("pricing-theme-label");
    if (label) label.textContent = THEME_LABELS[t];
    try { localStorage.setItem(THEME_KEY, JSON.stringify(t)); } catch { /* ignore */ }
  }

  function hydrateAppUrlLinks() {
    const base = (runtimeConfig.appUrl || window.location.origin).replace(/\/+$/, "");
    document.querySelectorAll("[data-app-url]").forEach((el) => { el.textContent = base; });
    document.querySelectorAll("[data-legal-path]").forEach((a) => {
      a.href = `${base}/legal.html#${a.dataset.legalPath}`;
    });
    document.querySelectorAll("[data-support-mail]").forEach((a) => {
      const email = runtimeConfig.supportEmail || "vamshithink@gmail.com";
      a.href = `mailto:${email}`;
      a.textContent = email;
    });
  }

  function renderScarcity() {
    const info = runtimeConfig.foundingListener || { totalSpots: 100, remainingSpots: 100, currentAmountInr: 1999, nextSpotNumber: 1, tierId: "tier1", tierLabel: "Spots 1–25", nextTierAmountInr: 2499 };
    const total = Math.max(1, Number(info.totalSpots || 100));
    const remaining = Math.max(0, Number(info.remainingSpots ?? 100));
    const claimed = Math.max(0, total - remaining);
    const pct = Math.min(100, Math.round((claimed / total) * 100));
    const priceInr = Number(info.currentAmountInr || (claimed < 25 ? 1999 : (claimed < 60 ? 2499 : 2999)));
    const nextSpot = Number(info.nextSpotNumber || claimed + 1);
    const activeTierId = info.tierId || (claimed < 25 ? "tier1" : (claimed < 60 ? "tier2" : "tier3"));
    const nextTierPrice = info.nextTierAmountInr !== undefined ? info.nextTierAmountInr : (claimed < 25 ? 2499 : (claimed < 60 ? 2999 : null));

    const eyebrowEl = document.getElementById("founding-tier-eyebrow");
    const priceEl = document.getElementById("founding-current-price");
    const leftEl = document.getElementById("spots-left-label");
    const pctEl = document.getElementById("spots-pct-label");
    const fillEl = document.getElementById("spots-progress-fill");
    const btnEl = document.getElementById("lifetime-checkout-btn");

    if (eyebrowEl) {
      eyebrowEl.textContent = remaining <= 0 ? "SOLD OUT · 100 / 100" : `${(info.tierLabel || "SPOTS 1–25").toUpperCase()} ACTIVE`;
    }
    if (priceEl) priceEl.textContent = `₹${priceInr.toLocaleString("en-IN")}`;
    if (leftEl) leftEl.textContent = `${remaining} of ${total} spots left`;
    if (pctEl) {
      pctEl.textContent = remaining <= 0 ? "100% claimed" : (nextTierPrice ? `Next: ₹${nextTierPrice.toLocaleString("en-IN")}` : "Final tier");
    }
    if (fillEl) fillEl.style.width = `${pct}%`;

    document.querySelectorAll("#founding-step-ladder .step-pill").forEach((el) => {
      const step = el.dataset.step;
      el.classList.toggle("is-active", remaining > 0 && step === activeTierId);
      el.classList.toggle("is-done", (step === "tier1" && claimed >= 25) || (step === "tier2" && claimed >= 60) || remaining <= 0);
    });

    if (btnEl) {
      if (remaining <= 0) {
        btnEl.disabled = true;
        btnEl.textContent = "Sold Out (100 / 100 Claimed)";
      } else {
        btnEl.disabled = false;
        btnEl.textContent = `Claim Spot #${nextSpot} · ₹${priceInr.toLocaleString("en-IN")}`;
      }
    }
  }

  function renderFoundingBadge() {
    const ent = readEntitlement();
    const badge = document.getElementById("founding-badge-pill");
    if (badge && ent.foundingBadge) {
      badge.textContent = `★ Founding Listener${ent.foundingSpotNumber ? ` #${ent.foundingSpotNumber}` : ""}`;
      badge.classList.remove("hidden");
    }
  }

  function loadRazorpaySdk() {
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

  function showError(tierId, message) {
    lastFailedTier = tierId;
    const box = document.getElementById("pricing-error-banner");
    const text = document.getElementById("pricing-error-text");
    if (text) text.textContent = message;
    box?.classList.remove("hidden");
  }

  function clearAlerts() {
    document.getElementById("pricing-error-banner")?.classList.add("hidden");
    document.getElementById("pricing-success-banner")?.classList.add("hidden");
  }

  function setTierLoading(tierId, isLoading) {
    document.querySelectorAll("[data-checkout-tier]").forEach((btn) => {
      const match = btn.dataset.checkoutTier === tierId;
      if (match) {
        if (isLoading) {
          btn.dataset.originalLabel = btn.textContent;
          btn.textContent = "Opening Razorpay...";
          btn.disabled = true;
        } else {
          if (btn.dataset.originalLabel) btn.textContent = btn.dataset.originalLabel;
          btn.disabled = tierId === "lifetime" && runtimeConfig.foundingListener.remainingSpots <= 0;
        }
      }
    });
  }

  async function claimPricingUsername(rawName) {
    const clean = String(rawName || "").trim().replace(/^@+/, "");
    const statusEl = document.getElementById("pricing-username-status");
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(clean)) {
      const msg = "Username must be 3–20 characters (letters, numbers, underscores only).";
      if (statusEl) {
        statusEl.textContent = msg;
        statusEl.style.color = "var(--danger, #e06c75)";
      }
      throw new Error(msg);
    }

    const ent = readEntitlement();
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

    const updated = { ...ent, ...data.profile, username: data.profile.username };
    writeEntitlement(updated);
    const input = document.getElementById("pricing-username-input");
    if (input) input.value = data.profile.username;
    if (statusEl) {
      statusEl.textContent = `Reserved @${data.profile.username}`;
      statusEl.style.color = "var(--accent)";
    }
    return data.profile.username;
  }

  function syncPricingStatusPill() {
    const ent = readEntitlement();
    const pill = document.getElementById("pricing-plan-status-pill");
    const input = document.getElementById("pricing-username-input");
    if (input && ent.username && !input.value) input.value = ent.username;
    if (!pill) return;
    const isProActive =
      (ent.tier === "founding_lifetime" && ent.status === "active") ||
      ((ent.tier === "annual" || ent.tier === "weekly") && ent.status === "active" && (!ent.expiresAt || Date.parse(ent.expiresAt) > Date.now())) ||
      Boolean(ent.unlimitedAccess);
    const label = ent.foundingBadge
      ? `FOUNDING LISTENER${ent.foundingSpotNumber ? ` #${ent.foundingSpotNumber}` : ""}`
      : isProActive
        ? `PRO (${String(ent.tier || "active").toUpperCase()})`
        : "FREE TIER";
    pill.textContent = `ACCOUNT STATUS · ${label}${ent.username ? ` · @${ent.username}` : ""}`;
  }

  async function startCheckout(tierId) {
    clearAlerts();
    setTierLoading(tierId, true);
    let ent = readEntitlement();

    try {
      const inputEl = document.getElementById("pricing-username-input");
      const rawInput = inputEl ? inputEl.value.trim() : (ent.username || "");
      const verifiedUsername = await claimPricingUsername(rawInput);
      ent = readEntitlement();

      const loaded = await loadRazorpaySdk();
      if (!loaded) throw new Error("Unable to load Razorpay Checkout. Please check your connection and retry.");

      const orderRes = await fetch("/api/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tierId, userId: ent.userId, username: verifiedUsername }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.ok) {
        if (orderData.code === "SOLD_OUT") {
          runtimeConfig.foundingListener.remainingSpots = 0;
          renderScarcity();
        }
        throw new Error(orderData.error || "Could not start payment session.");
      }

      const options = {
        key: orderData.keyId,
        name: "VK Summary",
        description: orderData.planName,
        image: `${(orderData.appUrl || runtimeConfig.appUrl).replace(/\/+$/, "")}/assets/icons/icon-192.png`,
        ...(orderData.mode === "subscription"
          ? { subscription_id: orderData.subscriptionId }
          : { order_id: orderData.orderId, amount: orderData.amountPaise, currency: orderData.currency || "INR" }),
        theme: { color: "#e0b038" },
        modal: { ondismiss: () => setTierLoading(tierId, false) },
        handler: async (resp) => {
          try {
            const verifyRes = await fetch("/api/verify-payment", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ tierId, userId: ent.userId, username: ent.username || "", ...resp }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData.ok) throw new Error(verifyData.error || "Verification failed.");

            const updated = {
              ...ent,
              ...(verifyData.entitlement || {}),
              unlimitedAccess: true,
              status: "active",
            };
            writeEntitlement(updated);
            syncPricingStatusPill();
            if (typeof verifyData.remainingSpots === "number") {
              runtimeConfig.foundingListener.remainingSpots = verifyData.remainingSpots;
              renderScarcity();
            }
            renderFoundingBadge();
            const sBox = document.getElementById("pricing-success-banner");
            const sText = document.getElementById("pricing-success-text");
            if (sText) {
              sText.textContent =
                tierId === "lifetime"
                  ? "Welcome, Founding Listener! Lifetime access and your badge are active."
                  : `Unlocked ${orderData.planName}! Full Pro access is active immediately.`;
            }
            sBox?.classList.remove("hidden");
          } catch (vErr) {
            showError(tierId, vErr.message);
          } finally {
            setTierLoading(tierId, false);
          }
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", (fail) => {
        setTierLoading(tierId, false);
        showError(tierId, fail?.error?.description || "Payment declined. Try UPI or another card.");
      });
      rzp.open();
    } catch (err) {
      setTierLoading(tierId, false);
      showError(tierId, err.message || "Payment setup failed.");
    }
  }

  async function init() {
    let savedTheme = "midnight";
    try { savedTheme = JSON.parse(localStorage.getItem(THEME_KEY) || '"midnight"'); } catch { /* ignore */ }
    applyTheme(savedTheme);
    renderFoundingBadge();
    syncPricingStatusPill();

    document.getElementById("pricing-username-save-btn")?.addEventListener("click", async () => {
      const val = document.getElementById("pricing-username-input")?.value || "";
      try {
        await claimPricingUsername(val);
        syncPricingStatusPill();
      } catch { /* status already updated */ }
    });

    const curEnt = readEntitlement();
    fetch(`/api/profile?userId=${encodeURIComponent(curEnt.userId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((pData) => {
        if (!pData?.ok || !pData.profile) return;
        writeEntitlement({ ...curEnt, ...pData.profile, unlimitedAccess: Boolean(pData.profile.isPro) });
        renderFoundingBadge();
        syncPricingStatusPill();
      })
      .catch(() => {});

    document.getElementById("pricing-theme-btn")?.addEventListener("click", () => {
      let cur = "midnight";
      try { cur = JSON.parse(localStorage.getItem(THEME_KEY) || '"midnight"'); } catch { /* ignore */ }
      const next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
      applyTheme(next);
    });

    document.querySelectorAll("[data-checkout-tier]").forEach((btn) => {
      btn.addEventListener("click", () => startCheckout(btn.dataset.checkoutTier));
    });

    document.getElementById("pricing-retry-btn")?.addEventListener("click", () => {
      if (lastFailedTier) startCheckout(lastFailedTier);
    });

    try {
      const res = await fetch("/api/public-config", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        runtimeConfig = { ...runtimeConfig, ...data };
      }
    } catch { /* fallback defaults */ }

    hydrateAppUrlLinks();
    renderScarcity();

    // Auto-scroll or highlight if ?tier= was passed from UpgradeModal
    const params = new URLSearchParams(window.location.search);
    const preselect = params.get("tier");
    if (preselect) {
      const targetBtn = document.querySelector(`[data-checkout-tier="${preselect}"]`);
      targetBtn?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  init();
})();
