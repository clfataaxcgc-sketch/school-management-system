import ApiError from "../utils/ApiError.js";
import SubscriptionPlan from "../models/SubscriptionPlan.js";
import SchoolSubscription from "../models/SchoolSubscription.js";
import SubscriptionHistory from "../models/SubscriptionHistory.js";
import PaymentTransaction from "../models/PaymentTransaction.js";
import { DEFAULT_PLANS, FEATURES_ADDED_LATER, TRIAL_PLAN_SLUG, getTrialDays, getGraceDays } from "../config/plans.js";
import {
  evaluateAccess, addDays, computePaidPeriod, classifyPlanChange,
  findUsageViolations, toCents, generateReference,
} from "../utils/subscriptionRules.js";
import { getRealUsage } from "./usageService.js";

// ---- Plans -------------------------------------------------------------

// Inserts any default plan that does not exist yet. Existing plans are never
// modified (so prices/limits edited by the platform owner survive restarts).
export const ensureDefaultPlans = async () => {
  for (const plan of DEFAULT_PLANS) {
    await SubscriptionPlan.updateOne({ slug: plan.slug }, { $setOnInsert: plan }, { upsert: true });
  }
};

// For databases seeded before a feature existed: add the new feature keys to every
// default plan that is supposed to include them. Purely additive (never removes a feature
// the platform owner configured); run it with `npm run seed:plans -- --sync-features`.
export const syncNewFeatures = async () => {
  let updated = 0;
  for (const plan of DEFAULT_PLANS) {
    const missing = FEATURES_ADDED_LATER.filter((f) => plan.features.includes(f));
    if (!missing.length) continue;
    const res = await SubscriptionPlan.updateOne({ slug: plan.slug }, { $addToSet: { features: { $each: missing } } });
    updated += res.modifiedCount;
    // plans stored before storage quotas existed get the default quota (only when the field is missing)
    const q = await SubscriptionPlan.updateOne(
      { slug: plan.slug, "limits.maxStorageMB": { $exists: false } },
      { $set: { "limits.maxStorageMB": plan.limits.maxStorageMB } }
    );
    updated += q.modifiedCount;
  }
  return updated;
};

export const getActivePlanBySlug = async (slug) => {
  if (typeof slug !== "string") return null;
  return SubscriptionPlan.findOne({ slug: slug.toLowerCase(), isActive: true });
};

// ---- History -----------------------------------------------------------

export const recordHistory = (entry) => SubscriptionHistory.create(entry);

// ---- Reading the current subscription ------------------------------------

// Loads the school's subscription + plan and, if its end date has passed,
// persists the "expired" state (once - the update only matches rows that are
// still marked active/trialing/cancelled).
export const getSubscriptionContext = async (schoolId) => {
  const subscription = await SchoolSubscription.findOne({ schoolId }).populate("planId").lean();
  const graceDays = getGraceDays();
  const access = evaluateAccess(subscription, new Date(), { graceDays });

  if (subscription && access.effectiveStatus === "expired" && subscription.status !== "expired") {
    const res = await SchoolSubscription.updateOne(
      { _id: subscription._id, schoolId, status: { $in: ["trialing", "active", "cancelled"] }, endDate: { $lte: new Date(Date.now() - graceDays * 86400000) } },
      { $set: { status: "expired", paymentStatus: subscription.paymentStatus === "trial" ? "none" : subscription.paymentStatus } }
    );
    if (res.modifiedCount > 0) {
      await recordHistory({
        schoolId, subscriptionId: subscription._id, previousPlanId: subscription.planId?._id,
        newPlanId: subscription.planId?._id, action: "expired", changedByType: "system",
        previousStatus: subscription.status, newStatus: "expired",
      });
    }
    subscription.status = "expired";
  }

  return { subscription, plan: subscription?.planId || null, access };
};

// ---- Creating the first subscription (at school registration) ---------------

export const createInitialSubscription = async (schoolId, planSlug) => {
  await ensureDefaultPlans();
  const plan = await getActivePlanBySlug(planSlug || TRIAL_PLAN_SLUG);
  if (!plan) throw new ApiError(400, "The selected plan is not available");

  const now = new Date();
  const trialDays = getTrialDays();
  const subscription = await SchoolSubscription.create(
    trialDays > 0
      ? {
          schoolId, planId: plan._id, status: "trialing", startDate: now,
          endDate: addDays(now, trialDays), nextBillingDate: addDays(now, trialDays), paymentStatus: "trial",
        }
      : {
          // No trial configured: the school must pay before using paid features.
          schoolId, planId: plan._id, status: "pending_payment", startDate: now,
          endDate: now, nextBillingDate: null, paymentStatus: "pending",
        }
  );
  await recordHistory({
    schoolId, subscriptionId: subscription._id, newPlanId: plan._id, action: "trial_started",
    changedByType: "system", newStatus: subscription.status,
    note: trialDays > 0 ? `${trialDays}-day trial of ${plan.name}` : "Awaiting first payment",
  });
  return subscription;
};

// ---- Checkout (the school asks to pay / change plan) ---------------------------

// Decides what the request means, validates it against the DATABASE (never the
// client), and creates (or returns the already-open) pending payment attempt.
// The subscription itself only changes after a VERIFIED payment.
export const startCheckout = async ({ schoolId, user, targetPlanSlug, renew = false }) => {
  const { subscription, plan: currentPlan, access } = await getSubscriptionContext(schoolId);
  if (!subscription) throw new ApiError(404, "This school has no subscription");

  let target = null;
  if (renew) target = await SubscriptionPlan.findById(subscription.scheduledPlanId || currentPlan._id);
  else target = await getActivePlanBySlug(targetPlanSlug);
  if (!target || !target.isActive) throw new ApiError(400, "The selected plan is not available");

  const usage = await getRealUsage(schoolId);
  const violations = findUsageViolations(usage, target);
  if (violations.length) {
    throw new ApiError(409, "Your current usage does not fit in the selected plan", [], {
      code: "USAGE_EXCEEDS_PLAN", details: { violations, plan: target.slug },
    });
  }

  const paying = access.hasAccess && subscription.status !== "trialing";
  let purpose;
  if (!paying) purpose = "activation";
  else if (renew) purpose = "renewal";
  else {
    const change = classifyPlanChange(currentPlan, target);
    if (change === "same") purpose = "renewal";
    else if (change === "upgrade") purpose = "upgrade";
    else {
      // Downgrade: takes effect at the next renewal, no payment now.
      await SchoolSubscription.updateOne({ _id: subscription._id, schoolId }, { $set: { scheduledPlanId: target._id } });
      await recordHistory({
        schoolId, subscriptionId: subscription._id, previousPlanId: currentPlan._id, newPlanId: target._id,
        action: "downgrade_scheduled", changedBy: user._id, changedByType: "school_admin",
        previousStatus: subscription.status, newStatus: subscription.status,
        note: `Takes effect at the next renewal (${subscription.endDate.toISOString().slice(0, 10)})`,
      });
      return { scheduledDowngrade: true, plan: target };
    }
  }

  // Duplicate protection: reuse an open attempt for the same plan + purpose.
  const existing = await PaymentTransaction.findOne({ schoolId, planId: target._id, purpose, status: "pending" });
  if (existing) return { transaction: existing, plan: target, reused: true };

  try {
    const transaction = await PaymentTransaction.create({
      schoolId,
      subscriptionId: subscription._id,
      planId: target._id,
      purpose,
      months: 1,
      amount: target.monthlyPrice, // from the stored plan, never from the request
      currency: target.currency,
      provider: process.env.PAYMENT_PROVIDER || "manual",
      transactionReference: generateReference("SUB"),
      status: "pending",
      metadata: { requestedBy: String(user._id) },
    });
    return { transaction, plan: target, reused: false };
  } catch (err) {
    if (err.code === 11000) {
      const again = await PaymentTransaction.findOne({ schoolId, planId: target._id, purpose, status: "pending" });
      if (again) return { transaction: again, plan: target, reused: true };
    }
    throw err;
  }
};

// ---- Applying a VERIFIED payment -------------------------------------------

// Moves a pending transaction to "succeeded" with ONE atomic update. Only the
// caller that wins that update activates the subscription, so a webhook that is
// delivered twice (or a webhook racing a manual confirmation) can never
// activate or extend a subscription twice.
export const settleTransactionSuccess = async ({ filter, providerTransactionId, paymentMethod, actor }) => {
  const set = { status: "succeeded", paidAt: new Date() };
  if (providerTransactionId) set.providerTransactionId = providerTransactionId;
  if (paymentMethod) set.paymentMethod = paymentMethod;

  const transaction = await PaymentTransaction.findOneAndUpdate(
    { ...filter, status: "pending" },
    { $set: set },
    { new: true }
  );
  if (!transaction) return { applied: false };

  // A first payment made during school registration: the school does not exist yet, the
  // registration service creates it (resumably) now that the payment is verified.
  if (transaction.purpose === "registration") {
    try {
      const { activateRegistrationForTransaction } = await import("./registrationService.js");
      await activateRegistrationForTransaction(transaction);
    } catch (err) {
      // The money is verified and recorded; activation can be retried (status check / platform owner).
      console.error("Registration activation failed, will be retried:", err.message);
    }
    return { applied: true, transaction };
  }

  await applyPaidTransaction(transaction, actor);
  return { applied: true, transaction };
};

export const settleTransactionFailure = async ({ filter, reason, actor }) => {
  const transaction = await PaymentTransaction.findOneAndUpdate(
    { ...filter, status: "pending" },
    { $set: { status: "failed", "metadata.failureReason": reason || "" } },
    { new: true }
  );
  if (!transaction) return { applied: false };

  if (transaction.purpose === "registration") {
    const { noteRegistrationPaymentFailed } = await import("./registrationService.js");
    await noteRegistrationPaymentFailed(transaction, reason);
    return { applied: true, transaction };
  }

  await SchoolSubscription.updateOne(
    { _id: transaction.subscriptionId, schoolId: transaction.schoolId, status: { $in: ["pending_payment", "expired"] } },
    { $set: { paymentStatus: "failed" } }
  );
  await recordHistory({
    schoolId: transaction.schoolId, subscriptionId: transaction.subscriptionId, newPlanId: transaction.planId,
    action: "payment_failed", changedBy: actor?.userId || null, changedByType: actor?.type || "system",
    note: reason || "Payment failed",
  });
  return { applied: true, transaction };
};

const applyPaidTransaction = async (transaction, actor = { type: "system" }) => {
  const { schoolId } = transaction;
  const subscription = await SchoolSubscription.findOne({ _id: transaction.subscriptionId, schoolId });
  if (!subscription) throw new ApiError(404, "Subscription not found for this payment");

  const currentAccess = evaluateAccess(subscription, new Date(), { graceDays: getGraceDays() });
  const previousPlanId = subscription.planId;
  const previousStatus = subscription.status;
  const wasTrial = subscription.status === "trialing";

  let newPlanId = transaction.planId;
  // Re-check usage at activation time: a scheduled downgrade is dropped if the school grew since.
  const targetPlan = await SubscriptionPlan.findById(newPlanId);
  const violations = findUsageViolations(await getRealUsage(schoolId), targetPlan);
  if (violations.length) newPlanId = previousPlanId;

  // Renewals (and manual top-ups of the same plan) extend the current period;
  // first payments, trial -> paid and upgrades start a fresh period now.
  const samePlan = String(previousPlanId) === String(newPlanId);
  const period = computePaidPeriod({
    extendIfActive: transaction.purpose === "renewal" || (transaction.purpose === "manual" && samePlan),
    currentEndDate: subscription.endDate,
    hasAccess: currentAccess.hasAccess,
    wasTrial,
    months: transaction.months,
  });

  subscription.planId = newPlanId;
  subscription.scheduledPlanId = null;
  subscription.status = "active";
  subscription.paymentStatus = "paid";
  subscription.cancelledAt = null;
  if (period.startsNow) subscription.startDate = period.periodStart;
  subscription.endDate = period.periodEnd;
  subscription.nextBillingDate = period.periodEnd;
  await subscription.save();

  const changedPlan = String(previousPlanId) !== String(newPlanId);
  let action = "activated";
  if (transaction.purpose === "renewal") action = changedPlan ? "downgraded" : "renewed";
  else if (transaction.purpose === "upgrade") action = "upgraded";
  else if (transaction.purpose === "manual") action = "manual_change";

  await recordHistory({
    schoolId, subscriptionId: subscription._id, previousPlanId, newPlanId, action,
    changedBy: actor.userId || null, changedByType: actor.type || "system",
    previousStatus, newStatus: "active",
    note: violations.length ? "Plan change skipped: usage exceeds the new plan's limits" : `Payment ${transaction.transactionReference}`,
  });
  return subscription;
};

// ---- Cancellation -----------------------------------------------------------

export const cancelSubscription = async ({ schoolId, user }) => {
  const subscription = await SchoolSubscription.findOne({ schoolId });
  if (!subscription) throw new ApiError(404, "This school has no subscription");
  if (subscription.status === "cancelled") throw new ApiError(409, "The subscription is already cancelled");
  if (!["active", "trialing"].includes(subscription.status)) {
    throw new ApiError(409, "Only an active subscription can be cancelled");
  }
  const previousStatus = subscription.status;
  subscription.status = "cancelled";
  subscription.cancelledAt = new Date();
  subscription.scheduledPlanId = null;
  subscription.nextBillingDate = null;
  await subscription.save();

  // Any open payment attempt is no longer wanted.
  await PaymentTransaction.updateMany({ schoolId, status: "pending" }, { $set: { status: "cancelled" } });

  await recordHistory({
    schoolId, subscriptionId: subscription._id, previousPlanId: subscription.planId, newPlanId: subscription.planId,
    action: "cancelled", changedBy: user._id, changedByType: "school_admin",
    previousStatus, newStatus: "cancelled", note: "Access continues until the end of the paid period",
  });
  return subscription;
};

// ---- Platform owner: manual subscription (with audit trail) ---------------------

export const manualActivate = async ({ schoolId, plan, months, complimentary, note, owner }) => {
  const subscription = await SchoolSubscription.findOne({ schoolId });
  if (!subscription) throw new ApiError(404, "This school has no subscription");

  const reference = generateReference("MAN");
  const transaction = await PaymentTransaction.create({
    schoolId, subscriptionId: subscription._id, planId: plan._id, purpose: "manual", months,
    amount: complimentary ? 0 : (toCents(plan.monthlyPrice) * months) / 100,
    currency: plan.currency, provider: "manual", transactionReference: reference, status: "pending",
    paymentMethod: "manual", metadata: { recordedBy: String(owner._id), note: note || "", complimentary: !!complimentary },
  });
  const result = await settleTransactionSuccess({
    filter: { _id: transaction._id }, actor: { type: "platform_owner", userId: owner._id },
  });
  return { transaction: result.transaction, subscription: await SchoolSubscription.findOne({ schoolId }).populate("planId") };
};

// ---- Platform owner: suspend / resume (e.g. abuse, chargeback) -----------------------

export const suspendSubscription = async ({ schoolId, owner, reason }) => {
  const subscription = await SchoolSubscription.findOne({ schoolId });
  if (!subscription) throw new ApiError(404, "This school has no subscription");
  if (subscription.status === "suspended") throw new ApiError(409, "The subscription is already suspended");
  const previousStatus = subscription.status;
  subscription.status = "suspended";
  await subscription.save();
  await recordHistory({
    schoolId, subscriptionId: subscription._id, previousPlanId: subscription.planId, newPlanId: subscription.planId,
    action: "suspended", changedBy: owner._id, changedByType: "platform_owner", previousStatus, newStatus: "suspended", note: reason || "",
  });
  return subscription;
};

export const resumeSubscription = async ({ schoolId, owner }) => {
  const subscription = await SchoolSubscription.findOne({ schoolId });
  if (!subscription) throw new ApiError(404, "This school has no subscription");
  if (subscription.status !== "suspended") throw new ApiError(409, "The subscription is not suspended");
  // Back to "active" if paid time is left, otherwise it simply shows as expired.
  const stillValid = subscription.endDate.getTime() > Date.now();
  subscription.status = stillValid ? "active" : "expired";
  await subscription.save();
  await recordHistory({
    schoolId, subscriptionId: subscription._id, previousPlanId: subscription.planId, newPlanId: subscription.planId,
    action: "resumed", changedBy: owner._id, changedByType: "platform_owner", previousStatus: "suspended", newStatus: subscription.status,
  });
  return subscription;
};
