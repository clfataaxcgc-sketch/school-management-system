import mongoose from "mongoose";
import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import Exam from "../models/Exam.js";
import ExamPaper from "../models/ExamPaper.js";
import ExamResult from "../models/ExamResult.js";
import AcademicYear from "../models/AcademicYear.js";
import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import Teacher from "../models/Teacher.js";
import Student from "../models/Student.js";
import Parent from "../models/Parent.js";
import { assertYearWritable } from "../services/academicYearService.js";
import { writeAudit } from "../services/auditService.js";
import { createNotification } from "../utils/notifications.js";
import { dateInYear } from "../utils/academicYearRules.js";
import { findExamConflicts, describeConflicts } from "../utils/scheduling.js";
import {
  validatePaper, durationMinutes, validateMarkEntry, scoreStudent, rankStudents, paperStatistics,
} from "../utils/examRules.js";

const isId = (v) => mongoose.isValidObjectId(v);
const PERSON_POPULATE = { path: "user", select: "firstName lastName" };

// ---- who is calling ---------------------------------------------------------------
// Everything is resolved from the logged-in user + req.schoolId, never from the request body.
const getActor = async (req) => {
  const role = req.user.role;
  const actor = { role, teacher: null, student: null, childClassIds: [], childIds: [] };
  if (role === "teacher") actor.teacher = await Teacher.findOne({ user: req.user._id, schoolId: req.schoolId });
  if (role === "student") actor.student = await Student.findOne({ user: req.user._id, schoolId: req.schoolId });
  if (role === "parent") {
    const parent = await Parent.findOne({ user: req.user._id, schoolId: req.schoolId }).select("children");
    const kids = await Student.find({ _id: { $in: parent?.children || [] }, schoolId: req.schoolId }).select("class");
    actor.childIds = kids.map((k) => String(k._id));
    actor.childClassIds = kids.map((k) => k.class).filter(Boolean).map(String);
  }
  return actor;
};

// May this actor see the exam at all?
const canSeeExam = async (req, actor, exam) => {
  if (actor.role === "admin") return true;
  if (actor.role === "teacher") {
    if (!actor.teacher) return false;
    if (await ExamPaper.exists({ schoolId: req.schoolId, examId: exam._id, teacherId: actor.teacher._id })) return true;
    const cls = await Class.findOne({ _id: exam.classId, schoolId: req.schoolId }).select("classTeacher subjects");
    const teachesClass = cls && (String(cls.classTeacher) === String(actor.teacher._id) || cls.subjects.some((s) => String(s.teacher) === String(actor.teacher._id)));
    return !!teachesClass && exam.published;
  }
  if (!exam.published) return false;
  if (actor.role === "student") return String(actor.student?.class) === String(exam.classId);
  if (actor.role === "parent") return actor.childClassIds.includes(String(exam.classId));
  return false;
};

const loadExam = async (req, actor) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid examination id");
  const exam = await Exam.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!exam || !(await canSeeExam(req, actor, exam))) throw new ApiError(404, "Examination not found");
  return exam;
};

const requireAdmin = (actor) => {
  if (actor.role !== "admin") throw new ApiError(403, "Only the school administrator can do this");
};

// A paper's results may be entered by the school admin or the teacher assigned to that paper.
const assertCanEnterMarks = (actor, paper) => {
  if (actor.role === "admin") return;
  if (actor.role === "teacher" && actor.teacher && String(paper.teacherId) === String(actor.teacher._id)) return;
  throw new ApiError(403, "You are not assigned to this paper");
};

// ---- exams --------------------------------------------------------------------------

const resolveTerm = async (schoolId, year, termId) => {
  if (termId === undefined || termId === null || termId === "") return null;
  if (!isId(termId) || !year.terms.id(termId)) throw new ApiError(400, "That term does not belong to the academic year");
  return termId;
};

// @route POST /api/exams   (admin)
const createExam = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  requireAdmin(actor);
  const { academicYearId, termId, name, description, classId, rankingEnabled } = req.body;
  if (!isId(academicYearId) || !isId(classId) || typeof name !== "string" || !name.trim()) {
    throw new ApiError(400, "academicYearId, classId and name are required");
  }
  const year = await assertYearWritable(req.schoolId, academicYearId);
  const cls = await Class.findOne({ _id: classId, schoolId: req.schoolId }).select("_id");
  if (!cls) throw new ApiError(400, "Invalid class");
  const term = await resolveTerm(req.schoolId, year, termId);
  try {
    const exam = await Exam.create({
      schoolId: req.schoolId, academicYearId, termId: term, name: name.trim(), description: description || "", classId,
      rankingEnabled: rankingEnabled !== false, createdBy: req.user._id,
    });
    res.status(201).json({ success: true, exam });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "This class already has an examination with that name in this academic year");
    throw err;
  }
});

// @route GET /api/exams?academicYearId=&classId=&termId=
const getExams = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  const filter = { schoolId: req.schoolId };
  if (isId(req.query.academicYearId)) filter.academicYearId = req.query.academicYearId;
  if (isId(req.query.termId)) filter.termId = req.query.termId;

  if (actor.role === "student") {
    Object.assign(filter, { classId: actor.student?.class || null, published: true });
  } else if (actor.role === "parent") {
    Object.assign(filter, { classId: { $in: actor.childClassIds }, published: true });
  } else if (isId(req.query.classId)) {
    filter.classId = req.query.classId;
  }

  let exams = await Exam.find(filter).sort({ createdAt: -1 }).populate("classId", "name").populate("academicYearId", "name status");
  if (actor.role === "teacher") {
    const visible = [];
    for (const exam of exams) if (await canSeeExam(req, actor, exam)) visible.push(exam);
    exams = visible;
  }
  res.status(200).json({ success: true, exams });
});

// @route GET /api/exams/:id   (exam + its papers)
const getExam = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  const exam = await loadExam(req, actor);
  const papers = await ExamPaper.find({ schoolId: req.schoolId, examId: exam._id })
    .sort({ date: 1, startTime: 1 })
    .populate("subjectId", "name code")
    .populate({ path: "teacherId", select: "employeeId user", populate: PERSON_POPULATE });
  await exam.populate([{ path: "classId", select: "name" }, { path: "academicYearId", select: "name status terms" }]);
  res.status(200).json({ success: true, exam, papers });
});

// @route PUT /api/exams/:id   (admin)
const updateExam = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  requireAdmin(actor);
  const exam = await loadExam(req, actor);
  const year = await assertYearWritable(req.schoolId, exam.academicYearId);
  if (req.body.classId !== undefined && String(req.body.classId) !== String(exam.classId)) {
    throw new ApiError(400, "The class of an examination cannot be changed. Create a new examination instead.");
  }
  if (typeof req.body.name === "string" && req.body.name.trim()) exam.name = req.body.name.trim();
  if (req.body.description !== undefined) exam.description = String(req.body.description).slice(0, 500);
  if (req.body.termId !== undefined) exam.termId = await resolveTerm(req.schoolId, year, req.body.termId);
  if (typeof req.body.rankingEnabled === "boolean") exam.rankingEnabled = req.body.rankingEnabled;
  try {
    await exam.save();
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "This class already has an examination with that name in this academic year");
    throw err;
  }
  res.status(200).json({ success: true, exam });
});

// @route DELETE /api/exams/:id   (admin; blocked once results exist)
const deleteExam = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  requireAdmin(actor);
  const exam = await loadExam(req, actor);
  await assertYearWritable(req.schoolId, exam.academicYearId);
  if (exam.resultsPublished || (await ExamResult.exists({ schoolId: req.schoolId, examId: exam._id }))) {
    throw new ApiError(409, "Results have been entered for this examination, so it cannot be deleted.");
  }
  await ExamPaper.deleteMany({ schoolId: req.schoolId, examId: exam._id });
  await exam.deleteOne();
  await writeAudit(req, { action: "exam.delete", targetType: "Exam", targetId: exam._id, schoolId: req.schoolId, details: { name: exam.name } });
  res.status(200).json({ success: true, message: "Examination deleted" });
});

// @route POST /api/exams/:id/publish | /unpublish   (admin) - the SCHEDULE
const setPublished = (value) =>
  asyncHandler(async (req, res) => {
    const actor = await getActor(req);
    requireAdmin(actor);
    const exam = await loadExam(req, actor);
    await assertYearWritable(req.schoolId, exam.academicYearId);
    if (value && (await ExamPaper.countDocuments({ schoolId: req.schoolId, examId: exam._id })) === 0) {
      throw new ApiError(409, "Add at least one paper before publishing the examination");
    }
    if (!value && exam.resultsPublished) throw new ApiError(409, "Unpublish the results first");
    exam.published = value;
    await exam.save();
    res.status(200).json({ success: true, exam });
  });

// ---- papers (schedule lines) -----------------------------------------------------------

const buildPaper = async (req, exam, body, selfId = null) => {
  const { subjectId, teacherId } = body;
  if (!isId(subjectId) || !isId(teacherId)) throw new ApiError(400, "subjectId and teacherId are required");
  const room = typeof body.room === "string" ? body.room.trim() : "";
  const fields = {
    date: body.date, startTime: body.startTime, endTime: body.endTime,
    maxMarks: body.maxMarks, passMarks: body.passMarks,
  };
  const errors = validatePaper(fields);
  if (errors.length) throw new ApiError(400, errors[0], errors);

  const [subject, teacher, year] = await Promise.all([
    Subject.findOne({ _id: subjectId, schoolId: req.schoolId }).select("_id"),
    Teacher.findOne({ _id: teacherId, schoolId: req.schoolId }).select("_id"),
    AcademicYear.findOne({ _id: exam.academicYearId, schoolId: req.schoolId }),
  ]);
  if (!subject) throw new ApiError(400, "Invalid subject");
  if (!teacher) throw new ApiError(400, "Invalid teacher");

  // The exam date must lie inside its academic year (and its term, when it has one).
  if (!dateInYear(fields.date, year)) throw new ApiError(400, "The exam date is outside the academic year");
  if (exam.termId) {
    const term = year.terms.id(exam.termId);
    if (term && !dateInYear(fields.date, term)) throw new ApiError(400, "The exam date is outside the selected term");
  }

  // Conflicts with ANY other paper in the school on the same date (class / teacher / room)
  const sameDay = await ExamPaper.find({ schoolId: req.schoolId, date: fields.date, ...(selfId ? { _id: { $ne: selfId } } : {}) }).lean();
  const examIds = [...new Set(sameDay.map((p) => String(p.examId)))];
  const exams = await Exam.find({ _id: { $in: examIds }, schoolId: req.schoolId }).select("classId").lean();
  const classByExam = Object.fromEntries(exams.map((e) => [String(e._id), e.classId]));
  const existing = sameDay.map((p) => ({ ...p, classId: classByExam[String(p.examId)] }));
  const conflicts = findExamConflicts({ ...fields, classId: exam.classId, teacherId, room }, existing);
  if (conflicts.length) {
    throw new ApiError(409, `Schedule conflict: ${describeConflicts(conflicts)} already booked at that time.`, [], {
      code: "SCHEDULE_CONFLICT", details: { conflicts: conflicts.map((c) => c.type) },
    });
  }
  return { subjectId, teacherId, room, ...fields, durationMinutes: durationMinutes(fields.startTime, fields.endTime) };
};

// @route POST /api/exams/:id/papers   (admin)
const addPaper = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  requireAdmin(actor);
  const exam = await loadExam(req, actor);
  await assertYearWritable(req.schoolId, exam.academicYearId);
  const data = await buildPaper(req, exam, req.body);
  try {
    const paper = await ExamPaper.create({ ...data, schoolId: req.schoolId, examId: exam._id });
    res.status(201).json({ success: true, paper });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "This examination already has a paper for that subject");
    throw err;
  }
});

const loadPaper = async (req, exam) => {
  if (!isId(req.params.paperId)) throw new ApiError(400, "Invalid paper id");
  const paper = await ExamPaper.findOne({ _id: req.params.paperId, schoolId: req.schoolId, examId: exam._id });
  if (!paper) throw new ApiError(404, "Paper not found");
  return paper;
};

// @route PUT /api/exams/:id/papers/:paperId   (admin)
const updatePaper = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  requireAdmin(actor);
  const exam = await loadExam(req, actor);
  await assertYearWritable(req.schoolId, exam.academicYearId);
  const paper = await loadPaper(req, exam);
  const hasResults = await ExamResult.exists({ schoolId: req.schoolId, paperId: paper._id });
  if (hasResults && (req.body.maxMarks !== undefined || req.body.passMarks !== undefined)) {
    throw new ApiError(409, "Marks have been entered, so maximum and passing marks can no longer change.");
  }
  const data = await buildPaper(req, exam, { ...paper.toObject(), ...req.body }, paper._id);
  if (hasResults && String(data.subjectId) !== String(paper.subjectId)) throw new ApiError(409, "Marks have been entered, so the subject cannot change.");
  Object.assign(paper, data);
  try {
    await paper.save();
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "This examination already has a paper for that subject");
    throw err;
  }
  res.status(200).json({ success: true, paper });
});

// @route DELETE /api/exams/:id/papers/:paperId   (admin; blocked once marks exist)
const deletePaper = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  requireAdmin(actor);
  const exam = await loadExam(req, actor);
  await assertYearWritable(req.schoolId, exam.academicYearId);
  const paper = await loadPaper(req, exam);
  if (await ExamResult.exists({ schoolId: req.schoolId, paperId: paper._id })) throw new ApiError(409, "Marks have been entered for this paper");
  await paper.deleteOne();
  res.status(200).json({ success: true, message: "Paper removed" });
});

// ---- schedule views ---------------------------------------------------------------------

// @route GET /api/exams/schedule?examId=&classId=&subjectId=&teacherId=
// Flat, date-ordered list of papers. Non-admins only see published exams they may see.
const getSchedule = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  const examFilter = { schoolId: req.schoolId };
  if (isId(req.query.examId)) examFilter._id = req.query.examId;
  if (isId(req.query.classId)) examFilter.classId = req.query.classId;
  let exams = await Exam.find(examFilter).populate("classId", "name");
  if (actor.role !== "admin") {
    const visible = [];
    for (const e of exams) if (await canSeeExam(req, actor, e)) visible.push(e);
    exams = visible;
  }
  const paperFilter = { schoolId: req.schoolId, examId: { $in: exams.map((e) => e._id) } };
  if (isId(req.query.subjectId)) paperFilter.subjectId = req.query.subjectId;
  if (isId(req.query.teacherId)) paperFilter.teacherId = req.query.teacherId;
  const papers = await ExamPaper.find(paperFilter)
    .sort({ date: 1, startTime: 1 })
    .populate("subjectId", "name code")
    .populate({ path: "teacherId", select: "employeeId user", populate: PERSON_POPULATE })
    .lean();
  const byId = Object.fromEntries(exams.map((e) => [String(e._id), e]));
  res.status(200).json({
    success: true,
    schedule: papers.map((p) => ({ ...p, exam: { _id: byId[String(p.examId)]._id, name: byId[String(p.examId)].name, class: byId[String(p.examId)].classId } })),
  });
});

// ---- marks ----------------------------------------------------------------------------------

const classRoster = (req, exam) =>
  Student.find({ schoolId: req.schoolId, class: exam.classId }).populate(PERSON_POPULATE).sort({ studentId: 1 });

// @route GET /api/exams/:id/papers/:paperId/results   (admin or the paper's teacher)
const getPaperResults = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  const exam = await loadExam(req, actor);
  const paper = await loadPaper(req, exam);
  assertCanEnterMarks(actor, paper);
  const [students, results] = await Promise.all([classRoster(req, exam), ExamResult.find({ schoolId: req.schoolId, paperId: paper._id }).lean()]);
  const byStudent = Object.fromEntries(results.map((r) => [String(r.studentId), r]));
  res.status(200).json({
    success: true, paper, resultsPublished: exam.resultsPublished,
    roster: students.map((s) => ({ studentId: s._id, code: s.studentId, name: `${s.user?.firstName || ""} ${s.user?.lastName || ""}`.trim(), marks: byStudent[String(s._id)]?.marks ?? null, absent: !!byStudent[String(s._id)]?.absent, entered: !!byStudent[String(s._id)] })),
  });
});

// @route PUT /api/exams/:id/papers/:paperId/results   (admin or the paper's teacher)
// body: { results: [{ studentId, marks } | { studentId, absent: true } | { studentId, clear: true }] }
const saveResults = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  const exam = await loadExam(req, actor);
  await assertYearWritable(req.schoolId, exam.academicYearId);
  const paper = await loadPaper(req, exam);
  assertCanEnterMarks(actor, paper);

  // Controlled editing: after publication only the admin may change marks, and it is audited.
  if (exam.resultsPublished && actor.role !== "admin") {
    throw new ApiError(403, "Results are published. Ask the school administrator to make a correction.", [], { code: "RESULTS_PUBLISHED" });
  }
  const entries = req.body.results;
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > 1000) throw new ApiError(400, "results must be a non-empty array");

  const roster = await Student.find({ schoolId: req.schoolId, class: exam.classId }).select("_id");
  const inClass = new Set(roster.map((s) => String(s._id)));
  const seen = new Set();
  const ops = [];
  for (const entry of entries) {
    if (!isId(entry?.studentId) || !inClass.has(String(entry.studentId))) throw new ApiError(400, "A student in the list is not enrolled in this examination's class");
    if (seen.has(String(entry.studentId))) throw new ApiError(400, "A student appears twice in the list");
    seen.add(String(entry.studentId));
    const key = { schoolId: req.schoolId, paperId: paper._id, studentId: entry.studentId };
    if (entry.clear === true) {
      ops.push({ deleteOne: { filter: key } });
      continue;
    }
    const problem = validateMarkEntry(entry, paper.maxMarks);
    if (problem) throw new ApiError(400, problem, [{ studentId: entry.studentId, message: problem }]);
    ops.push({
      updateOne: {
        filter: key,
        update: { $set: { examId: exam._id, marks: entry.absent === true ? null : entry.marks, absent: entry.absent === true, enteredBy: req.user._id } },
        upsert: true,
      },
    });
  }
  await ExamResult.bulkWrite(ops);
  if (exam.resultsPublished) {
    await writeAudit(req, { action: "exam.result_correction", targetType: "ExamPaper", targetId: paper._id, schoolId: req.schoolId, details: { examId: exam._id, students: entries.length } });
  }
  res.status(200).json({ success: true, saved: entries.length });
});

// ---- reports ----------------------------------------------------------------------------------

const buildReport = async (req, exam, papers, onlyStudentIds = null) => {
  const [students, results] = await Promise.all([
    classRoster(req, exam),
    ExamResult.find({ schoolId: req.schoolId, examId: exam._id }).lean(),
  ]);
  const byStudent = {};
  const byPaper = {};
  for (const r of results) {
    (byStudent[String(r.studentId)] ||= {})[String(r.paperId)] = r;
    (byPaper[String(r.paperId)] ||= []).push(r);
  }
  const scored = students.map((s) => ({
    studentId: s._id, code: s.studentId, name: `${s.user?.firstName || ""} ${s.user?.lastName || ""}`.trim(),
    ...scoreStudent(papers, byStudent[String(s._id)] || {}),
  }));
  const rows = exam.rankingEnabled ? rankStudents(scored) : scored.map((r) => ({ ...r, rank: null }));
  const complete = rows.filter((r) => r.complete);
  return {
    rows: onlyStudentIds ? rows.filter((r) => onlyStudentIds.includes(String(r.studentId))) : rows,
    subjectStats: papers.map((p) => ({ paperId: p._id, subjectId: p.subjectId, maxMarks: p.maxMarks, passMarks: p.passMarks, ...paperStatistics(p, byPaper[String(p._id)] || []) })),
    summary: {
      students: rows.length, complete: complete.length,
      passed: complete.filter((r) => r.status === "pass").length,
      passRate: complete.length ? Math.round((complete.filter((r) => r.status === "pass").length / complete.length) * 1000) / 10 : null,
      averagePercentage: complete.length ? Math.round((complete.reduce((a, r) => a + r.percentage, 0) / complete.length) * 10) / 10 : null,
    },
  };
};

// @route GET /api/exams/:id/report   (class performance; admin or a teacher of this exam)
const getClassReport = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  if (!["admin", "teacher"].includes(actor.role)) throw new ApiError(403, "Not authorized");
  const exam = await loadExam(req, actor);
  const papers = await ExamPaper.find({ schoolId: req.schoolId, examId: exam._id }).populate("subjectId", "name code").lean();
  const report = await buildReport(req, exam, papers);
  res.status(200).json({ success: true, exam, papers, ...report });
});

// @route GET /api/exams/:id/students/:studentId/report   (individual result report)
// admin / exam teachers any student of the class; a student only themselves; a parent only their child.
// Students and parents see it only after the results are published.
const getStudentReport = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  const exam = await loadExam(req, actor);
  if (!isId(req.params.studentId)) throw new ApiError(400, "Invalid student id");
  const studentId = req.params.studentId;

  if (actor.role === "student" && String(actor.student?._id) !== studentId) throw new ApiError(403, "Not authorized");
  if (actor.role === "parent" && !actor.childIds.includes(studentId)) throw new ApiError(403, "Not authorized");
  if (["student", "parent"].includes(actor.role) && !exam.resultsPublished) throw new ApiError(403, "Results have not been published yet");

  const student = await Student.findOne({ _id: studentId, schoolId: req.schoolId, class: exam.classId }).populate(PERSON_POPULATE);
  if (!student) throw new ApiError(404, "Student not found in this examination's class");

  const papers = await ExamPaper.find({ schoolId: req.schoolId, examId: exam._id }).sort({ date: 1 }).populate("subjectId", "name code").lean();
  const report = await buildReport(req, exam, papers, [studentId]);
  await exam.populate([{ path: "classId", select: "name" }, { path: "academicYearId", select: "name" }]);
  res.status(200).json({
    success: true,
    exam: { _id: exam._id, name: exam.name, class: exam.classId, academicYear: exam.academicYearId, rankingEnabled: exam.rankingEnabled },
    student: { _id: student._id, code: student.studentId, name: `${student.user?.firstName || ""} ${student.user?.lastName || ""}`.trim() },
    papers, result: report.rows[0] || null, classSize: report.summary.students,
  });
});

// @route GET /api/exams/:id/my-report   (student: their own result, once published)
const getMyReport = asyncHandler(async (req, res, next) => {
  const actor = await getActor(req);
  if (actor.role !== "student" || !actor.student) throw new ApiError(403, "Only students have a personal result");
  req.params.studentId = String(actor.student._id);
  return getStudentReport(req, res, next);
});

// @route POST /api/exams/:id/results/publish | /unpublish   (admin)
const publishResults = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  requireAdmin(actor);
  const exam = await loadExam(req, actor);
  await assertYearWritable(req.schoolId, exam.academicYearId);
  const papers = await ExamPaper.find({ schoolId: req.schoolId, examId: exam._id }).lean();
  if (papers.length === 0) throw new ApiError(409, "This examination has no papers");

  const report = await buildReport(req, exam, papers);
  const incomplete = report.summary.students - report.summary.complete;
  if (incomplete > 0 && req.body.force !== true) {
    throw new ApiError(409, `${incomplete} student(s) still have missing marks. Enter them (or mark absent), or publish with force.`, [], {
      code: "RESULTS_INCOMPLETE", details: { incomplete },
    });
  }
  exam.resultsPublished = true;
  exam.resultsPublishedAt = new Date();
  await exam.save();
  await writeAudit(req, { action: "exam.results_publish", targetType: "Exam", targetId: exam._id, schoolId: req.schoolId, details: { incomplete, forced: req.body.force === true } });

  const students = await Student.find({ schoolId: req.schoolId, class: exam.classId }).select("user");
  await Promise.all(students.map((s) => createNotification({ schoolId: req.schoolId, userId: s.user, type: "grade", title: `Results published: ${exam.name}`, link: "/student/exams" }).catch(() => null)));
  res.status(200).json({ success: true, exam });
});

const unpublishResults = asyncHandler(async (req, res) => {
  const actor = await getActor(req);
  requireAdmin(actor);
  const exam = await loadExam(req, actor);
  await assertYearWritable(req.schoolId, exam.academicYearId);
  exam.resultsPublished = false;
  exam.resultsPublishedAt = null;
  await exam.save();
  await writeAudit(req, { action: "exam.results_unpublish", targetType: "Exam", targetId: exam._id, schoolId: req.schoolId });
  res.status(200).json({ success: true, exam });
});

export {
  createExam, getExams, getExam, updateExam, deleteExam, setPublished, addPaper, updatePaper, deletePaper,
  getSchedule, getPaperResults, saveResults, getClassReport, getStudentReport, getMyReport, publishResults, unpublishResults,
};
