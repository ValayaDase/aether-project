import Project from "../models/Project.js";
import Requirement from "../models/Requirement.js";
import { requestProjectClarifications } from "./ai-service.client.js";
import { HttpError } from "../utils/http-error.js";

export async function findProjectClarifications(projectId: string) {
  if (!process.env.AI_INTERNAL_API_KEY) throw new HttpError(503, "AI service is not configured");
  const project = await Project.findById(projectId).lean();
  if (!project) throw new HttpError(404, "Project not found");
  const requirements = await Requirement.find({ projectId }).sort({ createdAt: 1 }).limit(100).lean();
  try {
    const response = await requestProjectClarifications({
      projectName: project.name,
      projectDescription: project.description || "",
      requirements: requirements.map((requirement) => ({
        requirementId: requirement.requirementId,
        description: requirement.description,
        primaryCategory: requirement.primaryCategory
      })),
      existingClarifications: project.clarifications || []
    }) as { questions?: unknown };
    if (!Array.isArray(response.questions)) throw new Error("Invalid clarification response");
    return response.questions;
  } catch {
    throw new HttpError(502, "Project questions could not be generated. Check that the AI service and Gemini are available.");
  }
}
