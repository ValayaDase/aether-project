import { HttpError } from "../utils/http-error.js";

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";
const timeoutMs = Number(process.env.AI_SERVICE_TIMEOUT_MS || 5000);
const extractionTimeoutMs = Number(process.env.AI_REQUIREMENT_TIMEOUT_MS || 180000);
const ragTimeoutMs = Number(process.env.AI_RAG_TIMEOUT_MS || 180000);

export async function requestEmbeddings(texts: string[], task: "query" | "passage", timeout = ragTimeoutMs) {
  const key = process.env.AI_INTERNAL_API_KEY;
  if (!key) throw new HttpError(503, "AI service internal key is not configured");
  const vectors: number[][] = [];
  try {
    for (let i = 0; i < texts.length; i += 64) {
      const response = await fetch(`${AI_SERVICE_URL}/embeddings`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-AI-Internal-Key": key },
        body: JSON.stringify({ texts: texts.slice(i, i + 64), task }),
        signal: AbortSignal.timeout(timeout)
      });
      if (!response.ok) throw new Error("Embedding request failed");
      const result = await response.json() as { vectors: number[][] };
      if (!Array.isArray(result.vectors) || result.vectors.length !== Math.min(64, texts.length - i) ||
        result.vectors.some((v) => !Array.isArray(v) || !v.length || v.some((n) => !Number.isFinite(n)))) {
        throw new Error("Invalid embedding response");
      }
      vectors.push(...result.vectors);
    }
    return vectors;
  } catch {
    throw new HttpError(503, "E5 embeddings are unavailable. Check the AI service and retry.");
  }
}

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
  if (response.status === 429) throw new HttpError(429, "Gemini rate limit or quota exceeded. Check AI Studio usage and retry later.");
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
