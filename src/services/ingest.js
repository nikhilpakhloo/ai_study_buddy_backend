import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { PineconeStore } from "@langchain/pinecone";

import { embeddings } from "./embedding.js";
import { pineconeIndex } from "./pinecone.service.js";
import { config, validateConfig } from "../config/rag.js";

const filePath = "data/think-and-grow-rich-napoleon-hill.pdf";

async function ingestPDF() {
  validateConfig();

  const loader = new PDFLoader(filePath);

  const docs = await loader.load();

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1000,
    chunkOverlap: 200,
  });

  const splitDocs = await splitter.splitDocuments(docs);

  await PineconeStore.fromDocuments(splitDocs, embeddings, {
    pineconeIndex,
    namespace: config.pineconeNamespace,
  });

  console.log(`Uploaded ${splitDocs.length} chunks to Pinecone successfully.`);
}

ingestPDF().catch((error) => {
  console.error("Unable to ingest the PDF:", error.message);
  process.exitCode = 1;
});
