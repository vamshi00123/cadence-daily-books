const FOUNDING_MAX_SPOTS = 100;

const FOUNDING_TIERS = Object.freeze([
  { id: "tier1", label: "Spots 1–25", startSpot: 1, endSpot: 25, amountInr: 1999, amountPaise: 199900 },
  { id: "tier2", label: "Spots 26–60", startSpot: 26, endSpot: 60, amountInr: 2499, amountPaise: 249900 },
  { id: "tier3", label: "Spots 61–100", startSpot: 61, endSpot: 100, amountInr: 2999, amountPaise: 299900 },
]);

function getFoundingTierInfo(remainingSpots = FOUNDING_MAX_SPOTS) {
  const safeRemaining = Math.max(0, Math.min(FOUNDING_MAX_SPOTS, Number(remainingSpots ?? FOUNDING_MAX_SPOTS)));
  const claimedSpots = FOUNDING_MAX_SPOTS - safeRemaining;
  if (safeRemaining <= 0) {
    return {
      totalSpots: FOUNDING_MAX_SPOTS,
      remainingSpots: 0,
      claimedSpots: FOUNDING_MAX_SPOTS,
      soldOut: true,
      nextSpotNumber: null,
      tierId: "sold_out",
      tierLabel: "Sold Out",
      currentAmountInr: 2999,
      currentAmountPaise: 299900,
      spotsLeftInBracket: 0,
      nextTierAmountInr: null,
      tiers: FOUNDING_TIERS,
    };
  }

  const nextSpotNumber = claimedSpots + 1;
  const bracketIdx = FOUNDING_TIERS.findIndex((t) => nextSpotNumber >= t.startSpot && nextSpotNumber <= t.endSpot);
  const bracket = FOUNDING_TIERS[bracketIdx >= 0 ? bracketIdx : FOUNDING_TIERS.length - 1];
  const nextBracket = FOUNDING_TIERS[bracketIdx + 1] || null;

  return {
    totalSpots: FOUNDING_MAX_SPOTS,
    remainingSpots: safeRemaining,
    claimedSpots,
    soldOut: false,
    nextSpotNumber,
    tierId: bracket.id,
    tierLabel: bracket.label,
    currentAmountInr: bracket.amountInr,
    currentAmountPaise: bracket.amountPaise,
    spotsLeftInBracket: bracket.endSpot - claimedSpots,
    nextTierAmountInr: nextBracket ? nextBracket.amountInr : null,
    tiers: FOUNDING_TIERS,
  };
}

const PLANS = Object.freeze({
  free: {
    id: "free",
    tier: "free",
    name: "Free",
    amountInr: 0,
    amountPaise: 0,
    billingMode: "free",
    bookLimit: 1,
  },
  weekly: {
    id: "weekly",
    tier: "weekly",
    name: "Weekly Weekday Pass (Mon–Fri · Current Week Only)",
    amountInr: 100,
    amountPaise: 10000,
    billingMode: "subscription",
    durationDays: 7,
    planEnvKey: "RAZORPAY_PLAN_WEEKLY_ID",
  },
  annual: {
    id: "annual",
    tier: "annual",
    name: "Annual Pro",
    amountInr: 1499,
    amountPaise: 149900,
    billingMode: "subscription",
    durationDays: 365,
    planEnvKey: "RAZORPAY_PLAN_ANNUAL_ID",
  },
  lifetime: {
    id: "lifetime",
    tier: "founding_lifetime",
    name: "Founding Listener Lifetime",
    amountInr: 1999,
    amountPaise: 199900,
    billingMode: "order",
    maxSpots: FOUNDING_MAX_SPOTS,
  },
});

function getAppUrl() {
  return (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "https://vk-summery.vercel.app").replace(/\/+$/, "");
}

function getRazorpayPlanId(tierKey) {
  const plan = PLANS[tierKey];
  if (!plan || !plan.planEnvKey) return "";
  return (process.env[plan.planEnvKey] || "").trim();
}

module.exports = {
  FOUNDING_MAX_SPOTS,
  FOUNDING_TIERS,
  PLANS,
  getFoundingTierInfo,
  getAppUrl,
  getRazorpayPlanId,
};
