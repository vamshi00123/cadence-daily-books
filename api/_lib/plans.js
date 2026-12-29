const FOUNDING_MAX_SPOTS = 100;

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
    amountInr: 2999,
    amountPaise: 299900,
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
  PLANS,
  getAppUrl,
  getRazorpayPlanId,
};
