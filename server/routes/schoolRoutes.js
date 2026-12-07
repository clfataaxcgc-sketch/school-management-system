import express from "express";
const router = express.Router();
import { registerSchool, getMySchool, updateMySchool } from "../controllers/schoolController.js";
import { protect, authorize } from "../middleware/auth.js";
import { authLimiter } from "../middleware/rateLimiter.js";

// Public route: a new school signs up. authLimiter slows down bots.
router.post("/register", authLimiter, registerSchool);

// Private routes: the school of the logged-in user (taken from the token, not the url)
router.get("/me", protect, getMySchool);
router.put("/me", protect, authorize("admin"), updateMySchool);

export default router;
