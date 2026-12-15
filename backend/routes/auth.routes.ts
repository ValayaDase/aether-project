import { Router } from "express";
import { register, login, currentUser, logout } from "../controllers/auth.controller.js";
import { protect } from "../middleware/auth.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";

const router = Router();

router.post("/register", asyncHandler(register));
router.post("/login", asyncHandler(login));
router.get("/me", protect, asyncHandler(currentUser));
router.post("/logout", protect, logout);

export default router;
