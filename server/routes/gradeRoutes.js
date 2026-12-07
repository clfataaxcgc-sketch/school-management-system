import express from "express";
const router = express.Router();
import {
  upsertGrade,
  bulkUpsertGrades,
  getClassGrades,
  getStudentGrades,
  getMyGrades,
} from "../controllers/gradeController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

router.use(protect, requireFeature("grades"));

router.put("/", authorize("teacher", "admin"), upsertGrade);
router.put("/bulk", authorize("teacher", "admin"), bulkUpsertGrades);
router.get("/class/:classId/report", authorize("teacher", "admin"), getClassGrades);
router.get("/me", authorize("student", "parent"), getMyGrades);
router.get("/student/:studentId", authorize("admin", "teacher", "student", "parent"), getStudentGrades);

export default router;
