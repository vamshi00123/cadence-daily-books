const { getDb, getAuth } = require("./_lib/firebaseAdmin");
const { FOUNDING_MAX_SPOTS } = require("./_lib/plans");

function toIso(val) {
  if (!val) return null;
  if (typeof val === "string") return val;
  if (typeof val.toDate === "function") return val.toDate().toISOString();
  return null;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (!adminEmail) {
    return res.status(503).json({
      ok: false,
      error: "ADMIN_EMAIL is not configured in server environment variables.",
    });
  }

  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ ok: false, error: "Missing Firebase Auth Bearer token." });
  }

  try {
    const idToken = authHeader.slice(7).trim();
    const decoded = await getAuth().verifyIdToken(idToken);
    const callerEmail = (decoded.email || "").trim().toLowerCase();

    if (!callerEmail || callerEmail !== adminEmail || decoded.email_verified === false) {
      return res.status(403).json({
        ok: false,
        error: "Forbidden: owner access restricted strictly to ADMIN_EMAIL.",
      });
    }

    const db = getDb();
    const [paymentsSnap, usersSnap, counterSnap] = await Promise.all([
      db.collection("payments").orderBy("timestamp", "desc").limit(200).get().catch(() => db.collection("payments").limit(200).get()),
      db.collection("users").limit(500).get(),
      db.collection("counters").doc("foundingListener").get(),
    ]);

    const payments = [];
    let totalRevenueInr = 0;
    paymentsSnap.forEach((doc) => {
      const p = doc.data() || {};
      const amountInr = Number(p.amountInr ?? Math.round((p.amountPaise || 0) / 100));
      if (p.status === "captured" || p.status === "charged" || !p.status) {
        totalRevenueInr += amountInr;
      }
      payments.push({
        paymentId: p.paymentId || doc.id,
        userId: p.userId || "",
        username: p.username || null,
        email: p.email || "—",
        amountInr,
        plan: p.plan || p.tier || "—",
        status: p.status || "captured",
        timestamp: toIso(p.timestamp),
      });
    });

    const users = [];
    let freeUsers = 0;
    let proUsers = 0;
    let activeSubscriptions = 0;
    let expiredOrCancelled = 0;

    usersSnap.forEach((doc) => {
      const u = doc.data() || {};
      const isPro = Boolean(u.isPro || u.unlimitedAccess);
      if (isPro) proUsers += 1;
      else freeUsers += 1;

      if ((u.tier === "weekly" || u.tier === "annual") && u.status === "active") {
        if (!u.expiresAt || Date.parse(u.expiresAt) > Date.now()) activeSubscriptions += 1;
        else expiredOrCancelled += 1;
      } else if (u.status === "cancelled" || u.status === "inactive") {
        expiredOrCancelled += 1;
      }

      users.push({
        uid: u.uid || doc.id,
        username: u.username || null,
        email: u.email || "Guest session",
        tier: u.tier || "free",
        status: u.status || "active",
        isPro,
        foundingBadge: Boolean(u.foundingBadge),
        foundingSpotNumber: u.foundingSpotNumber || null,
        booksListenedCount: Number(u.booksListenedCount || (Array.isArray(u.allowedBookIds) ? u.allowedBookIds.length : 0)),
        expiresAt: toIso(u.expiresAt),
        updatedAt: toIso(u.updatedAt),
      });
    });

    const counterData = counterSnap.exists ? counterSnap.data() || {} : {};
    const remainingSpots = Math.max(0, Number(counterData.remainingSpots ?? FOUNDING_MAX_SPOTS));

    return res.status(200).json({
      ok: true,
      adminEmail,
      metrics: {
        totalRevenueInr,
        totalPaymentsCount: payments.length,
        activeSubscriptions,
        expiredOrCancelled,
        freeUsers,
        proUsers,
        foundingSpotsRemaining: remainingSpots,
        foundingSpotsTotal: FOUNDING_MAX_SPOTS,
      },
      payments,
      users,
    });
  } catch (err) {
    const isAuthErr = err.code && String(err.code).startsWith("auth/");
    return res.status(isAuthErr ? 401 : 500).json({
      ok: false,
      error: err.message || "Failed to load admin dashboard data.",
    });
  }
};
