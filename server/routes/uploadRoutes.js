import express from "express";
const router = express.Router();
import { uploadAssignmentAttachments, uploadSubmissionAttachments } from "../controllers/uploadController.js";
import { uploadAssignmentFiles, uploadSubmissionFiles } from "../middleware/upload.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";
import { uploadLimiter } from "../middleware/rateLimiter.js";

router.use(protect, requireFeature("assignments"), uploadLimiter);

router.post(
  "/assignment",
  authorize("teacher", "admin"),
  uploadAssignmentFiles.array("files", 5),
  uploadAssignmentAttachments
);

router.post(
  "/submission",
  authorize("student"),
  uploadSubmissionFiles.array("files", 5),
  uploadSubmissionAttachments
);

export default router;
