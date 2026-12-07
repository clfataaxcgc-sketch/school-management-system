import mongoose from "mongoose";

// Atomic per-school counters used to enforce plan limits without race conditions.
// (See services/usageService.js.) The REAL numbers shown to users come from
// counting documents; this is only the enforcement gate.
const usageCounterSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, unique: true },
    students: { type: Number, default: 0, min: 0 },
    teachers: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

export default mongoose.model("UsageCounter", usageCounterSchema);
