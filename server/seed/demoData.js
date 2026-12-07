// Demo data for development: several schools with realistic, connected records.
//
// SAFE BY DESIGN
//  * idempotent: every record is looked up by a natural key first (email, studentId, class name,
//    unique index...), so running it again creates nothing new
//  * deterministic: values come from a seeded pseudo-random generator (same data every run)
//  * tenant-correct: every record carries its school's id
//  * marked: demo schools have isDemo = true, which is what `seed:clear` uses to delete them
import mongoose from "mongoose";
import School from "../models/School.js";
import User from "../models/User.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import Parent from "../models/Parent.js";
import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import Attendance from "../models/Attendance.js";
import Grade from "../models/Grade.js";
import Assignment from "../models/Assignment.js";
import Notification from "../models/Notification.js";
import Submission from "../models/Submission.js";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import AcademicYear from "../models/AcademicYear.js";
import Timetable from "../models/Timetable.js";
import TimetableEntry from "../models/TimetableEntry.js";
import Exam from "../models/Exam.js";
import ExamPaper from "../models/ExamPaper.js";
import ExamResult from "../models/ExamResult.js";
import FeeStructure from "../models/FeeStructure.js";
import Invoice from "../models/Invoice.js";
import FeePayment from "../models/FeePayment.js";
import Counter from "../models/Counter.js";
import SubscriptionPlan from "../models/SubscriptionPlan.js";
import SchoolSubscription from "../models/SchoolSubscription.js";
import SubscriptionHistory from "../models/SubscriptionHistory.js";
import PaymentTransaction from "../models/PaymentTransaction.js";
import EmailLog from "../models/EmailLog.js";
import EmailUsage from "../models/EmailUsage.js";
import { ensureDefaultPlans } from "../services/subscriptionService.js";
import { reconcileUsage } from "../services/usageService.js";
import { addDays, addMonths } from "../utils/subscriptionRules.js";
import { dayKey } from "../utils/emailRules.js";
import { durationMinutes } from "../utils/examRules.js";

export const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "Demo#12345";
export const DEMO_OWNER_EMAIL = "owner@platform.demo.test";

// Spec of the demo schools. `plan`/`state` decide the subscription each one gets.
export const DEMO_SCHOOLS = [
  { key: "primary", name: "Demo Primary Academy", plan: "basic", state: "active", monthsAgo: 5, classes: 2, perClass: 8, teachers: 4, subjects: 4, grade: "Grade" },
  { key: "high", name: "Demo High School", plan: "professional", state: "active", monthsAgo: 4, classes: 3, perClass: 8, teachers: 5, subjects: 5, grade: "Form" },
  { key: "college", name: "Demo International College", plan: "enterprise", state: "active", monthsAgo: 3, classes: 4, perClass: 8, teachers: 6, subjects: 6, grade: "Year" },
  { key: "lapsed", name: "Demo Lapsed School", plan: "basic", state: "expired", monthsAgo: 2, classes: 1, perClass: 6, teachers: 3, subjects: 3, grade: "Class" },
];

const FIRST = ["Amina", "Omar", "Layla", "Yusuf", "Hodan", "Ahmed", "Fadumo", "Ismail", "Sagal", "Abdi", "Naima", "Hassan", "Ifrah", "Mohamed", "Asha", "Khalid", "Sahra", "Ali", "Deeqa", "Said", "Maryan", "Farah", "Halima", "Jama", "Ubah", "Liban", "Safiya", "Guled", "Zeinab", "Warsame"];
const LAST = ["Ali", "Hussein", "Warsame", "Abdi", "Jama", "Farah", "Ismail", "Nur", "Yusuf", "Osman", "Dahir", "Egal", "Mahamud", "Duale"];
const SUBJECTS = [["Mathematics", "MATH"], ["English", "ENG"], ["Science", "SCI"], ["History", "HIS"], ["Geography", "GEO"], ["Art", "ART"]];

// mulberry32: tiny deterministic PRNG
const prng = (seedText) => {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353), (h = (h << 13) | (h >>> 19));
  let a = h >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const iso = (d) => new Date(d).toISOString().slice(0, 10);
const utcDay = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const stats = { created: 0, existing: 0 };
const note = (isNew) => (isNew ? stats.created++ : stats.existing++);

// find-or-create by natural key
const ensure = async (Model, filter, data) => {
  const found = await Model.findOne(filter);
  if (found) { note(false); return found; }
  note(true);
  return Model.create({ ...filter, ...data });
};

const ensureUser = async (data) => {
  const found = await User.findOne({ email: data.email });
  if (found) { note(false); return found; }
  note(true);
  return User.create({ password: DEMO_PASSWORD, ...data });
};

// ---- schools + subscriptions ---------------------------------------------------------------------

const seedSubscription = async (school, spec, admin) => {
  const plan = await SubscriptionPlan.findOne({ slug: spec.plan });
  if (await SchoolSubscription.exists({ schoolId: school._id })) { note(false); return; }
  const now = new Date();
  const paidFrom = addMonths(now, -Math.max(spec.monthsAgo - 1, 1));
  const expired = spec.state === "expired";
  const start = expired ? addMonths(now, -spec.monthsAgo) : paidFrom;
  const end = expired ? addDays(now, -10) : addDays(now, 20);
  const subscription = await SchoolSubscription.create({
    schoolId: school._id, planId: plan._id, status: expired ? "expired" : "active", startDate: start, endDate: end,
    nextBillingDate: expired ? null : end, paymentStatus: expired ? "none" : "paid",
  });
  note(true);
  await SubscriptionHistory.create({ schoolId: school._id, subscriptionId: subscription._id, newPlanId: plan._id, action: "activated", changedByType: "system", newStatus: subscription.status, note: "Demo data" });

  // monthly payments from the start until now (these feed MRR / revenue charts)
  let paidAt = new Date(start);
  let n = 1;
  while (paidAt <= now && n <= 6) {
    await PaymentTransaction.create({
      schoolId: school._id, subscriptionId: subscription._id, planId: plan._id, purpose: n === 1 ? "activation" : "renewal", months: 1,
      amount: plan.monthlyPrice, currency: plan.currency, provider: "demo", transactionReference: `DEMO-${spec.key.toUpperCase()}-${n}`,
      status: "succeeded", paymentMethod: "demo", paidAt, metadata: { demo: true, admin: String(admin._id) },
    });
    note(true);
    paidAt = addMonths(paidAt, 1);
    n += 1;
    if (expired && paidAt > end) break;
  }
};

// Demo email history so the platform owner's Email pages have something to show. NOTHING is sent:
// these are plain records (subject starts with "[DEMO]") and they carry no password or secret.
const seedEmailActivity = async (school, spec, admin) => {
  const now = new Date();
  await ensure(EmailLog, { schoolId: school._id, recipientEmail: admin.email, type: "account_credentials", subject: "[DEMO] Your account is ready" },
    { recipientUserId: admin._id, role: "admin", status: "sent", attempts: 1, lastAttemptAt: now, sentAt: now });
  for (let i = 0; i < 5; i += 1) {
    const period = dayKey(addDays(now, -i));
    await ensure(EmailUsage, { schoolId: school._id, period }, { sent: 2 + ((i * 5 + spec.key.length) % 6), failed: i === 2 ? 1 : 0 });
  }
};

// ---- one school's content ---------------------------------------------------------------------------

const seedContent = async (school, spec, admin) => {
  const rand = prng(spec.key);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const sid = school._id;
  const now = new Date();
  const today = utcDay(now);

  // Academic years: last year (closed = history) and the current one (active, with 3 terms)
  const startYear = today.getUTCMonth() >= 8 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
  const cur = { name: `${startYear}/${startYear + 1}`, start: new Date(Date.UTC(startYear, 8, 1)), end: new Date(Date.UTC(startYear + 1, 5, 30)) };
  const prev = { name: `${startYear - 1}/${startYear}`, start: new Date(Date.UTC(startYear - 1, 8, 1)), end: new Date(Date.UTC(startYear, 5, 30)) };
  await ensure(AcademicYear, { schoolId: sid, name: prev.name }, { startDate: prev.start, endDate: prev.end, status: "closed", terms: [
    { name: "Term 1", startDate: prev.start, endDate: new Date(Date.UTC(startYear - 1, 11, 20)) }, { name: "Term 2", startDate: new Date(Date.UTC(startYear, 0, 10)), endDate: prev.end }] });
  const year = await ensure(AcademicYear, { schoolId: sid, name: cur.name }, { startDate: cur.start, endDate: cur.end, status: "active", terms: [
    { name: "Term 1", startDate: cur.start, endDate: new Date(Date.UTC(startYear, 11, 20)) },
    { name: "Term 2", startDate: new Date(Date.UTC(startYear + 1, 0, 10)), endDate: new Date(Date.UTC(startYear + 1, 3, 10)) },
    { name: "Term 3", startDate: new Date(Date.UTC(startYear + 1, 3, 20)), endDate: cur.end }] });

  // Subjects
  const subjects = [];
  for (const [name, code] of SUBJECTS.slice(0, spec.subjects)) subjects.push(await ensure(Subject, { schoolId: sid, code }, { name }));

  // Teachers (teacher i teaches subject i; extra teachers only serve as class teachers)
  const teachers = [];
  for (let i = 0; i < spec.teachers; i++) {
    const user = await ensureUser({ firstName: FIRST[(i * 3) % FIRST.length], lastName: LAST[(i * 5) % LAST.length], email: `teacher${i + 1}@${spec.key}.demo.test`, role: "teacher", schoolId: sid });
    teachers.push(await ensure(Teacher, { schoolId: sid, employeeId: `T-${spec.key.toUpperCase()}-${String(i + 1).padStart(2, "0")}` }, { user: user._id, subjects: i < subjects.length ? [subjects[i]._id] : [] }));
  }

  // Classes, each with every subject taught by that subject's teacher
  const classes = [];
  for (let c = 0; c < spec.classes; c++) {
    const subjectRows = subjects.map((s, i) => ({ subject: s._id, teacher: teachers[i % teachers.length]._id }));
    const existing = await Class.findOne({ schoolId: sid, name: `${spec.grade} ${c + 1}` });
    if (existing) { note(false); classes.push(existing); continue; }
    note(true);
    classes.push(await Class.create({ schoolId: sid, name: `${spec.grade} ${c + 1}`, academicYear: cur.name, academicYearId: year._id, classTeacher: teachers[c % teachers.length]._id, subjects: subjectRows }));
  }
  for (const t of teachers) {
    await Teacher.updateOne({ _id: t._id, schoolId: sid }, { $set: { classes: classes.map((c) => c._id) } });
  }

  // Students + parents (one parent per two students)
  const students = [];
  let counter = 0;
  for (const [ci, cls] of classes.entries()) {
    for (let k = 0; k < spec.perClass; k++) {
      counter += 1;
      const user = await ensureUser({ firstName: FIRST[(counter * 7) % FIRST.length], lastName: LAST[(counter * 3) % LAST.length], email: `student${counter}@${spec.key}.demo.test`, role: "student", schoolId: sid });
      const student = await ensure(Student, { schoolId: sid, studentId: `S-${spec.key.toUpperCase()}-${String(counter).padStart(3, "0")}` }, { user: user._id, class: cls._id, gender: rand() > 0.5 ? "female" : "male", dateOfBirth: new Date(Date.UTC(2008 + ci, Math.floor(rand() * 12), 1 + Math.floor(rand() * 27))) });
      students.push({ student, user, cls });
    }
  }
  for (let i = 0; i < students.length; i += 2) {
    const kids = students.slice(i, i + 2);
    const user = await ensureUser({ firstName: pick(FIRST), lastName: kids[0].user.lastName, email: `parent${i / 2 + 1}@${spec.key}.demo.test`, role: "parent", schoolId: sid });
    const parent = await ensure(Parent, { schoolId: sid, user: user._id }, { children: kids.map((k) => k.student._id) });
    for (const k of kids) await Student.updateOne({ _id: k.student._id, schoolId: sid }, { $addToSet: { parents: parent._id } });
  }

  // Attendance: the last 10 school days (Mon-Fri) that fall inside the active year
  const days = [];
  for (let back = 1; days.length < 10 && back < 60; back++) {
    const d = addDays(today, -back);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6 && d >= cur.start && d <= cur.end) days.push(utcDay(d));
  }
  for (const cls of classes) {
    const roster = students.filter((s) => String(s.cls._id) === String(cls._id));
    for (const subject of subjects.slice(0, 2)) {
      for (const date of days) {
        if (await Attendance.exists({ schoolId: sid, class: cls._id, subject: subject._id, date })) { note(false); continue; }
        const teacher = cls.subjects.find((r) => String(r.subject) === String(subject._id))?.teacher || null;
        await Attendance.create({ schoolId: sid, class: cls._id, subject: subject._id, date, teacher, academicYearId: year._id,
          records: roster.map((s) => { const r = rand(); return { student: s.student._id, status: r < 0.88 ? "present" : r < 0.94 ? "late" : r < 0.98 ? "absent" : "excused" }; }) });
        note(true);
      }
    }
  }

  // Assignments (two per class) and grades (every student, every subject)
  for (const cls of classes) {
    for (const [si, subject] of subjects.slice(0, 2).entries()) {
      const title = `${subject.name} homework ${si + 1}`;
      await ensure(Assignment, { schoolId: sid, class: cls._id, title }, { subject: subject._id, teacher: cls.subjects.find((r) => String(r.subject) === String(subject._id))?.teacher || null, description: "Complete the exercises and hand them in.", dueDate: addDays(today, si === 0 ? -3 : 7), maxPoints: 20, academicYearId: year._id });
    }
  }
  for (const s of students) {
    for (const subject of subjects) {
      const exists = await Grade.exists({ schoolId: sid, student: s.student._id, subject: subject._id, class: s.cls._id });
      if (exists) { note(false); continue; }
      const score = (max) => Math.round(max * (0.45 + rand() * 0.5));
      await Grade.create({ schoolId: sid, student: s.student._id, subject: subject._id, class: s.cls._id, academicYearId: year._id,
        teacher: s.cls.subjects.find((r) => String(r.subject) === String(subject._id))?.teacher || null,
        components: { assignment: { score: score(20), maxScore: 20 }, quiz: { score: score(10), maxScore: 10 }, midterm: { score: score(30), maxScore: 30 }, final: { score: null, maxScore: null } } });
      note(true);
    }
    await ensure(Notification, { schoolId: sid, user: s.user._id, title: "Welcome to the school portal" }, { type: "assignment", body: "Demo notification", link: "/student/dashboard" });
  }

  // Timetable: Mon-Fri, 5 lessons + a break; Latin-square layout so no teacher / class / room ever clashes
  const periodDefs = [["Period 1", "08:00", "08:45"], ["Period 2", "08:50", "09:35"], ["Break", "09:35", "09:55", true], ["Period 3", "09:55", "10:40"], ["Period 4", "10:45", "11:30"], ["Period 5", "11:35", "12:20"]];
  let timetable = await Timetable.findOne({ schoolId: sid, academicYearId: year._id });
  if (!timetable) {
    timetable = await Timetable.create({ schoolId: sid, academicYearId: year._id, name: `${cur.name} weekly timetable`, workingDays: ["mon", "tue", "wed", "thu", "fri"], dayStart: "07:30", dayEnd: "14:00",
      periods: periodDefs.map(([name, startTime, endTime, isBreak]) => ({ name, startTime, endTime, isBreak: !!isBreak })), status: "published", publishedAt: new Date() });
    note(true);
    const lessons = timetable.periods.filter((p) => !p.isBreak);
    for (const [di, day] of ["mon", "tue", "wed", "thu", "fri"].entries()) {
      for (const [pi, period] of lessons.entries()) {
        for (const [ci, cls] of classes.entries()) {
          const si = (pi + di + ci) % subjects.length;
          await TimetableEntry.create({ schoolId: sid, timetableId: timetable._id, day, periodId: period._id, classId: cls._id, subjectId: subjects[si]._id, teacherId: teachers[si % teachers.length]._id, room: `Room ${ci + 1}` });
        }
      }
    }
  } else note(false);

  // Examinations (only for plans that include the feature): one per class, results entered for the first
  const plan = await SubscriptionPlan.findOne({ slug: spec.plan });
  if (plan.features.includes("exams")) {
    for (const [ci, cls] of classes.entries()) {
      const exam = await ensure(Exam, { schoolId: sid, academicYearId: year._id, classId: cls._id, name: "Midterm" }, { termId: year.terms[0]._id, description: "Term 1 midterm examination", published: true, resultsPublished: ci === 0, resultsPublishedAt: ci === 0 ? new Date() : null, rankingEnabled: true, createdBy: admin._id });
      for (const [si, subject] of subjects.entries()) {
        const date = iso(addDays(cur.start, 45 + si * 2 + ci)); // a different day per class/subject: no clashes
        const teacherId = cls.subjects.find((r) => String(r.subject) === String(subject._id)).teacher;
        let paper = await ExamPaper.findOne({ examId: exam._id, subjectId: subject._id, schoolId: sid });
        if (!paper) {
          paper = await ExamPaper.create({ schoolId: sid, examId: exam._id, subjectId: subject._id, teacherId, date, startTime: "09:00", endTime: "11:00", durationMinutes: durationMinutes("09:00", "11:00"), room: `Hall ${ci + 1}`, maxMarks: 100, passMarks: 40 });
          note(true);
        } else note(false);
        if (ci === 0 || (ci === 1 && si < 2)) {
          for (const s of students.filter((x) => String(x.cls._id) === String(cls._id))) {
            const absent = rand() < 0.04;
            const res = await ExamResult.updateOne({ paperId: paper._id, studentId: s.student._id, schoolId: sid },
              { $setOnInsert: { examId: exam._id, marks: absent ? null : Math.round(30 + rand() * 65), absent, enteredBy: admin._id } }, { upsert: true });
            note(res.upsertedCount > 0);
          }
        }
      }
    }
  }

  // School fees (only for plans that include the fee module): one structure per class, an invoice per
  // student, and payments on roughly two thirds of them. SCHOOL money: unrelated to subscription payments.
  if (plan.features.includes("fees")) {
    const seq = async (key) => (await Counter.findOneAndUpdate({ schoolId: sid, key }, { $inc: { seq: 1 } }, { new: true, upsert: true })).seq;
    const pad = (p, n) => `${p}-${String(n).padStart(6, "0")}`;
    for (const cls of classes) {
      const structure = await ensure(FeeStructure, { schoolId: sid, academicYearId: year._id, name: `Term 1 fees - ${cls.name}` }, { classId: cls._id, items: [{ name: "Tuition", amountMinor: 30000 }, { name: "Books", amountMinor: 4500 }, { name: "Activities", amountMinor: 1500 }] });
      for (const s of students.filter((x) => String(x.cls._id) === String(cls._id))) {
        let invoice = await Invoice.findOne({ schoolId: sid, studentId: s.student._id, structureId: structure._id, academicYearId: year._id });
        if (invoice) { note(false); continue; }
        const discountMinor = rand() < 0.15 ? 3000 : 0;
        invoice = await Invoice.create({ schoolId: sid, academicYearId: year._id, studentId: s.student._id, structureId: structure._id, number: pad("INV", await seq("invoice")), currency: "USD",
          items: structure.items.map((i) => ({ name: i.name, amountMinor: i.amountMinor })), subtotalMinor: 36000, discountMinor, discountReason: discountMinor ? "Sibling discount" : "", totalMinor: 36000 - discountMinor, dueDate: addDays(cur.start, 60), createdBy: admin._id });
        note(true);
        const r = rand();
        const paidMinor = r < 0.4 ? invoice.totalMinor : r < 0.65 ? Math.round(invoice.totalMinor / 2) : 0;
        if (paidMinor > 0) {
          await FeePayment.create({ schoolId: sid, invoiceId: invoice._id, studentId: s.student._id, amountMinor: paidMinor, method: pick(["cash", "bank_transfer", "mobile_money"]), receiptNumber: pad("RCT", await seq("receipt")), receivedAt: addDays(today, -Math.floor(rand() * 40)), receivedBy: admin._id });
          await Invoice.updateOne({ _id: invoice._id, schoolId: sid }, { $set: { amountPaidMinor: paidMinor } });
        }
      }
    }
  }
  await reconcileUsage(sid);
};

// ---- public API -------------------------------------------------------------------------------------

export const seedSchools = async () => {
  await ensureDefaultPlans();
  const out = [];
  for (const spec of DEMO_SCHOOLS) {
    let school = await School.findOne({ schoolEmail: `info@${spec.key}.demo.test` });
    if (!school) {
      school = await School.create({ schoolName: spec.name, schoolEmail: `info@${spec.key}.demo.test`, schoolAddress: "Demo Street 1", phone: "000-000-0000", isDemo: true, createdAt: addMonths(new Date(), -spec.monthsAgo) });
      note(true);
    } else note(false);
    if (!school.isDemo) throw new Error(`School ${spec.name} exists but is not a demo school. Refusing to touch it.`);
    const admin = await ensureUser({ firstName: "Demo", lastName: "Admin", email: `admin@${spec.key}.demo.test`, role: "admin", schoolId: school._id });
    await seedSubscription(school, spec, admin);
    await seedEmailActivity(school, spec, admin);
    out.push({ school, spec, admin });
  }
  return out;
};

export const seedDemo = async () => {
  const schools = await seedSchools();
  for (const { school, spec, admin } of schools) await seedContent(school, spec, admin);
  await ensure(User, { email: DEMO_OWNER_EMAIL }, { firstName: "Demo", lastName: "Owner", role: "platform_owner", password: DEMO_PASSWORD });
  return schools;
};

// Deletes ONLY schools flagged isDemo (and everything that belongs to them).
export const clearDemo = async () => {
  const demoSchools = await School.find({ isDemo: true }).select("_id");
  const ids = demoSchools.map((s) => s._id);
  const models = [FeePayment, Invoice, FeeStructure, Counter, Message, Conversation, Submission, Notification, ExamResult, ExamPaper, Exam, TimetableEntry, Timetable, Grade, Attendance, Assignment, Class, Parent, Student, Teacher, Subject, AcademicYear, PaymentTransaction, SubscriptionHistory, SchoolSubscription, EmailLog, EmailUsage, User];
  const removed = {};
  for (const M of models) removed[M.modelName] = (await M.deleteMany({ schoolId: { $in: ids } })).deletedCount;
  removed.UsageCounter = (await mongoose.model("UsageCounter").deleteMany({ schoolId: { $in: ids } })).deletedCount;
  removed.AuditLog = (await mongoose.model("AuditLog").deleteMany({ schoolId: { $in: ids } })).deletedCount;
  removed.PlatformOwner = (await User.deleteMany({ email: DEMO_OWNER_EMAIL, role: "platform_owner" })).deletedCount;
  removed.School = (await School.deleteMany({ _id: { $in: ids }, isDemo: true })).deletedCount;
  return removed;
};

export const seedStats = stats;
