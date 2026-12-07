// Mandatory payment at school registration (mock provider: no real money, no real provider).
// Opt-in like the other integration tests:
//   TEST_MONGO_URI=mongodb://127.0.0.1:27017/school-management-test JWT_SECRET=test-secret npm test
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";

const RUN = !!process.env.TEST_MONGO_URI;

describe("registration with mandatory payment (integration)", { skip: !RUN && "set TEST_MONGO_URI to run" }, () => {
  let app, mongoose, request, M;
  const WEBHOOK_SECRET = "whsec-test";
  const body = (n, plan = "basic") => ({
    schoolName: `Pay School ${n}`, schoolEmail: `school${n}@pay.test`, firstName: "Ada", lastName: `Admin${n}`,
    email: `admin${n}@pay.test`, planSlug: plan,
  });
  const start = (payload) => request(app).post("/api/registrations").send(payload);
  const pay = (r, account, key) => {
    const req = request(app).post(`/api/registrations/${r.body.registration.id}/pay`).set("x-registration-token", r.body.accessToken);
    if (key) req.set("Idempotency-Key", key);
    return req.send({ payerAccount: account });
  };
  const status = (r) => request(app).get(`/api/registrations/${r.body.registration.id}`).set("x-registration-token", r.body.accessToken);

  before(async () => {
    process.env.MONGO_URI = process.env.TEST_MONGO_URI;
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
    process.env.NODE_ENV = "test";
    process.env.PAYMENT_PROVIDER = "mock";
    process.env.PAYMENT_WEBHOOK_SECRET = WEBHOOK_SECRET;
    delete process.env.EMAIL_HOST; // emails "fail" (not configured) but are logged
    delete process.env.ALLOW_UNPAID_REGISTRATION;
    request = (await import("supertest")).default;
    app = (await import("../server.js")).default;
    mongoose = (await import("mongoose")).default;
    M = {
      School: (await import("../models/School.js")).default, User: (await import("../models/User.js")).default,
      Sub: (await import("../models/SchoolSubscription.js")).default, Txn: (await import("../models/PaymentTransaction.js")).default,
      Reg: (await import("../models/PendingRegistration.js")).default, Plan: (await import("../models/SubscriptionPlan.js")).default,
      Log: (await import("../models/EmailLog.js")).default,
    };
    await new Promise((r) => (mongoose.connection.readyState === 1 ? r() : mongoose.connection.once("connected", r)));
    await mongoose.connection.db.dropDatabase();
  });
  after(async () => { await mongoose.connection.close(); });

  test("the legacy unpaid endpoint is closed", async () => {
    const res = await request(app).post("/api/schools/register").send({ ...body(0), password: "Whatever#1" });
    assert.equal(res.status, 402);
    assert.equal(res.body.code, "PAYMENT_REQUIRED");
  });

  test("plan prices are exactly $20 / $30 / $50 and the amount comes from the plan, not the request", async () => {
    const plans = await request(app).get("/api/plans");
    const price = Object.fromEntries(plans.body.plans.map((p) => [p.slug, p.monthlyPrice]));
    assert.deepEqual([price.basic, price.professional, price.enterprise], [20, 30, 50]);
    for (const [i, slug] of ["basic", "professional", "enterprise"].entries()) {
      const r = await start({ ...body(10 + i, slug), amount: 1, monthlyPrice: 1 });
      assert.equal(r.status, 201);
      assert.equal(r.body.plan.price, price[slug]);
      const p = await pay(r, "252615123456");
      assert.equal(p.body.registration.status, "active");
      const txn = await M.Txn.findOne({ "metadata.registrationId": r.body.registration.id });
      assert.equal(txn.amount, price[slug]);
      assert.equal(txn.currency, "USD");
    }
  });

  test("a pending registration creates no school, no user, no subscription, and cannot log in", async () => {
    const r = await start(body(1));
    assert.equal(r.status, 201);
    assert.equal(r.body.registration.status, "pending");
    assert.equal(await M.School.countDocuments({ schoolEmail: "school1@pay.test" }), 0);
    assert.equal(await M.User.countDocuments({ email: "admin1@pay.test" }), 0);
    const login = await request(app).post("/api/auth/login").send({ email: "admin1@pay.test", password: "anything-at-all" });
    assert.equal(login.status, 401);
  });

  test("the browser cannot activate anything: wrong/missing token, forged status", async () => {
    const r = await start(body(2));
    assert.equal((await request(app).get(`/api/registrations/${r.body.registration.id}`)).status, 404);
    assert.equal((await request(app).post(`/api/registrations/${r.body.registration.id}/pay`).set("x-registration-token", "x".repeat(64)).send({ payerAccount: "252615123456" })).status, 404);
    const forged = await request(app).get(`/api/registrations/${r.body.registration.id}?status=active&paymentVerified=true`).set("x-registration-token", r.body.accessToken);
    assert.equal(forged.body.registration.status, "pending");
    assert.equal(await M.School.countDocuments({ schoolEmail: "school2@pay.test" }), 0);
  });

  test("duplicate registrations: same data reuses one registration; a clash is refused", async () => {
    const a = await start(body(3));
    const again = await start(body(3));
    assert.equal(again.status, 200);
    assert.equal(again.body.registration.id, a.body.registration.id);
    assert.equal(await M.Reg.countDocuments({ schoolEmail: "school3@pay.test" }), 1);
    const clash = await start({ ...body(4), schoolEmail: "school3@pay.test" });
    assert.equal(clash.status, 409);
  });

  test("failed payment keeps the registration pending (data kept), retry succeeds and activates", async () => {
    const r = await start(body(5));
    const failed = await pay(r, "252610000000"); // mock: payer rejected
    assert.equal(failed.body.registration.status, "pending");
    assert.equal(failed.body.registration.lastPaymentOutcome, "failed");
    assert.equal(await M.School.countDocuments({ schoolEmail: "school5@pay.test" }), 0);
    assert.equal(await M.Reg.countDocuments({ schoolEmail: "school5@pay.test" }), 1);
    assert.equal((await M.Txn.findOne({ "metadata.registrationId": r.body.registration.id })).status, "failed");

    const ok = await pay(r, "252615123456");
    assert.equal(ok.body.registration.status, "active");
    assert.equal(ok.body.registration.paymentVerified, true);
    const school = await M.School.findOne({ schoolEmail: "school5@pay.test" });
    assert.ok(school);
    const sub = await M.Sub.findOne({ schoolId: school._id });
    assert.equal(sub.status, "active"); assert.equal(sub.paymentStatus, "paid");
    assert.ok(sub.endDate > sub.startDate);
    const admin = await M.User.findOne({ email: "admin5@pay.test" }).select("+password");
    assert.equal(admin.role, "admin"); assert.equal(String(admin.schoolId), String(school._id));
    assert.equal(admin.mustChangePassword, true);
    assert.match(admin.password, /^\$2[aby]\$/); // hashed
    assert.ok(await M.Log.exists({ recipientUserId: admin._id, type: "account_credentials" }));
    assert.ok(await M.Log.exists({ schoolId: school._id, type: "registration_confirmation" }));
  });

  test("an unconfirmed payment stays pending; a duplicate attempt is refused; the signed webhook settles it exactly once", async () => {
    const r = await start(body(6));
    const pending = await pay(r, "252619999999".slice(0, 8) + "9999"); // mock: still pending
    assert.equal(pending.body.registration.status, "pending");
    assert.equal(await M.School.countDocuments({ schoolEmail: "school6@pay.test" }), 0);
    const second = await pay(r, "252615123456");
    assert.equal(second.status, 409);
    assert.equal(second.body.code, "PAYMENT_IN_PROGRESS");

    const txn = await M.Txn.findOne({ "metadata.registrationId": r.body.registration.id });
    const send = (payload, secret = WEBHOOK_SECRET) => {
      const raw = JSON.stringify(payload);
      return request(app).post("/api/payments/webhook").set("Content-Type", "application/json")
        .set("x-signature", crypto.createHmac("sha256", secret).update(raw).digest("hex")).send(raw);
    };
    const okBody = { reference: txn.transactionReference, status: "succeeded", amount: txn.amount, currency: txn.currency, providerTransactionId: "PROV-6" };
    assert.equal((await send(okBody, "wrong-secret")).status, 401);
    assert.equal((await send({ ...okBody, amount: 1 })).status, 400); // wrong amount never activates
    assert.equal(await M.School.countDocuments({ schoolEmail: "school6@pay.test" }), 0);
    const first = await send(okBody);
    assert.equal(first.status, 200); assert.equal(first.body.duplicate, false);
    const dup = await send(okBody);
    assert.equal(dup.body.duplicate, true);
    assert.equal(await M.School.countDocuments({ schoolEmail: "school6@pay.test" }), 1);
    assert.equal(await M.User.countDocuments({ email: "admin6@pay.test" }), 1);
    assert.equal(await M.Log.countDocuments({ recipientEmail: "admin6@pay.test", type: "account_credentials" }), 1);
    assert.equal((await status(r)).body.registration.status, "active");
  });

  test("the same Idempotency-Key never charges twice", async () => {
    const r = await start(body(7));
    await pay(r, "252610000000", "key-1"); // fails
    await pay(r, "252615123456", "key-1"); // same key: answered from the first attempt, provider not called
    assert.equal(await M.Txn.countDocuments({ "metadata.registrationId": r.body.registration.id }), 1);
    assert.equal(await M.School.countDocuments({ schoolEmail: "school7@pay.test" }), 0);
  });

  test("an interrupted activation is finished by the status check, without a second school", async () => {
    const r = await start(body(8));
    await pay(r, "252619999999".slice(0, 8) + "9999"); // pending
    const txn = await M.Txn.findOne({ "metadata.registrationId": r.body.registration.id });
    await M.Txn.updateOne({ _id: txn._id }, { status: "succeeded", paidAt: new Date() }); // verified, but activation never ran
    const res = await status(r);
    assert.equal(res.body.registration.status, "active");
    assert.equal(await M.School.countDocuments({ schoolEmail: "school8@pay.test" }), 1);
    await status(r);
    assert.equal(await M.School.countDocuments({ schoolEmail: "school8@pay.test" }), 1);
  });

  test("the new admin must change the temporary password before using the app", async () => {
    const log = await M.Log.findOne({ recipientEmail: "admin5@pay.test", type: "account_credentials" }).select("+secretBox");
    const { decryptSecret } = await import("../utils/credentialCrypto.js");
    const login = await request(app).post("/api/auth/login").send({ email: "admin5@pay.test", password: decryptSecret(log.secretBox) });
    assert.equal(login.status, 200);
    assert.equal(login.body.user.mustChangePassword, true);
    const blocked = await request(app).get("/api/classes").set("Authorization", `Bearer ${login.body.token}`);
    assert.equal(blocked.body.code, "PASSWORD_CHANGE_REQUIRED");
  });
});
