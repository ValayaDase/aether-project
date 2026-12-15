import type { ErrorRequestHandler } from "express";
import { HttpError } from "../utils/http-error.js";
import multer from "multer";

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.statusCode).json({ success: false, message: error.message });
    return;
  }

  if (error instanceof SyntaxError && (error as SyntaxError & { status?: number }).status === 400) {
    res.status(400).json({ success: false, message: "Request body must be valid JSON" });
    return;
  }

  if (error?.status === 413 || error?.type === "entity.too.large") {
    res.status(413).json({ success: false, message: "Request payload is too large" });
    return;
  }

  if (error?.name === "ValidationError") {
    res.status(400).json({ success: false, message: error.message });
    return;
  }

  if (error?.code === 11000) {
    res.status(409).json({ success: false, message: "A record with that value already exists" });
    return;
  }

  if (error instanceof multer.MulterError) {
    const statusCode = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    const message = error.code === "LIMIT_FILE_SIZE"
      ? "File size must be 10 MB or less"
      : "The uploaded file could not be accepted";
    res.status(statusCode).json({ success: false, message });
    return;
  }

  console.error(error);
  res.status(500).json({ success: false, message: "Internal server error" });
};
