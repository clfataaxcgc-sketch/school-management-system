import express from "express";
const router = express.Router();
import {
  createSubject,
  getSubjects,
  getSubjectById,
  updateSubject,
  deleteSubject,
} from "../controllers/subjectController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

router.use(protect, authorize("admin"), requireFeature("subjects"));

router.route("/").get(getSubjects).post(createSubject);
router.route("/:id").get(getSubjectById).put(updateSubject).delete(deleteSubject);

export default router;
