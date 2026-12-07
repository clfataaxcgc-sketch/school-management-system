import User from "../models/User.js";
import School from "../models/School.js";
import EmailLog from "../models/EmailLog.js";
import EmailUsage from "../models/EmailUsage.js";
import SchoolSubscription from "../models/SchoolSubscription.js";
import ApiError from "../utils/ApiError.js";
import sendEmail from "../utils/sendEmail.js";
import { generateTempPassword } from "../utils/generateCredentials.js";
import { encryptSecret, decryptSecret } from "../utils/credentialCrypto.js";
import { accountCredentialsEmail, registrationConfirmationEmail } from "../utils/emailTemplates.js";
import {
  dayKey, monthKey, sanitizeEmailError, tempPasswordExpiry, isTempPasswordExpired, resendAllowed,
} from "../utils/emailRules.js";

// ONE email service for the whole platform: every email goes through attemptSend(), which enforces
// the school's plan quota, records an EmailLog row and keeps per-school usage counters.

// ---- plan quotas --------------------------------------------------------------------------
export const getEmailLimits = async (schoolId) => {
  const sub = await SchoolSubscription.findOne({ schoolId }).populate("planId", "emailLimits");
  const limits = sub?.planId?.emailLimits || {};
  return { dailyLimit: limits.dailyLimit ?? null, monthlyLimit: limits.monthlyLimit ?? null };
};

// Atomically takes one unit of a period's allowance. Of N parallel requests exactly (limit - used)
// succeed. Standalone MongoDB is enough (no transactions).
const reserve = async (schoolId, period, limit, retried = false) => {
  if (limit === null) {
    try {
      await EmailUsage.updateOne({ schoolId, period }, { $inc: { sent: 1 } }, { upsert: true });
      return true;
    } catch (err) {
      if (err.code === 11000 && !retried) return reserve(schoolId, period, limit, true);
      throw err;
    }
  }
  if (limit <= 0) return false;
  const res = await EmailUsage.updateOne({ schoolId, period, sent: { $lt: limit } }, { $inc: { sent: 1 } });
  if (res.modifiedCount) return true;
  try {
    await EmailUsage.create({ schoolId, period, sent: 1 });
    return true;
  } catch (err) {
    if (err.code !== 11000) throw err;
    if (retried) return false;
    return reserve(schoolId, period, limit, true); // created meanwhile by a parallel request: re-check
  }
};
const release = (schoolId, period) =>
  EmailUsage.updateOne({ schoolId, period, sent: { $gt: 0 } }, { $inc: { sent: -1 } }).catch(() => {});
const countFailure = (schoolId, period) =>
  EmailUsage.updateOne({ schoolId, period }, { $inc: { failed: 1 } }, { upsert: true }).catch(() => {});

// ---- sending -----------------------------------------------------------------------------
// Sends one email for an existing EmailLog row and updates the row. Never throws for delivery problems.
const attemptSend = async (log, message) => {
  const now = new Date();
  log.attempts += 1;
  log.lastAttemptAt = now;
  const day = dayKey(now);
  const month = monthKey(now);
  let reservedDay = false;
  let reservedMonth = false;

  if (log.schoolId) {
    const { dailyLimit, monthlyLimit } = await getEmailLimits(log.schoolId);
    reservedDay = await reserve(log.schoolId, day, dailyLimit);
    if (reservedDay) reservedMonth = await reserve(log.schoolId, month, monthlyLimit);
    if (!reservedDay || !reservedMonth) {
      if (reservedDay) await release(log.schoolId, day);
      log.status = "blocked_quota";
      log.lastError = "The email quota of this school's plan has been reached.";
      await log.save();
      return log;
    }
  }

  try {
    const info = await sendEmail({ to: log.recipientEmail, subject: message.subject, html: message.html, text: message.text, silent: true });
    if (info?.simulated) throw Object.assign(new Error("not configured"), { code: "ENOTCONFIGURED" });
    log.status = "sent";
    log.sentAt = new Date();
    log.lastError = "";
    log.providerMessageId = String(info?.messageId || "").slice(0, 200);
    log.secretBox = undefined; // delivered: the pending password is no longer needed
  } catch (err) {
    if (log.schoolId) {
      if (reservedDay) await release(log.schoolId, day);
      if (reservedMonth) await release(log.schoolId, month);
      await countFailure(log.schoolId, day);
    }
    log.status = "failed";
    log.lastError = sanitizeEmailError(err);
  }
  await log.save();
  if (log.status === "sent") await EmailLog.updateOne({ _id: log._id }, { $unset: { secretBox: 1 } });
  return log;
};

// What callers may see: never any secret.
export const publicLog = (log) => ({
  id: log._id, status: log.status, attempts: log.attempts, error: log.lastError || undefined,
  recipientEmail: log.recipientEmail, type: log.type,
});

const loginUrl = () => `${(process.env.CLIENT_URL || "").replace(/\/$/, "")}/login`;
const platformName = () => process.env.PLATFORM_NAME || "School Management Platform";

const renderCredentials = async (user, tempPassword) => {
  const school = await School.findById(user.schoolId).select("schoolName");
  return accountCredentialsEmail({
    fullName: `${user.firstName} ${user.lastName}`,
    schoolName: school?.schoolName || "your school",
    role: user.role, email: user.email, tempPassword,
    loginUrl: loginUrl(), expiresAt: user.tempPasswordExpiresAt, platformName: platformName(),
  });
};

// ---- credential emails ---------------------------------------------------------------------
// Values for a brand-new account created with a system-generated temporary password.
export const newTempCredentials = () => ({
  tempPassword: generateTempPassword(),
  mustChangePassword: true,
  tempPasswordExpiresAt: tempPasswordExpiry(),
});

// Call AFTER the account was fully created. Never throws: a failed email must not undo the account.
export const sendAccountCredentials = async (user, tempPassword) => {
  try {
    const message = await renderCredentials(user, tempPassword);
    const log = await EmailLog.create({
      schoolId: user.schoolId, recipientUserId: user._id, recipientEmail: user.email,
      type: "account_credentials", role: user.role, subject: message.subject,
      secretBox: encryptSecret(tempPassword),
    });
    await attemptSend(log, message);
    return publicLog(log);
  } catch (err) {
    console.error("Credential email could not be processed:", err.message);
    return { status: "failed", error: "The credentials email could not be queued. Use 'resend credentials'." };
  }
};

// Gives the user a NEW temporary password (invalidating the old one and any open session).
const rotateTempPassword = async (user) => {
  const tempPassword = generateTempPassword();
  user.password = tempPassword; // hashed by the User pre-save hook
  user.mustChangePassword = true;
  user.tempPasswordExpiresAt = tempPasswordExpiry();
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  return tempPassword;
};

// Retries one existing log row. Credential emails reuse the SAME password while it is still valid;
// a new one is created only when the old one expired or is gone.
export const retryEmail = async (logId, { schoolId = null } = {}) => {
  const filter = { _id: logId, ...(schoolId && { schoolId }) };
  const log = await EmailLog.findOne(filter).select("+secretBox");
  if (!log) throw new ApiError(404, "Email log not found");
  if (log.status === "sent") throw new ApiError(409, "This email was already delivered");
  if (log.type !== "account_credentials") {
    throw new ApiError(400, "Only credential emails can be retried from here");
  }

  const user = await User.findById(log.recipientUserId);
  if (!user) {
    await EmailLog.updateOne({ _id: log._id }, { $unset: { secretBox: 1 }, status: "failed", lastError: "The account no longer exists." });
    throw new ApiError(404, "The account no longer exists");
  }
  if (!user.mustChangePassword) {
    await EmailLog.updateOne({ _id: log._id }, { $unset: { secretBox: 1 }, status: "failed", lastError: "The user already set their own password." });
    throw new ApiError(409, "The user already set their own password; credentials are not needed");
  }

  let tempPassword = null;
  if (log.secretBox && !isTempPasswordExpired(user)) {
    try { tempPassword = decryptSecret(log.secretBox); } catch { tempPassword = null; }
  }
  if (!tempPassword) {
    tempPassword = await rotateTempPassword(user);
    log.secretBox = encryptSecret(tempPassword);
  }
  const message = await renderCredentials(user, tempPassword);
  await attemptSend(log, message);
  return publicLog(log);
};

// "Resend credentials" for a user who has not yet set their own password.
export const resendCredentials = async ({ userId, schoolId, allowedRoles }) => {
  const user = await User.findOne({ _id: userId, schoolId, role: { $in: allowedRoles } });
  if (!user) throw new ApiError(404, "User not found");
  if (!user.mustChangePassword) {
    throw new ApiError(409, "This user already set their own password. Ask them to use 'Forgot password' instead.");
  }
  const last = await EmailLog.findOne({ recipientUserId: user._id, type: "account_credentials" }).sort({ createdAt: -1 });
  if (last && !resendAllowed(last.lastAttemptAt)) {
    throw new ApiError(429, "Please wait a minute before sending credentials again");
  }
  // Last email not delivered and password still valid -> same password. Otherwise a fresh one.
  if (last && last.status !== "sent") return retryEmail(last._id, { schoolId });

  const tempPassword = await rotateTempPassword(user);
  const message = await renderCredentials(user, tempPassword);
  const log = await EmailLog.create({
    schoolId: user.schoolId, recipientUserId: user._id, recipientEmail: user.email,
    type: "account_credentials", role: user.role, subject: message.subject, secretBox: encryptSecret(tempPassword),
  });
  await attemptSend(log, message);
  return publicLog(log);
};

// Called when a user sets their own password: pending temporary passwords are no longer needed.
export const clearCredentialSecrets = (userId) =>
  EmailLog.updateMany({ recipientUserId: userId, secretBox: { $exists: true } }, { $unset: { secretBox: 1 } });

// Registration confirmation (no secret inside). At most one per school.
export const sendRegistrationConfirmation = async ({ school, admin, plan, transaction, subscription }) => {
  try {
    if (await EmailLog.exists({ schoolId: school._id, type: "registration_confirmation" })) return null;
    const message = registrationConfirmationEmail({
      adminName: `${admin.firstName} ${admin.lastName}`, schoolName: school.schoolName, planName: plan.name,
      amount: transaction.amount, currency: transaction.currency, reference: transaction.transactionReference,
      startDate: subscription.startDate, endDate: subscription.endDate, loginUrl: loginUrl(), platformName: platformName(),
    });
    const log = await EmailLog.create({
      schoolId: school._id, recipientUserId: admin._id, recipientEmail: admin.email,
      type: "registration_confirmation", role: "admin", subject: message.subject,
    });
    await attemptSend(log, message);
    return publicLog(log);
  } catch (err) {
    console.error("Registration confirmation email could not be processed:", err.message);
    return null;
  }
};
