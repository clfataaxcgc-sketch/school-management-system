import express from "express";
const router = express.Router();
import { getNotifications, markRead, markAllRead } from "../controllers/notificationController.js";
import { protect } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

router.use(protect, requireFeature("notifications"));

router.get("/", getNotifications);
router.put("/:id/read", markRead);
router.put("/read-all", markAllRead);

export default router;
