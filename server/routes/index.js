import express from "express";
const router = express.Router();

import publicRoutes from "./publicRoutes.js";
import subscriptionRoutes from "./subscriptionRoutes.js";
import academicYearRoutes from "./academicYearRoutes.js";
import timetableRoutes from "./timetableRoutes.js";
import examRoutes from "./examRoutes.js";
import feeRoutes from "./feeRoutes.js";
import authRoutes from "./authRoutes.js";
import schoolRoutes from "./schoolRoutes.js";
import registrationRoutes from "./registrationRoutes.js";
import platformRoutes from "./platformRoutes.js";
import adminRoutes from "./adminRoutes.js";
import studentRoutes from "./studentRoutes.js";
import teacherRoutes from "./teacherRoutes.js";
import parentRoutes from "./parentRoutes.js";
import subjectRoutes from "./subjectRoutes.js";
import classRoutes from "./classRoutes.js";
import attendanceRoutes from "./attendanceRoutes.js";
import assignmentRoutes from "./assignmentRoutes.js";
import uploadRoutes from "./uploadRoutes.js";
import gradeRoutes from "./gradeRoutes.js";
import messageRoutes from "./messageRoutes.js";
import notificationRoutes from "./notificationRoutes.js";
import reportRoutes from "./reportRoutes.js";

router.use("/", publicRoutes);
router.use("/subscription", subscriptionRoutes);
router.use("/auth", authRoutes);
router.use("/fees", feeRoutes);
router.use("/exams", examRoutes);
router.use("/timetables", timetableRoutes);
router.use("/academic-years", academicYearRoutes);
router.use("/schools", schoolRoutes);
router.use("/registrations", registrationRoutes);
router.use("/platform", platformRoutes);
router.use("/admin", adminRoutes);
router.use("/students", studentRoutes);
router.use("/teachers", teacherRoutes);
router.use("/parents", parentRoutes);
router.use("/subjects", subjectRoutes);
router.use("/classes", classRoutes);
router.use("/attendance", attendanceRoutes);
router.use("/assignments", assignmentRoutes);
router.use("/uploads", uploadRoutes);
router.use("/grades", gradeRoutes);
router.use("/messages", messageRoutes);
router.use("/notifications", notificationRoutes);
router.use("/reports", reportRoutes);

// Lightweight role-ping endpoints kept from Phase 1 for teacher/student/parent
// so RBAC can still be smoke-tested before their own dashboards get real data.
import { protect, authorize } from "../middleware/auth.js";
router.get("/teacher/ping", protect, authorize("teacher"), (req, res) =>
  res.json({ success: true, message: `Welcome, teacher ${req.user.firstName}` })
);
router.get("/student/ping", protect, authorize("student"), (req, res) =>
  res.json({ success: true, message: `Welcome, student ${req.user.firstName}` })
);
router.get("/parent/ping", protect, authorize("parent"), (req, res) =>
  res.json({ success: true, message: `Welcome, parent ${req.user.firstName}` })
);

export default router;
