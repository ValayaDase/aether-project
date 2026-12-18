
import { Router } from "express";

import { protect } from "../middleware/auth.middleware.js";

import {
  create,
  finishSetup,
  getAll,
  getOne,
  update,
  remove,
  members,
  addMember,
  updateMember,
  deleteMember
} from "../controllers/project.controller.js";
import { asyncHandler } from "../utils/async-handler.js";

const router = Router();

// All routes require authentication
router.use(protect);

router.post("/", asyncHandler(create));
router.get("/", asyncHandler(getAll));
router.post("/:projectId/complete-setup", asyncHandler(finishSetup));
router.get("/:projectId/members", asyncHandler(members));
router.post("/:projectId/members", asyncHandler(addMember));
router.patch("/:projectId/members/:memberId", asyncHandler(updateMember));
router.delete("/:projectId/members/:memberId", asyncHandler(deleteMember));
router.get("/:projectId", asyncHandler(getOne));
router.put("/:projectId", asyncHandler(update));
router.patch("/:projectId", asyncHandler(update));
router.delete("/:projectId", asyncHandler(remove));

export default router;
