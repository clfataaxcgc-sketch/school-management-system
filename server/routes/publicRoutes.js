import express from "express";
const router = express.Router();
import { getPublicPlans, handleWebhook } from "../controllers/publicController.js";

// PUBLIC routes (no login): the pricing page data and the signed payment webhook.
// The webhook is not protected by a user session - handleWebhook verifies the
// HMAC signature of the raw request body before it does anything.
router.get("/plans", getPublicPlans);
router.post("/payments/webhook", handleWebhook);

export default router;
