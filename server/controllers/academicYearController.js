import mongoose from "mongoose";
import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import AcademicYear from "../models/AcademicYear.js";
import Exam from "../models/Exam.js";
import Timetable from "../models/Timetable.js";
import { validateYear, overlapsAnyYear } from "../utils/academicYearRules.js";
import { writeAudit } from "../services/auditService.js";

const isId = (v) => mongoose.isValidObjectId(v);

const pick = (body) => ({
  name: typeof body.name === "string" ? body.name.trim() : body.name,
  startDate: body.startDate,
  endDate: body.endDate,
  terms: Array.isArray(body.terms)
    ? body.terms.map((t) => ({ ...(isId(t._id) ? { _id: t._id } : {}), name: t.name, startDate: t.startDate, endDate: t.endDate }))
    : [],
});

const checkInput = async (schoolId, data, selfId = null) => {
  if (!data.name) throw new ApiError(400, "name is required");
  const errors = validateYear(data);
  if (errors.length) throw new ApiError(400, errors[0], errors);
  const others = await AcademicYear.find({ schoolId, ...(selfId ? { _id: { $ne: selfId } } : {}) }).select("name startDate endDate");
  const clash = overlapsAnyYear(data, others);
  if (clash) throw new ApiError(409, `These dates overlap the academic year "${clash.name}"`);
};

// @route GET /api/academic-years   (any school role)
const getYears = asyncHandler(async (req, res) => {
  const years = await AcademicYear.find({ schoolId: req.schoolId }).sort({ startDate: -1 });
  res.status(200).json({ success: true, years });
});

// @route GET /api/academic-years/active
const getActive = asyncHandler(async (req, res) => {
  const year = await AcademicYear.findOne({ schoolId: req.schoolId, status: "active" });
  res.status(200).json({ success: true, year });
});

// @route POST /api/academic-years   (admin)
const createYear = asyncHandler(async (req, res) => {
  const data = pick(req.body);
  await checkInput(req.schoolId, data);
  try {
    const year = await AcademicYear.create({ ...data, schoolId: req.schoolId, status: "draft" });
    res.status(201).json({ success: true, year });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "An academic year with this name already exists");
    throw err;
  }
});

// @route PUT /api/academic-years/:id   (admin; closed years are read-only)
const updateYear = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid academic year id");
  const year = await AcademicYear.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!year) throw new ApiError(404, "Academic year not found");
  if (year.status === "closed") throw new ApiError(409, "A closed academic year cannot be edited. Re-activate it first.", [], { code: "ACADEMIC_YEAR_CLOSED" });

  const data = pick({ ...year.toObject(), ...req.body, terms: req.body.terms ?? year.terms });
  await checkInput(req.schoolId, data, year._id);

  // A term that exams still point to cannot disappear.
  const keptTermIds = data.terms.filter((t) => t._id).map((t) => new mongoose.Types.ObjectId(t._id));
  const orphaned = await Exam.countDocuments({ schoolId: req.schoolId, academicYearId: year._id, termId: { $ne: null, $nin: keptTermIds } });
  if (orphaned > 0) throw new ApiError(409, "Some examinations use a term you are removing");

  year.name = data.name;
  year.startDate = data.startDate;
  year.endDate = data.endDate;
  year.terms = data.terms;
  try {
    await year.save();
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, "An academic year with this name already exists");
    throw err;
  }
  res.status(200).json({ success: true, year });
});

// @route POST /api/academic-years/:id/activate   (admin)
// The previous active year is CLOSED (kept as read-only history); nothing is deleted.
const activateYear = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid academic year id");
  const target = await AcademicYear.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!target) throw new ApiError(404, "Academic year not found");
  if (target.status === "active") return res.status(200).json({ success: true, year: target });

  const previous = await AcademicYear.findOne({ schoolId: req.schoolId, status: "active" });
  if (previous) await AcademicYear.updateOne({ _id: previous._id, schoolId: req.schoolId }, { $set: { status: "closed" } });
  try {
    target.status = "active";
    await target.save();
  } catch (err) {
    // roll back so the school is never left without its previous active year
    if (previous) await AcademicYear.updateOne({ _id: previous._id, schoolId: req.schoolId }, { $set: { status: "active" } });
    if (err.code === 11000) throw new ApiError(409, "Another academic year was activated at the same time. Please retry.");
    throw err;
  }
  await writeAudit(req, { action: "academic_year.activate", targetType: "AcademicYear", targetId: target._id, schoolId: req.schoolId, details: { previous: previous?._id || null } });
  res.status(200).json({ success: true, year: target, closedYear: previous?._id || null });
});

// @route POST /api/academic-years/:id/deactivate   (admin) - active -> closed
const deactivateYear = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid academic year id");
  const year = await AcademicYear.findOneAndUpdate(
    { _id: req.params.id, schoolId: req.schoolId, status: "active" },
    { $set: { status: "closed" } },
    { new: true }
  );
  if (!year) throw new ApiError(409, "Only the active academic year can be deactivated");
  await writeAudit(req, { action: "academic_year.deactivate", targetType: "AcademicYear", targetId: year._id, schoolId: req.schoolId });
  res.status(200).json({ success: true, year });
});

// @route DELETE /api/academic-years/:id   (admin; only an unused draft year)
const deleteYear = asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) throw new ApiError(400, "Invalid academic year id");
  const year = await AcademicYear.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!year) throw new ApiError(404, "Academic year not found");
  if (year.status !== "draft") throw new ApiError(409, "Only a draft academic year can be deleted. Active and closed years are history.");
  const [exams, timetables] = await Promise.all([
    Exam.countDocuments({ schoolId: req.schoolId, academicYearId: year._id }),
    Timetable.countDocuments({ schoolId: req.schoolId, academicYearId: year._id }),
  ]);
  if (exams || timetables) throw new ApiError(409, "This academic year already has examinations or a timetable");
  await year.deleteOne();
  res.status(200).json({ success: true, message: "Academic year deleted" });
});

export { getYears, getActive, createYear, updateYear, activateYear, deactivateYear, deleteYear };
