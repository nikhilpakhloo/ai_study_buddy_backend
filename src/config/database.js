import mongoose from "mongoose";
import { config } from "./rag.js";

export const connectDatabase = async () => {
  await mongoose.connect(config.mongoUri);
  console.log("Connected to MongoDB");
};

export const disconnectDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};
