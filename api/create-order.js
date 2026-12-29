const Razorpay = require("razorpay");
const crypto = require("crypto");
const { admin, tryGetDb, getAuth } = require("./_lib/firebaseAdmin");
const { FOUNDING_MAX_SPOTS, PLANS, getAppUrl, getRazorpayPlanId } = require("./_lib/plans");

function getRazorpayClient() {
  const key_id = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key_id || !key_secret) {
    throw new Error("Missing RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET environment variables.");
  }
  return { client: new Razorpay({ key_id, key_secret }), keyId: key_id };
}

async function resolveVerifiedUid(req, bodyUid) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    const idToken = authHeader.slice(7).trim();
    if (!idToken) throw new Error("Empty Authorization Bearer token.");
    const decoded = await getAuth().verifyIdToken(idToken);
    return decoded.uid;
  }
  // Fallback for guest/anonymous session ID only when Firebase Auth is not strictly enforced
  if (process.env.REQUIRE_FIREBASE_AUTH === "true") {
    throw new Error("Authentication required. Please sign in to continue.");
  }
  const candidate = typeof bodyUid === "string" ? bodyUid.trim() : "";
  if (!candidate || candidate.length < 6 || candidate.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(candidate)) {
    throw new Error("Valid user session ID or Firebase Bearer token is required.");
  }
  return candidate;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const tierId = typeof body.tierId === "string" ? body.tierId.trim() : "";
    const plan = PLANS[tierId];

    if (!plan || !["weekly", "annual", "lifetime"].includes(tierId)) {
      return res.status(400).json({ ok: false, error: "Invalid tierId. Choose weekly, annual, or lifetime." });
    }

    // Strict server-side price validation: reject any client-tampered amount if sent
    if (body.amountPaise !== undefined && Number(body.amountPaise) !== plan.amountPaise) {
      return res.status(400).json({ ok: false, error: "Price mismatch detected. Refresh and try again." });
    }

    const uid = await resolveVerifiedUid(req, body.userId);
    const db = tryGetDb();
    const appUrl = getAppUrl();
    const { client: razorpay, keyId } = getRazorpayClient();

    // Pre-check Founding Listener cap before creating a Razorpay order (when Firestore is configured)
    if (tierId === "lifetime") {
      if (db) {
        const counterRef = db.collection("counters").doc("foundingListener");
        const counterSnap = await counterRef.get();
        if (!counterSnap.exists) {
          await counterRef.set({
            totalSpots: FOUNDING_MAX_SPOTS,
            remainingSpots: FOUNDING_MAX_SPOTS,
            claimedSpots: 0,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        } else {
          const remaining = Number(counterSnap.data().remainingSpots ?? 0);
          if (remaining <= 0) {
            return res.status(409).json({
              ok: false,
              code: "SOLD_OUT",
              error: "All 100 Founding Listener Lifetime spots have been claimed.",
              remainingSpots: 0,
            });
          }
        }
      }

      const receipt = `vk_life_${crypto.randomBytes(6).toString("hex")}`;
      const order = await razorpay.orders.create({
        amount: plan.amountPaise,
        currency: "INR",
        receipt,
        notes: {
          uid,
          tierId: "lifetime",
          targetTier: plan.tier,
          appUrl,
        },
      });

      if (db) {
        await db.collection("orders").doc(order.id).set({
          orderId: order.id,
          uid,
          tierId: "lifetime",
          targetTier: plan.tier,
          billingMode: "order",
          expectedAmountPaise: plan.amountPaise,
          currency: "INR",
          status: "created",
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }

      return res.status(200).json({
        ok: true,
        mode: "order",
        keyId,
        orderId: order.id,
        amountPaise: plan.amountPaise,
        currency: "INR",
        planName: plan.name,
        tierId,
        appUrl,
      });
    }

    // Weekly (INR 49/week) or Annual (INR 1499/year) Razorpay Subscription
    const razorpayPlanId = getRazorpayPlanId(tierId);
    if (!razorpayPlanId) {
      return res.status(500).json({
        ok: false,
        error: `Server missing ${plan.planEnvKey} configuration.`,
      });
    }

    const subscription = await razorpay.subscriptions.create({
      plan_id: razorpayPlanId,
      customer_notify: 1,
      total_count: tierId === "weekly" ? 520 : 20,
      notes: {
        uid,
        tierId,
        targetTier: plan.tier,
        expectedAmountPaise: String(plan.amountPaise),
        appUrl,
      },
    });

    if (db) {
      await db.collection("orders").doc(subscription.id).set({
        subscriptionId: subscription.id,
        uid,
        tierId,
        targetTier: plan.tier,
        billingMode: "subscription",
        razorpayPlanId,
        expectedAmountPaise: plan.amountPaise,
        currency: "INR",
        status: "created",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    return res.status(200).json({
      ok: true,
      mode: "subscription",
      keyId,
      subscriptionId: subscription.id,
      amountPaise: plan.amountPaise,
      currency: "INR",
      planName: plan.name,
      tierId,
      appUrl,
    });
  } catch (err) {
    const status = err.message && err.message.includes("Authentication") ? 401 : 400;
    return res.status(status).json({
      ok: false,
      error: err.message || "Unable to initiate payment.",
    });
  }
};
