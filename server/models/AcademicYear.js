import mongoose from "mongoose";

// One school year with its terms/semesters. Statuses:
//   draft  - being prepared, not the current year
//   active - THE current year (at most one per school, enforced by a unique partial index)
//   closed - historical: records of a closed year are read-only
const termSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
});

const academicYearSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 }, // e.g. "2026/2027"
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: { type: String, enum: ["draft", "active", "closed"], default: "draft" },
    terms: [termSchema],
  },
  { timestamps: true }
);

academicYearSchema.index({ schoolId: 1, name: 1 }, { unique: true });
// The database itself refuses a second active year for the same school.
academicYearSchema.index({ schoolId: 1 }, { unique: true, partialFilterExpression: { status: "active" }, name: "one_active_year_per_school" });

export default mongoose.model("AcademicYear", academicYearSchema);
