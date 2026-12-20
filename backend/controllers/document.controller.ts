import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import type { Request, Response } from "express";
import DocumentModel from "../models/Document.js";
import { documentUploadDirectory } from "../middleware/upload.middleware.js";
import { extractDocumentText } from "../services/document-parser.service.js";
import { HttpError } from "../utils/http-error.js";
import { indexProjectDocument } from "../services/documentChunk.service.js";
import DocumentChunkModel from "../models/DocumentChunk.js";
import RequirementModel from "../models/Requirement.js";
import RequirementExtractionModel from "../models/RequirementExtraction.js";

function param(req: Request, name: string) {
  const value = req.params[name];
  if (typeof value !== "string") throw new HttpError(400, `Invalid ${name}`);
  return value;
}

export async function uploadDocument(req: Request, res: Response) {
  const file = req.file;
  if (!file) throw new HttpError(400, "Choose a document to upload");
  if (!req.userId) {
    await fs.unlink(file.path).catch(() => undefined);
    throw new HttpError(401, "Sign in to continue");
  }

  const fileType = path.extname(file.originalname).slice(1).toLowerCase();
  if (!["pdf", "docx", "txt", "md"].includes(fileType)) {
    await fs.unlink(file.path).catch(() => undefined);
    throw new HttpError(400, "Upload a PDF, DOCX, TXT, or Markdown file");
  }
  let extractedText: string;
  try {
    extractedText = await extractDocumentText(file.path, fileType);
  } catch {
    await fs.unlink(file.path).catch(() => undefined);
    throw new HttpError(400, "The file could not be read. Check that it is a valid document.");
  }
  try {
    const document = await DocumentModel.create({
      projectId: new mongoose.Types.ObjectId(param(req, "projectId")),
      uploadedBy: new mongoose.Types.ObjectId(req.userId),
      originalName: path.basename(file.originalname),
      storageName: file.filename,
      fileType: fileType as "pdf" | "docx" | "txt" | "md",
      mimeType: file.mimetype,
      fileSize: file.size,
      extractedText,
      sourceMetadata: {
        extension: `.${fileType}`,
        charactersExtracted: extractedText.length,
        extractedAt: new Date()
      }
    });

    res.status(201).json({ success: true, data: document });
  } catch (error) {
    await fs.unlink(file.path).catch(() => undefined);
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, "The document could not be saved. Check the database connection and retry.");
  }
}

export async function listDocuments(req: Request, res: Response) {
  const documents = await DocumentModel.find({ projectId: param(req, "projectId") })
    .select("-extractedText -storageName")
    .sort({ createdAt: -1 });
  res.json({ success: true, data: documents });
}

export async function getDocument(req: Request, res: Response) {
  const documentId = param(req, "documentId");
  if (!mongoose.isValidObjectId(documentId)) throw new HttpError(400, "Invalid document ID");
  const document = await DocumentModel.findOne({ _id: documentId, projectId: param(req, "projectId") })
    .select("-storageName");
  if (!document) throw new HttpError(404, "Document not found");
  res.json({ success: true, data: document });
}

export async function deleteDocument(req: Request, res: Response) {
  const documentId = param(req, "documentId");
  if (!mongoose.isValidObjectId(documentId)) throw new HttpError(400, "Invalid document ID");
  const document = await DocumentModel.findOne({ _id: documentId, projectId: param(req, "projectId") });
  if (!document) throw new HttpError(404, "Document not found");

  const affectedExtractions = await RequirementExtractionModel.find({ documentIds: document._id });
  const removedRequirements = await RequirementModel.find({ documentId: document._id }).select("extractionId requirementId").lean();
  const removedRequirementIds = new Set(removedRequirements.map((requirement) => requirement.requirementId));
  await RequirementModel.deleteMany({ documentId: document._id });
  await DocumentChunkModel.deleteMany({ documentId: document._id });
  for (const extraction of affectedExtractions) {
    const sourceNames = extraction.documentIds.map((id, index) => ({ id: String(id), name: extraction.documentNames[index] }));
    const remainingSources = sourceNames.filter((source) => source.id !== String(document._id));
    if (!remainingSources.length) {
      await RequirementModel.deleteMany({ extractionId: extraction.extractionId });
      await extraction.deleteOne();
      continue;
    }
    extraction.documentIds = remainingSources.map((source) => new mongoose.Types.ObjectId(source.id)) as typeof extraction.documentIds;
    extraction.documentNames = remainingSources.map((source) => source.name).filter((name): name is string => Boolean(name));
    extraction.otherStatements = extraction.otherStatements.filter(
      (statement) => statement?.source?.documentId !== String(document._id)
    );
    extraction.requirementCount = await RequirementModel.countDocuments({ extractionId: extraction.extractionId });
    await extraction.save();
  }
  const survivingRequirements = await RequirementModel.find({
    extractionId: { $in: removedRequirements.map((requirement) => requirement.extractionId) }
  });
  for (const requirement of survivingRequirements) {
    requirement.issues = requirement.issues.filter(
      (issue) => !issue?.relatedRequirementIds?.some((id: string) => removedRequirementIds.has(id))
    );
    await requirement.save();
  }
  await fs.unlink(path.join(documentUploadDirectory, document.storageName)).catch(() => undefined);
  await document.deleteOne();
  res.json({ success: true, message: "Document deleted" });
}

export async function indexDocument(req: Request, res: Response) {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  const result = await indexProjectDocument(param(req, "projectId"), param(req, "documentId"), req.userId);
  res.json({ success: true, data: result });
}
