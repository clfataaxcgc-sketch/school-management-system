import mongoose from "mongoose";
import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import School from "../models/School.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import SubscriptionPlan from "../models/SubscriptionPlan.js";
import SchoolSubscription from "../models/SchoolSubscription.js";
import PaymentTransaction from "../models/PaymentTransaction.js";
import AuditLog from "../models/AuditLog.js";
import { FEATURE_KEYS, FEATURE_CATALOG } from "../config/plans.js";
import {
  getActivePlanBySlug, manualActivate, settleTransactionSuccess, settleTransactionFailure,
  suspendSubscription, resumeSubscription,
} from "../services/subscriptionService.js";
import { reconcileUsage } from "../services/usageService.js";
import { writeAudit } from "../services/auditService.js";

// Everything here is for the PLATFORM OWNER only (see routes/platformRoutes.js).

const paging = (query, defaultLimit = 20) => {
  const page = Math.max(Number(query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(query.limit) || defaultLimit, 1), 100);
  return { page, limit, skip: (page - 1) * limit };
};
const isId = (value) => mongoose.isValidObjectId(value);

// ---- Plans -----------------------------------------------------------------

const getPlans = asyncHandler(async (req, res) => {
  const plans = await SubscriptionPlan.find().sort({ sortOrder: 1 }).lean();
  res.status(200).json({ success: true, plans, featureCatalog: FEATURE_CATALOG });
});

const limitValue = (value, name) => {
  if (value === null) return null;
  if (!Number.isInteger(value) || value < 1) throw new ApiError(400, `${name} must be a whole number >= 1, or null for unlimited`);
  return value;
};

// @route PUT /api/platform/plans/:id   (slug cannot change)
const updatePlan = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid plan id");
  const plan = await SubscriptionPlan.findById(req.params.id);
  if (!plan) throw new ApiError(404, "Plan not found");

  const before = plan.toObject();
  const { name, description, monthlyPrice, features, limits, isActive, isRecommended, sortOrder } = req.body;

  if (name !== undefined) plan.name = String(name);
  if (description !== undefined) plan.description = String(description);
  if (monthlyPrice !== undefined) {
    if (typeof monthlyPrice !== "number" || !Number.isFinite(monthlyPrice) || monthlyPrice < 0) {
      throw new ApiError(400, "monthlyPrice must be a number >= 0");
    }
    plan.monthlyPrice = monthlyPrice;
  }
  if (features !== undefined) {
    if (!Array.isArray(features) || features.some((f) => !FEATURE_KEYS.includes(f))) {
      throw new ApiError(400, "features must be an array of known feature keys");
    }
    plan.features = [...new Set(features)];
  }
  if (limits !== undefined) {
    if (limits.maxStudents !== undefined) plan.limits.maxStudents = limitValue(limits.maxStudents, "maxStudents");
    if (limits.maxTeachers !== undefined) plan.limits.maxTeachers = limitValue(limits.maxTeachers, "maxTeachers");
    if (limits.maxStorageMB !== undefined) plan.limits.maxStorageMB = limitValue(limits.maxStorageMB, "maxStorageMB");
  }
  if (typeof isActive === "boolean") plan.isActive = isActive;
  if (sortOrder !== undefined && Number.isFinite(sortOrder)) plan.sortOrder = sortOrder;
  if (typeof isRecommended === "boolean") {
    if (isRecommended) await SubscriptionPlan.updateMany({ _id: { $ne: plan._id } }, { $set: { isRecommended: false } });
    plan.isRecommended = isRecommended;
  }
  await plan.save();

  await writeAudit(req, {
    action: "plan.update", targetType: "SubscriptionPlan", targetId: plan._id,
    details: { before: { price: before.monthlyPrice, limits: before.limits, features: before.features, isActive: before.isActive }, after: { price: plan.monthlyPrice, limits: plan.limits, features: plan.features, isActive: plan.isActive } },
  });
  res.status(200).json({ success: true, plan });
});

// ---- Subscriptions & payments ---------------------------------------------------

// @route GET /api/platform/subscriptions?status=&plan=&search=&page=&limit=
const listSubscriptions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = {};
  if (typeof req.query.status === "string" && req.query.status) filter.status = req.query.status;
  if (typeof req.query.plan === "string" && req.query.plan) {
    const plan = await SubscriptionPlan.findOne({ slug: req.query.plan }).select("_id");
    filter.planId = plan ? plan._id : null;
  }
  const [rows, total] = await Promise.all([
    SchoolSubscription.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit)
      .populate("schoolId", "schoolName schoolEmail status").populate("planId", "name slug monthlyPrice").lean(),
    SchoolSubscription.countDocuments(filter),
  ]);
  res.status(200).json({ success: true, subscriptions: rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

// @route GET /api/platform/payments?status=&page=&limit=
const listPayments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const filter = {};
  if (typeof req.query.status === "string" && req.query.status) filter.status = req.query.status;
  const [rows, total] = await Promise.all([
    PaymentTransaction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate("schoolId", "schoolName").populate("planId", "name slug").lean(),
    PaymentTransaction.countDocuments(filter),
  ]);
  res.status(200).json({ success: true, payments: rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

// @route POST /api/platform/payments/:id/confirm   (manual payment verified by the owner)
const confirmPayment = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid payment id");
  const result = await settleTransactionSuccess({
    filter: { _id: req.params.id }, paymentMethod: "manual", actor: { type: "platform_owner", userId: req.user._id },
  });
  if (!result.applied) throw new ApiError(409, "This payment is not pending (already processed, or it does not exist)");
  await writeAudit(req, {
    action: "payment.confirm", targetType: "PaymentTransaction", targetId: result.transaction._id,
    schoolId: result.transaction.schoolId, details: { amount: result.transaction.amount, reference: result.transaction.transactionReference },
  });
  res.status(200).json({ success: true, payment: result.transaction });
});

// @route POST /api/platform/payments/:id/reject
const rejectPayment = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid payment id");
  const result = await settleTransactionFailure({
    filter: { _id: req.params.id }, reason: String(req.body.reason || "Rejected by platform owner").slice(0, 200),
    actor: { type: "platform_owner", userId: req.user._id },
  });
  if (!result.applied) throw new ApiError(409, "This payment is not pending");
  await writeAudit(req, {
    action: "payment.reject", targetType: "PaymentTransaction", targetId: result.transaction._id, schoolId: result.transaction.schoolId,
  });
  res.status(200).json({ success: true, payment: result.transaction });
});

// @route POST /api/platform/schools/:id/subscription   body: { planSlug, months?, complimentary?, note? }
const setSchoolSubscription = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid school id");
  const school = await School.findById(req.params.id).select("_id schoolName");
  if (!school) throw new ApiError(404, "School not found");

  const plan = await getActivePlanBySlug(req.body.planSlug);
  if (!plan) throw new ApiError(400, "Unknown or inactive plan");
  const months = req.body.months === undefined ? 1 : Number(req.body.months);
  if (!Number.isInteger(months) || months < 1 || months > 24) throw new ApiError(400, "months must be between 1 and 24");

  const { transaction, subscription } = await manualActivate({
    schoolId: school._id, plan, months, complimentary: req.body.complimentary === true,
    note: typeof req.body.note === "string" ? req.body.note.slice(0, 300) : "", owner: req.user,
  });
  await writeAudit(req, {
    action: "subscription.manual_set", targetType: "SchoolSubscription", targetId: subscription._id, schoolId: school._id,
    details: { plan: plan.slug, months, complimentary: req.body.complimentary === true, reference: transaction.transactionReference },
  });
  res.status(200).json({ success: true, subscription, transaction });
});

// @route POST /api/platform/schools/:id/subscription/suspend | /resume
const suspendSchoolSubscription = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid school id");
  const reason = typeof req.body.reason === "string" ? req.body.reason.slice(0, 300) : "";
  const subscription = await suspendSubscription({ schoolId: req.params.id, owner: req.user, reason });
  await writeAudit(req, { action: "subscription.suspend", targetType: "SchoolSubscription", targetId: subscription._id, schoolId: subscription.schoolId, details: { reason } });
  res.status(200).json({ success: true, subscription });
});

const resumeSchoolSubscription = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid school id");
  const subscription = await resumeSubscription({ schoolId: req.params.id, owner: req.user });
  await writeAudit(req, { action: "subscription.resume", targetType: "SchoolSubscription", targetId: subscription._id, schoolId: subscription.schoolId });
  res.status(200).json({ success: true, subscription });
});

// @route POST /api/platform/schools/:id/usage/reconcile  (maintenance: resync limit counters)
const reconcileSchoolUsage = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid school id");
  const school = await School.findById(req.params.id).select("_id");
  if (!school) throw new ApiError(404, "School not found");
  const usage = await reconcileUsage(school._id);
  await writeAudit(req, { action: "usage.reconcile", targetType: "School", targetId: school._id, schoolId: school._id, details: usage });
  res.status(200).json({ success: true, usage });
});

// @route GET /api/platform/audit-logs?page=&limit=
const getAuditLogs = asyncHandler(async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const [logs, total] = await Promise.all([
    AuditLog.find().sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate("actorId", "firstName lastName email").populate("schoolId", "schoolName").lean(),
    AuditLog.countDocuments(),
  ]);
  res.status(200).json({ success: true, logs, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
});

// ---- Analytics (all numbers come from the database) --------------------------------

const lastMonths = (count) => {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1 - i), 1));
    return { key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`, start: d };
  });
};

// @route GET /api/platform/analytics
const getAnalytics = asyncHandler(async (req, res) => {
  const months = lastMonths(12);
  const since = months[0].start;

  const soon = new Date(Date.now() + 14 * 86400000);
  const monthAgo = new Date(Date.now() - 30 * 86400000);
  const [statusRows, planRows, mrrRows, revenueRows, revenueByMonth, registrations, students, teachers, expired, schoolCounts, recentTx, failed30, expiring] = await Promise.all([
    SchoolSubscription.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    SchoolSubscription.aggregate([
      { $match: { status: { $in: ["trialing", "active", "cancelled"] } } },
      { $group: { _id: "$planId", count: { $sum: 1 } } },
      { $lookup: { from: "subscriptionplans", localField: "_id", foreignField: "_id", as: "plan" } },
      { $unwind: "$plan" },
      { $project: { _id: 0, name: "$plan.name", slug: "$plan.slug", count: 1 } },
      { $sort: { count: -1 } },
    ]),
    // MRR = monthly price of every currently PAID (active) subscription.
    SchoolSubscription.aggregate([
      { $match: { status: "active", paymentStatus: "paid" } },
      { $lookup: { from: "subscriptionplans", localField: "planId", foreignField: "_id", as: "plan" } },
      { $unwind: "$plan" },
      { $group: { _id: null, mrr: { $sum: "$plan.monthlyPrice" }, payingSchools: { $sum: 1 } } },
    ]),
    PaymentTransaction.aggregate([
      { $match: { status: "succeeded", amount: { $gt: 0 } } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    PaymentTransaction.aggregate([
      { $match: { status: "succeeded", amount: { $gt: 0 }, paidAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$paidAt" } }, revenue: { $sum: "$amount" } } },
    ]),
    School.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, schools: { $sum: 1 } } },
    ]),
    Student.countDocuments(),
    Teacher.countDocuments(),
    SchoolSubscription.countDocuments({ $or: [{ status: "expired" }, { status: { $in: ["trialing", "active", "cancelled"] }, endDate: { $lte: new Date() } }] }),
    School.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    PaymentTransaction.find().sort({ createdAt: -1 }).limit(8).populate("schoolId", "schoolName").populate("planId", "name").lean(),
    PaymentTransaction.countDocuments({ status: "failed", updatedAt: { $gte: monthAgo } }),
    SchoolSubscription.find({ status: { $in: ["trialing", "active"] }, endDate: { $gt: new Date(), $lte: soon } }).sort({ endDate: 1 }).limit(8)
      .populate("schoolId", "schoolName").populate("planId", "name").lean(),
  ]);

  const byKey = (rows, field) => Object.fromEntries(rows.map((r) => [r._id, r[field]]));
  const revenueMap = byKey(revenueByMonth, "revenue");
  const regMap = byKey(registrations, "schools");

  const statusCounts = Object.fromEntries(statusRows.map((r) => [r._id, r.count]));
  res.status(200).json({
    success: true,
    analytics: {
      mrr: mrrRows[0]?.mrr || 0,
      payingSchools: mrrRows[0]?.payingSchools || 0,
      totalRevenue: revenueRows[0]?.total || 0,
      paymentsCount: revenueRows[0]?.count || 0,
      expiredSubscriptions: expired,
      totalStudents: students,
      totalTeachers: teachers,
      subscriptionStatus: statusCounts,
      schoolsByStatus: Object.fromEntries(schoolCounts.map((r) => [r._id, r.count])),
      failedPayments30d: failed30,
      recentTransactions: recentTx.map((t) => ({ id: t._id, school: t.schoolId?.schoolName, plan: t.planId?.name, amount: t.amount, currency: t.currency, status: t.status, provider: t.provider, createdAt: t.createdAt })),
      expiringSoon: expiring.map((e) => ({ id: e._id, school: e.schoolId?.schoolName, plan: e.planId?.name, status: e.status, endDate: e.endDate })),
      planDistribution: planRows,
      revenueByMonth: months.map((m) => ({ month: m.key, revenue: revenueMap[m.key] || 0 })),
      registrationsByMonth: months.map((m) => ({ month: m.key, schools: regMap[m.key] || 0 })),
    },
  });
});

export {
  getPlans, updatePlan, listSubscriptions, listPayments, confirmPayment, rejectPayment,
  setSchoolSubscription, suspendSchoolSubscription, resumeSchoolSubscription, reconcileSchoolUsage, getAuditLogs, getAnalytics,
};
