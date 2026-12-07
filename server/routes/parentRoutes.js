import express from "express";
const router = express.Router();
import {
  createParent,
  getParents,
  getParentById,
  updateParent,
  updateParentChildren,
  deleteParent,
  getMyParentProfile,
} from "../controllers/parentController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireActiveSubscription } from "../middleware/subscription.js";

router.use(protect, requireActiveSubscription);

// Self-service route: a parent fetching their own profile/children
router.get("/me", authorize("parent"), getMyParentProfile);

// Everything else is admin-only
router.use(authorize("admin"));
router.route("/").get(getParents).post(createParent);
router.route("/:id").get(getParentById).put(updateParent).delete(deleteParent);
router.put("/:id/children", updateParentChildren);

export default router;
