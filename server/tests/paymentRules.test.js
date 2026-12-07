import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { normalizePayerAccount, maskAccount, buildWaafiPurchaseRequest, interpretWaafiResponse } from "../utils/paymentRules.js";
import { createWaafiPayProvider, waafiConfig } from "../services/payments/waafipay.js";
import { createMockProvider } from "../services/payments/mock.js";

describe("payer account", () => {
  test("accepts common Somali formats", () => {
    for (const v of ["061 512 3456", "+252 61 512 3456", "252615123456", "0615123456", "615123456", "00252615123456", "063-4455667"]) {
      assert.match(normalizePayerAccount(v), /^252\d{9}$/, v);
    }
    assert.equal(normalizePayerAccount("0615123456"), "252615123456");
  });
  test("rejects everything else", () => {
    for (const v of ["", "abc", "12345", "25261512345", "2526151234567", null, undefined, {}]) assert.equal(normalizePayerAccount(v), null);
  });
  test("masking hides the middle", () => assert.equal(maskAccount("252615123456"), "25261*****56"));
});

describe("WaafiPay request and response", () => {
  const req = buildWaafiPurchaseRequest({
    merchantUid: "M1", apiUserId: "U1", apiKey: "K1", payerAccount: "252615123456", amount: 20, currency: "USD",
    referenceId: "REG-1", invoiceId: "INV-1", description: "Basic plan", requestId: "rid", now: new Date("2026-12-01T00:00:00Z"),
  });
  test("uses the documented envelope", () => {
    assert.equal(req.schemaVersion, "1.0"); assert.equal(req.channelName, "WEB"); assert.equal(req.serviceName, "API_PURCHASE");
    assert.equal(req.serviceParams.payerInfo.accountNo, "252615123456");
    assert.equal(req.serviceParams.transactionInfo.amount, "20.00");
  });
  test("only responseCode 2001 with state APPROVED is paid", () => {
    assert.equal(interpretWaafiResponse({ responseCode: "2001", params: { state: "APPROVED", transactionId: "T1" } }, { expectedAmount: 20 }).outcome, "paid");
    assert.equal(interpretWaafiResponse({ responseCode: "2001", params: { state: "PENDING" } }).outcome, "pending");
    assert.equal(interpretWaafiResponse({ responseCode: "2001", params: { state: "DECLINED" } }).outcome, "failed");
    assert.equal(interpretWaafiResponse({ responseCode: "5206", responseMsg: "Rejected", params: { state: "APPROVED" } }).outcome, "failed");
    assert.equal(interpretWaafiResponse({}).outcome, "failed");
    assert.equal(interpretWaafiResponse(null).outcome, "failed");
  });
  test("a wrong reported amount is never paid", () => {
    const r = interpretWaafiResponse({ responseCode: "2001", params: { state: "APPROVED", txAmount: "1.00" } }, { expectedAmount: 20 });
    assert.equal(r.outcome, "mismatch");
  });
  test("provider posts the envelope and interprets the answer (fake fetch)", async () => {
    let sent;
    const provider = createWaafiPayProvider({
      env: { WAAFIPAY_MERCHANT_UID: "M1", WAAFIPAY_API_USER_ID: "U1", WAAFIPAY_API_KEY: "K1", WAAFIPAY_API_URL: "https://x.test/asm" },
      fetchImpl: async (url, opts) => { sent = { url, body: JSON.parse(opts.body) }; return { json: async () => ({ responseCode: "2001", params: { state: "APPROVED", transactionId: "T9" } }) }; },
    });
    assert.equal(provider.isConfigured(), true);
    const out = await provider.purchase({ payerAccount: "252615123456", amount: 30, currency: "USD", referenceId: "R", invoiceId: "I", description: "d" });
    assert.equal(sent.url, "https://x.test/asm");
    assert.equal(sent.body.serviceParams.apiKey, "K1");
    assert.deepEqual([out.outcome, out.providerTransactionId], ["paid", "T9"]);
  });
  test("an unreadable answer throws instead of guessing", async () => {
    const provider = createWaafiPayProvider({ env: { WAAFIPAY_MERCHANT_UID: "M", WAAFIPAY_API_USER_ID: "U", WAAFIPAY_API_KEY: "K" }, fetchImpl: async () => ({ json: async () => { throw new Error("x"); } }) });
    await assert.rejects(() => provider.purchase({ payerAccount: "252615123456", amount: 1, currency: "USD", referenceId: "R", invoiceId: "I" }));
  });
  test("not configured without credentials; defaults to sandbox", () => {
    assert.equal(createWaafiPayProvider({ env: {} }).isConfigured(), false);
    assert.equal(waafiConfig({}).mode, "sandbox");
  });
});

describe("mock provider", () => {
  const p = createMockProvider();
  test("behaviour by last four digits", async () => {
    assert.equal((await p.purchase({ payerAccount: "252610000000" })).outcome, "failed");
    assert.equal((await p.purchase({ payerAccount: "252619999999".slice(0, 8) + "9999" })).outcome, "pending");
    assert.equal((await p.purchase({ payerAccount: "252615123456" })).outcome, "paid");
  });
});
