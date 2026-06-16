import fs from "fs/promises";
import { PineconeStore } from "@langchain/pinecone";
import { embeddings } from "../config/embeddings.js";
import { pineconeIndex } from "../services/pinecone.service.js";
import { loadPdf } from "../utils/loadPdf.js";
import { splitDocs } from "../utils/splitDocs.js";
import { getAuthenticatedUser } from "./chat.controller.js";

export const uploadDocument = async (req, res) => {
  const cleanupUpload = async () => {
    if (!req.file?.path) {
      return;
    }

    await fs.rm(req.file.path, { force: true });
  };

  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "PDF file is required",
      });
    }
    

    const filePath = req.file.path;
    const fileName = req.file.originalname;
    const userId = req.auth.uid;
   const user = await getAuthenticatedUser(req.auth.uid);
    

    // 1. Load PDF
    const docs = await loadPdf(filePath);

    // 2. Split PDF into chunks
    const chunks = await splitDocs(docs);

    // 3. Enrich chunks with metadata
    const enrichedChunks = chunks.map((chunk, index) => {
      chunk.metadata = {
        ...chunk.metadata,
        fileName,
        userId: user._id.toString(),
        chunkIndex: index,
      };
      return chunk;
    });

    // 4. Store vectors in Pinecone using PineconeStore and user namespace
    await PineconeStore.fromDocuments(enrichedChunks, embeddings, {
      pineconeIndex,
      namespace: userId,
    });

    // 5. Delete local uploaded file after processing
    await cleanupUpload();

    return res.status(200).json({
      success: true,
      message: "PDF uploaded and stored in Pinecone successfully",
      totalChunks: chunks.length,
      fileName,
    });
  } catch (error) {
    console.error("Upload document error:", error);

    // Cleanup file if it exists
    await cleanupUpload();

    return res.status(500).json({
      success: false,
      message: "Failed to upload document",
      error: error.message,
    });
  }
};
