import express from "express";
const router = express.Router();
import {
  createExam, getExams, getExam, updateExam, deleteExam, setPublished, addPaper, updatePaper, deletePaper,
  getSchedule, getPaperResults, saveResults, getClassReport, getStudentReport, getMyReport, publishResults, unpublishResults,
} from "../controllers/examController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

// Examinations are a Professional-plan feature. Fine-grained rules (who may see or edit
// which examination) live in the controller because they depend on the exam itself.
router.use(protect, requireFeature("exams"));

router.get("/schedule", getSchedule); // must come before "/:id"
router.route("/").get(getExams).post(authorize("admin"), createExam);
router.route("/:id").get(getExam).put(authorize("admin"), updateExam).delete(authorize("admin"), deleteExam);

router.post("/:id/publish", authorize("admin"), setPublished(true));
router.post("/:id/unpublish", authorize("admin"), setPublished(false));
router.post("/:id/results/publish", authorize("admin"), publishResults);
router.post("/:id/results/unpublish", authorize("admin"), unpublishResults);

router.post("/:id/papers", authorize("admin"), addPaper);
router.route("/:id/papers/:paperId").put(authorize("admin"), updatePaper).delete(authorize("admin"), deletePaper);
router.route("/:id/papers/:paperId/results").get(authorize("admin", "teacher"), getPaperResults).put(authorize("admin", "teacher"), saveResults);

router.get("/:id/report", authorize("admin", "teacher"), getClassReport);
router.get("/:id/my-report", authorize("student"), getMyReport);
router.get("/:id/students/:studentId/report", getStudentReport);

export default router;
