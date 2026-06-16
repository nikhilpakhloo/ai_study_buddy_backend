import { Pinecone } from "@pinecone-database/pinecone";
import { config } from "../config/rag.js";

const pinecone = new Pinecone({ apiKey: config.pineconeApiKey });

export const pineconeIndex = pinecone.Index(config.pineconeIndex);
