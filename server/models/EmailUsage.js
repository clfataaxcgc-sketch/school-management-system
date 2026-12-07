import mongoose from "mongoose";

// Atomic per-school email counters, one document per school and period ("d:2026-11-30" = a UTC day,
// "m:2026-11" = a UTC month). They are the gate for plan email quotas (services/emailService.js), so
// one school can never use up another school's allowance.
const emailUsageSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true },
    period: { type: String, required: true },
    sent: { type: Number, default: 0, min: 0 },
    failed: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

emailUsageSchema.index({ schoolId: 1, period: 1 }, { unique: true });
emailUsageSchema.index({ period: 1 });

export default mongoose.model("EmailUsage", emailUsageSchema);
