import "dotenv/config";

const pickEnv = (...names) => {
  for (const name of names) {
    const value = process.env[name]?.trim();

    if (value) {
      return value;
    }
  }

  return undefined;
};

export const config ={
  port: Number(process.env.PORT ?? 3000),
  mongoUri: pickEnv("MONGO_URI"),
  googleApiKey: pickEnv("GEMINI_API_KEY", "GOOGLE_API_KEY"),
  pineconeApiKey: pickEnv("PINECONE_API_KEY"),
  pineconeIndex: pickEnv("PINECONE_INDEX_NAME", "PINECONE_INDEX"),
  pineconeNamespace: pickEnv("PINECONE_NAMESPACE") ?? "default",
  googleModel: pickEnv("GEMINI_MODEL", "GOOGLE_MODEL") ?? "gemini-2.5-flash",
  embeddingModel: pickEnv("EMBEDDING_MODEL") ?? "gemini-embedding-001",
  embeddingDimensions: Number(pickEnv("EMBEDDING_DIMENSIONS") ?? 1024),
  firebase: {
    projectId: pickEnv("FIREBASE_PROJECT_ID"),
    clientEmail: pickEnv("FIREBASE_CLIENT_EMAIL"),
    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  },
};

export function validateConfig() {
  const missing = [];

  if (!config.mongoUri) missing.push("MONGO_URI");
  if (!config.googleApiKey) missing.push("GEMINI_API_KEY");
  if (!config.pineconeApiKey) missing.push("PINECONE_API_KEY");
  if (!config.pineconeIndex) missing.push("PINECONE_INDEX_NAME");
  if (!config.firebase.projectId) missing.push("FIREBASE_PROJECT_ID");
  if (!config.firebase.clientEmail) missing.push("FIREBASE_CLIENT_EMAIL");
  if (!config.firebase.privateKey) missing.push("FIREBASE_PRIVATE_KEY");
  if (!Number.isInteger(config.port) || config.port < 1) {
    throw new Error("PORT must be a positive integer.");
  }
  if (config.mongoUri && (!config.mongoUri.startsWith("mongodb") || config.mongoUri.includes("..."))) {
    throw new Error("A valid MONGO_URI is required in .env");
  }
  if (!Number.isInteger(config.embeddingDimensions) || config.embeddingDimensions < 1) {
    throw new Error("EMBEDDING_DIMENSIONS must be a positive integer.");
  }

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }

}
