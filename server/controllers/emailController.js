import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import { writeAudit } from "../services/auditService.js";
import { resendCredentials } from "../services/emailService.js";

const ADMIN_RESENDABLE_ROLES = ["teacher", "student", "parent"];

// @desc    School admin: send a teacher/student/parent their credentials again
// @route   POST /api/admin/users/:userId/resend-credentials
// @access  Private/Admin
const resendUserCredentials = asyncHandler(async (req, res) => {
  const result = await resendCredentials({
    userId: req.params.userId, schoolId: req.schoolId, allowedRoles: ADMIN_RESENDABLE_ROLES,
  });
  await writeAudit(req, { action: "email.credentials_resent", targetType: "User", targetId: req.params.userId, schoolId: req.schoolId, details: { status: result.status } });
  res.status(200).json({ success: true, emailDelivery: result });
});

export { resendUserCredentials };
