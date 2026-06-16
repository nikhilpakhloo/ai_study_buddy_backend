import { GoogleGenerativeAI } from "@google/generative-ai";

import { config } from "../config/rag.js";

const googleAI = new GoogleGenerativeAI(config.googleApiKey);
const model = googleAI.getGenerativeModel({ model: config.embeddingModel });

function embeddingRequest(text, taskType) {
  return {
    content: { parts: [{ text }] },
    taskType,
    outputDimensionality: config.embeddingDimensions,
  };
}

export const embeddings = {
  async embedQuery(question) {
    const result = await model.embedContent(
      embeddingRequest(question, "RETRIEVAL_QUERY"),
    );

    return result.embedding.values;
  },

  async embedDocuments(documents) {
    const result = await model.batchEmbedContents({
      requests: documents.map((document) =>
        embeddingRequest(document, "RETRIEVAL_DOCUMENT"),
      ),
    });

    return result.embeddings.map((embedding) => embedding.values);
  },
};
