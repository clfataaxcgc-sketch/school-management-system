import AuditLog from "../models/AuditLog.js";

// Records a sensitive action. Never throws: a failing audit write must not break
// the action itself, but the failure is logged.
export const writeAudit = async (req, { action, targetType, targetId = null, schoolId = null, details = {} }) => {
  try {
    await AuditLog.create({
      actorId: req.user._id,
      actorRole: req.user.role,
      action,
      targetType,
      targetId,
      schoolId,
      details,
      ip: req.ip || "",
    });
  } catch (err) {
    console.error("Audit log write failed:", err.message);
  }
};
