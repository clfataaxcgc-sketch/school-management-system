import express from "express";
const router = express.Router();
import { getYears, getActive, createYear, updateYear, activateYear, deactivateYear, deleteYear } from "../controllers/academicYearController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

router.use(protect, requireFeature("academic_years"));

router.get("/", getYears);
router.get("/active", getActive);

router.use(authorize("admin"));
router.post("/", createYear);
router.put("/:id", updateYear);
router.post("/:id/activate", activateYear);
router.post("/:id/deactivate", deactivateYear);
router.delete("/:id", deleteYear);

export default router;
