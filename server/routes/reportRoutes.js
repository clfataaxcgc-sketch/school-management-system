import express from "express";
const router = express.Router();
import {
  getAttendanceTrend,
  getGradeDistribution,
  getClassComparison,
  exportAttendanceCsv,
  exportGradesCsv,
} from "../controllers/reportController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

router.use(protect, authorize("admin", "teacher"));

router.get("/attendance-trend", requireFeature("basic_reports"), getAttendanceTrend);
router.get("/grade-distribution", requireFeature("advanced_reports"), getGradeDistribution);
router.get("/class-comparison", requireFeature("advanced_reports"), getClassComparison);
router.get("/attendance/export", requireFeature("data_export"), exportAttendanceCsv);
router.get("/grades/export", requireFeature("data_export"), exportGradesCsv);

export default router;
