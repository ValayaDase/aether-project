import { Router } from "express";
import { protect } from "../middleware/auth.middleware.js";
import { uploadDocumentFile } from "../middleware/upload.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";
import { HttpError } from "../utils/http-error.js";
import { getProjectById } from "../services/project.service.js";
import { deleteDocument, getDocument, indexDocument, listDocuments, uploadDocument } from "../controllers/document.controller.js";

const router = Router();

router.use(protect);
router.use("/:projectId/documents", asyncHandler(async (req, _res, next) => {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  await getProjectById(req.params.projectId as string, req.userId);
  next();
}));

router.post("/:projectId/documents", uploadDocumentFile.single("file"), asyncHandler(uploadDocument));
router.get("/:projectId/documents", asyncHandler(listDocuments));
router.get("/:projectId/documents/:documentId", asyncHandler(getDocument));
router.post("/:projectId/documents/:documentId/index", asyncHandler(indexDocument));
router.delete("/:projectId/documents/:documentId", asyncHandler(deleteDocument));

export default router;
