import express from "express";
const router = express.Router();
import {
  getTimetables, createTimetable, getTimetable, updateTimetable, publishTimetable, unpublishTimetable,
  deleteTimetable, addEntry, updateEntry, deleteEntry,
} from "../controllers/timetableController.js";
import { protect, authorize } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

router.use(protect, requireFeature("timetable"));

// Everyone in the school can read (non-admins only see published timetables, scoped to them)
router.get("/", getTimetables);
router.get("/:id", getTimetable);

// Only the school admin changes timetables
router.post("/", authorize("admin"), createTimetable);
router.put("/:id", authorize("admin"), updateTimetable);
router.post("/:id/publish", authorize("admin"), publishTimetable);
router.post("/:id/unpublish", authorize("admin"), unpublishTimetable);
router.delete("/:id", authorize("admin"), deleteTimetable);
router.post("/:id/entries", authorize("admin"), addEntry);
router.put("/:id/entries/:entryId", authorize("admin"), updateEntry);
router.delete("/:id/entries/:entryId", authorize("admin"), deleteEntry);

export default router;
