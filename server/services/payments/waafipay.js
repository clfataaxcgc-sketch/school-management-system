import crypto from "crypto";
import { buildWaafiPurchaseRequest, interpretWaafiResponse } from "../../utils/paymentRules.js";

// WaafiPay (EVC Plus, ZAAD, SAHAL, ... wallets). API_PURCHASE pushes a payment prompt to the payer's
// phone and answers only after the payer approves or rejects it. The answer comes straight from
// WaafiPay to THIS server over HTTPS using OUR credentials, so it is a server-side verification:
// the browser is never asked whether the payment worked.
//
// Environment: WAAFIPAY_MERCHANT_UID, WAAFIPAY_API_USER_ID, WAAFIPAY_API_KEY, WAAFIPAY_MODE (sandbox|live),
// optional WAAFIPAY_API_URL (overrides the default endpoint), WAAFIPAY_TIMEOUT_MS, WAAFIPAY_PAYMENT_METHOD.
const DEFAULT_URLS = { live: "https://api.waafipay.net/asm", sandbox: "https://sandbox.waafipay.net/asm" };

export const waafiConfig = (env = process.env) => {
  const mode = String(env.WAAFIPAY_MODE || "sandbox").toLowerCase() === "live" ? "live" : "sandbox";
  return {
    merchantUid: env.WAAFIPAY_MERCHANT_UID, apiUserId: env.WAAFIPAY_API_USER_ID, apiKey: env.WAAFIPAY_API_KEY,
    url: env.WAAFIPAY_API_URL || DEFAULT_URLS[mode], mode,
    timeoutMs: Number(env.WAAFIPAY_TIMEOUT_MS) > 0 ? Number(env.WAAFIPAY_TIMEOUT_MS) : 90000,
    paymentMethod: env.WAAFIPAY_PAYMENT_METHOD || "MWALLET_ACCOUNT",
  };
};

export const createWaafiPayProvider = ({ env = process.env, fetchImpl = globalThis.fetch } = {}) => {
  const cfg = waafiConfig(env);
  return {
    name: "waafipay",
    isConfigured: () => Boolean(cfg.merchantUid && cfg.apiUserId && cfg.apiKey),
    timeoutMs: cfg.timeoutMs,
    // Never throws for a provider answer; throws only when the answer could not be obtained at all.
    purchase: async ({ payerAccount, amount, currency, referenceId, invoiceId, description }) => {
      const body = buildWaafiPurchaseRequest({
        merchantUid: cfg.merchantUid, apiUserId: cfg.apiUserId, apiKey: cfg.apiKey, paymentMethod: cfg.paymentMethod,
        payerAccount, amount, currency, referenceId, invoiceId, description, requestId: crypto.randomUUID(),
      });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
      try {
        const res = await fetchImpl(cfg.url, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: controller.signal,
        });
        const json = await res.json().catch(() => null);
        if (!json) throw Object.assign(new Error("Unreadable provider answer"), { code: "EBADRESPONSE" });
        return interpretWaafiResponse(json, { expectedAmount: amount });
      } finally {
        clearTimeout(timer);
      }
    },
  };
};
