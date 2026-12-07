import express from "express";
const router = express.Router();
import {
  takeAttendance,
  getSession,
  getClassReport,
  getStudentAttendance,
  getMyAttendance,
} from "../controllers/attendanceController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

router.use(protect, requireFeature("attendance"));

router.post("/", authorize("teacher", "admin"), takeAttendance);
router.get("/session", authorize("teacher", "admin"), getSession);
router.get("/class/:classId/report", authorize("teacher", "admin"), getClassReport);
router.get("/me", authorize("student", "parent"), getMyAttendance);
router.get("/student/:studentId", authorize("admin", "teacher", "student", "parent"), getStudentAttendance);

export default router;
