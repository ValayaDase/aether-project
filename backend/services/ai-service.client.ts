const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";
const timeoutMs = Number(process.env.AI_SERVICE_TIMEOUT_MS || 5000);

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
