import React, { useCallback, useEffect, useMemo, useState } from "react";

const DEFAULT_APP_URL =
  (typeof process !== "undefined" && (process.env?.NEXT_PUBLIC_APP_URL || process.env?.APP_URL)) ||
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_APP_URL) ||
  "https://vk-summery.vercel.app";

const COMPARISON_ROWS = [
  { label: "Listening Days", free: "1 Book Only", weekly: "Mon–Fri only (no Sat/Sun)", annual: "All 7 Days (Mon–Sun)", lifetime: "All 7 Days Forever" },
  { label: "Past Weeks & Monthly Archive", free: "Locked after 1st book", weekly: "Disappears weekly", annual: "Full Past & Future Archive", lifetime: "Full Archive Forever" },
  { label: "1-Minute Recall Decks", free: "—", weekly: "Current week only", annual: "Unlimited", lifetime: "Unlimited Forever" },
  { label: "Spark Quote Cards (PNG Export)", free: "—", weekly: "Current week only", annual: "Unlimited", lifetime: "Unlimited Forever" },
  { label: "3D Mind Palace & Future Upgrades", free: "—", weekly: "No past-month links", annual: "Full Access", lifetime: "Full Access + All New Categories" },
];

const FAQS = [
  {
    q: "Which payment methods are supported (UPI AutoPay / Cards)?",
    a: "Razorpay Checkout supports UPI (GPay, PhonePe, Paytm, BHIM), UPI AutoPay mandates for Weekly and Annual plans, Visa/Mastercard/RuPay debit & credit cards, and NetBanking.",
  },
  {
    q: "Can I cancel anytime? What happens to Weekly books?",
    a: "Yes. Weekly Pass (₹100/week) and Annual Pro (₹1,499/year) can be cancelled anytime before your next renewal date. Note that on the Weekly Pass, books are accessible Monday–Friday only for that active week and automatically disappear the following week (no Saturday/Sunday or past-month replay).",
  },
  {
    q: "How fast does my Pro access unlock after paying?",
    a: "Immediately. As soon as Razorpay confirms your transaction, our server verifies the cryptographic signature, atomically updates your Firestore entitlement, and unlocks every edition without refreshing.",
  },
];

function loadRazorpayScript() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function PricingPage({
  entitlement,
  onEntitlementUnlocked,
  firebaseIdToken = null,
  firestore = null,
  docFn = null,
  onSnapshotFn = null,
}) {
  const [appUrl, setAppUrl] = useState(String(DEFAULT_APP_URL).replace(/\/+$/, ""));
  const [spotsLeft, setSpotsLeft] = useState(100);
  const [totalSpots, setTotalSpots] = useState(100);
  const [loadingTier, setLoadingTier] = useState(null);
  const [errorState, setErrorState] = useState(null); // { tierId, message }
  const [successBanner, setSuccessBanner] = useState("");
  const [openFaqIndex, setOpenFaqIndex] = useState(0);

  // Load runtime public config + initial Firestore spot count
  const fetchLiveConfig = useCallback(async () => {
    try {
      const res = await fetch("/api/public-config", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.appUrl) setAppUrl(String(data.appUrl).replace(/\/+$/, ""));
      if (data.foundingListener) {
        setSpotsLeft(Math.max(0, Number(data.foundingListener.remainingSpots ?? 100)));
        setTotalSpots(Math.max(1, Number(data.foundingListener.totalSpots ?? 100)));
      }
    } catch {
      // Non-blocking fallback
    }
  }, []);

  useEffect(() => {
    fetchLiveConfig();
  }, [fetchLiveConfig]);

  // Live Firestore real-time listener for counters/foundingListener if client SDK is provided
  useEffect(() => {
    if (!firestore || !docFn || !onSnapshotFn) return undefined;
    const ref = docFn(firestore, "counters", "foundingListener");
    const unsub = onSnapshotFn(ref, (snap) => {
      if (!snap.exists()) return;
      const d = snap.data() || {};
      setSpotsLeft(Math.max(0, Number(d.remainingSpots ?? 100)));
      setTotalSpots(Math.max(1, Number(d.totalSpots ?? 100)));
    });
    return () => unsub();
  }, [firestore, docFn, onSnapshotFn]);

  const isLifetimeSoldOut = spotsLeft <= 0;
  const claimedSpotsCount = Math.max(0, totalSpots - spotsLeft);
  const currentFoundingPrice = claimedSpotsCount < 25 ? 1999 : (claimedSpotsCount < 60 ? 2499 : 2999);
  const nextSpotNum = Math.min(totalSpots, claimedSpotsCount + 1);
  const currentStepId = claimedSpotsCount < 25 ? "tier1" : (claimedSpotsCount < 60 ? "tier2" : "tier3");
  const nextTierPrice = claimedSpotsCount < 25 ? 2499 : (claimedSpotsCount < 60 ? 2999 : null);
  const claimedPercent = useMemo(() => {
    const claimed = Math.max(0, totalSpots - spotsLeft);
    return Math.min(100, Math.round((claimed / totalSpots) * 100));
  }, [spotsLeft, totalSpots]);

  const startCheckout = useCallback(
    async (tierId) => {
      if (tierId === "lifetime" && isLifetimeSoldOut) return;
      setErrorState(null);
      setSuccessBanner("");
      setLoadingTier(tierId);

      try {
        const sdkLoaded = await loadRazorpayScript();
        if (!sdkLoaded) {
          throw new Error("Could not load Razorpay Checkout. Check your network connection and retry.");
        }

        const headers = { "Content-Type": "application/json" };
        if (firebaseIdToken) headers.Authorization = `Bearer ${firebaseIdToken}`;

        const orderRes = await fetch("/api/create-order", {
          method: "POST",
          headers,
          body: JSON.stringify({
            tierId,
            userId: entitlement?.userId || `vk_guest_${Date.now()}`,
          }),
        });

        const orderData = await orderRes.json();
        if (!orderRes.ok || !orderData.ok) {
          if (orderData.code === "SOLD_OUT") setSpotsLeft(0);
          throw new Error(orderData.error || "Failed to create checkout session.");
        }

        const checkoutOptions = {
          key: orderData.keyId,
          name: "VK Summary",
          description: orderData.planName,
          image: `${orderData.appUrl || appUrl}/assets/icons/icon-192.png`,
          ...(orderData.mode === "subscription"
            ? { subscription_id: orderData.subscriptionId }
            : { order_id: orderData.orderId, amount: orderData.amountPaise, currency: orderData.currency || "INR" }),
          theme: { color: "#e0b038" },
          modal: {
            ondismiss: () => setLoadingTier(null),
          },
          handler: async (response) => {
            try {
              const verifyRes = await fetch("/api/verify-payment", {
                method: "POST",
                headers,
                body: JSON.stringify({
                  tierId,
                  userId: entitlement?.userId,
                  ...response,
                }),
              });
              const verifyData = await verifyRes.json();
              if (!verifyRes.ok || !verifyData.ok) {
                throw new Error(verifyData.error || "Payment verification failed.");
              }
              if (typeof verifyData.remainingSpots === "number") {
                setSpotsLeft(verifyData.remainingSpots);
              }
              onEntitlementUnlocked?.(verifyData.entitlement);
              setSuccessBanner(
                tierId === "lifetime"
                  ? "Welcome, Founding Listener! Your lifetime access and badge are active."
                  : `Unlocked ${orderData.planName}! Full Pro sanctuary access is active.`
              );
            } catch (verifyErr) {
              setErrorState({ tierId, message: verifyErr.message });
            } finally {
              setLoadingTier(null);
            }
          },
        };

        const rzp = new window.Razorpay(checkoutOptions);
        rzp.on("payment.failed", (failure) => {
          setLoadingTier(null);
          setErrorState({
            tierId,
            message: failure?.error?.description || "Payment was declined. You can retry with UPI or another card.",
          });
        });
        rzp.open();
      } catch (err) {
        setLoadingTier(null);
        setErrorState({ tierId, message: err.message || "Checkout could not start." });
      }
    },
    [appUrl, entitlement?.userId, firebaseIdToken, isLifetimeSoldOut, onEntitlementUnlocked]
  );

  return (
    <div
      className="min-h-screen px-4 py-10 sm:px-6 lg:px-8"
      style={{ backgroundColor: "var(--bg, #12100c)", color: "var(--text, #f0e6d2)", fontFamily: "var(--font-sans)" }}
    >
      <div className="mx-auto max-w-6xl">
        {/* Editorial Header */}
        <header className="mx-auto max-w-2xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-[11px] uppercase tracking-[0.14em]"
            style={{ backgroundColor: "var(--surface-elevated)", border: "1px solid var(--border)", color: "var(--accent)", fontFamily: "var(--font-mono)" }}>
            <span>VK Summary Membership</span>
            {entitlement?.foundingBadge && (
              <span className="rounded-full px-2 py-0.5 font-bold" style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}>
                ★ Founding Listener #{entitlement.foundingSpotNumber || 1}
              </span>
            )}
          </div>
          <h1 className="mt-4 text-4xl sm:text-5xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-serif)" }}>
            One calm morning ritual. Every great book unlocked.
          </h1>
          <p className="mt-3 text-base sm:text-lg" style={{ color: "var(--text-muted)" }}>
            Start with 1 free edition, test full Pro for ₹49/week, or lock in Founding Listener access before all 100 spots close.
          </p>
        </header>

        {/* Instant Post-Payment Confirmation */}
        {successBanner && (
          <div
            role="status"
            className="mx-auto mt-6 max-w-2xl rounded-[15px] p-4 flex items-center justify-between gap-4"
            style={{ backgroundColor: "var(--accent-soft)", border: "1.5px solid var(--accent)" }}
          >
            <p className="text-sm font-semibold">{successBanner}</p>
            <a
              href={appUrl}
              className="shrink-0 rounded-full px-4 py-2 text-xs font-bold"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
            >
              Start Listening →
            </a>
          </div>
        )}

        {/* Retry / Error Banner */}
        {errorState && (
          <div
            role="alert"
            className="mx-auto mt-6 max-w-2xl rounded-[15px] p-4 flex flex-wrap items-center justify-between gap-3"
            style={{ backgroundColor: "var(--surface)", border: "1px solid var(--danger, #e25d5d)" }}
          >
            <span className="text-sm" style={{ color: "var(--danger, #e25d5d)" }}>{errorState.message}</span>
            <button
              type="button"
              onClick={() => startCheckout(errorState.tierId)}
              className="rounded-full px-3.5 py-1.5 text-xs font-semibold"
              style={{ backgroundColor: "var(--surface-elevated)", border: "1px solid var(--border-strong)" }}
            >
              Retry Checkout
            </button>
          </div>
        )}

        {/* 4 Conversion-Optimized Tier Cards */}
        <section className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4" aria-label="Pricing tiers">
          {/* 1. Free */}
          <article
            className="flex flex-col justify-between rounded-[22px] p-6"
            style={{ backgroundColor: "var(--surface)", border: "1px solid var(--border)" }}
          >
            <div>
              <span className="text-xs uppercase tracking-[0.12em]" style={{ fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                Taster
              </span>
              <h2 className="mt-1 text-2xl font-semibold" style={{ fontFamily: "var(--font-serif)" }}>Free</h2>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="text-3xl font-bold" style={{ fontFamily: "var(--font-mono)" }}>₹0</span>
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>forever</span>
              </div>
              <p className="mt-3 text-sm" style={{ color: "var(--text-muted)" }}>
                Strictly limited to 1 full audio book edition so you can experience VK Summary before upgrading.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm">
                <li>• 1 Book Audio Edition</li>
                <li>• Live Reading Column</li>
                <li style={{ color: "var(--text-muted)" }}>✕ Unlocks blocked on 2nd book</li>
              </ul>
            </div>
            <a
              href={appUrl}
              className="mt-6 inline-flex w-full items-center justify-center rounded-full py-2.5 text-sm font-semibold"
              style={{ backgroundColor: "var(--surface-elevated)", border: "1px solid var(--border-strong)" }}
            >
              Listen to 1 Free Book
            </a>
          </article>

          {/* 2. Weekly Pass */}
          <article
            className="flex flex-col justify-between rounded-[22px] p-6"
            style={{ backgroundColor: "var(--surface)", border: "1px solid var(--border)" }}
          >
            <div>
              <span className="text-xs uppercase tracking-[0.12em]" style={{ fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                Mon–Fri · Current Week Only
              </span>
              <h2 className="mt-1 text-2xl font-semibold" style={{ fontFamily: "var(--font-serif)" }}>Weekly Pass</h2>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="text-3xl font-bold" style={{ fontFamily: "var(--font-mono)" }}>₹100</span>
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>/ week</span>
              </div>
              <p className="mt-3 text-sm" style={{ color: "var(--text-muted)" }}>
                Listen Monday–Friday to this week's daily books. Past weeks and weekend access are not included—this week's books disappear automatically when the next week starts.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm">
                <li>• Active Mon–Fri only (locked Sat &amp; Sun)</li>
                <li>• Current week's daily books only</li>
                <li style={{ color: "var(--text-muted)" }}>✕ Past-month &amp; past-week books expire</li>
                <li>• Live reading, Recall Deck &amp; Spark quotes</li>
              </ul>
              <p className="mt-3 text-[11px]" style={{ fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                Terms: Books expire automatically every week. No weekend (Sat/Sun) or past-month replay.
              </p>
            </div>
            <button
              type="button"
              disabled={loadingTier === "weekly"}
              onClick={() => startCheckout("weekly")}
              className="mt-6 w-full rounded-full py-2.5 text-sm font-semibold transition-transform hover:-translate-y-0.5 disabled:opacity-60"
              style={{ backgroundColor: "var(--surface-elevated)", border: "1px solid var(--border-strong)" }}
            >
              {loadingTier === "weekly" ? "Opening Checkout..." : "Start Weekly Pass · ₹100"}
            </button>
          </article>

          {/* 3. Annual Pro (Best Value Elevated Card) */}
          <article
            className="relative flex flex-col justify-between rounded-[22px] p-6"
            style={{
              backgroundColor: "var(--surface-elevated)",
              border: "2px solid var(--accent)",
              boxShadow: "var(--shadow-soft)",
            }}
          >
            <span
              className="absolute -top-3 right-5 rounded-full px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)", fontFamily: "var(--font-mono)" }}
            >
              Best Value
            </span>
            <div>
              <span className="text-xs uppercase tracking-[0.12em]" style={{ fontFamily: "var(--font-mono)", color: "var(--accent)" }}>
                ₹125/mo — Save 71% vs Weekly
              </span>
              <h2 className="mt-1 text-2xl font-semibold" style={{ fontFamily: "var(--font-serif)" }}>Annual Pro</h2>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="text-3xl font-bold" style={{ fontFamily: "var(--font-mono)", color: "var(--accent)" }}>₹1,499</span>
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>/ year</span>
              </div>
              <p className="mt-3 text-sm" style={{ color: "var(--text-muted)" }}>
                All 7 days (Mon–Sun) + full past archive across Strategy, Money, Psychology &amp; Startups.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm">
                <li>• Listen 7 days a week (includes Sat &amp; Sun)</li>
                <li>• Every past &amp; upcoming daily edition</li>
                <li>• 1-Minute Recall Decks &amp; Spark PNGs</li>
                <li>• 3D Mind Palace &amp; future upgrades</li>
              </ul>
            </div>
            <button
              type="button"
              disabled={loadingTier === "annual"}
              onClick={() => startCheckout("annual")}
              className="mt-6 w-full rounded-full py-2.5 text-sm font-bold transition-transform hover:-translate-y-0.5 disabled:opacity-60"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
            >
              {loadingTier === "annual" ? "Opening Checkout..." : "Unlock Annual Pro · ₹1,499"}
            </button>
          </article>

          {/* 4. Founding Listener Lifetime Deal (Stepped 100-Spot Scarcity Counter) */}
          <article
            className="relative flex flex-col justify-between rounded-[22px] p-6"
            style={{ backgroundColor: "var(--surface)", border: "1px solid var(--border-strong)" }}
          >
            <div
              role="status"
              className="founding-popup-pill mb-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold"
              style={{
                backgroundColor: "var(--accent-soft)",
                border: "1px solid var(--accent)",
                color: "var(--accent)",
              }}
            >
              <span className="popup-dot" aria-hidden="true" />
              <span>15 are already added in this category.</span>
            </div>
            <div>
              <span className="text-xs uppercase tracking-[0.12em]" style={{ fontFamily: "var(--font-mono)", color: "var(--accent)" }}>
                {isLifetimeSoldOut ? "Sold Out · 100 / 100" : (currentStepId === "tier1" ? "Spots 1–25 Active" : (currentStepId === "tier2" ? "Spots 26–60 Active" : "Spots 61–100 Active"))}
              </span>
              <h2 className="mt-1 text-2xl font-semibold" style={{ fontFamily: "var(--font-serif)" }}>Founding Listener</h2>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="text-3xl font-bold" style={{ fontFamily: "var(--font-mono)" }}>₹{currentFoundingPrice.toLocaleString("en-IN")}</span>
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>one-time</span>
              </div>

              {/* Live Firestore Scarcity Progress Bar + Stepped Ladder */}
              <div className="mt-4 rounded-xl p-3" style={{ backgroundColor: "var(--surface-elevated)", border: "1px solid var(--border)" }}>
                <div className="flex items-center justify-between text-xs" style={{ fontFamily: "var(--font-mono)" }}>
                  <span>{isLifetimeSoldOut ? "0 of 100 spots left" : `${spotsLeft} of ${totalSpots} spots left`}</span>
                  <span style={{ color: "var(--accent)" }}>
                    {isLifetimeSoldOut ? "100% claimed" : (nextTierPrice ? `Next: ₹${nextTierPrice.toLocaleString("en-IN")}` : "Final tier")}
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: "var(--surface-muted)" }}>
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{ width: `${claimedPercent}%`, backgroundColor: "var(--accent)" }}
                  />
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-[10px] text-center" style={{ fontFamily: "var(--font-mono)" }}>
                  <span className="rounded py-1" style={{ border: "1px solid var(--border)", ...(currentStepId === "tier1" && !isLifetimeSoldOut ? { borderColor: "var(--accent)", color: "var(--accent)", fontWeight: 700 } : { opacity: 0.55 }) }}>1–25: ₹1,999</span>
                  <span className="rounded py-1" style={{ border: "1px solid var(--border)", ...(currentStepId === "tier2" && !isLifetimeSoldOut ? { borderColor: "var(--accent)", color: "var(--accent)", fontWeight: 700 } : { opacity: 0.55 }) }}>26–60: ₹2,499</span>
                  <span className="rounded py-1" style={{ border: "1px solid var(--border)", ...(currentStepId === "tier3" && !isLifetimeSoldOut ? { borderColor: "var(--accent)", color: "var(--accent)", fontWeight: 700 } : { opacity: 0.55 }) }}>61–100: ₹2,999</span>
                </div>
              </div>

              <ul className="mt-4 space-y-2.5 text-sm">
                <li>• Pay once, listen 7 days a week forever</li>
                <li>• Full past &amp; future archive unlocked</li>
                <li>• Founding Listener #1–100 recognition</li>
                <li>• All new categories &amp; reasoning upgrades</li>
              </ul>
            </div>

            <button
              type="button"
              disabled={isLifetimeSoldOut || loadingTier === "lifetime"}
              onClick={() => startCheckout("lifetime")}
              className="mt-6 w-full rounded-full py-2.5 text-sm font-semibold transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                backgroundColor: isLifetimeSoldOut ? "var(--surface-muted)" : "var(--surface-elevated)",
                border: "1.5px solid var(--accent)",
                color: isLifetimeSoldOut ? "var(--text-muted)" : "var(--accent)",
              }}
            >
              {isLifetimeSoldOut
                ? "Sold Out (100 / 100 Claimed)"
                : loadingTier === "lifetime"
                  ? "Opening Checkout..."
                  : `Claim Spot #${nextSpotNum} · ₹${currentFoundingPrice.toLocaleString("en-IN")}`}
            </button>
          </article>
        </section>

        {/* Razorpay Trust Strip */}
        <div
          className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 rounded-[15px] px-5 py-3 text-xs"
          style={{ backgroundColor: "var(--surface)", border: "1px solid var(--border)", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}
        >
          <span>🔒 Secured by Razorpay 256-bit SSL</span>
          <span>• UPI AutoPay / GPay / PhonePe</span>
          <span>• Visa / Mastercard / RuPay</span>
          <span>• Instant Firestore Entitlement Sync</span>
        </div>

        {/* Scannable Feature Comparison Matrix */}
        <section className="mt-14" aria-labelledby="compare-heading">
          <h2 id="compare-heading" className="text-2xl font-semibold" style={{ fontFamily: "var(--font-serif)" }}>
            Compare plans side by side
          </h2>
          <div className="mt-4 overflow-x-auto rounded-[18px]" style={{ border: "1px solid var(--border)", backgroundColor: "var(--surface)" }}>
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-strong)", backgroundColor: "var(--surface-elevated)" }}>
                  <th className="p-4 font-semibold">Feature</th>
                  <th className="p-4 font-semibold">Free (₹0)</th>
                  <th className="p-4 font-semibold">Weekly (₹49)</th>
                  <th className="p-4 font-semibold" style={{ color: "var(--accent)" }}>Annual Pro (₹1,499)</th>
                  <th className="p-4 font-semibold">Lifetime (₹1,999–₹2,999)</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.label} style={{ borderBottom: "1px solid var(--border)" }}>
                    <td className="p-4 font-medium">{row.label}</td>
                    <td className="p-4" style={{ color: "var(--text-muted)" }}>{row.free}</td>
                    <td className="p-4">{row.weekly}</td>
                    <td className="p-4 font-semibold" style={{ color: "var(--accent)" }}>{row.annual}</td>
                    <td className="p-4">{row.lifetime}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3-Question FAQ Accordion */}
        <section className="mx-auto mt-14 max-w-3xl" aria-labelledby="faq-heading">
          <h2 id="faq-heading" className="text-2xl font-semibold" style={{ fontFamily: "var(--font-serif)" }}>
            Frequently asked questions
          </h2>
          <div className="mt-4 space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={item.q}
                  className="rounded-[15px]"
                  style={{ backgroundColor: "var(--surface)", border: "1px solid var(--border)" }}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? -1 : idx)}
                    className="flex w-full items-center justify-between gap-4 p-4 text-left font-medium"
                  >
                    <span>{item.q}</span>
                    <span style={{ fontFamily: "var(--font-mono)", color: "var(--accent)" }}>{isOpen ? "−" : "+"}</span>
                  </button>
                  {isOpen && (
                    <p className="px-4 pb-4 text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Razorpay KYC-Compliant Legal Footer */}
        <footer
          className="mt-14 flex flex-wrap items-center justify-between gap-4 pt-6 text-xs"
          style={{ borderTop: "1px solid var(--border)", color: "var(--text-muted)" }}
        >
          <span>VK Summary · Independent Book Review Sanctuary</span>
          <nav className="flex flex-wrap items-center gap-5" aria-label="Legal links">
            <a href={`${appUrl}/legal.html#terms`} className="hover:underline">Terms of Service</a>
            <a href={`${appUrl}/legal.html#privacy`} className="hover:underline">Privacy Policy</a>
            <a href={`${appUrl}/legal.html#refunds`} className="hover:underline">Refund &amp; Cancellation</a>
            <a href={`${appUrl}/legal.html#contact`} className="hover:underline">Contact</a>
          </nav>
        </footer>
      </div>
    </div>
  );
}

export default PricingPage;
