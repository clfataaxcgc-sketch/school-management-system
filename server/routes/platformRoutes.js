import express from "express";
const router = express.Router();
import {
  getPlatformStats,
  getSchools,
  getSchoolById,
  updateSchoolStatus,
} from "../controllers/platformController.js";
import {
  getPlans, updatePlan, listSubscriptions, listPayments, confirmPayment, rejectPayment,
  setSchoolSubscription, suspendSchoolSubscription, resumeSchoolSubscription, reconcileSchoolUsage, getAuditLogs, getAnalytics,
} from "../controllers/platformSubscriptionController.js";
import { listEmailLogs, retryEmailLog, getEmailStats, getEmailQuotas, updateEmailQuota } from "../controllers/platformEmailController.js";
import { listRegistrations, retryActivation } from "../controllers/registrationController.js";
import { protectPlatformOwner, authorize } from "../middleware/auth.js";

// Every route in this file is for the platform owner only.
router.use(protectPlatformOwner, authorize("platform_owner"));

router.get("/stats", getPlatformStats);
router.get("/schools", getSchools);
router.get("/schools/:id", getSchoolById);
router.patch("/schools/:id/status", updateSchoolStatus);

// Subscriptions, plans, payments (platform owner only, all changes are audited)
router.get("/analytics", getAnalytics);
router.get("/plans", getPlans);
router.put("/plans/:id", updatePlan);
router.get("/subscriptions", listSubscriptions);
router.post("/schools/:id/subscription", setSchoolSubscription);
router.post("/schools/:id/subscription/suspend", suspendSchoolSubscription);
router.post("/schools/:id/subscription/resume", resumeSchoolSubscription);
router.post("/schools/:id/usage/reconcile", reconcileSchoolUsage);
router.get("/payments", listPayments);
router.post("/payments/:id/confirm", confirmPayment);
router.post("/payments/:id/reject", rejectPayment);
router.get("/audit-logs", getAuditLogs);

router.get("/registrations", listRegistrations);
router.post("/registrations/:id/retry-activation", retryActivation);

router.get("/email/stats", getEmailStats);
router.get("/email/logs", listEmailLogs);
router.post("/email/logs/:id/retry", retryEmailLog);
router.get("/email/quotas", getEmailQuotas);
router.put("/email/quotas/:planId", updateEmailQuota);

export default router;
