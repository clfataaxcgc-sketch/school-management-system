import crypto from "crypto";
import mongoose from "mongoose";
import ApiError from "../utils/ApiError.js";
import School from "../models/School.js";
import User from "../models/User.js";
import SubscriptionPlan from "../models/SubscriptionPlan.js";
import SchoolSubscription from "../models/SchoolSubscription.js";
import PaymentTransaction from "../models/PaymentTransaction.js";
import PendingRegistration from "../models/PendingRegistration.js";
import EmailLog from "../models/EmailLog.js";
import { ensureDefaultPlans, getActivePlanBySlug, recordHistory, settleTransactionSuccess, settleTransactionFailure } from "./subscriptionService.js";
import { newTempCredentials, sendAccountCredentials, resendCredentials, sendRegistrationConfirmation } from "./emailService.js";
import { getPaymentProvider } from "./payments/index.js";
import { normalizePayerAccount, maskAccount } from "../utils/paymentRules.js";
import { addMonths, generateReference } from "../utils/subscriptionRules.js";

// MANDATORY PAYMENT AT REGISTRATION
//   1. createRegistration()  stores the school's data as PENDING. No School/User/subscription exists.
//   2. startPayment()        asks the payment provider (server to server) to collect the plan price.
//   3. a verified payment    -> settleTransactionSuccess() -> activateRegistrationForTransaction()
//                               which creates the School, the ACTIVE subscription and the School Admin
//                               and emails the credentials. Nothing else can activate a school.
// Verified payments arrive from: the provider's direct answer to startPayment(), the signed webhook
// (POST /api/payments/webhook) or the platform owner confirming manually. Never from the browser.

const sha256 = (v) => crypto.createHash("sha256").update(v).digest("hex");
const isText = (v) => typeof v === "string" && v.trim().length > 0;
const STALE_ATTEMPT_MS = (provider) => (provider?.timeoutMs || 90000) + 60000;

export const verifyAccessToken = async (registrationId, token) => {
  if (!mongoose.isValidObjectId(registrationId) || !isText(token)) throw new ApiError(404, "Registration not found");
  const reg = await PendingRegistration.findById(registrationId).select("+accessTokenHash");
  const given = Buffer.from(sha256(token));
  const stored = Buffer.from(reg?.accessTokenHash || "0".repeat(64));
  if (!reg || given.length !== stored.length || !crypto.timingSafeEqual(given, stored)) throw new ApiError(404, "Registration not found");
  return reg;
};

// ---- 1. create ------------------------------------------------------------------------------
export const createRegistration = async (body) => {
  const { schoolName, schoolEmail, schoolAddress, phone, firstName, lastName, email, adminPhone, planSlug } = body || {};
  if (![schoolName, schoolEmail, firstName, lastName, email, planSlug].every(isText)) {
    throw new ApiError(400, "schoolName, schoolEmail, firstName, lastName, email and planSlug are required");
  }
  for (const v of [schoolAddress, phone, adminPhone]) if (v !== undefined && typeof v !== "string") throw new ApiError(400, "All fields must be text");

  await ensureDefaultPlans();
  const plan = await getActivePlanBySlug(planSlug);
  if (!plan) throw new ApiError(400, "The selected plan is not available");

  const sEmail = schoolEmail.toLowerCase().trim();
  const aEmail = email.toLowerCase().trim();
  if (await School.exists({ schoolEmail: sEmail })) throw new ApiError(409, "A school with this email is already registered");
  if (await User.exists({ email: aEmail })) throw new ApiError(409, "An account with this email already exists");

  const accessToken = crypto.randomBytes(32).toString("hex");
  const fields = {
    schoolName, schoolEmail: sEmail, schoolAddress, phone,
    admin: { firstName, lastName, email: aEmail, phone: adminPhone }, planId: plan._id,
  };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const open = await PendingRegistration.findOne({ open: true, $or: [{ schoolEmail: sEmail }, { "admin.email": aEmail }] }).select("+accessTokenHash");
    if (open) {
      if (open.schoolEmail !== sEmail || open.admin.email !== aEmail) {
        throw new ApiError(409, "A registration with this school or admin email is already in progress", [], { code: "REGISTRATION_IN_PROGRESS" });
      }
      // The same school registering again (a retry): keep ONE registration, refresh its details.
      // Never touch it once the payment was verified and activation has started.
      if (open.status === "pending") {
        Object.assign(open, fields);
        open.accessTokenHash = sha256(accessToken);
        await open.save();
      } else {
        open.accessTokenHash = sha256(accessToken);
        await open.save();
      }
      return { registration: open, plan: open.status === "pending" ? plan : await SubscriptionPlan.findById(open.planId), accessToken, reused: true };
    }
    try {
      const registration = await PendingRegistration.create({
        ...fields, reservedSchoolId: new mongoose.Types.ObjectId(), reservedSubscriptionId: new mongoose.Types.ObjectId(),
        accessTokenHash: sha256(accessToken),
      });
      return { registration, plan, accessToken, reused: false };
    } catch (err) {
      if (err.code !== 11000 || attempt === 1) throw err; // a parallel request created it: look again
    }
  }
  throw new ApiError(409, "Registration could not be created, please try again");
};

// ---- 2. pay ---------------------------------------------------------------------------------
export const startPayment = async ({ registration, payerAccount, idempotencyKey }) => {
  if (registration.status === "active") throw new ApiError(409, "This registration is already active");
  if (registration.status === "cancelled") throw new ApiError(409, "This registration was cancelled");
  if (registration.status === "activating") {
    await activateRegistration(registration._id); // paid already: finish activation instead of charging again
    return getRegistrationStatus(registration);
  }
  const account = normalizePayerAccount(payerAccount);
  if (!account) throw new ApiError(400, "Enter a valid mobile wallet number, for example 061 512 3456");
  const provider = getPaymentProvider();
  const plan = await SubscriptionPlan.findById(registration.planId);
  if (!plan || !plan.isActive) throw new ApiError(400, "The selected plan is not available");

  if (isText(idempotencyKey)) {
    const key = idempotencyKey.slice(0, 100);
    const seen = await PaymentTransaction.findOne({ schoolId: registration.reservedSchoolId, purpose: "registration", "metadata.idempotencyKey": key });
    if (seen) return getRegistrationStatus(registration); // same request again: never charge twice
  }

  // One open attempt at a time. A very old unfinished attempt (server stopped mid-payment) is closed
  // so the school can retry; if money was taken the platform owner can still confirm it manually.
  const open = await PaymentTransaction.findOne({ schoolId: registration.reservedSchoolId, purpose: "registration", status: "pending" });
  if (open) {
    const age = Date.now() - new Date(open.metadata?.attemptStartedAt || open.createdAt).getTime();
    if (age < STALE_ATTEMPT_MS(provider)) {
      throw new ApiError(409, "A payment is already in progress. Approve it on your phone or wait a moment.", [], { code: "PAYMENT_IN_PROGRESS" });
    }
    await settleTransactionFailure({ filter: { _id: open._id }, reason: "Attempt interrupted before an answer was received", actor: { type: "system" } });
  }

  let transaction;
  try {
    transaction = await PaymentTransaction.create({
      schoolId: registration.reservedSchoolId, subscriptionId: registration.reservedSubscriptionId, planId: plan._id,
      purpose: "registration", months: 1, amount: plan.monthlyPrice, currency: plan.currency, // from the stored plan, never from the request
      provider: provider.name, transactionReference: generateReference("REG"), status: "pending",
      paymentMethod: "mobile_wallet",
      metadata: {
        registrationId: String(registration._id), schoolName: registration.schoolName, payer: maskAccount(account),
        attemptStartedAt: new Date(), ...(isText(idempotencyKey) && { idempotencyKey: idempotencyKey.slice(0, 100) }),
      },
    });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "A payment is already in progress.", [], { code: "PAYMENT_IN_PROGRESS" });
    throw err;
  }

  let result;
  try {
    result = await provider.purchase({
      payerAccount: account, amount: transaction.amount, currency: transaction.currency,
      referenceId: transaction.transactionReference, invoiceId: String(registration._id), description: `${plan.name} plan - ${registration.schoolName}`,
    });
  } catch (err) {
    // No answer at all: the outcome is UNKNOWN. Keep the attempt open (never assume failure or success).
    await PendingRegistration.updateOne({ _id: registration._id }, { lastPaymentOutcome: "pending", lastPaymentMessage: "We could not confirm the payment yet. Check again in a moment." });
    return getRegistrationStatus(registration);
  }

  if (result.outcome === "paid") {
    try {
      await settleTransactionSuccess({ filter: { _id: transaction._id }, providerTransactionId: result.providerTransactionId, paymentMethod: "mobile_wallet", actor: { type: "system" } });
    } catch (err) {
      if (err.code !== 11000) throw err; // this provider transaction id was already used: a duplicate, safely ignored
    }
  } else if (result.outcome === "failed") {
    await settleTransactionFailure({ filter: { _id: transaction._id }, reason: result.message, actor: { type: "system" } });
  } else if (result.outcome === "mismatch") {
    await PaymentTransaction.updateOne({ _id: transaction._id, status: "pending" }, { $set: { "metadata.needsReview": true, "metadata.reviewReason": result.message, providerTransactionId: result.providerTransactionId } }).catch(() => {});
    await PendingRegistration.updateOne({ _id: registration._id }, { lastPaymentOutcome: "mismatch", lastPaymentMessage: "The payment needs to be reviewed by support." });
  } else {
    await PendingRegistration.updateOne({ _id: registration._id }, { lastPaymentOutcome: "pending", lastPaymentMessage: result.message || "Waiting for the payment to be approved." });
  }
  return getRegistrationStatus(registration);
};

export const noteRegistrationPaymentFailed = async (transaction, reason) => {
  await PendingRegistration.updateOne(
    { reservedSchoolId: transaction.schoolId, status: "pending" },
    { lastPaymentOutcome: "failed", lastPaymentMessage: String(reason || "The payment was not completed").slice(0, 300) }
  );
};

// ---- 3. activate (only after a VERIFIED payment) -----------------------------------------------
export const activateRegistrationForTransaction = async (transaction) => {
  const reg = await PendingRegistration.findOne({ reservedSchoolId: transaction.schoolId });
  if (!reg) throw new Error("Registration for this payment was not found");
  return activateRegistration(reg._id);
};

// Resumable and idempotent: every step first checks whether it was already done, so it is safe to
// call again after a crash, from the status check, or from the platform owner's "retry activation".
export const activateRegistration = async (registrationId) => {
  const pre = await PendingRegistration.findById(registrationId).select("reservedSchoolId status");
  if (!pre || !["pending", "activating"].includes(pre.status)) return { activated: false };
  if (!(await PaymentTransaction.exists({ schoolId: pre.reservedSchoolId, purpose: "registration", status: "succeeded" }))) {
    return { activated: false }; // no verified payment: do not even take the lock
  }
  const now = new Date();
  const reg = await PendingRegistration.findOneAndUpdate(
    { _id: registrationId, status: { $in: ["pending", "activating"] }, $or: [{ activationLockUntil: null }, { activationLockUntil: { $lt: now } }] },
    { $set: { status: "activating", activationLockUntil: new Date(now.getTime() + 60000) } },
    { new: true }
  );
  if (!reg) return { activated: false };

  // THE GATE: without a payment that was verified and recorded as succeeded, nothing is created.
  const transaction = await PaymentTransaction.findOne({ schoolId: reg.reservedSchoolId, purpose: "registration", status: "succeeded" });
  if (!transaction) {
    await PendingRegistration.updateOne({ _id: reg._id }, { $set: { status: "pending" }, $unset: { activationLockUntil: 1 } });
    return { activated: false };
  }

  try {
    const plan = await SubscriptionPlan.findById(transaction.planId);

    let school = await School.findById(reg.reservedSchoolId);
    if (!school) {
      school = await School.create({ _id: reg.reservedSchoolId, schoolName: reg.schoolName, schoolEmail: reg.schoolEmail, schoolAddress: reg.schoolAddress, phone: reg.phone });
    }

    let subscription = await SchoolSubscription.findById(reg.reservedSubscriptionId);
    if (!subscription) {
      const start = transaction.paidAt || new Date();
      const end = addMonths(start, transaction.months || 1);
      subscription = await SchoolSubscription.create({
        _id: reg.reservedSubscriptionId, schoolId: school._id, planId: plan._id, status: "active",
        startDate: start, endDate: end, nextBillingDate: end, paymentStatus: "paid",
      });
      await recordHistory({
        schoolId: school._id, subscriptionId: subscription._id, newPlanId: plan._id, action: "activated",
        changedByType: "system", newStatus: "active", note: `Registration payment ${transaction.transactionReference}`,
      });
    }

    let admin = await User.findOne({ email: reg.admin.email });
    let freshPassword = null;
    if (admin && String(admin.schoolId) !== String(school._id)) throw new Error("The admin email now belongs to another account");
    if (!admin) {
      const creds = newTempCredentials();
      admin = await User.create({
        firstName: reg.admin.firstName, lastName: reg.admin.lastName, email: reg.admin.email, phone: reg.admin.phone,
        password: creds.tempPassword, mustChangePassword: true, tempPasswordExpiresAt: creds.tempPasswordExpiresAt,
        role: "admin", schoolId: school._id,
      });
      freshPassword = creds.tempPassword;
    }
    if (freshPassword) {
      await sendAccountCredentials(admin, freshPassword);
    } else if (admin.mustChangePassword && !(await EmailLog.exists({ recipientUserId: admin._id, type: "account_credentials" }))) {
      await resendCredentials({ userId: admin._id, schoolId: school._id, allowedRoles: ["admin"] }); // resumed after a crash
    }
    await sendRegistrationConfirmation({ school, admin, plan, transaction, subscription });

    await PendingRegistration.updateOne(
      { _id: reg._id },
      { $set: { status: "active", schoolId: school._id, adminUserId: admin._id, activatedAt: new Date() }, $unset: { open: 1, activationLockUntil: 1, activationError: 1 } }
    );
    return { activated: true, schoolId: school._id };
  } catch (err) {
    const text = err.code === 11000 ? "A record with the same unique value already exists" : String(err.message || "Activation failed").slice(0, 250);
    await PendingRegistration.updateOne({ _id: reg._id }, { $set: { activationError: text }, $unset: { activationLockUntil: 1 } });
    console.error("Registration activation error:", text);
    return { activated: false, error: text };
  }
};

// ---- status ----------------------------------------------------------------------------------
// Safe summary for the registering browser (no secrets, no internal ids beyond the registration).
export const getRegistrationStatus = async (registration, { recover = true } = {}) => {
  let reg = await PendingRegistration.findById(registration._id);
  // A verified payment whose activation was interrupted is finished here.
  if (recover && reg.status !== "active" && reg.status !== "cancelled") {
    if (await PaymentTransaction.exists({ schoolId: reg.reservedSchoolId, purpose: "registration", status: "succeeded" })) {
      await activateRegistration(reg._id);
      reg = await PendingRegistration.findById(reg._id);
    }
  }
  const plan = await SubscriptionPlan.findById(reg.planId).select("name slug monthlyPrice currency");
  const txn = await PaymentTransaction.findOne({ schoolId: reg.reservedSchoolId, purpose: "registration" }).sort({ createdAt: -1 });
  let credentialsEmail = "none";
  if (reg.adminUserId) {
    const log = await EmailLog.findOne({ recipientUserId: reg.adminUserId, type: "account_credentials" }).sort({ createdAt: -1 });
    credentialsEmail = log ? log.status : "none";
  }
  return {
    id: reg._id, status: reg.status, schoolName: reg.schoolName, adminEmail: reg.admin.email,
    plan: plan && { name: plan.name, slug: plan.slug, price: plan.monthlyPrice, currency: plan.currency, billingPeriod: "month" },
    payment: txn && { status: txn.status, reference: txn.transactionReference, amount: txn.amount, currency: txn.currency, paidAt: txn.paidAt },
    lastPaymentOutcome: reg.lastPaymentOutcome, message: reg.lastPaymentMessage || undefined,
    paymentVerified: txn?.status === "succeeded",
    activationPending: txn?.status === "succeeded" && reg.status !== "active",
    credentialsEmail,
    canPay: reg.status === "pending" && txn?.status !== "pending",
  };
};
