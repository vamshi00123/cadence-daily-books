const { getDb } = require("./_lib/firebaseAdmin");
const { FOUNDING_MAX_SPOTS, getAppUrl } = require("./_lib/plans");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "public, max-age=15, stale-while-revalidate=30");

  const appUrl = getAppUrl();
  const razorpayKeyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || "";
  const supportEmail = process.env.SUPPORT_EMAIL || "support@vksummary.com";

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
    razorpayConfigured: Boolean(razorpayKeyId),
    firestoreConfigured,
    foundingListener: {
      totalSpots: FOUNDING_MAX_SPOTS,
      remainingSpots,
      claimedSpots,
      soldOut: remainingSpots <= 0,
    },
  });
};
