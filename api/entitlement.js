const { admin, getDb, getAuth } = require("./_lib/firebaseAdmin");

const FREE_BOOK_LIMIT = 1;

async function resolveUid(req, bodyUid) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    const decoded = await getAuth().verifyIdToken(authHeader.slice(7).trim());
    return { uid: decoded.uid, email: decoded.email || "" };
  }
  const candidate = typeof bodyUid === "string" ? bodyUid.trim() : "";
  if (!candidate || candidate.length < 6 || candidate.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(candidate)) {
    throw new Error("Valid userId or Firebase Bearer token is required.");
  }
  return { uid: candidate, email: "" };
}

function isProUser(data) {
  if (!data) return false;
  if (data.tier === "founding_lifetime" && data.status === "active") return true;
  if (data.tier === "annual" && data.status === "active") {
    if (!data.expiresAt) return true;
    return Date.parse(data.expiresAt) > Date.now();
  }
  if (data.tier === "weekly" && data.status === "active") {
    if (!data.expiresAt) return true;
    return Date.parse(data.expiresAt) > Date.now();
  }
  return Boolean(data.isPro && data.status === "active");
}

function getIstWeekWindow() {
  const istNow = new Date(Date.now() + 5.5 * 3600 * 1000);
  const day = istNow.getUTCDay(); // 0=Sun, 1=Mon .. 5=Fri, 6=Sat
  const offsetToMon = day === 0 ? -6 : 1 - day;
  const monday = new Date(istNow);
  monday.setUTCDate(istNow.getUTCDate() + offsetToMon);
  const friday = new Date(monday);
  friday.setUTCDate(monday.getUTCDate() + 4);
  const fmt = (d) => d.toISOString().slice(0, 10);
  return { isWeekday: day >= 1 && day <= 5, mondayStr: fmt(monday), fridayStr: fmt(friday) };
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) {
      return res.status(200).json({
        ok: true,
        firestoreConfigured: false,
        allowed: true,
        isPro: false,
        tier: "free",
        freeBookLimit: FREE_BOOK_LIMIT,
      });
    }
    const db = getDb();

    if (req.method === "GET") {
      const { uid } = await resolveUid(req, req.query?.userId);
      const snap = await db.collection("users").doc(uid).get();
      if (!snap.exists) {
        return res.status(200).json({
          ok: true,
          userId: uid,
          tier: "free",
          status: "active",
          isPro: false,
          booksListenedCount: 0,
          allowedBookIds: [],
          freeBookLimit: FREE_BOOK_LIMIT,
        });
      }
      const data = snap.data() || {};
      const pro = isProUser(data);
      return res.status(200).json({
        ok: true,
        userId: uid,
        username: data.username || null,
        tier: data.tier || "free",
        status: data.status || "active",
        isPro: pro,
        foundingBadge: Boolean(data.foundingBadge),
        foundingSpotNumber: data.foundingSpotNumber || null,
        booksListenedCount: Number(data.booksListenedCount || 0),
        allowedBookIds: Array.isArray(data.allowedBookIds) ? data.allowedBookIds : [],
        expiresAt: data.expiresAt || null,
        freeBookLimit: FREE_BOOK_LIMIT,
      });
    }

    // POST: Track listened book summary & enforce 1-summary Free limit atomically
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const bookId = typeof body.bookId === "string" ? body.bookId.trim() : "";
    if (!bookId || !/^[a-zA-Z0-9_-]{1,128}$/.test(bookId)) {
      return res.status(400).json({ ok: false, error: "Valid bookId is required." });
    }

    const { uid, email } = await resolveUid(req, body.userId);
    const userRef = db.collection("users").doc(uid);

    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(userRef);
      const existing = snap.exists
        ? snap.data()
        : {
            uid,
            tier: "free",
            status: "active",
            isPro: false,
            foundingBadge: false,
            booksListenedCount: 0,
            allowedBookIds: [],
          };

      const pro = isProUser(existing);
      const currentIds = Array.isArray(existing.allowedBookIds) ? existing.allowedBookIds : [];
      const alreadyUnlocked = currentIds.includes(bookId);

      // Strict Weekly Pass enforcement: Mon-Fri IST & current week's books only
      if (existing.tier === "weekly" && existing.status === "active" && pro) {
        const win = getIstWeekWindow();
        if (!win.isWeekday) {
          return {
            allowed: false,
            limitReached: true,
            reason: "WEEKLY_WEEKEND_LOCKED",
            isPro: true,
            tier: "weekly",
            allowedBookIds: currentIds,
            booksListenedCount: currentIds.length,
          };
        }
        const bDate = typeof body.bookDate === "string" ? body.bookDate.slice(0, 10) : "";
        if (bDate && (bDate < win.mondayStr || bDate > win.fridayStr)) {
          return {
            allowed: false,
            limitReached: true,
            reason: "WEEKLY_ARCHIVE_LOCKED",
            isPro: true,
            tier: "weekly",
            allowedBookIds: currentIds,
            booksListenedCount: currentIds.length,
          };
        }
      }

      if (!pro && !alreadyUnlocked && currentIds.length >= FREE_BOOK_LIMIT) {
        return {
          allowed: false,
          limitReached: true,
          isPro: false,
          tier: existing.tier || "free",
          allowedBookIds: currentIds,
          booksListenedCount: currentIds.length,
        };
      }

      const nextIds = alreadyUnlocked ? currentIds : [...currentIds, bookId];
      tx.set(
        userRef,
        {
          uid,
          ...(email || body.email ? { email: email || String(body.email).trim() } : {}),
          tier: existing.tier || "free",
          status: existing.status || "active",
          isPro: pro,
          foundingBadge: Boolean(existing.foundingBadge),
          allowedBookIds: nextIds,
          booksListenedCount: nextIds.length,
          ...(!snap.exists ? { createdAt: admin.firestore.FieldValue.serverTimestamp() } : {}),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return {
        allowed: true,
        limitReached: false,
        username: existing.username || null,
        isPro: pro,
        tier: existing.tier || "free",
        allowedBookIds: nextIds,
        booksListenedCount: nextIds.length,
      };
    });

    return res.status(200).json({ ok: true, ...outcome });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || "Entitlement check failed." });
  }
};
