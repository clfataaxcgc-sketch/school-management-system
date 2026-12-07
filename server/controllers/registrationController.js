import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import mongoose from "mongoose";
import PendingRegistration from "../models/PendingRegistration.js";
import PaymentTransaction from "../models/PaymentTransaction.js";
import { writeAudit } from "../services/auditService.js";
import { resendCredentials } from "../services/emailService.js";
import {
  createRegistration, verifyAccessToken, startPayment, getRegistrationStatus, activateRegistration,
} from "../services/registrationService.js";

const tokenOf = (req) => req.get("x-registration-token");

// @desc    Start a registration (stored as PENDING; nothing is activated and nothing is charged)
// @route   POST /api/registrations
// @access  Public
const startRegistration = asyncHandler(async (req, res) => {
  const { registration, plan, accessToken, reused } = await createRegistration(req.body);
  const summary = await getRegistrationStatus(registration, { recover: false });
  res.status(reused ? 200 : 201).json({
    success: true, registration: summary, accessToken, // the secret is returned once; only its hash is stored
    plan: plan && { name: plan.name, slug: plan.slug, price: plan.monthlyPrice, currency: plan.currency, billingPeriod: "month" },
  });
});

// @route   GET /api/registrations/:id        (header x-registration-token)
const getRegistration = asyncHandler(async (req, res) => {
  const registration = await verifyAccessToken(req.params.id, tokenOf(req));
  res.status(200).json({ success: true, registration: await getRegistrationStatus(registration) });
});

// @desc    Ask the payment provider to collect the plan price from the payer's wallet
// @route   POST /api/registrations/:id/pay   body { payerAccount }   (header Idempotency-Key optional)
const payRegistration = asyncHandler(async (req, res) => {
  const registration = await verifyAccessToken(req.params.id, tokenOf(req));
  const summary = await startPayment({ registration, payerAccount: req.body?.payerAccount, idempotencyKey: req.get("idempotency-key") });
  res.status(200).json({ success: true, registration: summary });
});

// @desc    Send the new School Admin their login details again (only until they set their own password)
// @route   POST /api/registrations/:id/resend-credentials
const resendAdminCredentials = asyncHandler(async (req, res) => {
  const registration = await verifyAccessToken(req.params.id, tokenOf(req));
  if (registration.status !== "active" || !registration.adminUserId) throw new ApiError(409, "The school is not active yet");
  const emailDelivery = await resendCredentials({ userId: registration.adminUserId, schoolId: registration.schoolId, allowedRoles: ["admin"] });
  res.status(200).json({ success: true, emailDelivery });
});

// ---- Platform owner ----------------------------------------------------------------------------
// @route   GET /api/platform/registrations?status=&page=&limit=
const listRegistrations = asyncHandler(async (req, res) => {
  const { status, page = 1, limit = 20 } = req.query;
  const filter = {};
  if (typeof status === "string" && status) filter.status = status;
  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const [rows, total] = await Promise.all([
    PendingRegistration.find(filter).sort({ createdAt: -1 }).skip((pageNum - 1) * limitNum).limit(limitNum).populate("planId", "name slug").lean(),
    PendingRegistration.countDocuments(filter),
  ]);
  const txns = await PaymentTransaction.find({ purpose: "registration", schoolId: { $in: rows.map((r) => r.reservedSchoolId) } }).sort({ createdAt: 1 }).lean();
  const latest = new Map(txns.map((t) => [String(t.schoolId), t]));
  res.status(200).json({
    success: true,
    registrations: rows.map((r) => ({
      id: r._id, status: r.status, schoolName: r.schoolName, schoolEmail: r.schoolEmail, adminEmail: r.admin.email, plan: r.planId,
      paymentStatus: latest.get(String(r.reservedSchoolId))?.status || "none", paymentReference: latest.get(String(r.reservedSchoolId))?.transactionReference,
      activationError: r.activationError || undefined, schoolId: r.schoolId, createdAt: r.createdAt, activatedAt: r.activatedAt,
    })),
    pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
  });
});

// @route   POST /api/platform/registrations/:id/retry-activation   (verified payment, activation interrupted)
const retryActivation = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, "Invalid registration id");
  const reg = await PendingRegistration.findById(req.params.id);
  if (!reg) throw new ApiError(404, "Registration not found");
  const result = await activateRegistration(reg._id);
  await writeAudit(req, { action: "registration.activation_retried", targetType: "PendingRegistration", targetId: reg._id, schoolId: reg.reservedSchoolId, details: { activated: result.activated } });
  if (!result.activated) throw new ApiError(409, result.error || "Nothing to activate: there is no verified payment, or it is already active");
  res.status(200).json({ success: true, schoolId: result.schoolId });
});

export { startRegistration, getRegistration, payRegistration, resendAdminCredentials, listRegistrations, retryActivation };
