import mongoose from "mongoose";

// Raw marks only. Totals, percentage, grade, pass/fail and rank are calculated
// on read (utils/examRules.js) so they can never drift from the marks.
const examResultSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    examId: { type: mongoose.Schema.Types.ObjectId, ref: "Exam", required: true },
    paperId: { type: mongoose.Schema.Types.ObjectId, ref: "ExamPaper", required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    marks: { type: Number, default: null, min: 0 },
    absent: { type: Boolean, default: false },
    enteredBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

examResultSchema.index({ paperId: 1, studentId: 1 }, { unique: true });
examResultSchema.index({ schoolId: 1, examId: 1 });
examResultSchema.index({ schoolId: 1, studentId: 1 });

export default mongoose.model("ExamResult", examResultSchema);
