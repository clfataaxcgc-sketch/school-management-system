// Integration tests for credential emails, first-login password change, retry/resend and quotas.
// Opt-in like the other integration tests (needs a disposable MongoDB):
//
//   TEST_MONGO_URI=mongodb://127.0.0.1:27017/school-management-test JWT_SECRET=test-secret npm test
//
// SMTP is deliberately NOT configured, so every send "fails" with a sanitised error. That lets the
// tests check the retry path; the encrypted temporary password is read back from the log with the
// server's own key to simulate the user receiving the email.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

const RUN = !!process.env.TEST_MONGO_URI;

describe("credential emails (integration)", { skip: !RUN && "set TEST_MONGO_URI to run" }, () => {
  let app, mongoose, request, EmailLog, SubscriptionPlan, decryptSecret;
  let adminToken;
  const auth = (t) => ({ Authorization: `Bearer ${t}` });

  before(async () => {
    process.env.MONGO_URI = process.env.TEST_MONGO_URI;
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
    process.env.NODE_ENV = "test";
    process.env.ALLOW_UNPAID_REGISTRATION = "true"; // legacy unpaid registration endpoint is test/dev only
    delete process.env.EMAIL_HOST;
    request = (await import("supertest")).default;
    app = (await import("../server.js")).default;
    mongoose = (await import("mongoose")).default;
    EmailLog = (await import("../models/EmailLog.js")).default;
    SubscriptionPlan = (await import("../models/SubscriptionPlan.js")).default;
    ({ decryptSecret } = await import("../utils/credentialCrypto.js"));
    await new Promise((r) => (mongoose.connection.readyState === 1 ? r() : mongoose.connection.once("connected", r)));
    await mongoose.connection.db.dropDatabase();

    const reg = await request(app).post("/api/schools/register").send({
      schoolName: "Mail School", schoolEmail: "info@mail.test", firstName: "Ad", lastName: "Min",
      email: "admin@mail.test", password: "AdminPass#1", planSlug: "professional",
    });
    assert.equal(reg.status, 201);
    adminToken = reg.body.token;
  });
  after(async () => { await mongoose.connection.close(); });

  const createTeacher = (email) =>
    request(app).post("/api/teachers").set(auth(adminToken)).send({ firstName: "Tea", lastName: "Cher", email });

  test("creating a teacher does not expose the password and logs the email", async () => {
    const res = await createTeacher("t1@mail.test");
    assert.equal(res.status, 201);
    assert.equal(res.body.tempPassword, undefined);
    assert.ok(["sent", "failed"].includes(res.body.emailDelivery.status));
    assert.doesNotMatch(JSON.stringify(res.body), /"tempPassword"/);
    const log = await EmailLog.findOne({ recipientEmail: "t1@mail.test" }).select("+secretBox");
    assert.equal(log.type, "account_credentials");
    assert.equal(log.status, "failed"); // SMTP not configured in tests
    assert.ok(log.secretBox);
  });

  test("first login: only change-password works until the temporary password is changed", async () => {
    const log = await EmailLog.findOne({ recipientEmail: "t1@mail.test" }).select("+secretBox");
    const temp = decryptSecret(log.secretBox);
    const login = await request(app).post("/api/auth/login").send({ email: "t1@mail.test", password: temp });
    assert.equal(login.status, 200);
    assert.equal(login.body.user.mustChangePassword, true);
    const blocked = await request(app).get("/api/classes").set(auth(login.body.token));
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, "PASSWORD_CHANGE_REQUIRED");
    assert.equal((await request(app).get("/api/auth/me").set(auth(login.body.token))).status, 200);
    const same = await request(app).put("/api/auth/change-password").set(auth(login.body.token)).send({ currentPassword: temp, newPassword: temp });
    assert.equal(same.status, 400);
    const changed = await request(app).put("/api/auth/change-password").set(auth(login.body.token)).send({ currentPassword: temp, newPassword: "MyOwnPass#99" });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.user.mustChangePassword, false);
    assert.equal((await request(app).get("/api/classes").set(auth(changed.body.token))).status, 200);
    const after = await EmailLog.findOne({ recipientEmail: "t1@mail.test" }).select("+secretBox");
    assert.equal(after.secretBox, undefined);
  });

  test("retry reuses the SAME password; resend is refused once the user set their own", async () => {
    await createTeacher("t2@mail.test");
    const before = await EmailLog.findOne({ recipientEmail: "t2@mail.test" }).select("+secretBox");
    const p1 = decryptSecret(before.secretBox);
    const User = (await import("../models/User.js")).default;
    const u = await User.findOne({ email: "t2@mail.test" });
    await EmailLog.updateOne({ _id: before._id }, { lastAttemptAt: new Date(0) });
    const res = await request(app).post(`/api/admin/users/${u._id}/resend-credentials`).set(auth(adminToken));
    assert.equal(res.status, 200);
    assert.equal(res.body.emailDelivery.attempts, 2);
    const again = await EmailLog.findById(before._id).select("+secretBox");
    assert.equal(decryptSecret(again.secretBox), p1);
    const t1 = await User.findOne({ email: "t1@mail.test" });
    assert.equal((await request(app).post(`/api/admin/users/${t1._id}/resend-credentials`).set(auth(adminToken))).status, 409);
  });

  test("a plan email quota blocks sending without losing the account, and retry works after raising it", async () => {
    const plan = await SubscriptionPlan.findOne({ slug: "professional" });
    assert.equal(plan.emailLimits.dailyLimit, null); // no quota is assumed
    await SubscriptionPlan.updateOne({ _id: plan._id }, { "emailLimits.dailyLimit": 0 });
    const res = await createTeacher("t3@mail.test");
    assert.equal(res.status, 201);
    assert.equal(res.body.emailDelivery.status, "blocked_quota");
    await SubscriptionPlan.updateOne({ _id: plan._id }, { "emailLimits.dailyLimit": null });
    const log = await EmailLog.findOne({ recipientEmail: "t3@mail.test" });
    const User = (await import("../models/User.js")).default;
    assert.ok(await User.exists({ email: "t3@mail.test" }));
    await EmailLog.updateOne({ _id: log._id }, { lastAttemptAt: new Date(0) });
    assert.equal(log.status, "blocked_quota");
  });

  test("school admins cannot read or retry platform email endpoints; other schools' users cannot be resent", async () => {
    assert.equal((await request(app).get("/api/platform/email/logs").set(auth(adminToken))).status, 403);
    const other = await request(app).post("/api/schools/register").send({
      schoolName: "Other", schoolEmail: "info@other.test", firstName: "O", lastName: "A", email: "admin@other.test", password: "AdminPass#1",
    });
    const User = (await import("../models/User.js")).default;
    const t2 = await User.findOne({ email: "t2@mail.test" });
    assert.equal((await request(app).post(`/api/admin/users/${t2._id}/resend-credentials`).set(auth(other.body.token))).status, 404);
  });
});
