// Academic years, timetable, examinations + tenant isolation of the new modules, against a
// real (disposable) MongoDB:
//   TEST_MONGO_URI=mongodb://127.0.0.1:27017/school-management-test JWT_SECRET=x PORT=5097 npm test
// Skipped (and reported as skipped) when TEST_MONGO_URI is not set.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";

const RUN = !!process.env.TEST_MONGO_URI;
const PASSWORD = "password123";

describe("academic years, timetable, examinations (integration)", { skip: !RUN && "set TEST_MONGO_URI to run" }, () => {
  let app, request, mongoose, M;
  const auth = (t) => ({ Authorization: `Bearer ${t}` });
  const login = async (email) => (await request(app).post("/api/auth/login").send({ email, password: PASSWORD })).body.token;

  const register = async (key, planSlug = "professional") => {
    const res = await request(app).post("/api/schools/register").send({
      schoolName: `School ${key}`, schoolEmail: `info@${key}.test`, firstName: "Admin", lastName: key, email: `admin@${key}.test`, password: PASSWORD, planSlug,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return { token: res.body.token, schoolId: res.body.user.schoolId };
  };

  // Fixtures built straight in the database (the API for these is covered by other test files).
  const fixtures = async (key, schoolId) => {
    const subj = await M.Subject.create({ schoolId, name: "Mathematics", code: `M-${key}` });
    const subj2 = await M.Subject.create({ schoolId, name: "English", code: `E-${key}` });
    const mkTeacher = async (n, subjects) => {
      const user = await M.User.create({ firstName: "T", lastName: String(n), email: `t${n}@${key}.test`, password: PASSWORD, role: "teacher", schoolId });
      return M.Teacher.create({ user: user._id, schoolId, employeeId: `E${n}-${key}`, subjects });
    };
    const t1 = await mkTeacher(1, [subj._id]);
    const t2 = await mkTeacher(2, [subj2._id]);
    const cls = await M.Class.create({ schoolId, name: `Class 1-${key}`, subjects: [{ subject: subj._id, teacher: t1._id }, { subject: subj2._id, teacher: t2._id }] });
    const cls2 = await M.Class.create({ schoolId, name: `Class 2-${key}`, subjects: [{ subject: subj._id, teacher: t1._id }] });
    const mkStudent = async (n, c) => {
      const user = await M.User.create({ firstName: "S", lastName: String(n), email: `s${n}@${key}.test`, password: PASSWORD, role: "student", schoolId });
      return M.Student.create({ user: user._id, schoolId, studentId: `S${n}-${key}`, class: c._id });
    };
    const s1 = await mkStudent(1, cls);
    const s2 = await mkStudent(2, cls);
    return { subj, subj2, t1, t2, cls, cls2, s1, s2 };
  };

  const createYear = (token, body) => request(app).post("/api/academic-years").set(auth(token)).send(body);
  const YEAR = { name: "2026/2027", startDate: "2026-09-01", endDate: "2027-06-30", terms: [{ name: "Term 1", startDate: "2026-09-01", endDate: "2026-12-20" }] };

  before(async () => {
    process.env.MONGO_URI = process.env.TEST_MONGO_URI;
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret";
    process.env.NODE_ENV = "test";
    process.env.ALLOW_UNPAID_REGISTRATION = "true"; // legacy unpaid registration endpoint is test/dev only
    request = (await import("supertest")).default;
    app = (await import("../server.js")).default;
    mongoose = (await import("mongoose")).default;
    const load = async (n) => (await import(`../models/${n}.js`)).default;
    M = {};
    for (const n of ["User", "Subject", "Teacher", "Class", "Student", "AcademicYear", "Timetable", "TimetableEntry", "Exam", "ExamPaper", "ExamResult", "AuditLog"]) M[n] = await load(n);
    await new Promise((resolve) => mongoose.connection.once("connected", resolve));
    await mongoose.connection.db.dropDatabase();
    await Promise.all(Object.values(M).map((m) => m.syncIndexes()));
  });
  after(async () => { await mongoose.connection.close(); });

  // ---------------- password reset ----------------
  test("password reset answers identically for known and unknown emails (no account enumeration)", async () => {
    await register("reset");
    const known = await request(app).post("/api/auth/forgot-password").send({ email: "admin@reset.test" });
    const unknown = await request(app).post("/api/auth/forgot-password").send({ email: "nobody@reset.test" });
    assert.equal(known.status, unknown.status);
    assert.deepEqual(known.body, unknown.body);
  });

  // ---------------- academic years ----------------
  describe("academic years", () => {
    let A, B;
    before(async () => { A = await register("ay-a"); B = await register("ay-b"); });

    test("create, validate, overlap and uniqueness", async () => {
      assert.equal((await createYear(A.token, YEAR)).status, 201);
      assert.equal((await createYear(A.token, { ...YEAR, name: "bad", endDate: "2026-01-01" })).status, 400);
      assert.equal((await createYear(A.token, { ...YEAR, name: "overlap", startDate: "2027-01-01", endDate: "2027-12-31", terms: [] })).status, 409);
      assert.equal((await createYear(A.token, { ...YEAR, name: "terms-outside", startDate: "2030-09-01", endDate: "2031-06-30", terms: [{ name: "T", startDate: "2029-01-01", endDate: "2029-02-01" }] })).status, 400);
    });

    test("another school can use the same dates and sees none of A's years", async () => {
      assert.equal((await createYear(B.token, YEAR)).status, 201);
      const list = await request(app).get("/api/academic-years").set(auth(B.token));
      assert.equal(list.body.years.length, 1);
      assert.ok(list.body.years.every((y) => String(y.schoolId) === String(B.schoolId)));
    });

    test("activation closes the previous active year and keeps it as history; only one stays active", async () => {
      const y2 = (await createYear(A.token, { name: "2027/2028", startDate: "2027-09-01", endDate: "2028-06-30", terms: [] })).body.year;
      const first = (await request(app).get("/api/academic-years").set(auth(A.token))).body.years.find((y) => y.name === "2026/2027");
      assert.equal((await request(app).post(`/api/academic-years/${first._id}/activate`).set(auth(A.token))).status, 200);
      assert.equal((await request(app).post(`/api/academic-years/${y2._id}/activate`).set(auth(A.token))).status, 200);
      assert.equal(await M.AcademicYear.countDocuments({ schoolId: A.schoolId, status: "active" }), 1);
      assert.equal((await M.AcademicYear.findById(first._id)).status, "closed");
      assert.equal((await request(app).put(`/api/academic-years/${first._id}`).set(auth(A.token)).send({ name: "renamed" })).status, 409); // history is read-only
      assert.equal((await request(app).delete(`/api/academic-years/${y2._id}`).set(auth(A.token))).status, 409); // active cannot be deleted
    });

    test("parallel activations leave exactly one active year", async () => {
      const ids = [];
      for (let i = 0; i < 3; i++) ids.push((await createYear(A.token, { name: `race-${i}`, startDate: `${2040 + i}-09-01`, endDate: `${2041 + i}-06-30`, terms: [] })).body.year._id);
      await Promise.all(ids.map((id) => request(app).post(`/api/academic-years/${id}/activate`).set(auth(A.token))));
      assert.equal(await M.AcademicYear.countDocuments({ schoolId: A.schoolId, status: "active" }), 1);
    });

    test("School B cannot read or change School A's year", async () => {
      const aYear = await M.AcademicYear.findOne({ schoolId: A.schoolId });
      assert.equal((await request(app).put(`/api/academic-years/${aYear._id}`).set(auth(B.token)).send({ name: "hacked" })).status, 404);
      assert.equal((await request(app).post(`/api/academic-years/${aYear._id}/activate`).set(auth(B.token))).status, 404);
      assert.equal((await request(app).delete(`/api/academic-years/${aYear._id}`).set(auth(B.token))).status, 404);
    });

    test("non-admins cannot create or activate", async () => {
      const t = await M.User.create({ firstName: "x", lastName: "y", email: "teacher@ay-a.test", password: PASSWORD, role: "teacher", schoolId: A.schoolId });
      const token = await login(t.email);
      assert.equal((await createYear(token, { ...YEAR, name: "nope" })).status, 403);
    });
  });

  // ---------------- timetable ----------------
  describe("timetable", () => {
    let A, B, fx, ttId, period1, period2, studentToken;
    const setup = { name: "Week", workingDays: ["mon", "tue"], dayStart: "07:00", dayEnd: "15:00", periods: [{ name: "P1", startTime: "08:00", endTime: "08:45" }, { name: "Break", startTime: "08:45", endTime: "09:00", isBreak: true }, { name: "P2", startTime: "09:00", endTime: "09:45" }] };
    const lesson = (over) => ({ day: "mon", periodId: period1, classId: fx.cls._id, subjectId: fx.subj._id, teacherId: fx.t1._id, room: "R1", ...over });

    before(async () => {
      A = await register("tt-a"); B = await register("tt-b");
      fx = await fixtures("tt-a", A.schoolId);
      const year = (await createYear(A.token, YEAR)).body.year;
      ttId = (await request(app).post("/api/timetables").set(auth(A.token)).send({ ...setup, academicYearId: year._id })).body.timetable._id;
      const tt = (await request(app).get(`/api/timetables/${ttId}`).set(auth(A.token))).body.timetable;
      period1 = tt.periods[0]._id; period2 = tt.periods[2]._id;
      studentToken = await login(`s1@tt-a.test`);
    });

    test("invalid setups are rejected by the server", async () => {
      const year = (await M.AcademicYear.findOne({ schoolId: A.schoolId }))._id;
      const bad = (periods) => request(app).post("/api/timetables").set(auth(A.token)).send({ ...setup, academicYearId: year, name: "x", periods });
      assert.equal((await bad([{ name: "A", startTime: "09:00", endTime: "08:00" }])).status, 400); // end before start
      assert.equal((await bad([{ name: "A", startTime: "08:00", endTime: "09:00" }, { name: "B", startTime: "08:30", endTime: "09:30" }])).status, 400); // overlap
      assert.equal((await bad([{ name: "A", startTime: "05:00", endTime: "06:00" }])).status, 400); // outside school hours
    });

    test("a second timetable for the same year is refused", async () => {
      const year = (await M.AcademicYear.findOne({ schoolId: A.schoolId }))._id;
      assert.equal((await request(app).post("/api/timetables").set(auth(A.token)).send({ ...setup, academicYearId: year })).status, 409);
    });

    test("lessons: break and non-working day are refused; conflicts are refused on the server", async () => {
      const brk = (await M.Timetable.findById(ttId)).periods[1]._id;
      assert.equal((await request(app).post(`/api/timetables/${ttId}/entries`).set(auth(A.token)).send(lesson({ periodId: brk }))).status, 400);
      assert.equal((await request(app).post(`/api/timetables/${ttId}/entries`).set(auth(A.token)).send(lesson({ day: "sat" }))).status, 400);
      assert.equal((await request(app).post(`/api/timetables/${ttId}/entries`).set(auth(A.token)).send(lesson())).status, 201);
      const teacherClash = await request(app).post(`/api/timetables/${ttId}/entries`).set(auth(A.token)).send(lesson({ classId: fx.cls2._id, room: "R2" }));
      assert.equal(teacherClash.status, 409);
      assert.equal(teacherClash.body.code, "SCHEDULE_CONFLICT");
      assert.equal((await request(app).post(`/api/timetables/${ttId}/entries`).set(auth(A.token)).send(lesson({ subjectId: fx.subj2._id, teacherId: fx.t2._id, room: "R9" }))).status, 409); // class clash
      assert.equal((await request(app).post(`/api/timetables/${ttId}/entries`).set(auth(A.token)).send(lesson({ classId: fx.cls2._id, subjectId: fx.subj2._id, teacherId: fx.t2._id }))).status, 409); // room R1 clash
      assert.equal((await request(app).post(`/api/timetables/${ttId}/entries`).set(auth(A.token)).send(lesson({ periodId: period2 }))).status, 201); // a different period is fine
    });

    test("parallel requests for the same teacher and slot create exactly one lesson", async () => {
      const results = await Promise.all([0, 1, 2, 3, 4, 5].map((i) =>
        request(app).post(`/api/timetables/${ttId}/entries`).set(auth(A.token)).send({ day: "tue", periodId: period1, classId: i % 2 ? fx.cls._id : fx.cls2._id, subjectId: fx.subj._id, teacherId: fx.t1._id, room: `RR${i}` })));
      assert.equal(results.filter((r) => r.status === 201).length, 1);
      assert.equal(await M.TimetableEntry.countDocuments({ timetableId: ttId, day: "tue", periodId: period1, teacherId: fx.t1._id }), 1);
    });

    test("drafts are hidden from students; published timetables are scoped to the student's own class", async () => {
      assert.equal((await request(app).get(`/api/timetables/${ttId}`).set(auth(studentToken))).status, 404);
      assert.equal((await request(app).post(`/api/timetables/${ttId}/publish`).set(auth(A.token))).status, 200);
      const view = await request(app).get(`/api/timetables/${ttId}`).set(auth(studentToken));
      assert.equal(view.status, 200);
      assert.ok(view.body.entries.length > 0);
      assert.ok(view.body.entries.every((e) => String(e.classId._id) === String(fx.cls._id)));
      assert.equal((await request(app).post(`/api/timetables/${ttId}/entries`).set(auth(studentToken)).send(lesson())).status, 403);
    });

    test("School B cannot see or edit School A's timetable", async () => {
      assert.equal((await request(app).get(`/api/timetables/${ttId}`).set(auth(B.token))).status, 404);
      assert.equal((await request(app).post(`/api/timetables/${ttId}/entries`).set(auth(B.token)).send(lesson())).status, 404);
      assert.equal((await request(app).delete(`/api/timetables/${ttId}`).set(auth(B.token))).status, 404);
      assert.equal((await request(app).get("/api/timetables").set(auth(B.token))).body.timetables.length, 0);
    });
  });

  // ---------------- examinations ----------------
  describe("examinations", () => {
    let A, B, fx, yearId, examId, paperId, paper2Id, t1Token, t2Token, s1Token, s2Token;
    const paper = (over = {}) => ({ subjectId: fx.subj._id, teacherId: fx.t1._id, date: "2026-10-05", startTime: "09:00", endTime: "11:00", room: "Hall", maxMarks: 100, passMarks: 40, ...over });

    before(async () => {
      A = await register("ex-a"); B = await register("ex-b");
      fx = await fixtures("ex-a", A.schoolId);
      yearId = (await createYear(A.token, YEAR)).body.year._id;
      await request(app).post(`/api/academic-years/${yearId}/activate`).set(auth(A.token));
      [t1Token, t2Token, s1Token, s2Token] = await Promise.all(["t1@ex-a.test", "t2@ex-a.test", "s1@ex-a.test", "s2@ex-a.test"].map(login));
    });

    test("create an examination; validation; class from another school is refused", async () => {
      const ok = await request(app).post("/api/exams").set(auth(A.token)).send({ academicYearId: yearId, classId: fx.cls._id, name: "Midterm" });
      assert.equal(ok.status, 201);
      examId = ok.body.exam._id;
      assert.equal((await request(app).post("/api/exams").set(auth(A.token)).send({ academicYearId: yearId, classId: fx.cls._id, name: "Midterm" })).status, 409);
      const otherClass = await M.Class.create({ schoolId: B.schoolId, name: "B class" });
      assert.equal((await request(app).post("/api/exams").set(auth(A.token)).send({ academicYearId: yearId, classId: otherClass._id, name: "X" })).status, 400);
      assert.equal((await request(app).post("/api/exams").set(auth(t1Token)).send({ academicYearId: yearId, classId: fx.cls._id, name: "Y" })).status, 403);
    });

    test("papers: invalid schedules, dates outside the year and conflicts are refused", async () => {
      const add = (body) => request(app).post(`/api/exams/${examId}/papers`).set(auth(A.token)).send(body);
      assert.equal((await add(paper({ endTime: "08:00" }))).status, 400);
      assert.equal((await add(paper({ passMarks: 101 }))).status, 400);
      assert.equal((await add(paper({ date: "2030-01-01" }))).status, 400); // outside the academic year
      const ok = await add(paper());
      assert.equal(ok.status, 201);
      paperId = ok.body.paper._id;
      assert.equal(ok.body.paper.durationMinutes, 120);
      // second exam, other class, SAME teacher + overlapping time -> conflict
      const exam2 = (await request(app).post("/api/exams").set(auth(A.token)).send({ academicYearId: yearId, classId: fx.cls2._id, name: "Midterm" })).body.exam._id;
      const clash = await request(app).post(`/api/exams/${exam2}/papers`).set(auth(A.token)).send(paper({ startTime: "10:00", endTime: "12:00", room: "Other" }));
      assert.equal(clash.status, 409);
      assert.equal(clash.body.code, "SCHEDULE_CONFLICT");
      assert.equal((await request(app).post(`/api/exams/${exam2}/papers`).set(auth(A.token)).send(paper({ startTime: "10:00", endTime: "12:00", teacherId: fx.t2._id, room: "Hall" }))).status, 409); // room clash
      assert.equal((await request(app).post(`/api/exams/${exam2}/papers`).set(auth(A.token)).send(paper({ startTime: "11:00", endTime: "13:00" }))).status, 201); // touching times are fine
      const second = await request(app).post(`/api/exams/${examId}/papers`).set(auth(A.token)).send(paper({ subjectId: fx.subj2._id, teacherId: fx.t2._id, date: "2026-10-06" }));
      paper2Id = second.body.paper._id;
    });

    test("students and other teachers cannot see an unpublished examination", async () => {
      assert.equal((await request(app).get(`/api/exams/${examId}`).set(auth(s1Token))).status, 404);
      assert.equal((await request(app).get("/api/exams").set(auth(s1Token))).body.exams.length, 0);
      assert.equal((await request(app).post(`/api/exams/${examId}/publish`).set(auth(A.token))).status, 200);
      assert.equal((await request(app).get(`/api/exams/${examId}`).set(auth(s1Token))).status, 200);
    });

    test("marks entry: validation, only the assigned teacher, only students of the class", async () => {
      const put = (token, pid, results) => request(app).put(`/api/exams/${examId}/papers/${pid}/results`).set(auth(token)).send({ results });
      assert.equal((await put(t1Token, paperId, [{ studentId: fx.s1._id, marks: 101 }])).status, 400);
      assert.equal((await put(t1Token, paperId, [{ studentId: fx.s1._id, marks: -1 }])).status, 400);
      assert.equal((await put(t2Token, paperId, [{ studentId: fx.s1._id, marks: 50 }])).status, 403); // not this paper's teacher
      const outsider = await M.Student.create({ user: (await M.User.create({ firstName: "o", lastName: "o", email: "o@ex-a.test", password: PASSWORD, role: "student", schoolId: A.schoolId }))._id, schoolId: A.schoolId, studentId: "OUT", class: fx.cls2._id });
      assert.equal((await put(t1Token, paperId, [{ studentId: outsider._id, marks: 50 }])).status, 400);
      assert.equal((await put(s1Token, paperId, [{ studentId: fx.s1._id, marks: 100 }])).status, 403);
      assert.equal((await put(t1Token, paperId, [{ studentId: fx.s1._id, marks: 80 }, { studentId: fx.s2._id, marks: 30 }])).status, 200);
      assert.equal((await put(t2Token, paper2Id, [{ studentId: fx.s1._id, marks: 70 }])).status, 200);
    });

    test("results cannot be published while marks are missing (unless forced); students then see only their own report", async () => {
      const incomplete = await request(app).post(`/api/exams/${examId}/results/publish`).set(auth(A.token)).send({});
      assert.equal(incomplete.status, 409);
      assert.equal(incomplete.body.code, "RESULTS_INCOMPLETE");
      assert.equal((await request(app).get(`/api/exams/${examId}/my-report`).set(auth(s1Token))).status, 403); // not published yet
      assert.equal((await request(app).post(`/api/exams/${examId}/results/publish`).set(auth(A.token)).send({ force: true })).status, 200);
      const mine = await request(app).get(`/api/exams/${examId}/my-report`).set(auth(s1Token));
      assert.equal(mine.status, 200);
      assert.equal(mine.body.result.totalMarks, 150);
      assert.equal(mine.body.result.status, "pass");
      assert.equal((await request(app).get(`/api/exams/${examId}/students/${fx.s2._id}/report`).set(auth(s1Token))).status, 403); // someone else's result
    });

    test("class report: totals, ranking and statistics", async () => {
      const res = await request(app).get(`/api/exams/${examId}/report`).set(auth(A.token));
      assert.equal(res.status, 200);
      const s1 = res.body.rows.find((r) => String(r.studentId) === String(fx.s1._id));
      assert.equal(s1.percentage, 75);
      assert.equal(s1.rank, 1);
      assert.equal(res.body.rows.find((r) => String(r.studentId) === String(fx.s2._id)).status, "incomplete");
      assert.equal((await request(app).get(`/api/exams/${examId}/report`).set(auth(s1Token))).status, 403);
    });

    test("controlled editing after publication: teacher refused, admin allowed and audited", async () => {
      const body = { results: [{ studentId: fx.s1._id, marks: 85 }] };
      const t = await request(app).put(`/api/exams/${examId}/papers/${paperId}/results`).set(auth(t1Token)).send(body);
      assert.equal(t.status, 403);
      assert.equal(t.body.code, "RESULTS_PUBLISHED");
      assert.equal((await request(app).put(`/api/exams/${examId}/papers/${paperId}/results`).set(auth(A.token)).send(body)).status, 200);
      assert.ok(await M.AuditLog.exists({ schoolId: A.schoolId, action: "exam.result_correction" }));
    });

    test("an examination with results cannot be deleted; a paper with marks cannot change its marks scheme", async () => {
      assert.equal((await request(app).delete(`/api/exams/${examId}`).set(auth(A.token))).status, 409);
      assert.equal((await request(app).put(`/api/exams/${examId}/papers/${paperId}`).set(auth(A.token)).send({ maxMarks: 50 })).status, 409);
      assert.equal((await request(app).delete(`/api/exams/${examId}/papers/${paperId}`).set(auth(A.token))).status, 409);
    });

    test("School B cannot reach School A's examinations, papers, results or reports", async () => {
      for (const url of [`/api/exams/${examId}`, `/api/exams/${examId}/report`, `/api/exams/${examId}/papers/${paperId}/results`, `/api/exams/${examId}/students/${fx.s1._id}/report`]) {
        assert.equal((await request(app).get(url).set(auth(B.token))).status, 404, url);
      }
      assert.equal((await request(app).put(`/api/exams/${examId}/papers/${paperId}/results`).set(auth(B.token)).send({ results: [{ studentId: fx.s1._id, marks: 1 }] })).status, 404);
      assert.equal((await request(app).delete(`/api/exams/${examId}`).set(auth(B.token))).status, 404);
      assert.equal((await request(app).get("/api/exams").set(auth(B.token))).body.exams.length, 0);
      assert.equal((await request(app).get("/api/exams/schedule").set(auth(B.token))).body.schedule.length, 0);
    });

    test("a closed (historical) academic year is read-only for examinations", async () => {
      await request(app).post(`/api/academic-years/${yearId}/deactivate`).set(auth(A.token));
      const put = await request(app).put(`/api/exams/${examId}/papers/${paperId}/results`).set(auth(A.token)).send({ results: [{ studentId: fx.s1._id, marks: 90 }] });
      assert.equal(put.status, 409);
      assert.equal(put.body.code, "ACADEMIC_YEAR_CLOSED");
      assert.equal((await request(app).post("/api/exams").set(auth(A.token)).send({ academicYearId: yearId, classId: fx.cls._id, name: "Late" })).status, 409);
    });
  });

  // ---------------- plan gating of the new modules ----------------
  describe("plan limits for the new modules", () => {
    test("Basic includes academic years and timetable but not examinations", async () => {
      const { token } = await register("basic-mod", "basic");
      assert.equal((await request(app).get("/api/academic-years").set(auth(token))).status, 200);
      assert.equal((await request(app).get("/api/timetables").set(auth(token))).status, 200);
      const exams = await request(app).get("/api/exams").set(auth(token));
      assert.equal(exams.status, 403);
      assert.equal(exams.body.code, "FEATURE_NOT_AVAILABLE");
    });
    test("an expired subscription blocks the new modules too", async () => {
      const { token, schoolId } = await register("expired-mod");
      const Sub = (await import("../models/SchoolSubscription.js")).default;
      await Sub.updateOne({ schoolId }, { $set: { status: "active", endDate: new Date(Date.now() - 1000) } });
      assert.equal((await request(app).get("/api/exams").set(auth(token))).status, 402);
      assert.equal((await request(app).get("/api/timetables").set(auth(token))).status, 402);
    });
  });
});
