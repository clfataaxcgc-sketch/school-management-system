// Pure helpers for mobile-money payments (no database, no network) so they can be unit-tested.
import { toCents } from "./subscriptionRules.js";

// "061 512 3456", "+252 61 512 3456", "252615123456", "0615123456" -> "252615123456".
// Returns null when the number cannot be a Somali mobile number (country code 252 + 9 digits).
export const normalizePayerAccount = (input) => {
  if (typeof input !== "string" && typeof input !== "number") return null;
  let digits = String(input).replace(/[\s\-().]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith("252") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 10) return `252${digits.slice(1)}`;
  if (digits.length === 9) return `252${digits}`;
  return null;
};

export const maskAccount = (account) => (account ? `${account.slice(0, 5)}${"*".repeat(Math.max(account.length - 7, 0))}${account.slice(-2)}` : "");

// The documented WaafiPay API envelope for a wallet purchase (the customer approves it on their phone).
export const buildWaafiPurchaseRequest = ({
  merchantUid, apiUserId, apiKey, payerAccount, amount, currency, referenceId, invoiceId, description,
  paymentMethod = "MWALLET_ACCOUNT", requestId, now = new Date(),
}) => ({
  schemaVersion: "1.0",
  requestId,
  timestamp: now.toISOString(),
  channelName: "WEB",
  serviceName: "API_PURCHASE",
  serviceParams: {
    merchantUid, apiUserId, apiKey, paymentMethod,
    payerInfo: { accountNo: payerAccount },
    transactionInfo: {
      referenceId, invoiceId, amount: Number(amount).toFixed(2), currency, description: String(description || "").slice(0, 100),
    },
  },
});

// Turns a WaafiPay response into ONE of: paid | pending | failed | mismatch.
//  - Only responseCode "2001" can mean success, and ONLY when params.state is "APPROVED".
//  - "2001" with any other state is still in progress (pending), never paid.
//  - If the response states an amount, it must equal what we asked for (otherwise: mismatch, never paid).
export const interpretWaafiResponse = (body, { expectedAmount } = {}) => {
  const code = String(body?.responseCode ?? "");
  const state = String(body?.params?.state ?? "").toUpperCase();
  const providerTransactionId = body?.params?.transactionId ? String(body.params.transactionId) : undefined;
  const message = String(body?.responseMsg || "").slice(0, 200);
  if (code !== "2001") return { outcome: "failed", code, message: message || "The payment was not approved", providerTransactionId };
  if (state !== "APPROVED") {
    return { outcome: ["DECLINED", "REJECTED", "FAILED", "CANCELLED"].includes(state) ? "failed" : "pending", code, message, providerTransactionId };
  }
  const reported = body?.params?.txAmount;
  if (reported !== undefined && reported !== null && expectedAmount !== undefined && toCents(reported) !== toCents(expectedAmount)) {
    return { outcome: "mismatch", code, message: "The amount charged does not match the amount expected", providerTransactionId };
  }
  return { outcome: "paid", code, message, providerTransactionId };
};
