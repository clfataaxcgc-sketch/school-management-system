import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import PaymentTransaction from "../models/PaymentTransaction.js";
import SubscriptionHistory from "../models/SubscriptionHistory.js";
import SubscriptionPlan from "../models/SubscriptionPlan.js";
import { FEATURE_CATALOG } from "../config/plans.js";
import {
  getSubscriptionContext, startCheckout, cancelSubscription,
} from "../services/subscriptionService.js";
import { getRealUsage } from "../services/usageService.js";
import { getLimit } from "../utils/subscriptionRules.js";
import { dirSize, getStorageLimitBytes } from "../services/uploadSecurity.js";
import { UPLOAD_ROOT } from "../middleware/upload.js";
import path from "node:path";

const paymentsConfigured = () => !!process.env.PAYMENT_WEBHOOK_SECRET && !!process.env.PAYMENT_PROVIDER && process.env.PAYMENT_PROVIDER !== "manual";

const publicPlan = (plan) => plan && {
  id: plan._id, name: plan.name, slug: plan.slug, description: plan.description,
  monthlyPrice: plan.monthlyPrice, currency: plan.currency, features: plan.features,
  limits: plan.limits, isRecommended: plan.isRecommended,
};

const publicTransaction = (t) => ({
  id: t._id, reference: t.transactionReference, amount: t.amount, currency: t.currency,
  status: t.status, purpose: t.purpose, provider: t.provider, paymentMethod: t.paymentMethod,
  paidAt: t.paidAt, createdAt: t.createdAt, planId: t.planId,
});

// @desc    Current subscription of the logged-in user's school
// @route   GET /api/subscription
// @access  Private (any school role). Usage numbers are only included for admins.
const getMySubscription = asyncHandler(async (req, res) => {
  const { subscription, plan, access } = await getSubscriptionContext(req.schoolId);
  if (!subscription) {
    return res.status(200).json({ success: true, subscription: null, plan: null, access, featureCatalog: FEATURE_CATALOG });
  }

  const body = {
    success: true,
    access,
    subscription: {
      status: access.effectiveStatus === "expired" ? "expired" : subscription.status,
      startDate: subscription.startDate,
      endDate: subscription.endDate,
      nextBillingDate: subscription.nextBillingDate,
      paymentStatus: subscription.paymentStatus,
      cancelledAt: subscription.cancelledAt,
      scheduledPlanId: subscription.scheduledPlanId,
    },
    plan: publicPlan(plan),
    featureCatalog: FEATURE_CATALOG,
    paymentsConfigured: paymentsConfigured(),
  };

  if (req.user.role === "admin") {
    const used = await getRealUsage(req.schoolId);
    body.usage = {
      students: { used: used.students, limit: getLimit(plan, "students") },
      teachers: { used: used.teachers, limit: getLimit(plan, "teachers") },
      storage: { usedBytes: await dirSize(path.join(UPLOAD_ROOT, String(req.schoolId))), limitBytes: getStorageLimitBytes(plan) },
    };
    if (subscription.scheduledPlanId) {
      const scheduled = await SubscriptionPlan.findById(subscription.scheduledPlanId).select("name slug");
      body.scheduledPlan = scheduled ? { name: scheduled.name, slug: scheduled.slug } : null;
    }
  }
  res.status(200).json({ ...body });
});

// @desc    Start a payment / plan change. The price always comes from the stored plan.
// @route   POST /api/subscription/checkout   body: { planSlug } or { renew: true }
// @access  Private/Admin
const checkout = asyncHandler(async (req, res) => {
  const { planSlug, renew } = req.body;
  if (!renew && typeof planSlug !== "string") throw new ApiError(400, "planSlug is required");

  const result = await startCheckout({
    schoolId: req.schoolId, user: req.user, targetPlanSlug: planSlug, renew: renew === true,
  });

  if (result.scheduledDowngrade) {
    return res.status(200).json({
      success: true, scheduledDowngrade: true,
      message: `Your plan will change to ${result.plan.name} at the end of the current billing period.`,
    });
  }

  res.status(result.reused ? 200 : 201).json({
    success: true,
    transaction: publicTransaction(result.transaction),
    plan: publicPlan(result.plan),
    paymentsConfigured: paymentsConfigured(),
    // Clearly labelled: nothing is activated until the payment is verified server-side.
    paymentStatusNote:
      "Payment pending. Your subscription is only activated after the payment is verified by the server.",
    paymentInstructions: process.env.PAYMENT_INSTRUCTIONS || null,
  });
});

// @desc    Cancel at the end of the paid period (access continues until then)
// @route   POST /api/subscription/cancel
// @access  Private/Admin
const cancel = asyncHandler(async (req, res) => {
  const subscription = await cancelSubscription({ schoolId: req.schoolId, user: req.user });
  res.status(200).json({
    success: true,
    message: "Subscription cancelled. You keep access until the end of the current period.",
    endDate: subscription.endDate,
  });
});

// @desc    Payment history of this school
// @route   GET /api/subscription/payments?page=&limit=
// @access  Private/Admin
const getPayments = asyncHandler(async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);
  const filter = { schoolId: req.schoolId };
  const [rows, total] = await Promise.all([
    PaymentTransaction.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    PaymentTransaction.countDocuments(filter),
  ]);
  res.status(200).json({
    success: true,
    payments: rows.map(publicTransaction),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

// @desc    Subscription change history of this school
// @route   GET /api/subscription/history
// @access  Private/Admin
const getHistory = asyncHandler(async (req, res) => {
  const history = await SubscriptionHistory.find({ schoolId: req.schoolId })
    .sort({ createdAt: -1 }).limit(50)
    .populate("previousPlanId newPlanId", "name slug").lean();
  res.status(200).json({ success: true, history });
});

export { getMySubscription, checkout, cancel, getPayments, getHistory };
