import React, { useEffect, useState } from "react";

const APP_URL =
  (typeof process !== "undefined" && (process.env?.NEXT_PUBLIC_APP_URL || process.env?.APP_URL)) ||
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_APP_URL) ||
  "https://vk-summery.vercel.app";

function loadRazorpayCheckoutSdk() {
  if (typeof window === "undefined") return Promise.resolve(false);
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

export function UpgradeModal({
  isOpen,
  onClose,
  blockedBook = null,
  onSelectTier,
  onUnlocked,
  userId = "",
  foundingSpotsLeft = 100,
  pricingPath = "/pricing.html",
}) {
  const [checkoutError, setCheckoutError] = useState("");
  const [busyTier, setBusyTier] = useState(null);

  const launchDirectCheckout = async (tierId) => {
    if (onSelectTier) {
      onSelectTier(tierId);
      return;
    }
    setCheckoutError("");
    setBusyTier(tierId);
    try {
      const loaded = await loadRazorpayCheckoutSdk();
      if (!loaded) throw new Error("Unable to load Razorpay Checkout.");
      const orderRes = await fetch("/api/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tierId, userId: userId || `vk_${Date.now()}` }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.ok) throw new Error(orderData.error || "Order creation failed.");

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        name: "VK Summary",
        description: orderData.planName,
        ...(orderData.mode === "subscription"
          ? { subscription_id: orderData.subscriptionId }
          : { order_id: orderData.orderId, amount: orderData.amountPaise, currency: orderData.currency || "INR" }),
        theme: { color: "#e0b038" },
        modal: { ondismiss: () => setBusyTier(null) },
        handler: async (resp) => {
          const vRes = await fetch("/api/verify-payment", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tierId, userId, ...resp }),
          });
          const vData = await vRes.json();
          setBusyTier(null);
          if (!vRes.ok || !vData.ok) {
            setCheckoutError(vData.error || "Signature verification failed.");
            return;
          }
          onUnlocked?.(vData.entitlement);
          onClose?.();
        },
      });
      rzp.on("payment.failed", (f) => {
        setBusyTier(null);
        setCheckoutError(f?.error?.description || "Payment declined.");
      });
      rzp.open();
    } catch (err) {
      setBusyTier(null);
      setCheckoutError(err.message || "Checkout unavailable.");
    }
  };
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const cleanAppUrl = String(APP_URL).replace(/\/+$/, "");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(6, 6, 5, 0.78)", backdropFilter: "blur(8px)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="vk-upgrade-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="w-full max-w-lg rounded-[22px] p-6 sm:p-7 shadow-2xl"
        style={{
          backgroundColor: "var(--surface, #1b1711)",
          color: "var(--text, #f0e6d2)",
          border: "1px solid var(--border-strong, rgba(240, 230, 210, 0.24))",
          boxShadow: "var(--shadow-soft, 0 28px 56px -20px rgba(0, 0, 0, 0.72))",
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p
              className="text-[11px] uppercase tracking-[0.14em]"
              style={{ fontFamily: "var(--font-mono)", color: "var(--accent, #e0b038)" }}
            >
              FREE EDITION LIMIT REACHED (1 OF 1 USED)
            </p>
            <h2
              id="vk-upgrade-modal-title"
              className="mt-1.5 text-2xl sm:text-[1.7rem] leading-tight font-semibold"
              style={{ fontFamily: "var(--font-serif)" }}
            >
              {blockedBook?.title
                ? `Unlock "${blockedBook.title}" & the full sanctuary`
                : "Unlock every daily briefing & archive"}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close upgrade modal"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors"
            style={{
              backgroundColor: "var(--surface-elevated, #241f17)",
              border: "1px solid var(--border, rgba(240, 230, 210, 0.12))",
              color: "var(--text-muted, #b0a38b)",
            }}
          >
            ✕
          </button>
        </div>

        <p
          className="mt-3 text-sm leading-relaxed"
          style={{ color: "var(--text-muted, #b0a38b)", fontFamily: "var(--font-sans)" }}
        >
          Your Free pass includes 1 full audio book edition. Upgrade in 15 seconds via UPI, Cards, or NetBanking to unlock
          unlimited books, Studio Soundscapes, 1-Minute Recall decks, Spark cards, and the 3D Constellation archive.
        </p>

        {checkoutError && (
          <p className="mt-2 text-xs" style={{ color: "var(--danger, #e25d5d)", fontFamily: "var(--font-mono)" }}>
            {checkoutError}
          </p>
        )}

        {/* Quick Conversion Options */}
        <div className="mt-5 grid gap-3">
          <button
            type="button"
            disabled={busyTier === "annual"}
            onClick={() => launchDirectCheckout("annual")}
            className="flex w-full items-center justify-between rounded-[15px] p-4 text-left transition-transform hover:-translate-y-0.5"
            style={{
              backgroundColor: "var(--surface-elevated, #241f17)",
              border: "1.5px solid var(--accent, #e0b038)",
            }}
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-base">Annual Pro</span>
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                  style={{
                    backgroundColor: "var(--accent, #e0b038)",
                    color: "var(--accent-ink, #14110b)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  Best Value · Save 71%
                </span>
              </div>
              <p className="mt-0.5 text-xs" style={{ color: "var(--text-muted, #b0a38b)" }}>
                ₹125/mo · All 7 days (Mon–Sun) + full past archive
              </p>
            </div>
            <span className="text-lg font-bold" style={{ fontFamily: "var(--font-mono)", color: "var(--accent, #e0b038)" }}>
              ₹1,499/yr
            </span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={busyTier === "weekly"}
              onClick={() => launchDirectCheckout("weekly")}
              className="rounded-[15px] p-3.5 text-left transition-colors"
              style={{
                backgroundColor: "var(--surface-elevated, #241f17)",
                border: "1px solid var(--border, rgba(240, 230, 210, 0.12))",
              }}
            >
              <span className="text-xs uppercase tracking-wider" style={{ fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                Mon–Fri · This Week Only
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="font-semibold text-sm">Weekly Pass</span>
                <span className="font-bold text-sm" style={{ fontFamily: "var(--font-mono)" }}>₹100/wk</span>
              </div>
            </button>

            <button
              type="button"
              disabled={foundingSpotsLeft <= 0 || busyTier === "lifetime"}
              onClick={() => launchDirectCheckout("lifetime")}
              className="rounded-[15px] p-3.5 text-left transition-colors disabled:opacity-50"
              style={{
                backgroundColor: "var(--surface-elevated, #241f17)",
                border: "1px solid var(--border, rgba(240, 230, 210, 0.12))",
              }}
            >
              <span className="text-xs uppercase tracking-wider" style={{ fontFamily: "var(--font-mono)", color: "var(--accent)" }}>
                {foundingSpotsLeft > 0 ? `${foundingSpotsLeft}/100 Spots Left` : "Sold Out"}
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="font-semibold text-sm">Founding Lifetime</span>
                <span className="font-bold text-sm" style={{ fontFamily: "var(--font-mono)" }}>
                  ₹{(100 - foundingSpotsLeft < 25 ? 1999 : (100 - foundingSpotsLeft < 60 ? 2499 : 2999)).toLocaleString("en-IN")}
                </span>
              </div>
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
          <span className="text-[11px]" style={{ fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
            UPI AutoPay · Cards · Instant Unlock
          </span>
          <a
            href={`${cleanAppUrl}${pricingPath}`}
            className="text-xs font-semibold underline underline-offset-4"
            style={{ color: "var(--accent, #e0b038)" }}
          >
            Compare all 4 plans →
          </a>
        </div>
      </div>
    </div>
  );
}

export default UpgradeModal;
