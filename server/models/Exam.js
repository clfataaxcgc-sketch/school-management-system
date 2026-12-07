import mongoose from "mongoose";

const examSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    termId: { type: mongoose.Schema.Types.ObjectId, default: null }, // _id of a term inside the academic year
    name: { type: String, required: true, trim: true, maxlength: 100 }, // e.g. "Midterm"
    description: { type: String, trim: true, maxlength: 500, default: "" },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: "Class", required: true },
    // The schedule is visible to teachers/students/parents only when published.
    published: { type: Boolean, default: false },
    // Results are visible to students/parents only when published.
    resultsPublished: { type: Boolean, default: false },
    resultsPublishedAt: { type: Date, default: null },
    rankingEnabled: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

examSchema.index({ schoolId: 1, academicYearId: 1, classId: 1, name: 1 }, { unique: true });
examSchema.index({ schoolId: 1, classId: 1 });

export default mongoose.model("Exam", examSchema);
