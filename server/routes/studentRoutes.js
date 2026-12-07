import express from "express";
const router = express.Router();
import {
  createStudent,
  getStudents,
  getStudentById,
  updateStudent,
  updateStudentParents,
  deleteStudent,
} from "../controllers/studentController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature, checkPlanLimit } from "../middleware/subscription.js";

router.use(protect, authorize("admin"), requireFeature("students"));

router.route("/").get(getStudents).post(checkPlanLimit("students"), createStudent);
router.route("/:id").get(getStudentById).put(updateStudent).delete(deleteStudent);
router.put("/:id/parents", updateStudentParents);

export default router;
