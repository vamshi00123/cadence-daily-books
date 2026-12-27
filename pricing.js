(() => {
  const ENTITLEMENT_KEY = "vk_entitlement_v1";
  const THEME_KEY = "cadence_theme_v2";
  const THEMES = ["midnight", "dark", "paper"];
  const THEME_LABELS = { midnight: "Midnight Paper", dark: "Obsidian", paper: "Warm Paper" };

  let runtimeConfig = {
    appUrl: window.location.origin,
    supportEmail: "support@vksummary.com",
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
      const email = runtimeConfig.supportEmail || "support@vksummary.com";
      a.href = `mailto:${email}`;
      a.textContent = email;
    });
  }

  function renderScarcity() {
    const info = runtimeConfig.foundingListener || { totalSpots: 100, remainingSpots: 100 };
    const total = Math.max(1, Number(info.totalSpots || 100));
    const remaining = Math.max(0, Number(info.remainingSpots ?? 100));
    const claimed = Math.max(0, total - remaining);
    const pct = Math.min(100, Math.round((claimed / total) * 100));

    const leftEl = document.getElementById("spots-left-label");
    const pctEl = document.getElementById("spots-pct-label");
    const fillEl = document.getElementById("spots-progress-fill");
    const btnEl = document.getElementById("lifetime-checkout-btn");

    if (leftEl) leftEl.textContent = `${remaining} of ${total} spots left`;
    if (pctEl) pctEl.textContent = `${pct}% claimed`;
    if (fillEl) fillEl.style.width = `${pct}%`;

    if (btnEl) {
      if (remaining <= 0) {
        btnEl.disabled = true;
        btnEl.textContent = "Sold Out (100 / 100 Claimed)";
      } else {
        btnEl.disabled = false;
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

  async function startCheckout(tierId) {
    clearAlerts();
    setTierLoading(tierId, true);
    const ent = readEntitlement();

    try {
      const loaded = await loadRazorpaySdk();
      if (!loaded) throw new Error("Unable to load Razorpay Checkout. Please check your connection and retry.");

      const orderRes = await fetch("/api/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tierId, userId: ent.userId }),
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
              body: JSON.stringify({ tierId, userId: ent.userId, ...resp }),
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
