import { z } from "zod";
import type { Request, Response } from "express";
import {
  addProjectMember,
  changeMemberRole,
  completeProjectSetup,
  createProject,
  deleteProject,
  getProjectById,
  getUserProjects,
  listProjectMembers,
  removeProjectMember,
  updateProject
} from "../services/project.service.js";
import { HttpError } from "../utils/http-error.js";

function currentUserId(req: Request) {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  return req.userId;
}

function param(req: Request, name: string) {
  const value = req.params[name];
  if (typeof value !== "string") throw new HttpError(400, `Invalid ${name}`);
  return value;
}

export async function create(req: Request, res: Response) {
  const body = z.object({
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(1000).optional(),
    status: z.enum(["draft", "active"]).optional()
  }).safeParse(req.body);
  if (!body.success) throw new HttpError(400, body.error.issues[0]?.message ?? "Invalid project details");
  const data = await createProject(currentUserId(req), body.data.name, body.data.description, body.data.status);
  res.status(201).json({ success: true, data });
}

export async function finishSetup(req: Request, res: Response) {
  const body = z.object({
    clarifications: z.array(z.object({ key: z.string().regex(/^[a-z_]{1,50}$/).optional(), question: z.string().trim().min(1).max(500), answer: z.string().trim().max(2000) })).max(10)
  }).safeParse(req.body);
  if (!body.success) throw new HttpError(400, "Check your clarification answers and try again");
  const project = await completeProjectSetup(param(req, "projectId"), currentUserId(req), body.data.clarifications);
  res.json({ success: true, data: project });
}

export async function getAll(req: Request, res: Response) {
  res.json({ success: true, data: await getUserProjects(currentUserId(req)) });
}

export async function getOne(req: Request, res: Response) {
  res.json({ success: true, data: await getProjectById(param(req, "projectId"), currentUserId(req)) });
}

export async function update(req: Request, res: Response) {
  const body = z.object({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(1000).optional()
  }).strict().refine((value) => Object.keys(value).length > 0, "Provide a name or description to update").safeParse(req.body);
  if (!body.success) throw new HttpError(400, body.error.issues[0]?.message ?? "Invalid project details");
  const data = await updateProject(param(req, "projectId"), currentUserId(req), body.data);
  res.json({ success: true, data });
}

export async function remove(req: Request, res: Response) {
  await deleteProject(param(req, "projectId"), currentUserId(req));
  res.json({ success: true, message: "Project deleted" });
}

export async function members(req: Request, res: Response) {
  res.json({ success: true, data: await listProjectMembers(param(req, "projectId"), currentUserId(req)) });
}

export async function addMember(req: Request, res: Response) {
  const body = z.object({ email: z.string().email().transform((email) => email.toLowerCase()), role: z.enum(["admin", "member"]) }).safeParse(req.body);
  if (!body.success) throw new HttpError(400, body.error.issues[0]?.message ?? "Invalid member details");
  const data = await addProjectMember(param(req, "projectId"), currentUserId(req), body.data.email, body.data.role);
  res.status(201).json({ success: true, data });
}

export async function updateMember(req: Request, res: Response) {
  const body = z.object({ role: z.enum(["admin", "member"]) }).safeParse(req.body);
  if (!body.success) throw new HttpError(400, "Role must be admin or member");
  const data = await changeMemberRole(param(req, "projectId"), currentUserId(req), param(req, "memberId"), body.data.role);
  res.json({ success: true, data });
}

export async function deleteMember(req: Request, res: Response) {
  await removeProjectMember(param(req, "projectId"), currentUserId(req), param(req, "memberId"));
  res.json({ success: true, message: "Project member removed" });
}
