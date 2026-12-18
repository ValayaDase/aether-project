import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import DocumentChunk from "../models/DocumentChunk.js";
import DocumentModel from "../models/Document.js";
import ProjectMember from "../models/ProjectMember.js";
import { HttpError } from "../utils/http-error.js";
import fs from "node:fs/promises";
import path from "node:path";
import { documentUploadDirectory } from "../middleware/upload.middleware.js";
import { requestDocumentChunking } from "./ai-service.client.js";

interface ChunkInput {
  chunkIndex: number;
  text: string;
  embedding: number[];
}

/**
 * Migrate the old unique index and mark existing chunks as the active generation.
 * This runs once at backend startup, before requests are accepted.
 */
export async function prepareDocumentChunkStorage() {
  const indexes = await DocumentChunk.collection.indexes().catch((error: { code?: number }) => {
    if (error.code === 26) return [];
    throw error;
  });
  const oldUniqueIndex = indexes.find((index) =>
    index.unique === true &&
    Object.keys(index.key ?? {}).join(",") === "documentId,chunkIndex"
  );

  if (oldUniqueIndex?.name) {
    await DocumentChunk.collection.dropIndex(oldUniqueIndex.name);
  }

  const legacyDocumentIds = await DocumentChunk.distinct("documentId", {
    generation: { $exists: false }
  });

  for (const documentId of legacyDocumentIds) {
    const document = await DocumentModel.findById(documentId).select("activeChunkGeneration");
    if (!document) {
      await DocumentChunk.deleteMany({ documentId, generation: { $exists: false } });
      continue;
    }

    if (document.activeChunkGeneration) {
      // A newer generation is already active, so these are leftovers from an older run.
      await DocumentChunk.deleteMany({ documentId, generation: { $exists: false } });
      continue;
    }

    const legacyGeneration = `legacy-${String(documentId)}`;
    await DocumentChunk.updateMany(
      { documentId, generation: { $exists: false } },
      { $set: { generation: legacyGeneration } }
    );
    await DocumentModel.updateOne(
      { _id: documentId, activeChunkGeneration: null },
      { $set: { activeChunkGeneration: legacyGeneration } }
    );
  }

  await DocumentChunk.collection.createIndex(
    { documentId: 1, generation: 1, chunkIndex: 1 },
    { unique: true, name: "documentId_1_generation_1_chunkIndex_1" }
  );
}

export async function indexProjectDocument(projectId: string, documentId: string, userId: string) {
  if (!mongoose.isValidObjectId(projectId) || !mongoose.isValidObjectId(documentId)) {
    throw new HttpError(400, "Invalid project or document ID");
  }
  const document = await DocumentModel.findOne({ _id: documentId, projectId });
  if (!document) throw new HttpError(404, "Document not found in this project");
  if (!process.env.AI_INTERNAL_API_KEY) throw new HttpError(503, "AI service is not configured");

  const filePath = path.join(documentUploadDirectory, path.basename(document.storageName));
  const fileBytes = await fs.readFile(filePath).catch(() => {
    throw new HttpError(404, "Original document file is missing. Upload it again to index it.");
  });
  const form = new FormData();
  form.set("document_id", String(document._id));
  form.set("document_name", document.originalName);
  form.set("file", new Blob([fileBytes], { type: document.mimeType }), document.originalName);

  let result: { documentId?: string; chunks?: ChunkInput[] };
  try {
    result = await requestDocumentChunking(form) as { documentId?: string; chunks?: ChunkInput[] };
  } catch {
    throw new HttpError(502, "Could not prepare document embeddings. Check that the AI service is running.");
  }
  if (result.documentId !== String(document._id) || !Array.isArray(result.chunks) || !result.chunks.length) {
    throw new HttpError(422, "No searchable text could be indexed from this document");
  }

  const stored = await storeDocumentChunks(projectId, documentId, userId, result.chunks);
  return { ...stored, documentName: document.originalName, indexedAt: new Date() };
}

export const storeDocumentChunks = async (
  projectId: string,
  documentId: string,
  userId: string,
  chunks: ChunkInput[]
) => {
  if (
    !mongoose.isValidObjectId(projectId) ||
    !mongoose.isValidObjectId(documentId) ||
    !mongoose.isValidObjectId(userId)
  ) {
    throw new HttpError(400, "Invalid project, document or user ID");
  }

  const membership = await ProjectMember.findOne({ projectId, userId });
  if (!membership) throw new HttpError(404, "Project not found");

  const document = await DocumentModel.findOne({ _id: documentId, projectId });
  if (!document) throw new HttpError(404, "Document not found in this project");
  if (!chunks.length) throw new HttpError(400, "No chunks provided");

  const seenIndexes = new Set<number>();
  for (const chunk of chunks) {
    if (!Number.isInteger(chunk.chunkIndex) || chunk.chunkIndex < 0) {
      throw new HttpError(400, "Chunk indexes must be non-negative integers");
    }
    if (seenIndexes.has(chunk.chunkIndex)) {
      throw new HttpError(400, "Chunk indexes must be unique in one request");
    }
    seenIndexes.add(chunk.chunkIndex);

    if (!chunk.text.trim()) throw new HttpError(400, "Chunk text cannot be empty");
    if (!Array.isArray(chunk.embedding) || chunk.embedding.length !== 384) {
      throw new HttpError(400, "Embedding must contain 384 dimensions");
    }
    if (!chunk.embedding.every(Number.isFinite)) {
      throw new HttpError(400, "Embedding contains invalid numbers");
    }
  }

  const previousGeneration = document.activeChunkGeneration ?? null;
  const nextGeneration = randomUUID();
  const chunkDocuments = chunks.map((chunk) => ({
    projectId: new mongoose.Types.ObjectId(projectId),
    documentId: new mongoose.Types.ObjectId(documentId),
    generation: nextGeneration,
    chunkIndex: chunk.chunkIndex,
    text: chunk.text,
    embedding: chunk.embedding
  }));

  // Write a complete hidden generation first. Search still reads the old generation.
  try {
    await DocumentChunk.insertMany(chunkDocuments, { ordered: true });
  } catch (error) {
    await DocumentChunk.deleteMany({ documentId, generation: nextGeneration });
    throw error;
  }

  // This single-document update is the atomic point where the new generation becomes active.
  const swapResult = await DocumentModel.updateOne(
    { _id: documentId, projectId, activeChunkGeneration: previousGeneration },
    { $set: { activeChunkGeneration: nextGeneration } }
  );

  if (swapResult.modifiedCount !== 1) {
    await DocumentChunk.deleteMany({ documentId, generation: nextGeneration });
    throw new HttpError(409, "Another chunk replacement finished first. Retry this request.");
  }

  let oldChunksRemoved = true;
  if (previousGeneration) {
    try {
      // Delete only the generation this request replaced, never a newer concurrent generation.
      await DocumentChunk.deleteMany({ documentId, generation: previousGeneration });
    } catch (error) {
      oldChunksRemoved = false;
      console.error("Old chunk generation cleanup failed:", error);
    }
  }

  return {
    documentId,
    totalChunks: chunks.length,
    generation: nextGeneration,
    oldChunksRemoved,
    message: "Document chunks stored successfully"
  };
};

export const searchSimilarChunks = async (
  projectId: string,
  userId: string,
  queryEmbedding: number[],
  topK: number = 5
) => {
  if (!mongoose.isValidObjectId(projectId) || !mongoose.isValidObjectId(userId)) {
    throw new HttpError(400, "Invalid project or user ID");
  }
  if (
    !Array.isArray(queryEmbedding) ||
    queryEmbedding.length !== 384 ||
    !queryEmbedding.every(Number.isFinite)
  ) {
    throw new HttpError(400, "Invalid query embedding");
  }
  if (!Number.isInteger(topK) || topK <= 0 || topK > 50) {
    throw new HttpError(400, "topK must be an integer between 1 and 50");
  }

  const membership = await ProjectMember.findOne({ projectId, userId });
  if (!membership) throw new HttpError(404, "Project not found");

  const projectObjectId = new mongoose.Types.ObjectId(projectId);
  const activeGenerations = await DocumentModel.distinct("activeChunkGeneration", {
    projectId: projectObjectId,
    activeChunkGeneration: { $type: "string" }
  });
  if (!activeGenerations.length) return [];

  const results = await DocumentChunk.aggregate([
    {
      $vectorSearch: {
        index: "document_chunks_vector_index",
        path: "embedding",
        queryVector: queryEmbedding,
        numCandidates: Math.max(topK * 20, 100),
        limit: topK,
        filter: {
          $and: [
            { projectId: { $eq: projectObjectId } },
            { generation: { $in: activeGenerations } }
          ]
        }
      }
    },
    {
      $project: {
        projectId: 1,
        documentId: 1,
        chunkIndex: 1,
        text: 1,
        similarity: { $meta: "vectorSearchScore" }
      }
    },
  ]);

  return results;
};
