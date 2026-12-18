
import type { Request, Response } from "express";

import {
  storeDocumentChunks,
  searchSimilarChunks
} from "../services/documentChunk.service.js";
import { HttpError } from "../utils/http-error.js";

// Store document chunks
export const saveDocumentChunks = async (
  req: Request,
  res: Response
) => {
  try {
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const { projectId, documentId, chunks } = req.body;

    if (!projectId || !documentId || !Array.isArray(chunks)) {
      return res.status(400).json({
        success: false,
        message: "projectId, documentId and chunks are required"
      });
    }

    const result = await storeDocumentChunks(
      projectId,
      documentId,
      userId,
      chunks
    );

    return res.status(201).json({
      success: true,
      ...result
    });

  } catch (error) {
    console.error("Save chunks error:", error);

    const statusCode = error instanceof HttpError ? error.statusCode : 500;
    return res.status(statusCode).json({
      success: false,
      message: error instanceof Error
        ? error.message
        : "Failed to save document chunks"
    });
  }
};


// Search similar document chunks
export const searchChunks = async (
  req: Request,
  res: Response
) => {
  try {
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const {
      projectId,
      queryEmbedding,
      topK = 5
    } = req.body;

    if (!projectId || !Array.isArray(queryEmbedding)) {
      return res.status(400).json({
        success: false,
        message: "projectId and queryEmbedding are required"
      });
    }

    const results = await searchSimilarChunks(
      projectId,
      userId,
      queryEmbedding,
      topK
    );

    return res.status(200).json({
      success: true,
      totalResults: results.length,
      results
    });

  } catch (error) {
    console.error("Vector search error:", error);

    const statusCode = error instanceof HttpError ? error.statusCode : 500;
    return res.status(statusCode).json({
      success: false,
      message: error instanceof Error
        ? error.message
        : "Vector search failed"
    });
  }
};
