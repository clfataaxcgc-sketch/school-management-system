// Backward-compatible migration for databases created BEFORE academic years existed.
//
//   node utils/migrateAcademicYears.js            dry run (default): prints what WOULD change
//   node utils/migrateAcademicYears.js --apply    performs it
//
// What it does, per school that already has academic years:
//   * attendance  -> the academic year whose dates contain the session date
//   * gradebook   -> the year that was active... (a row has no date of its own, so it is assigned to the
//                    ACTIVE year, which is where the lazy "claim" would put it on first edit anyway)
//   * assignments, classes -> the year containing the record's creation date (else the active year)
// Only records WITHOUT a year (academicYearId null/missing) are touched; nothing is deleted or moved
// between schools; running it again changes nothing. It also replaces the old gradebook unique index.
//
// BACK UP FIRST:   mongodump --uri "$MONGO_URI" --archive=backup-before-years.archive
// ROLLBACK:        restore that archive (the change only fills an empty field).
// Try it on a copy of the database before production.
import "dotenv/config";
import mongoose from "mongoose";
import School from "../models/School.js";
import AcademicYear from "../models/AcademicYear.js";
import Attendance from "../models/Attendance.js";
import Grade from "../models/Grade.js";
import Assignment from "../models/Assignment.js";
import Class from "../models/Class.js";
import { fixGradeIndexes } from "./fixIndexes.js";

const apply = process.argv.includes("--apply");

const yearFor = (years, date, fallback) =>
  years.find((y) => date && date >= y.startDate && date <= y.endDate) || fallback;

const stampByDate = async (Model, schoolId, years, active, dateField) => {
  let changed = 0;
  const rows = await Model.find({ schoolId, $or: [{ academicYearId: null }, { academicYearId: { $exists: false } }] }).select(`_id ${dateField}`).lean();
  for (const row of rows) {
    const year = yearFor(years, row[dateField], active);
    if (!year) continue;
    changed += 1;
    if (apply) await Model.updateOne({ _id: row._id, schoolId, academicYearId: { $in: [null, undefined] } }, { $set: { academicYearId: year._id } });
  }
  return changed;
};

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  console.log(apply ? "APPLYING changes" : "DRY RUN (nothing is written). Use --apply to perform the migration.");
  let total = 0;
  for await (const school of School.find().select("_id schoolName")) {
    const years = await AcademicYear.find({ schoolId: school._id }).lean();
    if (years.length === 0) { console.log(`- ${school.schoolName}: no academic years yet, skipped`); continue; }
    const active = years.find((y) => y.status === "active") || null;
    const counts = {
      attendance: await stampByDate(Attendance, school._id, years, active, "date"),
      assignments: await stampByDate(Assignment, school._id, years, active, "createdAt"),
      classes: await stampByDate(Class, school._id, years, active, "createdAt"),
      gradebook: 0,
    };
    if (active) {
      counts.gradebook = await Grade.countDocuments({ schoolId: school._id, $or: [{ academicYearId: null }, { academicYearId: { $exists: false } }] });
      if (apply) await Grade.updateMany({ schoolId: school._id, $or: [{ academicYearId: null }, { academicYearId: { $exists: false } }] }, { $set: { academicYearId: active._id } });
    }
    total += Object.values(counts).reduce((a, b) => a + b, 0);
    console.log(`- ${school.schoolName}: ${JSON.stringify(counts)}`);
  }
  if (apply) {
    const { dropped } = await fixGradeIndexes(Grade);
    console.log(dropped ? "Replaced the old gradebook unique index." : "Gradebook index already up to date.");
  } else {
    console.log("Gradebook index: would be replaced with --apply (also done automatically on server start).");
  }
  console.log(`${apply ? "Updated" : "Would update"} ${total} record(s).`);
};

run()
  .catch((err) => { console.error("Migration failed:", err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
