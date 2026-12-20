import type { Request, Response } from "express";
import { z } from "zod";
import { HttpError } from "../utils/http-error.js";
import { createManualRequirement, extractProjectRequirements, getProjectRequirement, listProjectRequirements } from "../services/requirement.service.js";
import { projectGraph, projectValidation, requirementHistory, syncProjectGraph, updateReviewedRequirement } from "../services/requirement-review.service.js";
import { getProjectById } from "../services/project.service.js";
import { findProjectClarifications } from "../services/project-clarification.service.js";

const extractSchema = z.object({ documentIds: z.array(z.string()).min(1).max(10) });

function param(req: Request, key: string) {
  const value = req.params[key];
  if (typeof value !== "string") throw new HttpError(400, `Invalid ${key}`);
  return value;
}

export async function extract(req: Request, res: Response) {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  const projectId = param(req, "projectId");
  await getProjectById(projectId, req.userId);
  const parsed = extractSchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Provide between 1 and 10 document IDs");
  const result = await extractProjectRequirements(projectId, req.userId, parsed.data.documentIds);
  res.status(201).json({ success: true, data: result });
}

export async function list(req: Request, res: Response) {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  const projectId = param(req, "projectId");
  await getProjectById(projectId, req.userId);
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  if (status && !["pending_review", "accepted", "rejected"].includes(status)) {
    throw new HttpError(400, "Invalid requirement status");
  }
  const documentId = typeof req.query.documentId === "string" ? req.query.documentId : undefined;
  const requirements = await listProjectRequirements(projectId, {
    ...(status ? { status } : {}),
    ...(documentId ? { documentId } : {})
  });
  res.json({ success: true, data: requirements });
}

export async function getOne(req: Request, res: Response) {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  const projectId = param(req, "projectId");
  await getProjectById(projectId, req.userId);
  const requirement = await getProjectRequirement(projectId, param(req, "requirementId"));
  res.json({ success: true, data: requirement });
}

export async function review(req: Request, res: Response) {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  const projectId = param(req, "projectId");
  await getProjectById(projectId, req.userId);
  const body = z.object({
    description: z.string().trim().min(1).max(2000).optional(),
    requirementType: z.enum(["Functional", "Non-Functional", "Business"]).optional(),
    primaryCategory: z.enum([
      "Functional Requirements", "Non-Functional Requirements", "Security Requirements", "Performance Requirements",
      "Scalability Requirements", "Reliability and Availability Requirements", "Usability and Accessibility Requirements",
      "Compatibility Requirements", "Data and Privacy Requirements", "Compliance Requirements", "Integration Requirements",
      "Business Requirements"
    ]).optional(),
    priority: z.enum(["Critical", "High", "Medium", "Low", "Unknown"]).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    links: z.array(z.object({
      targetId: z.string().regex(/^[a-f\d]{24}$/i),
      type: z.enum(["depends_on", "related_to", "conflicts_with"])
    }).strict()).max(100).optional(),
    status: z.enum(["pending_review", "accepted", "rejected"]).optional()
  }).strict().refine((changes) => Object.keys(changes).length > 0, "Change a requirement field or review status").safeParse(req.body);
  if (!body.success) throw new HttpError(400, body.error.issues[0]?.message ?? "Invalid requirement update");
  const requirement = await updateReviewedRequirement(projectId, param(req, "requirementId"), req.userId, body.data);
  res.json({ success: true, data: requirement });
}

export async function createManual(req: Request, res: Response) {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  const projectId = param(req, "projectId");
  await getProjectById(projectId, req.userId);
  const body = z.object({
    description: z.string().trim().min(1).max(2000),
    requirementType: z.enum(["Functional", "Non-Functional", "Business"]).default("Functional"),
    primaryCategory: z.enum([
      "Functional Requirements", "Non-Functional Requirements", "Security Requirements", "Performance Requirements",
      "Scalability Requirements", "Reliability and Availability Requirements", "Usability and Accessibility Requirements",
      "Compatibility Requirements", "Data and Privacy Requirements", "Compliance Requirements", "Integration Requirements",
      "Business Requirements"
    ]).default("Functional Requirements"),
    priority: z.enum(["Critical", "High", "Medium", "Low", "Unknown"]).default("Unknown"),
    tags: z.array(z.string().trim().min(1).max(40)).max(10).default([])
  }).safeParse(req.body);
  if (!body.success) throw new HttpError(400, body.error.issues[0]?.message ?? "Invalid requirement details");
  const requirement = await createManualRequirement(projectId, req.userId, body.data);
  res.status(201).json({ success: true, data: requirement });
}

export async function clarify(req: Request, res: Response) {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  const projectId = param(req, "projectId");
  await getProjectById(projectId, req.userId);
  const questions = await findProjectClarifications(projectId);
  res.json({ success: true, data: questions });
}

async function authorizedProject(req: Request) {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  const projectId = param(req, "projectId");
  await getProjectById(projectId, req.userId);
  return projectId;
}

export async function validation(req: Request, res: Response) {
  res.json({ success: true, data: await projectValidation(await authorizedProject(req)) });
}

export async function graph(req: Request, res: Response) {
  res.json({ success: true, data: await projectGraph(await authorizedProject(req)) });
}

export async function syncGraph(req: Request, res: Response) {
  res.json({ success: true, data: await syncProjectGraph(await authorizedProject(req)) });
}

export async function history(req: Request, res: Response) {
  res.json({ success: true, data: await requirementHistory(await authorizedProject(req), param(req, "requirementId")) });
}
