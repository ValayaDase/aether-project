import { GitHubConnection, GitHubState } from "../models/GitHub.js";
import { deleteCodebaseProjection } from "./github.service.js";
import mongoose from "mongoose";
import Project from "../models/Project.js";
import ProjectMember from "../models/ProjectMember.js";
import User from "../models/User.js";
import DocumentModel from "../models/Document.js";
import { HttpError } from "../utils/http-error.js";
import fs from "node:fs/promises";
import path from "node:path";
import { documentUploadDirectory } from "../middleware/upload.middleware.js";
import DocumentChunk from "../models/DocumentChunk.js";
import Requirement from "../models/Requirement.js";
import RequirementExtraction from "../models/RequirementExtraction.js";
import { deleteProjectGraph } from "./requirement-review.service.js";

function checkId(id: string) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Invalid project ID");
}

async function requireMembership(projectId: string, userId: string) {
  checkId(projectId);
  const membership = await ProjectMember.findOne({ projectId, userId });
  if (!membership) throw new HttpError(404, "Project not found");
  return membership;
}

export async function createProject(userId: string, name: string, description?: string, status: "draft" | "active" = "active") {
  const project = new Project({
    name,
    ...(description !== undefined ? { description } : {}),
    status,
    ownerId: new mongoose.Types.ObjectId(userId)
  });
  await project.save();
  try {
    await ProjectMember.create({ projectId: project._id, userId, role: "owner" });
  } catch (error) {
    await Project.findByIdAndDelete(project._id);
    throw error;
  }
  return { project, role: "owner" };
}

export async function completeProjectSetup(
  projectId: string,
  userId: string,
  clarifications: Array<{ key?: string | undefined; question: string; answer: string }>
) {
  const membership = await requireMembership(projectId, userId);
  if (membership.role !== "owner") throw new HttpError(403, "Only the project owner can finish setup");
  const project = await Project.findOneAndUpdate(
    { _id: projectId, status: "draft" },
    { $set: { status: "active", clarifications } },
    { returnDocument: "after", runValidators: true }
  );
  if (!project) throw new HttpError(404, "Draft project not found");
  return project;
}

export async function getUserProjects(userId: string) {
  const memberships = await ProjectMember.find({ userId }).populate("projectId");
  return memberships
    .filter((membership) => membership.projectId !== null)
    .map((membership) => ({ project: membership.projectId, role: membership.role }));
}

export async function getProjectById(projectId: string, userId: string) {
  await requireMembership(projectId, userId);
  const project = await Project.findById(projectId);
  if (!project) throw new HttpError(404, "Project not found");
  return project;
}

export async function updateProject(
  projectId: string,
  userId: string,
  data: { name?: string | undefined; description?: string | undefined }
) {
  const membership = await requireMembership(projectId, userId);
  if (!["owner", "admin"].includes(membership.role)) {
    throw new HttpError(403, "Only project owners and admins can update a project");
  }
  const project = await Project.findByIdAndUpdate(projectId, { $set: data }, { returnDocument: "after", runValidators: true });
  if (!project) throw new HttpError(404, "Project not found");
  return project;
}

export async function deleteProject(projectId: string, userId: string) {
  const membership = await requireMembership(projectId, userId);
  if (membership.role !== "owner") throw new HttpError(403, "Only the project owner can delete this project");
  const project = await Project.findById(projectId).select("graphProjectionRequested");
  const connection = await GitHubConnection.findOne({ projectId });
  if (connection?.analysis?.status === "running" || new Date(connection?.analysis?.traceLeaseUntil || 0) > new Date()) {
    throw new HttpError(409, "Wait for codebase analysis or trace matching to finish");
  }
  if (connection?.analysis?.snapshot) await deleteCodebaseProjection(projectId);
  if (project?.graphProjectionRequested) await deleteProjectGraph(projectId);
  const documents = await DocumentModel.find({ projectId }).select("storageName");
  await Promise.all(documents.map((document) =>
    fs.unlink(path.join(documentUploadDirectory, path.basename(document.storageName))).catch(() => undefined)
  ));
  await DocumentModel.deleteMany({ projectId });
  await DocumentChunk.deleteMany({ projectId });
  await Requirement.deleteMany({ projectId });
  await RequirementExtraction.deleteMany({ projectId });
  await GitHubConnection.deleteMany({ projectId });
  await GitHubState.deleteMany({ projectId });
  await ProjectMember.deleteMany({ projectId });
  await Project.findByIdAndDelete(projectId);
}

export async function addProjectMember(
  projectId: string,
  actorId: string,
  email: string,
  role: "admin" | "member"
) {
  const actor = await requireMembership(projectId, actorId);
  if (!["owner", "admin"].includes(actor.role)) throw new HttpError(403, "You cannot manage project members");
  if (actor.role === "admin" && role === "admin") {
    throw new HttpError(403, "Only the project owner can assign the admin role");
  }
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) throw new HttpError(404, "No user account exists for that email");
  const alreadyMember = await ProjectMember.findOne({ projectId, userId: user._id });
  if (alreadyMember) throw new HttpError(409, "That user is already a project member");
  const membership = await ProjectMember.create({ projectId, userId: user._id, role });
  return { id: String(membership._id), user: { id: String(user._id), name: user.name, email: user.email }, role };
}

export async function listProjectMembers(projectId: string, userId: string) {
  await requireMembership(projectId, userId);
  return ProjectMember.find({ projectId }).populate("userId", "name email").lean();
}

export async function changeMemberRole(
  projectId: string,
  actorId: string,
  memberId: string,
  role: "admin" | "member"
) {
  const actor = await requireMembership(projectId, actorId);
  if (actor.role !== "owner") throw new HttpError(403, "Only the project owner can change member roles");
  checkId(projectId);
  if (!mongoose.isValidObjectId(memberId)) throw new HttpError(400, "Invalid member ID");
  const membership = await ProjectMember.findOneAndUpdate(
    { _id: memberId, projectId, role: { $ne: "owner" } },
    { role },
    { returnDocument: "after" }
  );
  if (!membership) throw new HttpError(404, "Project member not found");
  return membership;
}

export async function removeProjectMember(projectId: string, actorId: string, memberId: string) {
  const actor = await requireMembership(projectId, actorId);
  if (!["owner", "admin"].includes(actor.role)) throw new HttpError(403, "You cannot manage project members");
  if (!mongoose.isValidObjectId(memberId)) throw new HttpError(400, "Invalid member ID");
  const membership = await ProjectMember.findOne({ _id: memberId, projectId });
  if (!membership || membership.role === "owner") throw new HttpError(404, "Project member not found");
  if (actor.role === "admin" && membership.role === "admin") throw new HttpError(403, "Admins cannot remove another admin");
  await membership.deleteOne();
}
