import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import type { Request, Response } from "express";
import DocumentModel from "../models/Document.js";
import { documentUploadDirectory } from "../middleware/upload.middleware.js";
import { extractDocumentText } from "../services/document-parser.service.js";
import { HttpError } from "../utils/http-error.js";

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
  try {
    const extractedText = await extractDocumentText(file.path, fileType);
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
    throw new HttpError(400, "The file could not be read. Check that it is a valid document.");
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

  await fs.unlink(path.join(documentUploadDirectory, document.storageName)).catch(() => undefined);
  await document.deleteOne();
  res.json({ success: true, message: "Document deleted" });
}
