import { requestRagAnswer } from "./ai-service.client.js";
import { HttpError } from "../utils/http-error.js";

export async function askProjectDocuments(projectId: string, question: string, authorization: string) {
  if (!process.env.AI_INTERNAL_API_KEY) throw new HttpError(503, "AI service is not configured");
  try {
    const result = await requestRagAnswer({ projectId, question, topK: 5 }, authorization) as {
      answer?: unknown;
      sources?: unknown;
    };
    if (typeof result.answer !== "string" || !Array.isArray(result.sources)) {
      throw new Error("Invalid RAG response");
    }
    return result;
  } catch {
    throw new HttpError(502, "Could not retrieve an answer from the project documents");
  }
}
