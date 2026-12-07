import express from "express";
const router = express.Router();
import {
  createTeacher,
  getTeachers,
  getTeacherById,
  updateTeacher,
  deleteTeacher,
  getMyTeacherProfile,
} from "../controllers/teacherController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature, checkPlanLimit } from "../middleware/subscription.js";

router.use(protect, requireFeature("teachers"));

// Self-service route: a teacher fetching their own profile
router.get("/me", authorize("teacher"), getMyTeacherProfile);

// Everything else is admin-only
router.use(authorize("admin"));
router.route("/").get(getTeachers).post(checkPlanLimit("teachers"), createTeacher);
router.route("/:id").get(getTeacherById).put(updateTeacher).delete(deleteTeacher);

export default router;
