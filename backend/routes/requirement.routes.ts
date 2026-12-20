import { Router } from "express";
import { protect } from "../middleware/auth.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";
import { clarify, createManual, extract, getOne, list, review, validation, graph, syncGraph, history } from "../controllers/requirement.controller.js";

const router = Router();
router.use(protect);
router.post("/:projectId/requirements/extract", asyncHandler(extract));
router.post("/:projectId/requirements/clarify", asyncHandler(clarify));
router.post("/:projectId/requirements/manual", asyncHandler(createManual));
router.get("/:projectId/requirements/validation", asyncHandler(validation));
router.get("/:projectId/requirements/graph", asyncHandler(graph));
router.post("/:projectId/requirements/graph/sync", asyncHandler(syncGraph));
router.get("/:projectId/requirements/:requirementId/history", asyncHandler(history));
router.get("/:projectId/requirements", asyncHandler(list));
router.get("/:projectId/requirements/:requirementId", asyncHandler(getOne));
router.patch("/:projectId/requirements/:requirementId", asyncHandler(review));

export default router;
