import express from "express";
const router = express.Router();
import {
  createAssignment,
  getAssignments,
  getAssignmentById,
  updateAssignment,
  deleteAssignment,
  submitAssignment,
  gradeSubmission,
} from "../controllers/assignmentController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

router.use(protect, requireFeature("assignments"));

router
  .route("/")
  .get(authorize("admin", "teacher", "student", "parent"), getAssignments)
  .post(authorize("teacher", "admin"), createAssignment);

router
  .route("/:id")
  .get(authorize("admin", "teacher", "student", "parent"), getAssignmentById)
  .put(authorize("teacher", "admin"), updateAssignment)
  .delete(authorize("teacher", "admin"), deleteAssignment);

router.post("/:id/submit", authorize("student"), submitAssignment);
router.put("/:id/submissions/:submissionId/grade", authorize("teacher", "admin"), gradeSubmission);

export default router;
