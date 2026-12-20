import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import multer from "multer";
import { HttpError } from "../utils/http-error.js";

export const documentUploadDirectory = path.join(process.cwd(), "uploads", "documents");
fs.mkdirSync(documentUploadDirectory, { recursive: true });

const allowedTypes = new Map([
  [".pdf", new Set(["application/pdf", "application/octet-stream"])],
  [".docx", new Set(["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/octet-stream", "application/zip"])],
  [".txt", new Set(["text/plain", "application/octet-stream"])],
  [".md", new Set(["text/markdown", "text/x-markdown", "text/plain", "application/octet-stream"]) ]
]);

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, documentUploadDirectory),
  filename: (_req, file, callback) => callback(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
});

export const uploadDocumentFile = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const mimeTypes = allowedTypes.get(extension);
    if (!mimeTypes || !mimeTypes.has(file.mimetype)) {
      callback(new HttpError(400, "Upload a PDF, DOCX, TXT, or Markdown file"));
      return;
    }
    callback(null, true);
  }
});
