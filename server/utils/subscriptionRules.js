import crypto from "crypto";
import { LIMITED_RESOURCES } from "../config/plans.js";

// Pure functions (no database, no Express) so the rules are easy to unit-test.

// A school can use the app while its subscription is in one of these states AND
// its end date has not passed. "cancelled" keeps access until the paid period ends.
export const ACCESS_STATUSES = ["trialing", "active", "cancelled"];

export const toCents = (amount) => Math.round(Number(amount) * 100);

// Decides whether a school may use the product right now.
// Returns { hasAccess, reason, effectiveStatus }.
// `graceDays` only applies to a PAID (active) subscription: it keeps working for that many
// days after its end date while the renewal is awaited (inGrace: true). Trials get no grace.
export const evaluateAccess = (subscription, now = new Date(), { graceDays = 0 } = {}) => {
  if (!subscription) return { hasAccess: false, reason: "NO_SUBSCRIPTION", effectiveStatus: "none" };

  // Suspended by the platform owner: blocked regardless of dates.
  if (subscription.status === "suspended") return { hasAccess: false, reason: "SUBSCRIPTION_SUSPENDED", effectiveStatus: "suspended" };

  const end = subscription.endDate ? new Date(subscription.endDate).getTime() : null;
  if (end !== null && end <= now.getTime()) {
    const inGrace = subscription.status === "active" && graceDays > 0 && now.getTime() < end + graceDays * 86400000;
    if (inGrace) return { hasAccess: true, reason: null, effectiveStatus: "active", inGrace: true };
    return { hasAccess: false, reason: "SUBSCRIPTION_EXPIRED", effectiveStatus: "expired" };
  }

  if (ACCESS_STATUSES.includes(subscription.status)) {
    return { hasAccess: true, reason: null, effectiveStatus: subscription.status };
  }
  return {
    hasAccess: false,
    reason: `SUBSCRIPTION_${String(subscription.status).toUpperCase()}`,
    effectiveStatus: subscription.status,
  };
};

export const planHasFeature = (plan, featureKey) =>
  !!plan && Array.isArray(plan.features) && plan.features.includes(featureKey);

// Returns a number, or null when the resource is unlimited on this plan.
export const getLimit = (plan, resource) => {
  const field = LIMITED_RESOURCES[resource];
  if (!field) throw new Error(`Unknown limited resource: ${resource}`);
  const value = plan?.limits?.[field];
  return value === undefined || value === null ? null : Number(value);
};

export const isLimitReached = (used, limit) => limit !== null && used >= limit;

// Calendar-month arithmetic that clamps (Jan 31 + 1 month = Feb 28/29).
export const addMonths = (date, months = 1) => {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
};

export const addDays = (date, days) => new Date(new Date(date).getTime() + days * 24 * 60 * 60 * 1000);

// "upgrade" / "downgrade" / "same", decided by price (the plan order that matters to customers).
export const classifyPlanChange = (currentPlan, targetPlan) => {
  const diff = toCents(targetPlan.monthlyPrice) - toCents(currentPlan.monthlyPrice);
  if (diff > 0) return "upgrade";
  if (diff < 0) return "downgrade";
  return "same";
};

// Lists the resources whose current usage would not fit in the target plan.
export const findUsageViolations = (usage, plan) => {
  const violations = [];
  for (const resource of Object.keys(LIMITED_RESOURCES)) {
    const limit = getLimit(plan, resource);
    if (limit !== null && (usage[resource] || 0) > limit) {
      violations.push({ resource, used: usage[resource], limit });
    }
  }
  return violations;
};

// When a paid period starts and ends after a verified payment.
// - renewal (extendIfActive) while still active: the new month is added after the current end date
// - everything else (first payment, trial -> paid, upgrade, reactivation): starts now
export const computePaidPeriod = ({ extendIfActive, currentEndDate, hasAccess, wasTrial, now = new Date(), months = 1 }) => {
  const extend = extendIfActive && hasAccess && !wasTrial && currentEndDate && new Date(currentEndDate) > now;
  const start = extend ? new Date(currentEndDate) : now;
  return { startsNow: !extend, periodStart: start, periodEnd: addMonths(start, months) };
};

// ---- Webhook signature -------------------------------------------------
// Header format: "sha256=<hex>" (a bare hex string is also accepted).
export const signPayload = (rawBody, secret) =>
  crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

export const verifySignature = (rawBody, headerValue, secret) => {
  if (!secret || !rawBody || !headerValue || typeof headerValue !== "string") return false;
  const received = headerValue.replace(/^sha256=/i, "").trim().toLowerCase();
  const expected = signPayload(rawBody, secret);
  if (!/^[0-9a-f]+$/.test(received) || received.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(received, "hex"), Buffer.from(expected, "hex"));
};

export const generateReference = (prefix = "SUB") =>
  `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
