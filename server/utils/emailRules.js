// Pure helpers (no database, no Express) for the email system, so they can be unit-tested.

// ---- usage periods (UTC) ---------------------------------------------------------------
export const dayKey = (date = new Date()) => `d:${date.toISOString().slice(0, 10)}`;
export const monthKey = (date = new Date()) => `m:${date.toISOString().slice(0, 7)}`;

// ---- quotas ----------------------------------------------------------------------------
// A limit is null/undefined (= unlimited, the default: NO quota is assumed) or an integer >= 0.
export const normalizeLimit = (value, label = "limit") => {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0) {
    throw new Error(`${label} must be a whole number of 0 or more, or empty for unlimited`);
  }
  return n;
};

// May one more email be sent, given what has been sent in the period already?
export const quotaAllows = ({ sent = 0, limit = null }) => limit === null || limit === undefined || sent < limit;

// ---- temporary passwords ---------------------------------------------------------------
// How long a temporary password stays valid (hours). Configurable; not an email quota.
export const tempPasswordTtlHours = () => {
  const n = Number(process.env.TEMP_PASSWORD_TTL_HOURS);
  return Number.isFinite(n) && n > 0 ? n : 72;
};
export const tempPasswordExpiry = (now = new Date(), hours = tempPasswordTtlHours()) =>
  new Date(now.getTime() + hours * 60 * 60 * 1000);

export const isTempPasswordExpired = (user, now = new Date()) =>
  Boolean(user?.mustChangePassword && user?.tempPasswordExpiresAt && new Date(user.tempPasswordExpiresAt) <= now);

// Minimum seconds between two manual credential resends for the same user (anti-abuse).
export const resendCooldownSeconds = () => {
  const n = Number(process.env.EMAIL_RESEND_COOLDOWN_SECONDS);
  return Number.isFinite(n) && n >= 0 ? n : 60;
};
export const resendAllowed = (lastAttemptAt, now = new Date(), cooldown = resendCooldownSeconds()) =>
  !lastAttemptAt || now.getTime() - new Date(lastAttemptAt).getTime() >= cooldown * 1000;

// ---- error text that is safe to store and show -----------------------------------------
// Never store raw provider errors: they can contain addresses, hostnames or server banners.
export const sanitizeEmailError = (err) => {
  const code = err?.code || err?.responseCode;
  const map = {
    EAUTH: "SMTP login was rejected. Check EMAIL_USER and EMAIL_PASSWORD.",
    ECONNECTION: "Could not connect to the SMTP server.",
    ESOCKET: "Could not connect to the SMTP server.",
    ETIMEDOUT: "The SMTP server did not answer in time.",
    ECONNREFUSED: "The SMTP server refused the connection.",
    EDNS: "The SMTP host name could not be found.",
    EENVELOPE: "The recipient address was rejected.",
    ENOTCONFIGURED: "Email is not configured on the server (EMAIL_HOST, EMAIL_USER, EMAIL_PASSWORD).",
  };
  if (map[code]) return map[code];
  if (typeof code === "number" && code >= 500) return `The mail server rejected the message (code ${code}).`;
  return "The email could not be delivered.";
};

export const isEmailConfigured = (env = process.env) => Boolean(env.EMAIL_HOST && env.EMAIL_USER && env.EMAIL_PASSWORD);
