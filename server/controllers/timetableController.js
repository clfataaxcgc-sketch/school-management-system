import mongoose from "mongoose";
import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import Timetable from "../models/Timetable.js";
import TimetableEntry from "../models/TimetableEntry.js";
import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import Teacher from "../models/Teacher.js";
import Student from "../models/Student.js";
import Parent from "../models/Parent.js";
import { assertYearWritable } from "../services/academicYearService.js";
import { validatePeriods, validateWorkingDays, findSlotConflicts, describeConflicts } from "../utils/scheduling.js";

const isId = (v) => mongoose.isValidObjectId(v);
const conflictError = (conflicts) =>
  new ApiError(409, `Schedule conflict: ${describeConflicts(conflicts)} already booked in this slot.`, [], {
    code: "SCHEDULE_CONFLICT",
    details: { conflicts: conflicts.map((c) => c.type) },
  });

const loadTimetable = async (req, { forWrite = false } = {}) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid timetable id");
  const timetable = await Timetable.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!timetable) throw new ApiError(404, "Timetable not found");
  if (req.user.role !== "admin" && timetable.status !== "published") throw new ApiError(404, "Timetable not found");
  if (forWrite) await assertYearWritable(req.schoolId, timetable.academicYearId);
  return timetable;
};

const validateSetup = ({ workingDays, dayStart, dayEnd, periods }) => {
  const errors = [...validateWorkingDays(workingDays), ...validatePeriods(periods, { dayStart, dayEnd })];
  if (errors.length) throw new ApiError(400, errors[0], errors);
};

// @route GET /api/timetables   (admin: all; others: published only)
const getTimetables = asyncHandler(async (req, res) => {
  const filter = { schoolId: req.schoolId };
  if (req.user.role !== "admin") filter.status = "published";
  const timetables = await Timetable.find(filter).sort({ createdAt: -1 }).populate("academicYearId", "name status");
  res.status(200).json({ success: true, timetables });
});

// @route POST /api/timetables   (admin)
const createTimetable = asyncHandler(async (req, res) => {
  const { academicYearId, name, workingDays, dayStart = "07:00", dayEnd = "17:00", periods } = req.body;
  if (!isId(academicYearId)) throw new ApiError(400, "academicYearId is required");
  if (typeof name !== "string" || !name.trim()) throw new ApiError(400, "name is required");
  await assertYearWritable(req.schoolId, academicYearId);
  validateSetup({ workingDays, dayStart, dayEnd, periods });
  try {
    const timetable = await Timetable.create({ schoolId: req.schoolId, academicYearId, name: name.trim(), workingDays, dayStart, dayEnd, periods });
    res.status(201).json({ success: true, timetable });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "This academic year already has a timetable");
    throw err;
  }
});

// Entries visible to the caller, with optional filters. Students only ever see
// their own class, parents only their children's classes.
const scopedEntryFilter = async (req, timetable) => {
  const filter = { schoolId: req.schoolId, timetableId: timetable._id };
  const { classId, teacherId, room, day, mine } = req.query;
  const role = req.user.role;

  if (role === "student") {
    const student = await Student.findOne({ user: req.user._id, schoolId: req.schoolId }).select("class");
    filter.classId = student?.class || null;
  } else if (role === "parent") {
    const parent = await Parent.findOne({ user: req.user._id, schoolId: req.schoolId }).select("children");
    const kids = await Student.find({ _id: { $in: parent?.children || [] }, schoolId: req.schoolId }).select("class");
    filter.classId = { $in: kids.map((k) => k.class).filter(Boolean) };
  } else {
    if (isId(classId)) filter.classId = classId;
    if (isId(teacherId)) filter.teacherId = teacherId;
    if (typeof room === "string" && room) filter.roomKey = room.trim().toLowerCase();
    if (mine === "true" && role === "teacher") {
      const teacher = await Teacher.findOne({ user: req.user._id, schoolId: req.schoolId }).select("_id");
      filter.teacherId = teacher?._id || null;
    }
  }
  if (typeof day === "string" && day) filter.day = day;
  return filter;
};

// @route GET /api/timetables/:id?classId=&teacherId=&room=&day=&mine=true
const getTimetable = asyncHandler(async (req, res) => {
  const timetable = await loadTimetable(req);
  const entries = await TimetableEntry.find(await scopedEntryFilter(req, timetable))
    .populate("classId", "name")
    .populate("subjectId", "name code")
    .populate({ path: "teacherId", select: "employeeId user", populate: { path: "user", select: "firstName lastName" } })
    .sort({ day: 1 });
  res.status(200).json({ success: true, timetable, entries });
});

// @route PUT /api/timetables/:id   (admin)
const updateTimetable = asyncHandler(async (req, res) => {
  const timetable = await loadTimetable(req, { forWrite: true });
  const next = {
    name: req.body.name ?? timetable.name,
    workingDays: req.body.workingDays ?? timetable.workingDays,
    dayStart: req.body.dayStart ?? timetable.dayStart,
    dayEnd: req.body.dayEnd ?? timetable.dayEnd,
    periods: req.body.periods ?? timetable.periods.map((p) => p.toObject()),
  };
  validateSetup(next);

  // Lessons must still fit: no lesson may sit on a removed day / removed or break period.
  const entries = await TimetableEntry.find({ schoolId: req.schoolId, timetableId: timetable._id });
  const periodById = new Map(next.periods.filter((p) => isId(p._id)).map((p) => [String(p._id), p]));
  for (const e of entries) {
    const period = periodById.get(String(e.periodId));
    if (!next.workingDays.includes(e.day)) throw new ApiError(409, "Some lessons are scheduled on a day you are removing");
    if (!period) throw new ApiError(409, "Some lessons use a period you are removing");
    if (period.isBreak) throw new ApiError(409, "Some lessons are scheduled in a period you are turning into a break");
  }

  timetable.name = next.name;
  timetable.workingDays = next.workingDays;
  timetable.dayStart = next.dayStart;
  timetable.dayEnd = next.dayEnd;
  timetable.periods = next.periods;
  await timetable.save();
  res.status(200).json({ success: true, timetable });
});

// @route POST /api/timetables/:id/publish | /unpublish   (admin)
const publishTimetable = asyncHandler(async (req, res) => {
  const timetable = await loadTimetable(req, { forWrite: true });
  if ((await TimetableEntry.countDocuments({ schoolId: req.schoolId, timetableId: timetable._id })) === 0) {
    throw new ApiError(409, "Add at least one lesson before publishing");
  }
  timetable.status = "published";
  timetable.publishedAt = new Date();
  await timetable.save();
  res.status(200).json({ success: true, timetable });
});

const unpublishTimetable = asyncHandler(async (req, res) => {
  const timetable = await loadTimetable(req, { forWrite: true });
  timetable.status = "draft";
  timetable.publishedAt = null;
  await timetable.save();
  res.status(200).json({ success: true, timetable });
});

// @route DELETE /api/timetables/:id   (admin; unpublish first)
const deleteTimetable = asyncHandler(async (req, res) => {
  const timetable = await loadTimetable(req, { forWrite: true });
  if (timetable.status === "published") throw new ApiError(409, "Unpublish the timetable before deleting it");
  await TimetableEntry.deleteMany({ schoolId: req.schoolId, timetableId: timetable._id });
  await timetable.deleteOne();
  res.status(200).json({ success: true, message: "Timetable deleted" });
});

// ---- Lessons --------------------------------------------------------------------

const prepareEntry = async (req, timetable, body, selfId = null) => {
  const { day, periodId, classId, subjectId, teacherId } = body;
  const room = typeof body.room === "string" ? body.room.trim() : "";
  if (![day].every(Boolean) || ![periodId, classId, subjectId, teacherId].every(isId)) {
    throw new ApiError(400, "day, periodId, classId, subjectId and teacherId are required");
  }
  if (!timetable.workingDays.includes(day)) throw new ApiError(400, "That day is not a school working day in this timetable");
  const period = timetable.periods.id(periodId);
  if (!period) throw new ApiError(400, "Unknown period");
  if (period.isBreak) throw new ApiError(400, "Lessons cannot be scheduled in a break");

  // class / subject / teacher must all belong to THIS school
  const [cls, subject, teacher] = await Promise.all([
    Class.findOne({ _id: classId, schoolId: req.schoolId }).select("_id"),
    Subject.findOne({ _id: subjectId, schoolId: req.schoolId }).select("_id"),
    Teacher.findOne({ _id: teacherId, schoolId: req.schoolId }).select("_id"),
  ]);
  if (!cls) throw new ApiError(400, "Invalid class");
  if (!subject) throw new ApiError(400, "Invalid subject");
  if (!teacher) throw new ApiError(400, "Invalid teacher");

  // Conflicts with the other lessons in the same day + period (server-side, authoritative)
  const existing = await TimetableEntry.find({
    schoolId: req.schoolId, timetableId: timetable._id, day, periodId, ...(selfId ? { _id: { $ne: selfId } } : {}),
  }).lean();
  const conflicts = findSlotConflicts({ day, periodId, classId, teacherId, room }, existing);
  if (conflicts.length) throw conflictError(conflicts);

  return { day, periodId, classId, subjectId, teacherId, room };
};

const saveWithConflictMapping = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    // The unique indexes catch two requests that raced past the checks above.
    if (err.code === 11000) throw new ApiError(409, "Schedule conflict: that class, teacher or room is already booked in this slot.", [], { code: "SCHEDULE_CONFLICT" });
    throw err;
  }
};

// @route POST /api/timetables/:id/entries   (admin)
const addEntry = asyncHandler(async (req, res) => {
  const timetable = await loadTimetable(req, { forWrite: true });
  const data = await prepareEntry(req, timetable, req.body);
  const entry = await saveWithConflictMapping(() => TimetableEntry.create({ ...data, schoolId: req.schoolId, timetableId: timetable._id }));
  res.status(201).json({ success: true, entry });
});

// @route PUT /api/timetables/:id/entries/:entryId   (admin)
const updateEntry = asyncHandler(async (req, res) => {
  const timetable = await loadTimetable(req, { forWrite: true });
  if (!isId(req.params.entryId)) throw new ApiError(400, "Invalid lesson id");
  const entry = await TimetableEntry.findOne({ _id: req.params.entryId, schoolId: req.schoolId, timetableId: timetable._id });
  if (!entry) throw new ApiError(404, "Lesson not found");
  const merged = { ...entry.toObject(), ...req.body };
  const data = await prepareEntry(req, timetable, merged, entry._id);
  Object.assign(entry, data);
  await saveWithConflictMapping(() => entry.save());
  res.status(200).json({ success: true, entry });
});

// @route DELETE /api/timetables/:id/entries/:entryId   (admin)
const deleteEntry = asyncHandler(async (req, res) => {
  const timetable = await loadTimetable(req, { forWrite: true });
  if (!isId(req.params.entryId)) throw new ApiError(400, "Invalid lesson id");
  const result = await TimetableEntry.deleteOne({ _id: req.params.entryId, schoolId: req.schoolId, timetableId: timetable._id });
  if (!result.deletedCount) throw new ApiError(404, "Lesson not found");
  res.status(200).json({ success: true, message: "Lesson removed" });
});

export { getTimetables, createTimetable, getTimetable, updateTimetable, publishTimetable, unpublishTimetable, deleteTimetable, addEntry, updateEntry, deleteEntry };
