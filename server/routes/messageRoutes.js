import express from "express";
const router = express.Router();
import {
  getContacts,
  getConversations,
  startConversation,
  getMessages,
  sendMessage,
  markConversationRead,
} from "../controllers/messageController.js";
import { protect } from "../middleware/auth.js";
import { requireFeature } from "../middleware/subscription.js";

router.use(protect, requireFeature("messaging"));

router.get("/contacts", getContacts);
router.route("/conversations").get(getConversations).post(startConversation);
router.get("/conversations/:id/messages", getMessages);
router.post("/conversations/:id/messages", sendMessage);
router.put("/conversations/:id/read", markConversationRead);

export default router;
