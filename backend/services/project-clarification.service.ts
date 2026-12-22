import Project from "../models/Project.js";
import Requirement from "../models/Requirement.js";
import { HttpError } from "../utils/http-error.js";
import { requestEmbeddings } from "./ai-service.client.js";
import questionBank from "../config/project-questions.json" with { type: "json" };

type RequirementText = { requirementId: string; description: string };
type Answer = { key?: string; question: string; answer: string };
type Context = { name: string; description?: string; requirements: RequirementText[]; answers: Answer[] };

const rules = questionBank.map((rule) => ({
  ...rule,
  triggers: rule.triggers.map((pattern) => new RegExp(pattern, "i")),
  evidence: rule.evidence.map((pattern) => new RegExp(pattern, "i"))
}));
const unknown = /\b(tbd|to be decided|unknown|not (yet )?(defined|specified|decided)|unsure|maybe)\b/i;
const normalize = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const sentences = (text: string) => text.split(/(?<=[.!?])\s+|[\r\n]+/)
  .map((part) => part.trim()).filter((part) => part.length >= 12 && !part.endsWith("?") && !unknown.test(part));

function answered(answer: string) {
  const value = answer.trim();
  if (!value || unknown.test(value)) return false;
  if (/^(n\/a|none|not applicable)$/i.test(value)) return true;
  return !/^(yes|no)$/i.test(value) && value.length >= 8;
}

function cosine(a: number[], b: number[]) {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!, y = b[i]!;
    dot += x * y; aa += x * x; bb += y * y;
  }
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0;
}

let bankVectors: Promise<number[][]> | undefined;
let retryAfter = 0;

async function semanticScores(texts: string[]): Promise<number[]> {
  if (process.env.CLARIFICATION_USE_E5 === "false" || !process.env.AI_INTERNAL_API_KEY ||
    Date.now() < retryAfter || !texts.length) return [];
  try {
    bankVectors ||= requestEmbeddings(questionBank.map((rule) => rule.question), "query", 3500);
    const [questions, context] = await Promise.all([
      bankVectors,
      requestEmbeddings(texts.slice(0, 24).map((text) => text.slice(0, 1000)), "passage", 3500)
    ]);
    return questions.map((question) => Math.max(0, ...context.map((text) => cosine(question, text))));
  } catch {
    bankVectors = undefined;
    retryAfter = Date.now() + 60_000;
    return [];
  }
}

export function selectProjectQuestions(context: Context, scores: number[] = []) {
  const name = context.name.trim().slice(0, 80) || "this project";
  const requirements = context.requirements.filter((item) => item.description.trim());
  const validAnswers = context.answers.filter((item) => answered(item.answer));
  const evidence = [
    ...sentences(context.description || ""),
    ...requirements.flatMap((item) => sentences(item.description)),
    ...validAnswers.flatMap((item) => sentences(item.answer))
  ];
  const triggerText = [context.name, context.description || "", ...requirements.map((item) => item.description),
    ...validAnswers.map((item) => item.answer)].join("\n");
  const selected = rules.flatMap((rule, index) => {
    const question = rule.question.replace("{project}", () => name);
    if (validAnswers.some((answer) => answer.key === rule.key ||
      normalize(answer.question) === normalize(question))) return [];
    if (evidence.some((sentence) => rule.evidence.some((pattern) => pattern.test(sentence)))) return [];
    const hits = rule.triggers.filter((pattern) => pattern.test(triggerText)).length;
    const semantic = scores[index] || 0;
    if (rule.triggers.length && !hits && semantic < 0.88) return [];
    const relatedRequirementIds = [...new Set(requirements.filter((item) =>
      rule.triggers.some((pattern) => pattern.test(item.description)) ||
      rule.evidence.some((pattern) => pattern.test(item.description))
    ).map((item) => item.requirementId))].slice(0, 3);
    return [{ key: rule.key, question, rationale: rule.rationale, relatedRequirementIds,
      score: rule.priority * 10 + (hits ? 3 : 0) + Math.min(2, Math.max(0, semantic - 0.75) * 10) }];
  });
  return selected.sort((a, b) => b.score - a.score).slice(0, 5)
    .map(({ score: _score, ...question }) => question);
}

export async function findProjectClarifications(projectId: string) {
  const project = await Project.findById(projectId).lean();
  if (!project) throw new HttpError(404, "Project not found");
  const requirements = await Requirement.find({ projectId, status: { $ne: "rejected" } })
    .sort({ createdAt: 1 }).limit(200).select("requirementId description").lean();
  const context: Context = {
    name: project.name, description: project.description || "",
    requirements: requirements.map((item) => ({ requirementId: item.requirementId, description: item.description })),
    answers: project.clarifications || []
  };
  const text = [context.description || "", ...context.requirements.map((item) => item.description),
    ...context.answers.map((item) => item.answer)].join("\n");
  const scores = await semanticScores(sentences(text));
  return selectProjectQuestions(context, scores);
}
