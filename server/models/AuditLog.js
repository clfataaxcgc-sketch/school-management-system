import mongoose from "mongoose";

// Audit trail of sensitive administrative actions (platform owner changes,
// manual payments, plan edits, school activation). Platform-level, so schoolId
// is optional here (it records which school was affected, when there is one).
const auditLogSchema = new mongoose.Schema(
  {
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true, index: true },
    targetType: { type: String, required: true },
    targetId: { type: mongoose.Schema.Types.ObjectId, default: null },
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", default: null, index: true },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
    ip: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

auditLogSchema.index({ createdAt: -1 });

export default mongoose.model("AuditLog", auditLogSchema);
