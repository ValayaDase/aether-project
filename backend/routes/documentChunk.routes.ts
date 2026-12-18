
import { Router } from "express";

import { protect } from "../middleware/auth.middleware.js";

import {
  saveDocumentChunks,
  searchChunks
} from "../controllers/documentChunk.controller.js";

const router = Router();

router.use(protect);

router.post("/store", saveDocumentChunks);

router.post("/search", searchChunks);

export default router;
