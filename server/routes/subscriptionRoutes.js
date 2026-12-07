import express from "express";
const router = express.Router();
import { getMySubscription, checkout, cancel, getPayments, getHistory } from "../controllers/subscriptionController.js";
import { protect, authorize } from "../middleware/auth.js";

// These routes intentionally do NOT require an active subscription: a school
// whose subscription expired must still be able to see it and pay to renew.
router.use(protect);

router.get("/", getMySubscription); // any school role (limited info for non-admins)

router.use(authorize("admin"));
router.post("/checkout", checkout);
router.post("/cancel", cancel);
router.get("/payments", getPayments);
router.get("/history", getHistory);

export default router;
