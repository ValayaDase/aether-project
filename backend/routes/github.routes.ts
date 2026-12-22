import { Router } from "express";
import type { Request, Response } from "express";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { protect } from "../middleware/auth.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";
import { HttpError } from "../utils/http-error.js";
import { env } from "../config/env.js";
import { codebaseStatus, codebaseGraph, codebaseRevision, startCodebaseAnalysis, suggestCodeTraces } from "../services/codebase.service.js";
import { beginGitHub, finishInstall, registerInstallation, findReturnProject, listRepositories,
  listBranches, connectRepository, getConnection, disconnectRepository, githubError } from "../services/github.service.js";

const router = Router();
const cookieName = "aether_github_flow";
const cookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" as const : "lax" as const,
  path: "/api/github"
};
function browserNonce(req: Request) {
  const cookie = (req.headers.cookie || "").split(";").map((part) => part.trim())
    .find((part) => part.startsWith(cookieName + "="));
  return cookie?.slice(cookieName.length + 1) || "";
}
const positiveId = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const pageSchema = z.coerce.number().int().min(1).max(10000);
const name = z.string().min(1).max(100).regex(/^[a-zA-Z0-9_.-]+$/);
const branch = z.string().min(1).max(255).refine((value) => !/[\x00-\x1f\x7f]/.test(value));
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(400, "Invalid GitHub request");
  return result.data;
}
function user(req: Request) {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  return req.userId;
}
function param(req: Request, key: string) {
  return parse(z.string(), req.params[key]);
}
function safe(handler: (req: Request, res: Response) => Promise<unknown>) {
  return asyncHandler(async (req, res) => {
    try { return await handler(req, res); } catch (error) { githubError(error); }
  });
}
function redirect(res: Response, projectId: string | null, result: string) {
  const base = env.FRONTEND_URL.replace(/\/$/, "");
  const path = projectId ? "/projects/" + projectId : "/dashboard";
  res.redirect(base + path + "?github=" + result);
}

router.get("/install/callback", asyncHandler(async (req, res) => {
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const nonce = browserNonce(req);
  const projectId = await findReturnProject(state, nonce);
  try {
    if (req.query.error || !req.query.installation_id) {
      await finishInstall(state, "", nonce);
      return;
    }
    const result = await finishInstall(state, parse(z.string(), req.query.installation_id), nonce);
    res.clearCookie(cookieName, cookieOptions);
    redirect(res, result.projectId, result.status);
  } catch (error) {
    if (projectId) res.clearCookie(cookieName, cookieOptions);
    const invalid = error instanceof HttpError && error.message.includes("Invalid installation")
      || typeof error === "object" && error !== null && "status" in error && error.status === 404;
    const permissions = error instanceof HttpError && error.message.includes("Contents");
    redirect(res, projectId, !projectId ? "expired" : req.query.error || !req.query.installation_id
      ? "cancelled" : permissions ? "permissions" : invalid ? "invalid" : "failed");
  }
}));

router.use(protect);
router.post("/codebase/:projectId/analyze", safe(async (req, res) => {
  res.status(202).json({ success: true, data: await startCodebaseAnalysis(param(req, "projectId"), user(req)) });
}));
router.get("/codebase/:projectId/status", safe(async (req, res) => {
  res.json({ success: true, data: await codebaseStatus(param(req, "projectId"), user(req)) });
}));
router.get("/codebase/:projectId/revision", safe(async (req, res) => {
  res.json({ success: true, data: await codebaseRevision(param(req, "projectId"), user(req)) });
}));
router.get("/codebase/:projectId/graph", safe(async (req, res) => {
  const options = parse(z.object({ search: z.string().max(100).default(""), kind: z.string().max(40).default(""),
    type: z.string().max(40).default(""), focus: z.string().regex(/^([a-f0-9]{32})?$/).default("") }), req.query);
  res.json({ success: true, data: await codebaseGraph(param(req, "projectId"), user(req), options) });
}));
router.post("/codebase/:projectId/traces", safe(async (req, res) => {
  res.json({ success: true, data: await suggestCodeTraces(param(req, "projectId"), user(req)) });
}));
router.post("/install", safe(async (req, res) => {
  const body = parse(z.object({ projectId: z.string() }), req.body);
  const nonce = randomBytes(32).toString("base64url");
  const url = await beginGitHub(user(req), body.projectId, nonce);
  res.cookie(cookieName, nonce, { ...cookieOptions, maxAge: 10 * 60_000 });
  res.json({ success: true, data: { url } });
}));
router.post("/install/existing", safe(async (req, res) => {
  const body = parse(z.object({ projectId: z.string(), installationId: positiveId }), req.body);
  res.json({ success: true, data: await registerInstallation(user(req), body.projectId, body.installationId) });
}));
router.get("/repositories", safe(async (req, res) => {
  const page = parse(pageSchema, req.query.page ?? 1);
  const query = parse(z.string().trim().max(100), req.query.q ?? "");
  res.json({ success: true, data: await listRepositories(user(req), page, query) });
}));
router.get("/repositories/:owner/:repo/branches", safe(async (req, res) => {
  const owner = parse(name, param(req, "owner"));
  const repo = parse(name, param(req, "repo"));
  const installationId = parse(positiveId, req.query.installationId);
  const page = parse(pageSchema, req.query.page ?? 1);
  res.json({ success: true, data: await listBranches(user(req), installationId, owner, repo, page) });
}));
router.post("/connect", safe(async (req, res) => {
  const body = parse(z.object({ projectId: z.string(), installationId: positiveId, repositoryId: positiveId,
    owner: name, repoName: name, selectedBranch: branch }), req.body);
  res.json({ success: true, data: await connectRepository(user(req), body) });
}));
router.get("/project/:projectId", safe(async (req, res) => {
  res.json({ success: true, data: await getConnection(param(req, "projectId"), user(req)) });
}));
router.delete("/project/:projectId", safe(async (req, res) => {
  await disconnectRepository(param(req, "projectId"), user(req));
  res.json({ success: true });
}));
export default router;

