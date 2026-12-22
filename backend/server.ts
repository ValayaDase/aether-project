import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import connectDB from "./config/database.js";
import neo4jDriver from "./config/neo4j.js";
import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./routes/auth.routes.js";
import projectRoutes from "./routes/project.routes.js";
import documentRoutes from "./routes/document.routes.js";
import { errorHandler } from "./middleware/error.middleware.js";
import documentChunkRoutes from "./routes/documentChunk.routes.js";
import { prepareDocumentChunkStorage } from "./services/documentChunk.service.js";
import requirementRoutes from "./routes/requirement.routes.js";
import ragRoutes from "./routes/rag.routes.js";

import githubRoutes from "./routes/github.routes.js";

const app = express();

app.use(helmet());
app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
app.use(express.json({ limit: "1mb" }));

app.use("/api/github", githubRoutes);
app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/projects", documentRoutes);
app.use("/api/projects", requirementRoutes);
app.use("/api/projects", ragRoutes);
app.use("/api/document-chunks", documentChunkRoutes);

app.use((_req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});
app.use(errorHandler);

async function startServer() {
  await connectDB();
  await prepareDocumentChunkStorage();
  try {
    await neo4jDriver.verifyConnectivity();
    console.log("Neo4j connected");
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
    if (code === "Neo.ClientError.Security.Unauthorized") {
      console.error("Neo4j authentication failed. Check NEO4J_USERNAME and NEO4J_PASSWORD in backend/.env.");
    } else {
      console.error(`Neo4j connection failed${code ? ` (${code})` : ""}. Check the URI, network and TLS certificate trust.`);
    }
  }

  const server = app.listen(env.PORT, () => {
    console.log(`Aether API is running at http://localhost:${env.PORT}`);
  });

  const closeServer = () => {
    server.close(() => {
      void neo4jDriver.close().finally(() => process.exit(0));
    });
  };
  process.once("SIGINT", closeServer);
  process.once("SIGTERM", closeServer);
}

startServer().catch(async (error: unknown) => {
  console.error("Backend startup failed. Check database credentials and connectivity.", error);
  await neo4jDriver.close().catch(() => undefined);
  process.exitCode = 1;
});
