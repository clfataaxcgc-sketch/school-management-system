import express from "express";
const router = express.Router();
import {
  getDashboardStats,
  getRecentRegistrations,
  getUserGrowth,
  getActivity,
} from "../controllers/adminController.js";
import { resendUserCredentials } from "../controllers/emailController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

// Every route in this file is admin-only
router.use(protect, authorize("admin"), requireFeature("admin_dashboard"));

router.get("/stats", getDashboardStats);
router.get("/recent-registrations", getRecentRegistrations);
router.get("/user-growth", getUserGrowth);
router.get("/activity", getActivity);

router.post("/users/:userId/resend-credentials", resendUserCredentials);

export default router;
