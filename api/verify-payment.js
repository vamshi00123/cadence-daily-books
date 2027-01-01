const crypto = require("crypto");
const { admin, tryGetDb, getAuth } = require("./_lib/firebaseAdmin");
const { FOUNDING_MAX_SPOTS, PLANS, getFoundingTierInfo } = require("./_lib/plans");

function verifyCheckoutSignature(payload, keySecret) {
  const { razorpay_payment_id, razorpay_order_id, razorpay_subscription_id, razorpay_signature } = payload;
  if (!razorpay_payment_id || !razorpay_signature || !keySecret) return false;
  const base = razorpay_order_id
    ? `${razorpay_order_id}|${razorpay_payment_id}`
    : `${razorpay_payment_id}|${razorpay_subscription_id}`;
  const expected = crypto.createHmac("sha256", keySecret).update(base).digest("hex");
  const sigBuf = Buffer.from(String(razorpay_signature), "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!verifyCheckoutSignature(body, keySecret)) {
      return res.status(401).json({ ok: false, error: "Invalid Razorpay checkout signature." });
    }

    let uid = typeof body.userId === "string" ? body.userId.trim() : "";
    let userEmail = typeof body.email === "string" ? body.email.trim() : "";
    const authHeader = req.headers.authorization || "";
    if (authHeader.startsWith("Bearer ")) {
      const decoded = await getAuth().verifyIdToken(authHeader.slice(7).trim());
      uid = decoded.uid;
      userEmail = userEmail || decoded.email || "";
    }

    const tierId = typeof body.tierId === "string" ? body.tierId.trim() : "";
    if (!["weekly", "annual", "lifetime"].includes(tierId)) {
      return res.status(400).json({ ok: false, error: "Invalid tierId." });
    }

    const db = tryGetDb();
    const paymentId = String(body.razorpay_payment_id);
    const plan = PLANS[tierId];
    const expiresAt = plan.durationDays
      ? new Date(Date.now() + plan.durationDays * 86400 * 1000).toISOString()
      : null;

    if (!db) {
      return res.status(200).json({
        ok: true,
        alreadyProcessed: false,
        firestoreConfigured: false,
        entitlement: {
          uid: uid || "guest",
          tier: plan.tier,
          status: "active",
          isPro: true,
          unlimitedAccess: true,
          foundingBadge: tierId === "lifetime",
          razorpayPaymentId: paymentId,
          razorpayOrderId: body.razorpay_order_id || null,
          razorpaySubscriptionId: body.razorpay_subscription_id || null,
          expiresAt,
        },
        remainingSpots: FOUNDING_MAX_SPOTS,
      });
    }

    const idempotencyRef = db.collection("webhookEvents").doc(`verify_${paymentId}`);
    const paymentRef = db.collection("payments").doc(paymentId);
    const counterRef = db.collection("counters").doc("foundingListener");

    const result = await db.runTransaction(async (tx) => {
      const orderKey = body.razorpay_order_id || body.razorpay_subscription_id || "";
      if (!orderKey) throw new Error("Missing Razorpay order or subscription identifier.");

      const orderRef = db.collection("orders").doc(orderKey);
      const [existing, existingPayment, orderSnap] = await Promise.all([
        tx.get(idempotencyRef),
        tx.get(paymentRef),
        tx.get(orderRef),
      ]);

      if (!orderSnap.exists) {
        throw new Error("Order record not found on server.");
      }

      const orderData = orderSnap.data() || {};
      const authoritativeTierId = String(orderData.tierId || "").trim();
      if (!["weekly", "annual", "lifetime"].includes(authoritativeTierId)) {
        throw new Error("Invalid order plan configuration.");
      }
      if (tierId && tierId !== authoritativeTierId) {
        throw new Error("Plan mismatch detected. Please contact support if charged.");
      }
      if (uid && orderData.uid && uid !== orderData.uid) {
        throw new Error("Order ownership mismatch.");
      }

      uid = orderData.uid || uid;
      userEmail = userEmail || orderData.email || "";
      const username = orderData.username || (typeof body.username === "string" ? body.username.trim().replace(/^@+/, "").slice(0, 20) : "") || null;
      if (!uid) throw new Error("Missing user identity for entitlement grant.");

      const effectivePlan = PLANS[authoritativeTierId];
      const effectiveExpiresAt = effectivePlan.durationDays
        ? new Date(Date.now() + effectivePlan.durationDays * 86400 * 1000).toISOString()
        : null;

      const userRef = db.collection("users").doc(uid);
      if (existing.exists || existingPayment.exists) {
        const [userSnap, counterSnap] = await Promise.all([tx.get(userRef), tx.get(counterRef)]);
        return {
          alreadyProcessed: true,
          entitlement: userSnap.exists ? userSnap.data() : null,
          remainingSpots: counterSnap.exists ? counterSnap.data().remainingSpots : FOUNDING_MAX_SPOTS,
        };
      }

      let remainingSpots = FOUNDING_MAX_SPOTS;
      let spotNumber = null;
      let paidAmountPaise = Number(orderData.expectedAmountPaise || effectivePlan.amountPaise);
      let paidAmountInr = Math.round(paidAmountPaise / 100);

      if (authoritativeTierId === "lifetime") {
        const counterSnap = await tx.get(counterRef);
        const cur = counterSnap.exists
          ? counterSnap.data()
          : { totalSpots: FOUNDING_MAX_SPOTS, remainingSpots: FOUNDING_MAX_SPOTS, claimedSpots: 0 };

        if (Number(cur.remainingSpots ?? 0) <= 0) {
          throw new Error("All 100 Founding Listener spots are already claimed.");
        }

        const stepInfo = getFoundingTierInfo(Number(cur.remainingSpots));
        paidAmountPaise = orderData.expectedAmountPaise
          ? Number(orderData.expectedAmountPaise)
          : stepInfo.currentAmountPaise;
        paidAmountInr = Math.round(paidAmountPaise / 100);

        remainingSpots = Number(cur.remainingSpots) - 1;
        spotNumber = Number(cur.claimedSpots || 0) + 1;

        tx.set(
          counterRef,
          {
            totalSpots: FOUNDING_MAX_SPOTS,
            remainingSpots,
            claimedSpots: spotNumber,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      const entitlementUpdate = {
        uid,
        ...(userEmail ? { email: userEmail } : {}),
        ...(username ? { username, usernameLower: username.toLowerCase() } : {}),
        tier: effectivePlan.tier,
        status: "active",
        isPro: true,
        unlimitedAccess: true,
        foundingBadge: authoritativeTierId === "lifetime",
        ...(spotNumber ? { foundingSpotNumber: spotNumber } : {}),
        razorpayPaymentId: paymentId,
        razorpayOrderId: body.razorpay_order_id || null,
        razorpaySubscriptionId: body.razorpay_subscription_id || null,
        expiresAt: effectiveExpiresAt,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      };

      tx.set(userRef, entitlementUpdate, { merge: true });
      tx.set(
        paymentRef,
        {
          paymentId,
          userId: uid,
          ...(username ? { username } : {}),
          email: userEmail || null,
          amountPaise: paidAmountPaise,
          amountInr: paidAmountInr,
          currency: "INR",
          plan: effectivePlan.name,
          tier: effectivePlan.tier,
          status: "captured",
          orderId: body.razorpay_order_id || null,
          subscriptionId: body.razorpay_subscription_id || null,
          eventType: "checkout.verified",
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      tx.set(idempotencyRef, {
        eventType: "client_verify_checkout",
        uid,
        tierId: authoritativeTierId,
        paymentId,
        processedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return {
        alreadyProcessed: false,
        entitlement: entitlementUpdate,
        remainingSpots,
        foundingListener: getFoundingTierInfo(remainingSpots),
      };
    });

    return res.status(200).json({ ok: true, ...result });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || "Payment verification failed." });
  }
};
