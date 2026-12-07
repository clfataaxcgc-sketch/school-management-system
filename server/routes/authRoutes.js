import express from "express";
const router = express.Router();
import {
  login,
  logout,
  getMe,
  updateProfile,
  changePassword,
  forgotPassword,
  resetPassword,
} from "../controllers/authController.js";
import { protectAnyUser, requirePasswordChanged } from "../middleware/auth.js";
import { authLimiter } from "../middleware/rateLimiter.js";

router.post("/login", authLimiter, login);
router.post("/logout", protectAnyUser, logout);
router.get("/me", protectAnyUser, getMe);
router.put("/profile", protectAnyUser, requirePasswordChanged, updateProfile);
router.put("/change-password", protectAnyUser, changePassword);
router.post("/forgot-password", authLimiter, forgotPassword);
router.put("/reset-password/:token", authLimiter, resetPassword);

export default router;
