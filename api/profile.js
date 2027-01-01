const { admin, getDb, getAuth } = require("./_lib/firebaseAdmin");

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "owner",
  "root",
  "support",
  "vksummary",
  "vk_summary",
  "system",
  "moderator",
  "mod",
  "staff",
  "official",
  "billing",
  "pricing",
  "podcast",
]);

function normalizeUsername(raw) {
  return String(raw || "").trim().replace(/^@+/, "");
}

function validateUsername(raw) {
  const clean = normalizeUsername(raw);
  if (!USERNAME_RE.test(clean)) {
    throw new Error("Username must be 3 to 20 characters using letters, numbers, or underscores.");
  }
  const lower = clean.toLowerCase();
  if (RESERVED_USERNAMES.has(lower)) {
    throw new Error("That username is reserved. Please choose another.");
  }
  return { username: clean, usernameLower: lower };
}

async function resolveUid(req, bodyUid) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    const decoded = await getAuth().verifyIdToken(authHeader.slice(7).trim());
    return { uid: decoded.uid, email: decoded.email || "" };
  }
  const candidate = typeof bodyUid === "string" ? bodyUid.trim() : "";
  if (!candidate || candidate.length < 6 || candidate.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(candidate)) {
    throw new Error("Valid userId session is required.");
  }
  return { uid: candidate, email: "" };
}

function isProActive(data) {
  if (!data) return false;
  if (data.tier === "founding_lifetime" && data.status === "active") return true;
  if ((data.tier === "annual" || data.tier === "weekly") && data.status === "active") {
    if (!data.expiresAt) return true;
    return Date.parse(data.expiresAt) > Date.now();
  }
  return Boolean(data.isPro && data.status === "active");
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) {
      return res.status(503).json({
        ok: false,
        error: "Profile database is not configured yet.",
      });
    }

    const db = getDb();

    if (req.method === "GET") {
      const { uid } = await resolveUid(req, req.query?.userId);
      const snap = await db.collection("users").doc(uid).get();
      if (!snap.exists) {
        return res.status(200).json({
          ok: true,
          profile: {
            uid,
            username: null,
            tier: "free",
            status: "active",
            isPro: false,
            foundingBadge: false,
            foundingSpotNumber: null,
            booksListenedCount: 0,
            expiresAt: null,
          },
        });
      }
      const d = snap.data() || {};
      return res.status(200).json({
        ok: true,
        profile: {
          uid,
          username: d.username || null,
          tier: d.tier || "free",
          status: d.status || "active",
          isPro: isProActive(d),
          foundingBadge: Boolean(d.foundingBadge),
          foundingSpotNumber: d.foundingSpotNumber || null,
          booksListenedCount: Number(d.booksListenedCount || 0),
          expiresAt: d.expiresAt || null,
        },
      });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { uid, email } = await resolveUid(req, body.userId);
    const { username, usernameLower } = validateUsername(body.username);

    const userRef = db.collection("users").doc(uid);
    const unameRef = db.collection("usernames").doc(usernameLower);

    const result = await db.runTransaction(async (tx) => {
      const [userSnap, unameSnap] = await Promise.all([tx.get(userRef), tx.get(unameRef)]);
      const existingUser = userSnap.exists ? userSnap.data() || {} : null;
      const oldLower = existingUser?.usernameLower || "";
      const oldRef = oldLower && oldLower !== usernameLower ? db.collection("usernames").doc(oldLower) : null;
      const oldSnap = oldRef ? await tx.get(oldRef) : null;

      if (unameSnap.exists && unameSnap.data()?.uid !== uid) {
        const err = new Error("This username is already taken. Please choose another.");
        err.statusCode = 409;
        err.code = "USERNAME_TAKEN";
        throw err;
      }

      if (oldRef && oldSnap && oldSnap.exists && oldSnap.data()?.uid === uid) {
        tx.delete(oldRef);
      }

      tx.set(
        unameRef,
        {
          uid,
          username,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      const profileFields = existingUser
        ? {
            uid,
            username,
            usernameLower,
            ...(email ? { email } : {}),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          }
        : {
            uid,
            username,
            usernameLower,
            ...(email ? { email } : {}),
            tier: "free",
            status: "active",
            isPro: false,
            foundingBadge: false,
            booksListenedCount: 0,
            allowedBookIds: [],
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          };

      tx.set(userRef, profileFields, { merge: true });

      const merged = { ...(existingUser || {}), ...profileFields };
      return {
        uid,
        username,
        tier: merged.tier || "free",
        status: merged.status || "active",
        isPro: isProActive(merged),
        foundingBadge: Boolean(merged.foundingBadge),
        foundingSpotNumber: merged.foundingSpotNumber || null,
        booksListenedCount: Number(merged.booksListenedCount || 0),
        expiresAt: merged.expiresAt || null,
      };
    });

    return res.status(200).json({ ok: true, profile: result });
  } catch (err) {
    const code = err.statusCode || (err.code === "USERNAME_TAKEN" ? 409 : 400);
    return res.status(code).json({
      ok: false,
      code: err.code || "PROFILE_ERROR",
      error: err.message || "Could not update profile.",
    });
  }
};
