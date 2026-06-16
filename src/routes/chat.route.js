import express from "express";
import {
  createConversation,
  sendMessage,
  getConversations,
  getMessagesByConversation,
  streamMessage,
  askRagQuestion
} from "../controllers/chat.controller.js";
import { requireGoogleAuth } from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(requireGoogleAuth);

router.post("/conversation", createConversation);
router.post("/message", sendMessage);
router.get("/conversations", getConversations);
router.get(
  "/conversation/:conversationId/messages",
  getMessagesByConversation
);
router.post("/stream", streamMessage);
router.post("/ask-rag", askRagQuestion);

export default router;
