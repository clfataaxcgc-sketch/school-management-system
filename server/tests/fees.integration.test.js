// School fee management against a real (disposable) MongoDB. Opt-in:
//   TEST_MONGO_URI=mongodb://127.0.0.1:27017/school-management-test JWT_SECRET=x npm run test:integration
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

const RUN = !!process.env.TEST_MONGO_URI;
const PASSWORD = "password123";

describe("fee management (integration)", { skip: !RUN && "set TEST_MONGO_URI to run" }, () => {
  let app, request, mongoose, M;
  let A, B, fx, yearId, structureId, invoiceId, adminTeacherToken, s1Token, s2Token;
  const auth = (t) => ({ Authorization: `Bearer ${t}` });
  const login = async (email) => (await request(app).post("/api/auth/login").send({ email, password: PASSWORD })).body.token;
  const register = async (key, planSlug = "professional") => {
    const res = await request(app).post("/api/schools/register").send({ schoolName: `School ${key}`, schoolEmail: `info@${key}.test`, firstName: "A", lastName: key, email: `admin@${key}.test`, password: PASSWORD, planSlug });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return { token: res.body.token, schoolId: res.body.user.schoolId };
  };
  const pay = (token, id, amount, method = "cash") => request(app).post(`/api/fees/invoices/${id}/payments`).set(auth(token)).send({ amount, method });

  before(async () => {
    process.env.MONGO_URI = process.env.TEST_MONGO_URI;
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
    process.env.NODE_ENV = "test";
    process.env.ALLOW_UNPAID_REGISTRATION = "true"; // legacy unpaid registration endpoint is test/dev only
    request = (await import("supertest")).default;
    app = (await import("../server.js")).default;
    mongoose = (await import("mongoose")).default;
    M = {};
    for (const n of ["User", "Teacher", "Class", "Student", "AcademicYear", "Invoice", "FeePayment", "FeeStructure", "Counter"]) M[n] = (await import(`../models/${n}.js`)).default;
    await new Promise((resolve) => mongoose.connection.once("connected", resolve));
    await mongoose.connection.db.dropDatabase();
    await Promise.all(Object.values(M).map((m) => m.syncIndexes()));

    A = await register("fee-a"); B = await register("fee-b");
    const cls = await M.Class.create({ schoolId: A.schoolId, name: "Fee class" });
    const mkStudent = async (n) => {
      const user = await M.User.create({ firstName: "S", lastName: String(n), email: `s${n}@fee-a.test`, password: PASSWORD, role: "student", schoolId: A.schoolId });
      return M.Student.create({ user: user._id, schoolId: A.schoolId, studentId: `FS${n}`, class: cls._id });
    };
    fx = { cls, s1: await mkStudent(1), s2: await mkStudent(2) };
    const tUser = await M.User.create({ firstName: "T", lastName: "T", email: "t@fee-a.test", password: PASSWORD, role: "teacher", schoolId: A.schoolId });
    await M.Teacher.create({ user: tUser._id, schoolId: A.schoolId, employeeId: "FT1" });
    adminTeacherToken = await login("t@fee-a.test");
    s1Token = await login("s1@fee-a.test"); s2Token = await login("s2@fee-a.test");
    yearId = (await request(app).post("/api/academic-years").set(auth(A.token)).send({ name: "2026/2027", startDate: "2026-09-01", endDate: "2027-06-30", terms: [] })).body.year._id;
    await request(app).post(`/api/academic-years/${yearId}/activate`).set(auth(A.token));
  });
  after(async () => { await mongoose.connection.close(); });

  test("structures: validation, generation is idempotent, amounts are exact", async () => {
    assert.equal((await request(app).post("/api/fees/structures").set(auth(A.token)).send({ academicYearId: yearId, name: "Bad", items: [] })).status, 400);
    assert.equal((await request(app).post("/api/fees/structures").set(auth(A.token)).send({ academicYearId: yearId, name: "Bad", items: [{ name: "x", amount: -5 }] })).status, 400);
    const ok = await request(app).post("/api/fees/structures").set(auth(A.token)).send({ academicYearId: yearId, name: "Term 1", classId: fx.cls._id, items: [{ name: "Tuition", amount: 100.1 }, { name: "Books", amount: 49.9 }] });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.structure.total, 150);
    structureId = ok.body.structure._id;
    const first = await request(app).post(`/api/fees/structures/${structureId}/generate`).set(auth(A.token)).send({ dueDate: "2026-12-01" });
    assert.deepEqual([first.body.created, first.body.skipped], [2, 0]);
    const again = await request(app).post(`/api/fees/structures/${structureId}/generate`).set(auth(A.token)).send({ dueDate: "2026-12-01" });
    assert.deepEqual([again.body.created, again.body.skipped], [0, 2]);
    const list = await request(app).get("/api/fees/invoices").set(auth(A.token));
    assert.equal(list.body.invoices.length, 2);
    assert.equal(new Set(list.body.invoices.map((i) => i.number)).size, 2); // unique numbers
    invoiceId = list.body.invoices.find((i) => i.student.code === "FS1")._id;
  });

  test("payments: overpayment refused, partial/paid status, receipts numbered", async () => {
    assert.equal((await pay(A.token, invoiceId, 0)).status, 400);
    assert.equal((await pay(A.token, invoiceId, 10, "bitcoin")).status, 400);
    const over = await pay(A.token, invoiceId, 150.01);
    assert.equal(over.status, 409);
    assert.equal(over.body.code, "OVERPAYMENT");
    const p1 = await pay(A.token, invoiceId, 50);
    assert.equal(p1.status, 201);
    assert.equal(p1.body.invoice.status, "partial");
    assert.equal(p1.body.invoice.balance, 100);
    assert.equal(p1.body.payment.receiptNumber, "RCT-000001");
    const p2 = await pay(A.token, invoiceId, 100);
    assert.equal(p2.body.invoice.status, "paid");
    assert.equal(p2.body.payment.receiptNumber, "RCT-000002");
    assert.equal((await pay(A.token, invoiceId, 0.01)).status, 409); // already fully paid
  });

  test("simultaneous payments can never overpay an invoice", async () => {
    const inv = (await request(app).get("/api/fees/invoices?studentId=" + fx.s2._id).set(auth(A.token))).body.invoices[0];
    const results = await Promise.all(Array.from({ length: 10 }, () => pay(A.token, inv._id, 60))); // 150 total: only 2 x 60 fit
    assert.equal(results.filter((r) => r.status === 201).length, 2);
    const after = (await request(app).get(`/api/fees/invoices/${inv._id}`).set(auth(A.token))).body;
    assert.equal(after.invoice.amountPaid, 120);
    assert.equal(after.payments.length, 2);
  });

  test("voiding a payment restores the balance and keeps the record; discount cannot go below what was paid", async () => {
    const inv = (await request(app).get("/api/fees/invoices?studentId=" + fx.s2._id).set(auth(A.token))).body.invoices[0];
    const detail = (await request(app).get(`/api/fees/invoices/${inv._id}`).set(auth(A.token))).body;
    const v = await request(app).post(`/api/fees/payments/${detail.payments[0]._id}/void`).set(auth(A.token)).send({ reason: "entered twice" });
    assert.equal(v.status, 200);
    assert.equal((await request(app).post(`/api/fees/payments/${detail.payments[0]._id}/void`).set(auth(A.token))).status, 404); // not twice
    assert.equal((await request(app).get(`/api/fees/invoices/${inv._id}`).set(auth(A.token))).body.invoice.amountPaid, 60);
    assert.equal((await request(app).put(`/api/fees/invoices/${inv._id}/discount`).set(auth(A.token)).send({ discount: 120 })).status, 409); // total would be 30 < 60 paid
    assert.equal((await request(app).put(`/api/fees/invoices/${inv._id}/discount`).set(auth(A.token)).send({ discount: 20 })).status, 200);
    assert.equal((await request(app).post(`/api/fees/invoices/${inv._id}/void`).set(auth(A.token))).status, 409); // has payments
  });

  test("a student sees only their own invoices and receipts; teachers have no access", async () => {
    const mine = await request(app).get("/api/fees/my/invoices").set(auth(s1Token));
    assert.equal(mine.body.invoices.length, 1);
    const s2Invoice = (await request(app).get("/api/fees/invoices?studentId=" + fx.s2._id).set(auth(A.token))).body.invoices[0];
    assert.equal((await request(app).get(`/api/fees/invoices/${s2Invoice._id}`).set(auth(s1Token))).status, 404);
    assert.equal((await request(app).get(`/api/fees/invoices/${invoiceId}`).set(auth(s1Token))).status, 200);
    const receipt = (await request(app).get(`/api/fees/invoices/${invoiceId}`).set(auth(s1Token))).body.payments[0];
    assert.equal((await request(app).get(`/api/fees/payments/${receipt._id}/receipt`).set(auth(s1Token))).status, 200);
    assert.equal((await request(app).get(`/api/fees/payments/${receipt._id}/receipt`).set(auth(s2Token))).status, 404);
    assert.equal((await pay(s1Token, invoiceId, 1)).status, 403);
    assert.equal((await request(app).get("/api/fees/invoices").set(auth(s1Token))).status, 403);
    assert.equal((await request(app).get("/api/fees/invoices").set(auth(adminTeacherToken))).status, 403);
  });

  test("School B cannot see or touch School A's fees", async () => {
    for (const url of [`/api/fees/invoices/${invoiceId}`, `/api/fees/structures/${structureId}`]) {
      assert.notEqual((await request(app).get(url).set(auth(B.token))).status, 200, url);
    }
    assert.equal((await pay(B.token, invoiceId, 1)).status, 404);
    assert.equal((await request(app).put(`/api/fees/structures/${structureId}`).set(auth(B.token)).send({ name: "hacked" })).status, 404);
    assert.equal((await request(app).get("/api/fees/invoices").set(auth(B.token))).body.invoices.length, 0);
    assert.equal((await request(app).get("/api/fees/reports/summary").set(auth(B.token))).body.summary.invoiced, 0);
  });

  test("report totals match the invoices; fee data is separate from subscription revenue", async () => {
    const r = (await request(app).get("/api/fees/reports/summary").set(auth(A.token))).body;
    assert.equal(r.summary.invoiced, 150 + 130); // second invoice discounted by 20
    assert.equal(r.summary.collected, 150 + 60);
    assert.equal(r.summary.outstanding, 70);
    assert.equal(r.byClass.length, 1);
  });

  test("a closed academic year takes no new fee structures or invoices, but outstanding invoices can still be paid", async () => {
    await request(app).post(`/api/academic-years/${yearId}/deactivate`).set(auth(A.token));
    assert.equal((await request(app).post("/api/fees/structures").set(auth(A.token)).send({ academicYearId: yearId, name: "Late", items: [{ name: "x", amount: 1 }] })).status, 409);
    const s2Invoice = (await request(app).get("/api/fees/invoices?studentId=" + fx.s2._id).set(auth(A.token))).body.invoices[0];
    assert.equal((await pay(A.token, s2Invoice._id, 70)).status, 201);
  });

  test("Basic plan schools do not get the fee module", async () => {
    const { token } = await register("fee-basic", "basic");
    const res = await request(app).get("/api/fees/invoices").set(auth(token));
    assert.equal(res.status, 403);
    assert.equal(res.body.code, "FEATURE_NOT_AVAILABLE");
  });
});
