import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { documentUploadDirectory } from "../middleware/upload.middleware.js";
import DocumentModel from "../models/Document.js";
import RequirementModel from "../models/Requirement.js";
import RequirementExtractionModel from "../models/RequirementExtraction.js";
import { HttpError } from "../utils/http-error.js";
import { requestRequirementExtraction } from "./ai-service.client.js";

export async function extractProjectRequirements(projectId: string, userId: string, documentIds: string[]) {
  if (!mongoose.isValidObjectId(projectId)) throw new HttpError(400, "Invalid project ID");
  if (!documentIds.length || documentIds.length > 10 || documentIds.some((id) => !mongoose.isValidObjectId(id))) {
    throw new HttpError(400, "Select between 1 and 10 valid documents");
  }
  if (!process.env.AI_INTERNAL_API_KEY) throw new HttpError(503, "AI service is not configured");

  const docs = await DocumentModel.find({ _id: { $in: documentIds }, projectId }).lean();
  if (docs.length !== new Set(documentIds).size) throw new HttpError(404, "One or more project documents were not found");

  const extractionId = randomUUID();
  const extraction = await RequirementExtractionModel.create({
    extractionId,
    projectId,
    requestedBy: userId,
    documentIds: docs.map((doc) => doc._id),
    documentNames: docs.map((doc) => doc.originalName),
    status: "processing"
  });

  try {
    const form = new FormData();
    form.set("documents_json", JSON.stringify(docs.map((doc) => ({
      documentId: String(doc._id), documentName: doc.originalName
    }))));
    for (const doc of docs) {
      const filePath = path.join(documentUploadDirectory, path.basename(doc.storageName));
      const bytes = await fs.readFile(filePath);
      form.append("files", new Blob([bytes], { type: doc.mimeType }), doc.originalName);
    }
    const payload = await requestRequirementExtraction(form) as {
      requirements?: Array<Record<string, unknown> & { requirementId: string; source: { documentId: string } }>;
      otherStatements?: unknown[];
      chunksProcessed?: number;
    };
    if (!Array.isArray(payload.requirements) || !Array.isArray(payload.otherStatements)) {
      throw new Error("AI service returned invalid requirement data");
    }

    const allowedDocumentIds = new Set(docs.map((doc) => String(doc._id)));
    const requirements = payload.requirements.map((item) => {
      if (!item.source || !allowedDocumentIds.has(item.source.documentId)) {
        throw new Error("AI service returned a requirement with an unknown source document");
      }
      return {
        ...item,
        projectId: new mongoose.Types.ObjectId(projectId),
        documentId: new mongoose.Types.ObjectId(item.source.documentId),
        extractionId,
        status: "pending_review"
      };
    });
    if (requirements.length) await RequirementModel.insertMany(requirements, { ordered: true });
    extraction.status = "completed";
    extraction.otherStatements = payload.otherStatements as never[];
    extraction.chunksProcessed = Number(payload.chunksProcessed || 0);
    extraction.requirementCount = requirements.length;
    await extraction.save();
    return { extraction, requirements };
  } catch (error) {
    await RequirementModel.deleteMany({ extractionId });
    extraction.status = "failed";
    extraction.errorMessage = "Requirement extraction failed. You can retry this extraction.";
    await extraction.save();
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, "Requirement extraction failed. Check that the AI service is running and retry.");
  }
}

export async function listProjectRequirements(projectId: string, filters: { status?: string; documentId?: string }) {
  const query: Record<string, unknown> = { projectId };
  if (filters.status) query.status = filters.status;
  if (filters.documentId) {
    if (!mongoose.isValidObjectId(filters.documentId)) throw new HttpError(400, "Invalid document ID");
    query.documentId = filters.documentId;
  }
  return RequirementModel.find(query).sort({ createdAt: -1 }).lean();
}

export async function getProjectRequirement(projectId: string, requirementId: string) {
  if (!mongoose.isValidObjectId(requirementId)) throw new HttpError(400, "Invalid requirement ID");
  const requirement = await RequirementModel.findOne({ _id: requirementId, projectId }).lean();
  if (!requirement) throw new HttpError(404, "Requirement not found");
  return requirement;
}

export async function reviewProjectRequirement(projectId: string, requirementId: string, status: "accepted" | "rejected") {
  if (!mongoose.isValidObjectId(projectId) || !mongoose.isValidObjectId(requirementId)) {
    throw new HttpError(400, "Invalid project or requirement ID");
  }
  const requirement = await RequirementModel.findOneAndUpdate(
    { _id: requirementId, projectId },
    { $set: { status } },
    { returnDocument: "after", runValidators: true }
  ).lean();
  if (!requirement) throw new HttpError(404, "Requirement not found");
  return requirement;
}

export async function createManualRequirement(
  projectId: string,
  data: {
    description: string;
    requirementType: "Functional" | "Non-Functional" | "Business";
    primaryCategory: "Functional Requirements" | "Non-Functional Requirements" | "Security Requirements" | "Performance Requirements" | "Scalability Requirements" | "Reliability and Availability Requirements" | "Usability and Accessibility Requirements" | "Compatibility Requirements" | "Data and Privacy Requirements" | "Compliance Requirements" | "Integration Requirements" | "Business Requirements";
    priority: "Critical" | "High" | "Medium" | "Low" | "Unknown";
    tags: string[];
  }
) {
  const extractionId = randomUUID();
  return RequirementModel.create({
    projectId,
    documentId: null,
    extractionId,
    requirementId: "MAN-001",
    origin: "manual",
    description: data.description,
    requirementType: data.requirementType,
    primaryCategory: data.primaryCategory,
    priority: data.priority,
    tags: data.tags,
    source: { documentId: "manual", documentName: "Manual entry", page: null, section: null },
    supportingText: data.description,
    status: "pending_review"
  });
}

export async function updateProjectRequirement(
  projectId: string,
  requirementId: string,
  changes: Record<string, unknown>
) {
  if (!mongoose.isValidObjectId(projectId) || !mongoose.isValidObjectId(requirementId)) {
    throw new HttpError(400, "Invalid project or requirement ID");
  }
  const requirement = await RequirementModel.findOneAndUpdate(
    { _id: requirementId, projectId },
    { $set: changes },
    { returnDocument: "after", runValidators: true }
  ).lean();
  if (!requirement) throw new HttpError(404, "Requirement not found");
  return requirement;
}
