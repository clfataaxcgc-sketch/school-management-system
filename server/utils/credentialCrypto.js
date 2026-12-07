import crypto from "crypto";

// Temporary passwords must be emailed, and an email can fail and be retried. To retry WITHOUT
// inventing a new password every time, the pending temporary password is kept in the email log
// ENCRYPTED (AES-256-GCM). It is never stored in plaintext, it is deleted as soon as the email is
// delivered (or the user sets their own password), and it is never returned by any API.
//
// Key: CREDENTIAL_ENCRYPTION_KEY (recommended, any long random string). If it is not set the key is
// derived from JWT_SECRET so existing deployments keep working.
const getKey = () => {
  const raw = process.env.CREDENTIAL_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!raw) throw new Error("CREDENTIAL_ENCRYPTION_KEY (or JWT_SECRET) must be set");
  return crypto.createHash("sha256").update(`credential-box:v1:${raw}`).digest();
};

export const encryptSecret = (plain, key = getKey()) => {
  if (typeof plain !== "string" || !plain) throw new Error("Nothing to encrypt");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
};

export const decryptSecret = (box, key = getKey()) => {
  const [version, iv, tag, data] = String(box || "").split(".");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Unreadable secret");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
};
