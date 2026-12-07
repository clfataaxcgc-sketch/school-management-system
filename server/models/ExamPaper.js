import mongoose from "mongoose";

// One subject's paper inside an examination (its schedule line).
const examPaperSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    examId: { type: mongoose.Schema.Types.ObjectId, ref: "Exam", required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    date: { type: String, required: true }, // "YYYY-MM-DD" (calendar day, no timezone surprises)
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    durationMinutes: { type: Number, required: true, min: 1 },
    room: { type: String, trim: true, maxlength: 60, default: "" },
    maxMarks: { type: Number, required: true, min: 1 },
    passMarks: { type: Number, required: true, min: 0 },
  },
  { timestamps: true }
);

examPaperSchema.index({ examId: 1, subjectId: 1 }, { unique: true });
examPaperSchema.index({ schoolId: 1, date: 1 });
examPaperSchema.index({ schoolId: 1, teacherId: 1 });

export default mongoose.model("ExamPaper", examPaperSchema);
