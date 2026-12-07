import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import SubscriptionPlan from "../models/SubscriptionPlan.js";
import PaymentTransaction from "../models/PaymentTransaction.js";
import { FEATURE_CATALOG } from "../config/plans.js";
import { ensureDefaultPlans, settleTransactionSuccess, settleTransactionFailure } from "../services/subscriptionService.js";
import { verifySignature, toCents } from "../utils/subscriptionRules.js";

// @desc    Active plans for the public pricing page (straight from the database)
// @route   GET /api/plans
// @access  Public
const getPublicPlans = asyncHandler(async (req, res) => {
  if ((await SubscriptionPlan.countDocuments()) === 0) await ensureDefaultPlans();
  const plans = await SubscriptionPlan.find({ isActive: true }).sort({ sortOrder: 1, monthlyPrice: 1 }).lean();
  res.status(200).json({
    success: true,
    plans: plans.map((p) => ({
      id: p._id, name: p.name, slug: p.slug, description: p.description, monthlyPrice: p.monthlyPrice,
      currency: p.currency, features: p.features, limits: p.limits, isRecommended: p.isRecommended,
    })),
    featureCatalog: FEATURE_CATALOG,
  });
});

// @desc    Payment provider webhook (signed). Cross-school by design: the
//          transaction found by its reference decides which school is affected.
// @route   POST /api/payments/webhook
// @access  Public, but every request must carry a valid HMAC-SHA256 signature
//          of the RAW body in the "x-signature" header (secret: PAYMENT_WEBHOOK_SECRET).
//
// Body: { reference, status: "succeeded" | "failed", amount, currency,
//         providerTransactionId?, paymentMethod?, reason? }
const handleWebhook = asyncHandler(async (req, res) => {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) throw new ApiError(503, "Payment webhooks are not configured on this server");

  if (!verifySignature(req.rawBody, req.get("x-signature"), secret)) {
    throw new ApiError(401, "Invalid webhook signature");
  }

  const { reference, status, amount, currency, providerTransactionId, paymentMethod, reason } = req.body || {};
  if (typeof reference !== "string" || !["succeeded", "failed"].includes(status)) {
    throw new ApiError(400, "reference and a valid status are required");
  }

  const transaction = await PaymentTransaction.findOne({ transactionReference: reference });
  if (!transaction) throw new ApiError(404, "Unknown transaction reference");

  if (status === "failed") {
    const result = await settleTransactionFailure({
      filter: { _id: transaction._id }, reason, actor: { type: "webhook" },
    });
    return res.status(200).json({ success: true, received: true, duplicate: !result.applied });
  }

  // The amount the provider says it collected must equal the amount WE stored
  // when the attempt was created. Anything else is rejected and nothing activates.
  if (toCents(amount) !== toCents(transaction.amount) || String(currency).toUpperCase() !== transaction.currency) {
    throw new ApiError(400, "Paid amount does not match the expected amount");
  }

  try {
    const result = await settleTransactionSuccess({
      filter: { _id: transaction._id },
      providerTransactionId: typeof providerTransactionId === "string" ? providerTransactionId : undefined,
      paymentMethod: typeof paymentMethod === "string" ? paymentMethod : undefined,
      actor: { type: "webhook" },
    });
    // applied === false means this payment was already processed: a safe duplicate delivery.
    return res.status(200).json({ success: true, received: true, duplicate: !result.applied });
  } catch (err) {
    // The same provider transaction id was already used for another attempt.
    if (err.code === 11000) return res.status(200).json({ success: true, received: true, duplicate: true });
    throw err;
  }
});

export { getPublicPlans, handleWebhook };
