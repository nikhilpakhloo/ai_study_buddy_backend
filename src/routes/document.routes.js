import express from "express";
import { upload } from "../middleware/upload.middleware.js";
import { uploadDocument } from "../controllers/document.controller.js";
import { requireGoogleAuth } from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/upload", requireGoogleAuth, upload.single("pdf"), uploadDocument);

export default router;
