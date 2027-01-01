(() => {
  const THEME_KEY = "cadence_theme_v2";
  const ENTITLEMENT_KEY = "vk_entitlement_v1";

  try {
    const saved = JSON.parse(localStorage.getItem(THEME_KEY) || '"midnight"');
    if (saved && saved !== "midnight") document.documentElement.setAttribute("data-theme", saved);
  } catch { /* ignore */ }

  const listEl = document.getElementById("podcast-episodes-list");
  const bannerEl = document.getElementById("podcast-tier-banner");
  const dialogEl = document.getElementById("podcast-upgrade-dialog");
  const lockedTitleEl = document.getElementById("podcast-locked-book-title");
  const errorEl = document.getElementById("podcast-upgrade-error");
  const usernameInput = document.getElementById("podcast-username-input");

  let latestBooks = [];
  let todayBookId = null;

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

  function hasProAccess(ent) {
    if (!ent) return false;
    if (ent.tier === "founding_lifetime" && ent.status === "active") return true;
    if ((ent.tier === "annual" || ent.tier === "weekly") && ent.status === "active") {
      if (!ent.expiresAt) return true;
      return Date.parse(ent.expiresAt) > Date.now();
    }
    return Boolean(ent.unlimitedAccess || ent.isPro);
  }

  function isBookAllowedForUser(book, ent) {
    if (!book || !book.id) return false;
    if (hasProAccess(ent)) return true;

    const unlocked = Array.isArray(ent.unlockedBookIds) ? ent.unlockedBookIds : [];
    if (unlocked.includes(book.id)) return true;
    // Free users who haven't used their 1 free book yet can listen ONLY to today's edition
    if (unlocked.length === 0 && book.id === (todayBookId || latestBooks[0]?.id)) return true;
    return false;
  }

  function openPodcastUpgradeModal(book) {
    if (errorEl) errorEl.classList.add("hidden");
    const ent = readEntitlement();
    if (usernameInput && ent.username && !usernameInput.value) {
      usernameInput.value = ent.username;
    }
    if (lockedTitleEl) {
      lockedTitleEl.textContent = book?.title ? `"${book.title}"` : "previous sessions";
    }
    if (dialogEl && typeof dialogEl.showModal === "function") {
      dialogEl.showModal();
      dialogEl.scrollTop = 0;
    } else {
      window.location.href = "pricing.html";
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

  async function launchPodcastCheckout(tierId, btn) {
    if (errorEl) errorEl.classList.add("hidden");
    let ent = readEntitlement();
    if (btn) btn.disabled = true;

    try {
      const rawName = (usernameInput ? usernameInput.value : ent.username || "").trim().replace(/^@+/, "");
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(rawName)) {
        throw new Error("Choose a unique username (3–20 letters, numbers, or _) before payment.");
      }

      const profRes = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: ent.userId, username: rawName }),
      });
      const profData = await profRes.json();
      if (!profRes.ok || !profData.ok) {
        throw new Error(profData.error || "This username is already taken. Please choose another.");
      }

      ent = { ...ent, ...profData.profile, username: profData.profile.username };
      writeEntitlement(ent);

      const [loaded, orderRes] = await Promise.all([
        loadRazorpaySdk(),
        fetch("/api/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tierId, userId: ent.userId, username: ent.username }),
        }),
      ]);
      if (!loaded) throw new Error("Unable to load Razorpay Checkout.");
      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.ok) throw new Error(orderData.error || "Unable to initiate payment.");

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
              body: JSON.stringify({ tierId, userId: ent.userId, username: ent.username, ...resp }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData.ok) throw new Error(verifyData.error || "Verification failed.");

            writeEntitlement({
              ...ent,
              ...(verifyData.entitlement || {}),
              isPro: true,
              unlimitedAccess: true,
              status: "active",
            });
            dialogEl?.close();
            renderEpisodes();
          } catch (vErr) {
            if (errorEl) {
              errorEl.textContent = vErr.message;
              errorEl.classList.remove("hidden");
            }
            dialogEl?.showModal();
          }
        },
      });
      rzp.on("payment.failed", (fail) => {
        if (errorEl) {
          errorEl.textContent = fail?.error?.description || "Payment failed.";
          errorEl.classList.remove("hidden");
        }
        dialogEl?.showModal();
      });
      dialogEl?.close();
      rzp.open();
    } catch (err) {
      if (errorEl) {
        errorEl.textContent = err.message || "Checkout unavailable.";
        errorEl.classList.remove("hidden");
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function renderEpisodes() {
    if (!listEl || !latestBooks.length) return;
    const ent = readEntitlement();
    const pro = hasProAccess(ent);
    const activeTodayId = todayBookId || latestBooks[0]?.id;

    if (bannerEl) {
      const unamePart = ent.username ? `@${ent.username} · ` : "";
      bannerEl.textContent = pro
        ? `${unamePart}PRO ACCESS · ALL AUDIO EDITIONS UNLOCKED`
        : `${unamePart}FREE TIER · TODAY'S 1 AUDIO EDITION UNLOCKED`;
    }

    listEl.replaceChildren();
    latestBooks.slice(0, 30).forEach((b) => {
      const allowed = isBookAllowedForUser(b, ent);
      const isToday = b.id === activeTodayId;

      const card = document.createElement("article");
      card.className = "clean-card";
      card.style.marginBottom = "12px";

      const meta = document.createElement("span");
      meta.className = "eyebrow mono";
      meta.textContent = `${b.date} · ${b.category || "Book Summary"} · ${b.listenMinutes || 10} min`;
      if (!allowed) {
        const lockPill = document.createElement("span");
        lockPill.className = "podcast-lock-pill";
        lockPill.textContent = "PRO ONLY";
        meta.appendChild(lockPill);
      } else if (isToday) {
        const todayPill = document.createElement("span");
        todayPill.className = "podcast-lock-pill";
        todayPill.textContent = "TODAY";
        meta.appendChild(todayPill);
      }

      const h3 = document.createElement("h3");
      h3.style.fontFamily = "var(--font-serif)";
      h3.style.margin = "6px 0";
      h3.textContent = `${b.title} — ${b.author}`;

      const desc = document.createElement("p");
      desc.style.color = "var(--text-muted)";
      desc.style.margin = "0 0 12px";
      desc.style.fontSize = "0.92rem";
      desc.textContent = b.hook || b.coreThesis || "";

      const actions = document.createElement("div");
      actions.style.display = "flex";
      actions.style.gap = "16px";
      actions.style.flexWrap = "wrap";

      if (allowed) {
        const openLink = document.createElement("a");
        openLink.href = `./#${encodeURIComponent(b.id)}`;
        openLink.className = "legal-link";
        openLink.textContent = "Open Edition →";
        actions.appendChild(openLink);

        if (b.audioUrl) {
          const mp3Link = document.createElement("a");
          mp3Link.href = b.audioUrl;
          mp3Link.className = "legal-link";
          mp3Link.textContent = "Listen / Download MP3";
          actions.appendChild(mp3Link);
        }
      } else {
        const lockedAudioBtn = document.createElement("button");
        lockedAudioBtn.type = "button";
        lockedAudioBtn.className = "legal-link podcast-locked-btn";
        lockedAudioBtn.textContent = "Unlock Previous Session MP3 (Pro) →";
        lockedAudioBtn.addEventListener("click", () => openPodcastUpgradeModal(b));
        actions.appendChild(lockedAudioBtn);
      }

      card.append(meta, h3, desc, actions);
      listEl.appendChild(card);
    });
  }

  // Modal wiring + Safari closedby fallback
  dialogEl?.querySelector("[data-close-podcast-dialog]")?.addEventListener("click", () => dialogEl.close());
  if (dialogEl && !("closedBy" in HTMLDialogElement.prototype)) {
    const isOut = (e) => {
      const r = dialogEl.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let downOut = false;
    dialogEl.addEventListener("pointerdown", (e) => { downOut = isOut(e); });
    dialogEl.addEventListener("pointerup", (e) => { if (downOut && isOut(e)) dialogEl.close(); });
  }
  dialogEl?.addEventListener("close", () => { dialogEl.returnValue = ""; });
  dialogEl?.addEventListener("click", (e) => {
    const tierBtn = e.target.closest("[data-podcast-tier]");
    if (tierBtn) launchPodcastCheckout(tierBtn.dataset.podcastTier, tierBtn);
  });

  // Hydrate books, today ID, Founding badge spots, and server entitlement
  const ent = readEntitlement();
  Promise.all([
    fetch("data/books.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch("data/today.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch(`/api/entitlement?userId=${encodeURIComponent(ent.userId)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch("/api/public-config", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]).then(([booksData, todayData, entData, cfg]) => {
    if (booksData?.books?.length) latestBooks = booksData.books;
    if (todayData?.bookId) todayBookId = todayData.bookId;

    if (entData?.ok) {
      writeEntitlement({
        ...ent,
        username: entData.username || ent.username || null,
        tier: entData.tier || ent.tier,
        status: entData.status || ent.status,
        isPro: Boolean(entData.isPro),
        unlimitedAccess: Boolean(entData.isPro),
        foundingBadge: Boolean(entData.foundingBadge),
        foundingSpotNumber: entData.foundingSpotNumber || ent.foundingSpotNumber,
        unlockedBookIds: Array.isArray(entData.allowedBookIds) && entData.allowedBookIds.length
          ? entData.allowedBookIds
          : ent.unlockedBookIds,
        expiresAt: entData.expiresAt || ent.expiresAt,
      });
    }

    if (cfg?.foundingListener) {
      const fl = cfg.foundingListener;
      const badge = document.getElementById("podcast-spots-badge");
      const priceEl = document.getElementById("podcast-lifetime-price");
      if (badge) badge.textContent = `${fl.tierLabel || "Spots 1–25"} · ${fl.remainingSpots}/100 Left`;
      if (priceEl) priceEl.textContent = `₹${Number(fl.currentAmountInr || 1999).toLocaleString("en-IN")}`;
    }

    renderEpisodes();
  });
})();
