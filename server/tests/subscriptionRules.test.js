import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PLANS, FEATURE_KEYS } from "../config/plans.js";
import {
  evaluateAccess, planHasFeature, getLimit, isLimitReached, addMonths, classifyPlanChange,
  findUsageViolations, computePaidPeriod, signPayload, verifySignature, toCents,
} from "../utils/subscriptionRules.js";

const plan = (slug) => DEFAULT_PLANS.find((p) => p.slug === slug);
const DAY = 24 * 60 * 60 * 1000;

describe("default plan configuration", () => {
  test("three plans with the agreed monthly USD prices", () => {
    assert.deepEqual(DEFAULT_PLANS.map((p) => [p.slug, p.monthlyPrice, p.currency]), [
      ["basic", 20, "USD"], ["professional", 30, "USD"], ["enterprise", 50, "USD"],
    ]);
  });

  test("only Professional is marked recommended", () => {
    assert.deepEqual(DEFAULT_PLANS.filter((p) => p.isRecommended).map((p) => p.slug), ["professional"]);
  });

  test("limits: Basic 100/10, Professional 300/30, Enterprise unlimited", () => {
    assert.equal(getLimit(plan("basic"), "students"), 100);
    assert.equal(getLimit(plan("basic"), "teachers"), 10);
    assert.equal(getLimit(plan("professional"), "students"), 300);
    assert.equal(getLimit(plan("professional"), "teachers"), 30);
    assert.equal(getLimit(plan("enterprise"), "students"), null);
    assert.equal(getLimit(plan("enterprise"), "teachers"), null);
  });

  test("every plan feature is a known feature key", () => {
    for (const p of DEFAULT_PLANS) for (const f of p.features) assert.ok(FEATURE_KEYS.includes(f), `${p.slug}: ${f}`);
  });

  test("each higher plan includes everything from the one below (except standard support)", () => {
    const basic = plan("basic").features.filter((f) => f !== "standard_support");
    for (const f of basic) assert.ok(plan("professional").features.includes(f), f);
    for (const f of plan("professional").features) assert.ok(plan("enterprise").features.includes(f), f);
  });
});

describe("feature gating rules", () => {
  test("Basic cannot use Professional-only features", () => {
    for (const f of ["advanced_reports", "advanced_analytics", "grades", "assignments", "messaging", "notifications", "data_export"]) {
      assert.equal(planHasFeature(plan("basic"), f), false, f);
      assert.equal(planHasFeature(plan("professional"), f), true, f);
    }
  });

  test("Basic and Professional cannot use Enterprise-only features", () => {
    for (const f of ["custom_branding", "advanced_permissions", "extra_admin_features"]) {
      assert.equal(planHasFeature(plan("basic"), f), false, f);
      assert.equal(planHasFeature(plan("professional"), f), false, f);
      assert.equal(planHasFeature(plan("enterprise"), f), true, f);
    }
  });

  test("a missing plan never has a feature", () => {
    assert.equal(planHasFeature(null, "students"), false);
  });
});

describe("usage limits", () => {
  test("basic cannot exceed 100 students or 10 teachers", () => {
    assert.equal(isLimitReached(99, getLimit(plan("basic"), "students")), false);
    assert.equal(isLimitReached(100, getLimit(plan("basic"), "students")), true);
    assert.equal(isLimitReached(9, getLimit(plan("basic"), "teachers")), false);
    assert.equal(isLimitReached(10, getLimit(plan("basic"), "teachers")), true);
  });

  test("professional cannot exceed 300 students or 30 teachers", () => {
    assert.equal(isLimitReached(300, getLimit(plan("professional"), "students")), true);
    assert.equal(isLimitReached(29, getLimit(plan("professional"), "teachers")), false);
    assert.equal(isLimitReached(30, getLimit(plan("professional"), "teachers")), true);
  });

  test("enterprise is unlimited", () => {
    assert.equal(isLimitReached(1_000_000, getLimit(plan("enterprise"), "students")), false);
    assert.equal(isLimitReached(1_000_000, getLimit(plan("enterprise"), "teachers")), false);
  });

  test("downgrade is refused when usage does not fit the target plan", () => {
    assert.deepEqual(findUsageViolations({ students: 150, teachers: 5 }, plan("basic")), [{ resource: "students", used: 150, limit: 100 }]);
    assert.deepEqual(findUsageViolations({ students: 100, teachers: 10 }, plan("basic")), []);
    assert.deepEqual(findUsageViolations({ students: 9999, teachers: 999 }, plan("enterprise")), []);
  });
});

describe("subscription status and expiry", () => {
  const now = new Date("2026-06-15T12:00:00Z");
  const sub = (status, endOffsetDays) => ({ status, endDate: new Date(now.getTime() + endOffsetDays * DAY) });

  test("trialing / active / cancelled-but-paid have access before the end date", () => {
    for (const s of ["trialing", "active", "cancelled"]) assert.equal(evaluateAccess(sub(s, 5), now).hasAccess, true, s);
  });

  test("an expired subscription has no access even if its stored status still says active", () => {
    const result = evaluateAccess(sub("active", -1), now);
    assert.equal(result.hasAccess, false);
    assert.equal(result.reason, "SUBSCRIPTION_EXPIRED");
  });

  test("expired, past_due and pending_payment have no access", () => {
    for (const s of ["expired", "past_due", "pending_payment"]) assert.equal(evaluateAccess(sub(s, 5), now).hasAccess, false, s);
  });

  test("no subscription means no access", () => {
    assert.equal(evaluateAccess(null, now).reason, "NO_SUBSCRIPTION");
  });
});

describe("plan changes and billing periods", () => {
  test("upgrade / downgrade / same are decided by price", () => {
    assert.equal(classifyPlanChange(plan("basic"), plan("professional")), "upgrade");
    assert.equal(classifyPlanChange(plan("enterprise"), plan("basic")), "downgrade");
    assert.equal(classifyPlanChange(plan("professional"), plan("professional")), "same");
  });

  test("addMonths clamps to the end of shorter months", () => {
    assert.equal(addMonths(new Date("2026-01-31T00:00:00Z"), 1).toISOString().slice(0, 10), "2026-02-28");
    assert.equal(addMonths(new Date("2026-12-15T00:00:00Z"), 1).toISOString().slice(0, 10), "2027-01-15");
  });

  test("renewal while active extends from the current end date", () => {
    const now = new Date("2026-06-15T00:00:00Z");
    const end = new Date("2026-06-25T00:00:00Z");
    const p = computePaidPeriod({ extendIfActive: true, currentEndDate: end, hasAccess: true, wasTrial: false, now });
    assert.equal(p.startsNow, false);
    assert.equal(p.periodEnd.toISOString().slice(0, 10), "2026-07-25");
  });

  test("first payment after a trial or after expiry starts now", () => {
    const now = new Date("2026-06-15T00:00:00Z");
    const afterTrial = computePaidPeriod({ extendIfActive: true, currentEndDate: new Date("2026-06-20T00:00:00Z"), hasAccess: true, wasTrial: true, now });
    assert.equal(afterTrial.startsNow, true);
    assert.equal(afterTrial.periodEnd.toISOString().slice(0, 10), "2026-07-15");
    const expired = computePaidPeriod({ extendIfActive: true, currentEndDate: new Date("2026-06-01T00:00:00Z"), hasAccess: false, wasTrial: false, now });
    assert.equal(expired.startsNow, true);
  });
});

describe("webhook signatures", () => {
  const secret = "test-webhook-secret";
  const body = Buffer.from(JSON.stringify({ reference: "SUB-1", status: "succeeded", amount: 30, currency: "USD" }));

  test("a correct signature is accepted (with or without the sha256= prefix)", () => {
    const sig = signPayload(body, secret);
    assert.equal(verifySignature(body, sig, secret), true);
    assert.equal(verifySignature(body, `sha256=${sig}`, secret), true);
  });

  test("a wrong secret, tampered body, missing or malformed signature are rejected", () => {
    const sig = signPayload(body, secret);
    assert.equal(verifySignature(body, sig, "other-secret"), false);
    assert.equal(verifySignature(Buffer.from(body.toString().replace("30", "1")), sig, secret), false);
    assert.equal(verifySignature(body, undefined, secret), false);
    assert.equal(verifySignature(body, "not-hex!", secret), false);
    assert.equal(verifySignature(body, sig, ""), false);
    assert.equal(verifySignature(undefined, sig, secret), false);
  });

  test("amounts are compared in cents", () => {
    assert.equal(toCents(29.99), 2999);
    assert.equal(toCents(30), toCents("30.00"));
  });
});

describe("suspension and grace period", () => {
  const now = new Date("2026-06-15T12:00:00Z");
  const sub = (status, endOffsetDays) => ({ status, endDate: new Date(now.getTime() + endOffsetDays * DAY) });

  test("a suspended subscription never has access, even with time left", () => {
    const r = evaluateAccess(sub("suspended", 20), now);
    assert.equal(r.hasAccess, false);
    assert.equal(r.reason, "SUBSCRIPTION_SUSPENDED");
  });

  test("grace period keeps a PAID subscription working after its end date, then it expires", () => {
    assert.equal(evaluateAccess(sub("active", -2), now, { graceDays: 3 }).hasAccess, true);
    assert.equal(evaluateAccess(sub("active", -2), now, { graceDays: 3 }).inGrace, true);
    assert.equal(evaluateAccess(sub("active", -4), now, { graceDays: 3 }).hasAccess, false);
    assert.equal(evaluateAccess(sub("active", -2), now).hasAccess, false); // default: no grace
  });

  test("trials and cancelled subscriptions get no grace period", () => {
    assert.equal(evaluateAccess(sub("trialing", -1), now, { graceDays: 5 }).hasAccess, false);
    assert.equal(evaluateAccess(sub("cancelled", -1), now, { graceDays: 5 }).hasAccess, false);
  });
});
