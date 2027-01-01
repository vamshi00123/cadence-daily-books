const crypto = require("crypto");
const { admin, getDb } = require("./_lib/firebaseAdmin");
const { FOUNDING_MAX_SPOTS, PLANS, getFoundingTierInfo } = require("./_lib/plans");

async function readRawBody(req) {
  if (typeof req.rawBody === "string" || Buffer.isBuffer(req.rawBody)) {
    return Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from(req.rawBody, "utf8");
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk);
  }
  return Buffer.concat(chunks);
}

function verifyWebhookSignature(rawBodyBuffer, signature, secret) {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBodyBuffer).digest("hex");
  const sigBuf = Buffer.from(String(signature), "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

function computeExpiryIso(tierId) {
  const plan = PLANS[tierId];
  if (!plan || !plan.durationDays) return null;
  return new Date(Date.now() + plan.durationDays * 86400 * 1000).toISOString();
}

const handler = async function (req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return res.status(500).json({ ok: false, error: "Missing RAZORPAY_WEBHOOK_SECRET" });
  }

  try {
    const rawBody = await readRawBody(req);
    const signature = req.headers["x-razorpay-signature"];

    if (!verifyWebhookSignature(rawBody, signature, webhookSecret)) {
      return res.status(401).json({ ok: false, error: "Invalid webhook signature" });
    }

    const payload = JSON.parse(rawBody.toString("utf8"));
    const eventType = payload.event || "";
    const paymentEntity = payload.payload?.payment?.entity || null;
    const orderEntity = payload.payload?.order?.entity || null;
    const subEntity = payload.payload?.subscription?.entity || null;

    const entityId =
      paymentEntity?.id || subEntity?.id || orderEntity?.id || crypto.createHash("sha256").update(rawBody).digest("hex");
    const eventId = req.headers["x-razorpay-event-id"] || `${eventType}_${entityId}`;

    const db = getDb();
    const eventRef = db.collection("webhookEvents").doc(String(eventId));
    const notes = {
      ...(orderEntity?.notes || {}),
      ...(subEntity?.notes || {}),
      ...(paymentEntity?.notes || {}),
    };

    const result = await db.runTransaction(async (tx) => {
      const existingEvent = await tx.get(eventRef);
      if (existingEvent.exists) {
        return { duplicate: true, eventId };
      }

      let uid = notes.uid || "";
      let tierId = notes.tierId || "";
      let userEmail = paymentEntity?.email || notes.email || "";
      let username = notes.username || "";
      const lookupId = subEntity?.id || paymentEntity?.order_id || orderEntity?.id || "";

      const orderRef = lookupId ? db.collection("orders").doc(lookupId) : null;
      const paymentDocRef = paymentEntity?.id ? db.collection("payments").doc(String(paymentEntity.id)) : null;
      const verifyRef = paymentEntity?.id ? db.collection("webhookEvents").doc(`verify_${String(paymentEntity.id)}`) : null;
      const counterRef = db.collection("counters").doc("foundingListener");

      const [orderSnap, existingPayment, existingVerify] = await Promise.all([
        orderRef ? tx.get(orderRef) : Promise.resolve(null),
        paymentDocRef ? tx.get(paymentDocRef) : Promise.resolve(null),
        verifyRef ? tx.get(verifyRef) : Promise.resolve(null),
      ]);

      if (orderSnap && orderSnap.exists) {
        const od = orderSnap.data() || {};
        uid = od.uid || uid;
        tierId = od.tierId || tierId;
        userEmail = userEmail || od.email || "";
        username = od.username || username;
      }

      const isLifetimeCapture = tierId === "lifetime" && (eventType === "payment.captured" || eventType === "order.paid");
      const userRef = uid ? db.collection("users").doc(uid) : null;
      const [counterSnap, userSnap] = await Promise.all([
        isLifetimeCapture ? tx.get(counterRef) : Promise.resolve(null),
        isLifetimeCapture && userRef ? tx.get(userRef) : Promise.resolve(null),
      ]);

      if (!uid) {
        tx.set(eventRef, {
          eventType,
          entityId,
          status: "ignored_missing_uid",
          processedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        return { duplicate: false, ignored: true };
      }

      // Case 1: Founding Listener Lifetime one-time payment captured
      if (isLifetimeCapture) {
        const existingUserData = userSnap && userSnap.exists ? userSnap.data() || {} : {};
        const orderMatch = Boolean(
          existingUserData.foundingBadge &&
          existingUserData.razorpayOrderId &&
          existingUserData.razorpayOrderId === (paymentEntity?.order_id || orderEntity?.id)
        );
        const alreadyGrantedSpot = Boolean(
          (existingVerify && existingVerify.exists) ||
          (existingPayment && existingPayment.exists) ||
          orderMatch
        );

        const currentData = counterSnap && counterSnap.exists
          ? counterSnap.data()
          : { totalSpots: FOUNDING_MAX_SPOTS, remainingSpots: FOUNDING_MAX_SPOTS, claimedSpots: 0 };

        const remaining = Number(currentData.remainingSpots ?? 0);
        const claimed = Number(currentData.claimedSpots ?? 0);
        const expectedStep = getFoundingTierInfo(remaining);
        const paidPaise = Number(paymentEntity?.amount || orderEntity?.amount_paid || 0);
        if (paidPaise < expectedStep.currentAmountPaise && !alreadyGrantedSpot) {
          throw new Error(`Underpaid lifetime order: expected ${expectedStep.currentAmountPaise}, got ${paidPaise}`);
        }

        if (!alreadyGrantedSpot && remaining <= 0) {
          tx.set(eventRef, {
            eventType,
            entityId,
            uid,
            status: "sold_out_conflict",
            processedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
          return { duplicate: false, soldOut: true };
        }

        const spotNumber = alreadyGrantedSpot
          ? (existingUserData.foundingSpotNumber || claimed || 1)
          : claimed + 1;

        if (!alreadyGrantedSpot) {
          tx.set(
            counterRef,
            {
              totalSpots: FOUNDING_MAX_SPOTS,
              remainingSpots: remaining - 1,
              claimedSpots: spotNumber,
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }

        tx.set(
          userRef,
          {
            uid,
            ...(userEmail ? { email: userEmail } : {}),
            ...(username ? { username, usernameLower: username.toLowerCase() } : {}),
            tier: "founding_lifetime",
            status: "active",
            isPro: true,
            unlimitedAccess: true,
            foundingBadge: true,
            foundingSpotNumber: spotNumber,
            razorpayOrderId: paymentEntity?.order_id || orderEntity?.id || null,
            razorpayPaymentId: paymentEntity?.id || null,
            expiresAt: null,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      // Case 2: Weekly / Annual Subscription activated/charged or fallback timed order paid
      if (
        (tierId === "weekly" || tierId === "annual") &&
        (eventType === "subscription.activated" ||
          eventType === "subscription.charged" ||
          eventType === "payment.captured" ||
          eventType === "order.paid")
      ) {
        tx.set(
          userRef,
          {
            uid,
            ...(userEmail ? { email: userEmail } : {}),
            ...(username ? { username, usernameLower: username.toLowerCase() } : {}),
            tier: tierId,
            status: "active",
            isPro: true,
            unlimitedAccess: true,
            razorpaySubscriptionId: subEntity?.id || lookupId || null,
            razorpayPaymentId: paymentEntity?.id || null,
            expiresAt: computeExpiryIso(tierId),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      // Case 3: Subscription cancelled, halted, or completed
      if (
        eventType === "subscription.cancelled" ||
        eventType === "subscription.halted" ||
        eventType === "subscription.completed"
      ) {
        tx.set(
          userRef,
          {
            uid,
            status: eventType === "subscription.cancelled" ? "cancelled" : "inactive",
            isPro: false,
            unlimitedAccess: false,
            tier: "free",
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      // Store normalized payment record for Admin Dashboard ledger
      if (
        paymentEntity?.id &&
        (eventType === "payment.captured" || eventType === "subscription.charged" || eventType === "order.paid")
      ) {
        const amountPaise = Number(paymentEntity.amount || PLANS[tierId]?.amountPaise || 0);
        tx.set(
          db.collection("payments").doc(String(paymentEntity.id)),
          {
            paymentId: String(paymentEntity.id),
            userId: uid,
            ...(username ? { username } : {}),
            email: userEmail || paymentEntity.email || null,
            amountPaise,
            amountInr: Math.round(amountPaise / 100),
            currency: paymentEntity.currency || "INR",
            plan: PLANS[tierId]?.name || tierId || "Membership",
            tier: PLANS[tierId]?.tier || tierId || "pro",
            status: paymentEntity.status || "captured",
            method: paymentEntity.method || null,
            orderId: paymentEntity.order_id || orderEntity?.id || null,
            subscriptionId: subEntity?.id || null,
            eventType,
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      if (lookupId) {
        tx.set(
          db.collection("orders").doc(lookupId),
          {
            status: eventType,
            lastPaymentId: paymentEntity?.id || null,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      tx.set(eventRef, {
        eventType,
        entityId,
        uid,
        tierId: tierId || null,
        status: "processed",
        processedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      return { duplicate: false, uid, tierId };
    });

    return res.status(200).json({ ok: true, ...result });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || "Webhook processing failed" });
  }
};

handler.config = {
  api: {
    bodyParser: false,
  },
};

module.exports = handler;
