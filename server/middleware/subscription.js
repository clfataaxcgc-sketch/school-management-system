import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import SubscriptionPlan from "../models/SubscriptionPlan.js";
import { getSubscriptionContext } from "../services/subscriptionService.js";
import { reserveSlot, releaseSlot } from "../services/usageService.js";
import { planHasFeature, getLimit } from "../utils/subscriptionRules.js";

// All of these run AFTER the protect middleware: the school always comes from
// req.schoolId (read from the database user), never from anything the client sends.

// Loads the subscription once per request and remembers it on req.
const loadContext = async (req) => {
  if (!req.subscriptionContext) {
    req.subscriptionContext = await getSubscriptionContext(req.schoolId);
  }
  return req.subscriptionContext;
};

const assertAccess = (ctx) => {
  if (ctx.access.hasAccess && ctx.plan) return;
  const messages = {
    NO_SUBSCRIPTION: "This school has no subscription. Please choose a plan.",
    SUBSCRIPTION_EXPIRED: "Your subscription has expired. Please renew to continue.",
  };
  throw new ApiError(
    402,
    messages[ctx.access.reason || "NO_SUBSCRIPTION"] || "Your subscription is not active. Please renew or choose a plan.",
    [],
    { code: "SUBSCRIPTION_INACTIVE", details: { reason: ctx.access.reason, status: ctx.access.effectiveStatus } }
  );
};

// Blocks the request unless the school has a live (trialing / active / cancelled-but-paid) subscription.
const requireActiveSubscription = asyncHandler(async (req, res, next) => {
  assertAccess(await loadContext(req));
  next();
});

// Blocks the request unless the school's plan includes the feature.
// (Also checks the subscription is live, so an expired school loses paid features.)
const requireFeature = (featureKey) =>
  asyncHandler(async (req, res, next) => {
    const ctx = await loadContext(req);
    assertAccess(ctx);

    if (!planHasFeature(ctx.plan, featureKey)) {
      const requiredPlan = await SubscriptionPlan.findOne({ isActive: true, features: featureKey })
        .sort({ monthlyPrice: 1 })
        .select("name slug");
      throw new ApiError(
        403,
        `Your ${ctx.plan.name} plan does not include this feature.${requiredPlan ? ` Upgrade to ${requiredPlan.name} to use it.` : ""}`,
        [],
        {
          code: "FEATURE_NOT_AVAILABLE",
          details: { feature: featureKey, currentPlan: ctx.plan.slug, requiredPlan: requiredPlan?.slug || null },
        }
      );
    }
    next();
  });

// Reserves one slot of a limited resource ("students" | "teachers") BEFORE the
// controller creates it. The reservation is a single atomic database update, so
// concurrent requests cannot exceed the limit. If the request then fails with a
// 4xx (validation error, duplicate email...) the slot is given back.
const checkPlanLimit = (resource) =>
  asyncHandler(async (req, res, next) => {
    const ctx = await loadContext(req);
    assertAccess(ctx);

    const limit = getLimit(ctx.plan, resource);
    const reserved = await reserveSlot(req.schoolId, resource, limit);
    if (!reserved) {
      throw new ApiError(
        403,
        `Your ${ctx.plan.name} plan allows a maximum of ${limit} ${resource}. Upgrade your plan to add more.`,
        [],
        { code: "PLAN_LIMIT_REACHED", details: { resource, limit, currentPlan: ctx.plan.slug } }
      );
    }

    // 4xx = nothing was created -> release. 5xx / aborted requests keep the slot
    // (a possible over-count is safe; an under-count could exceed the limit).
    res.on("finish", () => {
      if (res.statusCode >= 400 && res.statusCode < 500) {
        releaseSlot(req.schoolId, resource).catch((err) => console.error("releaseSlot failed:", err.message));
      }
    });
    next();
  });

export { requireActiveSubscription, requireFeature, checkPlanLimit };
