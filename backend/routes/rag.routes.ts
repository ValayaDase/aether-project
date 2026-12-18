import { Router } from "express";
import { ask } from "../controllers/rag.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

const router = Router();
router.use(protect);
router.post("/:projectId/rag/ask", asyncHandler(ask));

export default router;
