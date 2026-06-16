import "dotenv/config";
import cors from "cors";
import express from "express";
import {
  connectDatabase,
  disconnectDatabase,
} from "./config/database.js";
import authRoutes from "./routes/auth.routes.js";
import chatRoutes from "./routes/chat.route.js";
import documentRoutes from "./routes/document.routes.js";
import { config, validateConfig } from "./config/rag.js";

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (_req, res) => {
  res.send("Server is running");
});

app.use("/api/auth", authRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/documents", documentRoutes);

app.use((_req, res) => {
  res.status(404).json({ message: "Route not found" });
});

app.use((error, _req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  let status = error.status || error.statusCode || 500;

  if (error instanceof SyntaxError && error.type === "entity.parse.failed") {
    status = 400;
  } else if (error.code?.startsWith("auth/")) {
    status = 401;
  } else if (error.name === "ValidationError") {
    status = 400;
  } else if (error.code === 11000) {
    status = 409;
  }

  if (status >= 500) {
    console.error(error);
  }

  return res.status(status).json({
    message: status >= 500 ? "Internal server error" : error.message,
  });
});

const startServer = async () => {
  try {
    validateConfig();
    await connectDatabase();

    const server = app.listen(config.port, () => {
      console.log(`Server running on port ${config.port}`);
    });

    const shutdown = (signal) => {
      console.log(`${signal} received. Shutting down...`);

      server.close(async () => {
        await disconnectDatabase();
        process.exit(0);
      });
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    console.error("Failed to start server:", error.message);
    process.exitCode = 1;
  }
};

startServer();
