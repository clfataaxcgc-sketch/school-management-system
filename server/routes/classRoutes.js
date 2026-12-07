import express from "express";
const router = express.Router();
import {
  createClass,
  getClasses,
  getClassById,
  updateClass,
  updateClassSubjects,
  updateClassStudents,
  deleteClass,
} from "../controllers/classController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

router.use(protect, authorize("admin"), requireFeature("classes"));

router.route("/").get(getClasses).post(createClass);
router.route("/:id").get(getClassById).put(updateClass).delete(deleteClass);
router.put("/:id/subjects", updateClassSubjects);
router.put("/:id/students", updateClassStudents);

export default router;
