import { HttpError } from "../utils/http-error.js";

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";
const timeoutMs = Number(process.env.AI_SERVICE_TIMEOUT_MS || 5000);
const extractionTimeoutMs = Number(process.env.AI_REQUIREMENT_TIMEOUT_MS || 180000);
const ragTimeoutMs = Number(process.env.AI_RAG_TIMEOUT_MS || 180000);

export async function getAiServiceHealth() {
  try {
    const response = await fetch(`${AI_SERVICE_URL}/health`, {
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) throw new Error(`AI service returned status ${response.status}`);
    return await response.json();
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI service request failed";
    throw new Error(`Could not reach the AI service: ${message}`);
  }
}

export async function requestRequirementExtraction(form: FormData) {
  const internalKey = process.env.AI_INTERNAL_API_KEY;
  if (!internalKey) throw new Error("AI service internal key is not configured");
  const response = await fetch(`${AI_SERVICE_URL}/requirements/extract`, {
    method: "POST",
    headers: { "X-AI-Internal-Key": internalKey },
    body: form,
    signal: AbortSignal.timeout(extractionTimeoutMs)
  });
  if (response.status === 429) {
    throw new HttpError(429, "Gemini rate limit or quota exceeded. Check AI Studio usage and retry later.");
  }
  if (!response.ok) throw new Error(`AI service returned status ${response.status}`);
  return await response.json() as unknown;
}

export async function requestDocumentChunking(form: FormData) {
  const internalKey = process.env.AI_INTERNAL_API_KEY;
  if (!internalKey) throw new Error("AI service internal key is not configured");
  const response = await fetch(`${AI_SERVICE_URL}/documents/chunk`, {
    method: "POST",
    headers: { "X-AI-Internal-Key": internalKey },
    body: form,
    signal: AbortSignal.timeout(ragTimeoutMs)
  });
  if (!response.ok) throw new Error(`AI service returned status ${response.status}`);
  return await response.json() as unknown;
}

export async function requestRagAnswer(
  data: { projectId: string; question: string; topK?: number },
  authorization: string
) {
  const internalKey = process.env.AI_INTERNAL_API_KEY;
  if (!internalKey) throw new Error("AI service internal key is not configured");
  const response = await fetch(`${AI_SERVICE_URL}/rag/ask`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-AI-Internal-Key": internalKey,
      Authorization: authorization
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(ragTimeoutMs)
  });
  if (!response.ok) throw new Error(`AI service returned status ${response.status}`);
  return await response.json() as unknown;
}

export async function requestProjectClarifications(data: {
  projectName: string;
  projectDescription: string;
  requirements: Array<{ requirementId: string; description: string; primaryCategory: string }>;
  existingClarifications: Array<{ question: string; answer: string }>;
}) {
  const internalKey = process.env.AI_INTERNAL_API_KEY;
  if (!internalKey) throw new Error("AI service internal key is not configured");
  const response = await fetch(`${AI_SERVICE_URL}/requirements/clarify`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-AI-Internal-Key": internalKey },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(extractionTimeoutMs)
  });
  if (!response.ok) throw new Error(`AI service returned status ${response.status}`);
  return await response.json() as unknown;
}
