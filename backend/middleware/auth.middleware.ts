
import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { HttpError } from "../utils/http-error.js";

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export const protect = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    next(new HttpError(401, "Authentication token required"));
    return;
  }

  const token = authHeader.slice("Bearer ".length);
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    next(new Error("JWT_SECRET is missing"));
    return;
  }

  try {
    const decoded = jwt.verify(token, secret);
    if (typeof decoded === "string" || typeof decoded.userId !== "string") {
      throw new Error("Invalid token payload");
    }
    req.userId = decoded.userId;
    next();
  } catch {
    next(new HttpError(401, "Invalid or expired token"));
  }
};
