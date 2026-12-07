import mongoose from "mongoose";

// The weekly timetable of one academic year: working days, school hours and the
// list of periods (breaks are periods with isBreak = true). Lessons live in TimetableEntry.
const periodSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 40 },
  startTime: { type: String, required: true }, // "HH:MM"
  endTime: { type: String, required: true },
  isBreak: { type: Boolean, default: false },
});

const timetableSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    workingDays: [{ type: String, enum: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] }],
    dayStart: { type: String, default: "07:00" },
    dayEnd: { type: String, default: "17:00" },
    periods: [periodSchema],
    status: { type: String, enum: ["draft", "published"], default: "draft" },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// One timetable per school per academic year.
timetableSchema.index({ schoolId: 1, academicYearId: 1 }, { unique: true });

export default mongoose.model("Timetable", timetableSchema);
