const { getDb } = require("./_lib/firebaseAdmin");
const { FOUNDING_MAX_SPOTS, getAppUrl } = require("./_lib/plans");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "public, max-age=15, stale-while-revalidate=30");

  const appUrl = getAppUrl();
  const razorpayKeyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || "";
  const supportEmail = process.env.SUPPORT_EMAIL || "support@vksummary.com";

  // Public Firebase Web SDK config (non-secret client identifiers only)
  const firebaseApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "";
  const firebaseAuthDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "";
  const firebaseProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || "";
  const firebaseAppId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "";

  const firebaseWebConfig =
    firebaseApiKey && firebaseAuthDomain && firebaseProjectId
      ? {
          apiKey: firebaseApiKey,
          authDomain: firebaseAuthDomain,
          projectId: firebaseProjectId,
          ...(firebaseAppId ? { appId: firebaseAppId } : {}),
        }
      : null;

  let remainingSpots = FOUNDING_MAX_SPOTS;
  let claimedSpots = 0;
  let firestoreConfigured = false;

  try {
    const db = getDb();
    const snap = await db.collection("counters").doc("foundingListener").get();
    firestoreConfigured = true;
    if (snap.exists) {
      const data = snap.data() || {};
      remainingSpots = Math.max(0, Number(data.remainingSpots ?? FOUNDING_MAX_SPOTS));
      claimedSpots = Math.max(0, Number(data.claimedSpots ?? FOUNDING_MAX_SPOTS - remainingSpots));
    }
  } catch {
    // Graceful fallback when Firebase Admin env vars are not yet configured
  }

  return res.status(200).json({
    ok: true,
    appUrl,
    supportEmail,
    razorpayMode: process.env.RAZORPAY_MODE || (razorpayKeyId.startsWith("rzp_live_") ? "live" : "test"),
    razorpayConfigured: Boolean(razorpayKeyId),
    firestoreConfigured,
    firebaseWebConfig,
    adminConfigured: Boolean(process.env.ADMIN_EMAIL),
    foundingListener: {
      totalSpots: FOUNDING_MAX_SPOTS,
      remainingSpots,
      claimedSpots,
      soldOut: remainingSpots <= 0,
    },
  });
};
