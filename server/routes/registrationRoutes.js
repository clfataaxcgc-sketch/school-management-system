import express from "express";
import { startRegistration, getRegistration, payRegistration, resendAdminCredentials } from "../controllers/registrationController.js";
import { authLimiter } from "../middleware/rateLimiter.js";

const router = express.Router();

// PUBLIC: a school that is not registered yet has no account. Every route after the first needs the
// secret `x-registration-token` that was returned when the registration was started.
router.post("/", authLimiter, startRegistration);
router.get("/:id", getRegistration);
router.post("/:id/pay", authLimiter, payRegistration);
router.post("/:id/resend-credentials", authLimiter, resendAdminCredentials);

export default router;
