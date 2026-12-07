import mongoose from "mongoose";
import ApiError from "../utils/ApiError.js";
import AcademicYear from "../models/AcademicYear.js";
import { dateInYear } from "../utils/academicYearRules.js";

// The school's current academic year, or null when none is active.
export const getActiveYear = (schoolId) => AcademicYear.findOne({ schoolId, status: "active" });

export const getActiveYearId = async (schoolId) => (await getActiveYear(schoolId))?._id ?? null;

export const closedYearError = () =>
  new ApiError(409, "This record belongs to a closed academic year and can no longer be changed.", [], { code: "ACADEMIC_YEAR_CLOSED" });

// Throws when the given year is closed (historical). A record with no year (older
// data created before academic years existed) is never blocked.
export const assertYearWritable = async (schoolId, academicYearId) => {
  if (!academicYearId) return null;
  const year = await AcademicYear.findOne({ _id: academicYearId, schoolId });
  if (!year) throw new ApiError(404, "Academic year not found");
  if (year.status === "closed") throw closedYearError();
  return year;
};

// For date-based records (attendance): blocked when the date falls inside a closed year.
export const assertDateWritable = async (schoolId, date) => {
  const years = await AcademicYear.find({ schoolId, status: "closed", startDate: { $lte: date }, endDate: { $gte: date } });
  if (years.some((y) => dateInYear(date, y))) throw closedYearError();
};

// Filter fragment for READING gradebook rows:
//  - an explicit, valid year of THIS school -> that year only (history stays accessible)
//  - otherwise the active year, plus legacy rows that have no year yet
//  - a school with no active year sees everything
export const gradeYearFilter = async (schoolId, requestedYearId = null) => {
  if (requestedYearId && mongoose.isValidObjectId(requestedYearId)) {
    const year = await AcademicYear.findOne({ _id: requestedYearId, schoolId }).select("_id");
    if (!year) throw new ApiError(404, "Academic year not found");
    return { academicYearId: year._id };
  }
  const active = await getActiveYearId(schoolId);
  return active ? { $or: [{ academicYearId: active }, { academicYearId: null }] } : {};
};
