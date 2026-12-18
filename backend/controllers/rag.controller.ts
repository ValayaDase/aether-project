import type { Request, Response } from "express";
import { z } from "zod";
import { getProjectById } from "../services/project.service.js";
import { askProjectDocuments } from "../services/rag.service.js";
import { HttpError } from "../utils/http-error.js";

export async function ask(req: Request, res: Response) {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  const projectId = req.params.projectId;
  if (typeof projectId !== "string") throw new HttpError(400, "Invalid project ID");
  await getProjectById(projectId, req.userId);
  const body = z.object({ question: z.string().trim().min(1).max(4000) }).safeParse(req.body);
  if (!body.success) throw new HttpError(400, "Enter a question (up to 4,000 characters)");
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) throw new HttpError(401, "Authentication token required");
  const result = await askProjectDocuments(projectId, body.data.question, authorization);
  res.json({ success: true, data: result });
}
