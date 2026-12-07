// Subscription, plan-limit, feature-gating and payment tests against a real
// (disposable) MongoDB. Opt-in, like the other integration tests:
//
//   TEST_MONGO_URI=mongodb://127.0.0.1:27017/school-management-test \
//   JWT_SECRET=test-secret PORT=5098 npm test
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

const RUN = !!process.env.TEST_MONGO_URI;
const PASSWORD = "password123";
const WEBHOOK_SECRET = "test-webhook-secret";

describe("subscriptions (integration)", { skip: !RUN && "set TEST_MONGO_URI to run" }, () => {
  let app, request, mongoose, signPayload;
  let SubscriptionPlan, SchoolSubscription, PaymentTransaction, SubscriptionHistory, User;
  let ownerToken;
  const auth = (t) => ({ Authorization: `Bearer ${t}` });

  const register = async (key, planSlug) => {
    const res = await request(app).post("/api/schools/register").send({
      schoolName: `School ${key}`, schoolEmail: `info@${key}.test`, firstName: "Admin", lastName: key,
      email: `admin@${key}.test`, password: PASSWORD, ...(planSlug && { planSlug }),
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return { token: res.body.token, schoolId: String(res.body.user.schoolId) };
  };
  const setLimits = (slug, limits) => SubscriptionPlan.updateOne({ slug }, { $set: Object.fromEntries(Object.entries(limits).map(([k, v]) => [`limits.${k}`, v])) });
  const newStudent = (token, i) => request(app).post("/api/students").set(auth(token))
    .send({ firstName: "S", lastName: String(i), email: `s${i}-${Math.random().toString(36).slice(2)}@x.test`, password: PASSWORD });
  const newTeacher = (token, i) => request(app).post("/api/teachers").set(auth(token))
    .send({ firstName: "T", lastName: String(i), email: `t${i}-${Math.random().toString(36).slice(2)}@x.test`, password: PASSWORD });
  const signedWebhook = (payload, secret = WEBHOOK_SECRET) => {
    const raw = JSON.stringify(payload);
    return request(app).post("/api/payments/webhook").set("Content-Type", "application/json")
      .set("x-signature", `sha256=${signPayload(raw, secret)}`).send(raw);
  };

  before(async () => {
    process.env.MONGO_URI = process.env.TEST_MONGO_URI;
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
    process.env.NODE_ENV = "test";
    process.env.ALLOW_UNPAID_REGISTRATION = "true"; // legacy unpaid registration endpoint is test/dev only
    process.env.PAYMENT_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.PAYMENT_PROVIDER = "webhook";

    request = (await import("supertest")).default;
    app = (await import("../server.js")).default;
    mongoose = (await import("mongoose")).default;
    ({ signPayload } = await import("../utils/subscriptionRules.js"));
    SubscriptionPlan = (await import("../models/SubscriptionPlan.js")).default;
    SchoolSubscription = (await import("../models/SchoolSubscription.js")).default;
    PaymentTransaction = (await import("../models/PaymentTransaction.js")).default;
    SubscriptionHistory = (await import("../models/SubscriptionHistory.js")).default;
    User = (await import("../models/User.js")).default;

    await new Promise((resolve) => mongoose.connection.once("connected", resolve));
    await mongoose.connection.db.dropDatabase();
    await Promise.all([SubscriptionPlan, SchoolSubscription, PaymentTransaction, SubscriptionHistory].map((m) => m.syncIndexes()));

    await User.create({ firstName: "Plat", lastName: "Owner", email: "owner@platform.test", password: PASSWORD, role: "platform_owner" });
    const login = await request(app).post("/api/auth/login").send({ email: "owner@platform.test", password: PASSWORD });
    ownerToken = login.body.token;
  });

  after(async () => {
    await mongoose.connection.close();
  });

  // ---------- plans & registration ----------
  test("the public plans endpoint serves the three DB plans: $20 / $30 / $50, Professional recommended", async () => {
    const res = await request(app).get("/api/plans");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.plans.map((p) => [p.slug, p.monthlyPrice]), [["basic", 20], ["professional", 30], ["enterprise", 50]]);
    assert.deepEqual(res.body.plans.filter((p) => p.isRecommended).map((p) => p.slug), ["professional"]);
    assert.equal(await SubscriptionPlan.countDocuments(), 3);
  });

  test("seeding plans twice creates no duplicates", async () => {
    const { ensureDefaultPlans } = await import("../services/subscriptionService.js");
    await ensureDefaultPlans();
    await ensureDefaultPlans();
    assert.equal(await SubscriptionPlan.countDocuments(), 3);
  });

  test("a new school gets a trial subscription (Professional by default, or the plan it chose)", async () => {
    const a = await register("trialdefault");
    const b = await register("trialbasic", "basic");
    const subA = await request(app).get("/api/subscription").set(auth(a.token));
    const subB = await request(app).get("/api/subscription").set(auth(b.token));
    assert.equal(subA.body.plan.slug, "professional");
    assert.equal(subA.body.subscription.status, "trialing");
    assert.equal(subB.body.plan.slug, "basic");
    assert.equal(subB.body.usage.students.limit, 100);
    assert.equal(subB.body.usage.teachers.limit, 10);
  });

  test("registration rejects an unknown plan", async () => {
    const res = await request(app).post("/api/schools/register").send({
      schoolName: "X", schoolEmail: "x@badplan.test", firstName: "A", lastName: "B", email: "a@badplan.test", password: PASSWORD, planSlug: "platinum",
    });
    assert.equal(res.status, 400);
  });

  // ---------- feature gating ----------
  test("Basic cannot reach Professional/Enterprise features by calling the API directly", async () => {
    const { token } = await register("gating", "basic");
    for (const url of ["/api/grades/me", "/api/messages/contacts", "/api/notifications", "/api/assignments", "/api/reports/grade-distribution", "/api/reports/class-comparison", "/api/reports/attendance/export"]) {
      const res = await request(app).get(url).set(auth(token));
      assert.equal(res.status, 403, `${url} -> ${res.status}`);
    }
    const blocked = await request(app).get("/api/reports/grade-distribution").set(auth(token));
    assert.equal(blocked.body.code, "FEATURE_NOT_AVAILABLE");
    assert.equal(blocked.body.details.requiredPlan, "professional");

    // Basic features still work
    assert.equal((await request(app).get("/api/students").set(auth(token))).status, 200);
    assert.equal((await request(app).get("/api/reports/attendance-trend").set(auth(token))).status, 200);

    // Enterprise-only: custom branding
    const logo = await request(app).put("/api/schools/me").set(auth(token)).send({ logo: "https://example.com/logo.png" });
    assert.equal(logo.status, 403);
    assert.equal(logo.body.code, "FEATURE_NOT_AVAILABLE");
  });

  test("Enterprise can set custom branding", async () => {
    const { token } = await register("brand", "enterprise");
    const res = await request(app).put("/api/schools/me").set(auth(token)).send({ logo: "https://example.com/logo.png" });
    assert.equal(res.status, 200);
  });

  // ---------- usage limits ----------
  test("student limit is enforced on the server, and deleting a student frees a slot", async () => {
    await setLimits("basic", { maxStudents: 3 }); // plan limits live in the database
    const { token } = await register("limits", "basic");
    for (let i = 0; i < 3; i++) assert.equal((await newStudent(token, i)).status, 201);
    const over = await newStudent(token, 99);
    assert.equal(over.status, 403);
    assert.equal(over.body.code, "PLAN_LIMIT_REACHED");
    assert.equal(over.body.details.limit, 3);

    const list = await request(app).get("/api/students").set(auth(token));
    await request(app).delete(`/api/students/${list.body.students[0]._id}`).set(auth(token));
    assert.equal((await newStudent(token, 100)).status, 201);
    await setLimits("basic", { maxStudents: 100 });
  });

  test("teacher limit is enforced on the server", async () => {
    await setLimits("basic", { maxTeachers: 2 });
    const { token } = await register("tlimits", "basic");
    for (let i = 0; i < 2; i++) assert.equal((await newTeacher(token, i)).status, 201);
    const over = await newTeacher(token, 9);
    assert.equal(over.status, 403);
    assert.equal(over.body.code, "PLAN_LIMIT_REACHED");
    await setLimits("basic", { maxTeachers: 10 });
  });

  test("simultaneous requests cannot exceed the limit (atomic reservation)", async () => {
    await setLimits("basic", { maxStudents: 4 });
    const { token } = await register("race", "basic");
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => newStudent(token, i)));
    const created = results.filter((r) => r.status === 201).length;
    assert.equal(created, 4);
    const list = await request(app).get("/api/students").set(auth(token));
    assert.equal(list.body.pagination?.total ?? list.body.students.length, 4);
    await setLimits("basic", { maxStudents: 100 });
  });

  test("a failed (4xx) create gives its slot back", async () => {
    await setLimits("basic", { maxStudents: 2 });
    const { token } = await register("release", "basic");
    for (let i = 0; i < 5; i++) await request(app).post("/api/students").set(auth(token)).send({ firstName: "only" }); // invalid
    assert.equal((await newStudent(token, 1)).status, 201);
    assert.equal((await newStudent(token, 2)).status, 201);
    await setLimits("basic", { maxStudents: 100 });
  });

  test("Enterprise has no student/teacher limit", async () => {
    const { token } = await register("unlimited", "enterprise");
    const sub = await request(app).get("/api/subscription").set(auth(token));
    assert.equal(sub.body.usage.students.limit, null);
    assert.equal(sub.body.usage.teachers.limit, null);
    for (let i = 0; i < 5; i++) assert.equal((await newStudent(token, i)).status, 201);
  });

  // ---------- expiry ----------
  test("an expired subscription loses access to paid features but can still see / renew the subscription", async () => {
    const { token, schoolId } = await register("expired", "professional");
    await SchoolSubscription.updateOne({ schoolId }, { $set: { status: "active", paymentStatus: "paid", endDate: new Date(Date.now() - 1000) } });

    const students = await request(app).get("/api/students").set(auth(token));
    assert.equal(students.status, 402);
    assert.equal(students.body.code, "SUBSCRIPTION_INACTIVE");
    assert.equal((await request(app).get("/api/grades/me").set(auth(token))).status, 402);

    const sub = await request(app).get("/api/subscription").set(auth(token));
    assert.equal(sub.status, 200);
    assert.equal(sub.body.subscription.status, "expired");
    assert.equal(sub.body.access.hasAccess, false);
    const history = await SubscriptionHistory.find({ schoolId, action: "expired" });
    assert.equal(history.length, 1); // recorded once, not on every request
  });

  // ---------- payments ----------
  test("checkout uses the server-side price and ignores prices sent by the client; open attempts are reused", async () => {
    const { token, schoolId } = await register("pay1", "basic");
    const res = await request(app).post("/api/subscription/checkout").set(auth(token))
      .send({ planSlug: "professional", amount: 1, monthlyPrice: 1, price: 1, status: "succeeded" });
    assert.equal(res.status, 201);
    assert.equal(res.body.transaction.amount, 30);
    assert.equal(res.body.transaction.status, "pending");
    const again = await request(app).post("/api/subscription/checkout").set(auth(token)).send({ planSlug: "professional" });
    assert.equal(again.body.transaction.reference, res.body.transaction.reference);
    assert.equal(await PaymentTransaction.countDocuments({ schoolId, status: "pending" }), 1);
    // Nothing is activated before a verified payment
    const sub = await request(app).get("/api/subscription").set(auth(token));
    assert.equal(sub.body.plan.slug, "basic");
  });

  test("webhook: bad / missing signature rejected; valid one activates the plan; replays do nothing", async () => {
    const { token, schoolId } = await register("pay2", "basic");
    const reference = (await request(app).post("/api/subscription/checkout").set(auth(token)).send({ planSlug: "professional" })).body.transaction.reference;
    const payload = { reference, status: "succeeded", amount: 30, currency: "USD", providerTransactionId: "prov-1" };

    assert.equal((await request(app).post("/api/payments/webhook").send(payload)).status, 401);
    assert.equal((await signedWebhook(payload, "wrong-secret")).status, 401);
    assert.equal((await request(app).get("/api/subscription").set(auth(token))).body.plan.slug, "basic");

    const ok = await signedWebhook(payload);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.duplicate, false);
    const after1 = await request(app).get("/api/subscription").set(auth(token));
    assert.equal(after1.body.plan.slug, "professional");
    assert.equal(after1.body.subscription.status, "active");
    const endDate = after1.body.subscription.endDate;

    const replay = await signedWebhook(payload);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.duplicate, true);
    const after2 = await request(app).get("/api/subscription").set(auth(token));
    assert.equal(after2.body.subscription.endDate, endDate); // not extended twice
    assert.equal(await SubscriptionHistory.countDocuments({ schoolId, action: "upgraded" }), 1);

    // many parallel deliveries of one event still activate exactly once
    const { token: t3, schoolId: s3 } = await register("pay3", "basic");
    const ref3 = (await request(app).post("/api/subscription/checkout").set(auth(t3)).send({ planSlug: "enterprise" })).body.transaction.reference;
    const body3 = { reference: ref3, status: "succeeded", amount: 50, currency: "USD", providerTransactionId: "prov-3" };
    await Promise.all(Array.from({ length: 6 }, () => signedWebhook(body3)));
    assert.equal(await SubscriptionHistory.countDocuments({ schoolId: s3, action: "upgraded" }), 1);
  });

  test("webhook: a wrong amount never activates anything", async () => {
    const { token } = await register("pay4", "basic");
    const reference = (await request(app).post("/api/subscription/checkout").set(auth(token)).send({ planSlug: "enterprise" })).body.transaction.reference;
    const res = await signedWebhook({ reference, status: "succeeded", amount: 1, currency: "USD", providerTransactionId: "prov-4" });
    assert.equal(res.status, 400);
    assert.equal((await request(app).get("/api/subscription").set(auth(token))).body.plan.slug, "basic");
    assert.equal((await PaymentTransaction.findOne({ transactionReference: reference })).status, "pending");
  });

  test("webhook: a failed payment is recorded and does not activate", async () => {
    const { token, schoolId } = await register("pay5", "basic");
    const reference = (await request(app).post("/api/subscription/checkout").set(auth(token)).send({ planSlug: "professional" })).body.transaction.reference;
    assert.equal((await signedWebhook({ reference, status: "failed", reason: "card declined" })).status, 200);
    assert.equal((await PaymentTransaction.findOne({ transactionReference: reference })).status, "failed");
    assert.equal((await request(app).get("/api/subscription").set(auth(token))).body.plan.slug, "basic");
    assert.equal(await SubscriptionHistory.countDocuments({ schoolId, action: "payment_failed" }), 1);
  });

  test("a school admin cannot change payment status or subscription state", async () => {
    const { token, schoolId } = await register("pay6", "basic");
    const reference = (await request(app).post("/api/subscription/checkout").set(auth(token)).send({ planSlug: "professional" })).body.transaction.reference;
    const tx = await PaymentTransaction.findOne({ transactionReference: reference });
    assert.equal((await request(app).post(`/api/platform/payments/${tx._id}/confirm`).set(auth(token))).status, 403);
    assert.equal((await request(app).post(`/api/platform/schools/${schoolId}/subscription`).set(auth(token)).send({ planSlug: "enterprise" })).status, 403);
    assert.equal((await request(app).put("/api/platform/plans/" + tx.planId).set(auth(token)).send({ monthlyPrice: 1 })).status, 403);
    assert.equal((await request(app).patch("/api/subscription").set(auth(token)).send({ status: "active" })).status, 404);
    assert.equal((await PaymentTransaction.findById(tx._id)).status, "pending");
  });

  test("platform owner can confirm a manual payment (audited) and activate manually", async () => {
    const { token, schoolId } = await register("manual", "basic");
    const tx = (await request(app).post("/api/subscription/checkout").set(auth(token)).send({ planSlug: "professional" })).body.transaction;
    const confirm = await request(app).post(`/api/platform/payments/${tx.id}/confirm`).set(auth(ownerToken));
    assert.equal(confirm.status, 200);
    assert.equal((await request(app).post(`/api/platform/payments/${tx.id}/confirm`).set(auth(ownerToken))).status, 409); // not twice
    assert.equal((await request(app).get("/api/subscription").set(auth(token))).body.plan.slug, "professional");

    const manual = await request(app).post(`/api/platform/schools/${schoolId}/subscription`).set(auth(ownerToken))
      .send({ planSlug: "enterprise", months: 2, note: "annual deal" });
    assert.equal(manual.status, 200);
    assert.equal((await request(app).get("/api/subscription").set(auth(token))).body.plan.slug, "enterprise");

    const logs = await request(app).get("/api/platform/audit-logs").set(auth(ownerToken));
    const actions = logs.body.logs.map((l) => l.action);
    assert.ok(actions.includes("payment.confirm") && actions.includes("subscription.manual_set"));
  });

  // ---------- plan changes & cancellation ----------
  test("downgrade is refused when usage exceeds the target plan, otherwise it is scheduled", async () => {
    await setLimits("basic", { maxStudents: 2 });
    const { token, schoolId } = await register("down", "professional");
    for (let i = 0; i < 3; i++) await newStudent(token, i);
    // activate (paid) so it is a real downgrade, not a trial switch
    await SchoolSubscription.updateOne({ schoolId }, { $set: { status: "active", paymentStatus: "paid" } });

    const refused = await request(app).post("/api/subscription/checkout").set(auth(token)).send({ planSlug: "basic" });
    assert.equal(refused.status, 409);
    assert.equal(refused.body.code, "USAGE_EXCEEDS_PLAN");

    await setLimits("basic", { maxStudents: 100 });
    const ok = await request(app).post("/api/subscription/checkout").set(auth(token)).send({ planSlug: "basic" });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.scheduledDowngrade, true);
    assert.equal((await request(app).get("/api/subscription").set(auth(token))).body.plan.slug, "professional"); // still Professional until renewal
  });

  test("cancelling keeps access until the paid period ends", async () => {
    const { token, schoolId } = await register("cancel", "professional");
    await SchoolSubscription.updateOne({ schoolId }, { $set: { status: "active", paymentStatus: "paid" } });
    assert.equal((await request(app).post("/api/subscription/cancel").set(auth(token))).status, 200);
    const sub = await request(app).get("/api/subscription").set(auth(token));
    assert.equal(sub.body.subscription.status, "cancelled");
    assert.equal((await request(app).get("/api/students").set(auth(token))).status, 200);
    assert.equal((await request(app).post("/api/subscription/cancel").set(auth(token))).status, 409);
  });

  // ---------- isolation ----------
  test("a school only ever sees its own subscription, payments and history", async () => {
    const a = await register("isoA", "basic");
    const b = await register("isoB", "basic");
    await request(app).post("/api/subscription/checkout").set(auth(a.token)).send({ planSlug: "professional" });
    const bPayments = await request(app).get("/api/subscription/payments").set(auth(b.token));
    assert.equal(bPayments.body.payments.length, 0);
    const aPayments = await request(app).get("/api/subscription/payments").set(auth(a.token));
    assert.equal(aPayments.body.payments.length, 1);
    const bHistory = await request(app).get("/api/subscription/history").set(auth(b.token));
    assert.ok(bHistory.body.history.every((h) => String(h.schoolId) === b.schoolId));
  });

  test("platform analytics come from real data", async () => {
    const res = await request(app).get("/api/platform/analytics").set(auth(ownerToken));
    assert.equal(res.status, 200);
    assert.ok(res.body.analytics.mrr >= 30); // pay2 is a paid Professional subscription
    assert.equal(res.body.analytics.revenueByMonth.length, 12);
  });
});
