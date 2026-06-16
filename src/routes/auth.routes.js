import express from "express";
import {
  getCurrentUser,
  googleLogin,
} from "../controllers/auth.controller.js";
import { requireGoogleAuth } from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/social-login", googleLogin);
router.get("/me", requireGoogleAuth, getCurrentUser);

export default router;
