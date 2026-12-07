import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import EmailLog from "../models/EmailLog.js";
import EmailUsage from "../models/EmailUsage.js";
import SubscriptionPlan from "../models/SubscriptionPlan.js";
import SchoolSubscription from "../models/SchoolSubscription.js";
import School from "../models/School.js";
import { writeAudit } from "../services/auditService.js";
import { retryEmail } from "../services/emailService.js";
import { normalizeLimit, isEmailConfigured } from "../utils/emailRules.js";

// @desc    Platform owner: email logs with filters
// @route   GET /api/platform/email/logs?status=&type=&school=&search=&page=&limit=
const listEmailLogs = asyncHandler(async (req, res) => {
  const { status, type, school, search, page = 1, limit = 20 } = req.query; // `school` = a school id chosen by the platform owner
  const filter = {};
  if (status) filter.status = String(status);
  if (type) filter.type = String(type);
  if (school) filter.schoolId = String(school);
  if (search) filter.recipientEmail = { $regex: String(search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const [logs, total] = await Promise.all([
    EmailLog.find(filter).sort({ createdAt: -1 }).skip((pageNum - 1) * limitNum).limit(limitNum)
      .populate("schoolId", "schoolName").lean(),
    EmailLog.countDocuments(filter),
  ]);
  res.status(200).json({ success: true, logs, pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) } });
});

// @desc    Platform owner: retry one failed / quota-blocked email
// @route   POST /api/platform/email/logs/:id/retry
const retryEmailLog = asyncHandler(async (req, res) => {
  const log = await EmailLog.findById(req.params.id).select("schoolId");
  if (!log) throw new ApiError(404, "Email log not found");
  const result = await retryEmail(req.params.id);
  await writeAudit(req, { action: "email.retried", targetType: "EmailLog", targetId: log._id, schoolId: log.schoolId, details: { status: result.status } });
  res.status(200).json({ success: true, emailDelivery: result });
});

// @desc    Platform owner: totals, per school, per plan, daily consumption, service status
// @route   GET /api/platform/email/stats?days=30
const getEmailStats = asyncHandler(async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);
  const from = new Date(Date.now() - days * 86400000);
  const fromDay = `d:${from.toISOString().slice(0, 10)}`;

  const [byStatus, usage, subs, schools] = await Promise.all([
    EmailLog.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    EmailUsage.find({ period: { $gte: fromDay, $lt: "e" } }).lean(), // "d:" periods only
    SchoolSubscription.find().populate("planId", "name slug").lean(),
    School.find().select("schoolName").lean(),
  ]);
  const totals = { sent: 0, failed: 0, queued: 0, blocked_quota: 0 };
  byStatus.forEach((r) => { totals[r._id] = r.count; });

  const planOf = new Map(subs.map((s) => [String(s.schoolId), s.planId]));
  const nameOf = new Map(schools.map((s) => [String(s._id), s.schoolName]));
  const perSchool = new Map();
  const perPlan = new Map();
  const perDay = new Map();
  for (const u of usage) {
    const key = String(u.schoolId);
    const s = perSchool.get(key) || { schoolId: key, schoolName: nameOf.get(key) || "(deleted school)", sent: 0, failed: 0 };
    s.sent += u.sent; s.failed += u.failed; perSchool.set(key, s);
    const plan = planOf.get(key);
    const pk = plan?.slug || "none";
    const p = perPlan.get(pk) || { plan: plan?.name || "No plan", slug: pk, sent: 0, failed: 0 };
    p.sent += u.sent; p.failed += u.failed; perPlan.set(pk, p);
    const day = u.period.slice(2);
    const d = perDay.get(day) || { date: day, sent: 0, failed: 0 };
    d.sent += u.sent; d.failed += u.failed; perDay.set(day, d);
  }
  res.status(200).json({
    success: true,
    days,
    totals,
    perSchool: [...perSchool.values()].sort((a, b) => b.sent - a.sent),
    perPlan: [...perPlan.values()],
    daily: [...perDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
    service: { configured: isEmailConfigured(), from: process.env.EMAIL_FROM ? "set" : "not set" },
  });
});

// @desc    Platform owner: the email limits of every plan
// @route   GET /api/platform/email/quotas
const getEmailQuotas = asyncHandler(async (req, res) => {
  const plans = await SubscriptionPlan.find().sort({ sortOrder: 1 }).select("name slug emailLimits").lean();
  res.status(200).json({
    success: true,
    plans: plans.map((p) => ({ id: p._id, name: p.name, slug: p.slug, dailyLimit: p.emailLimits?.dailyLimit ?? null, monthlyLimit: p.emailLimits?.monthlyLimit ?? null })),
  });
});

// @desc    Platform owner: set a plan's per-school email limits (empty/null = unlimited)
// @route   PUT /api/platform/email/quotas/:planId   body { dailyLimit, monthlyLimit }
const updateEmailQuota = asyncHandler(async (req, res) => {
  const plan = await SubscriptionPlan.findById(req.params.planId);
  if (!plan) throw new ApiError(404, "Plan not found");
  const update = {};
  try {
    if ("dailyLimit" in req.body) update["emailLimits.dailyLimit"] = normalizeLimit(req.body.dailyLimit, "dailyLimit");
    if ("monthlyLimit" in req.body) update["emailLimits.monthlyLimit"] = normalizeLimit(req.body.monthlyLimit, "monthlyLimit");
  } catch (err) {
    throw new ApiError(400, err.message);
  }
  if (!Object.keys(update).length) throw new ApiError(400, "dailyLimit or monthlyLimit is required");
  const before = { ...plan.emailLimits?.toObject?.() };
  const updated = await SubscriptionPlan.findByIdAndUpdate(plan._id, { $set: update }, { new: true, runValidators: true });
  await writeAudit(req, { action: "email.quota_changed", targetType: "SubscriptionPlan", targetId: plan._id, details: { before, after: updated.emailLimits } });
  res.status(200).json({ success: true, plan: { id: updated._id, name: updated.name, slug: updated.slug, ...updated.emailLimits.toObject() } });
});

export { listEmailLogs, retryEmailLog, getEmailStats, getEmailQuotas, updateEmailQuota };
