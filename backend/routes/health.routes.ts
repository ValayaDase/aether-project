import { Router } from "express";
import mongoose from "mongoose";
import neo4jDriver from "../config/neo4j.js";
import { getAiServiceHealth } from "../services/ai-service.client.js";

const router = Router();

// Backend health
router.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Aether API is running"
  });
});

// MongoDB health
router.get("/mongodb", (req, res) => {
  const connected = mongoose.connection.readyState === 1;

  res.status(connected ? 200 : 503).json({
    success: connected,
    database: "MongoDB",
    status: connected ? "Connected" : "Disconnected"
  });
});

// Neo4j health
router.get("/neo4j", async (req, res) => {
  try {
    await neo4jDriver.verifyConnectivity();

    res.status(200).json({
      success: true,
      database: "Neo4j",
      status: "Connected"
    });
  } catch (error) {
    res.status(503).json({
      success: false,
      database: "Neo4j",
      status: "Disconnected"
    });
  }
});

router.get("/ai-service", async (_req, res) => {
  try {
    const data = await getAiServiceHealth();
    res.status(200).json({ success: true, data });
  } catch (error) {
    res.status(502).json({
      success: false,
      message: error instanceof Error ? error.message : "AI service is unavailable"
    });
  }
});

export default router;
