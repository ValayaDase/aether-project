import test from "node:test";
import assert from "node:assert/strict";
import { selectProjectQuestions } from "../services/project-clarification.service.js";

const base = { name: "Restaurant", requirements: [], answers: [] };

test("questions are relevant to the project and limited to five", () => {
  const questions = selectProjectQuestions({ ...base, description: "Customers place food orders and pay by card." });
  assert.equal(questions.length, 5);
  assert.ok(questions.every((q) => q.key && q.question && q.rationale));
  const unrelated = selectProjectQuestions({ name: "Weather tracker", description: "Records temperature readings.", requirements: [], answers: [] });
  assert.ok(unrelated.every((q) => !["payments", "refunds", "booking", "orders"].includes(q.key)));
});

test("explicit evidence and saved answers suppress repeated questions", () => {
  const questions = selectProjectQuestions({
    ...base,
    description: "Customers pay by card. Staff update orders from pending to delivered.",
    requirements: [{ requirementId: "REQ-001", description: "Admins manage menus and customers place orders." }],
    answers: [{ key: "workflow", question: "What are the main steps?", answer: "Customers select items then submit an order." }]
  });
  const keys = questions.map((q) => q.key);
  assert.ok(!keys.includes("payments"));
  assert.ok(!keys.includes("orders"));
  assert.ok(!keys.includes("roles"));
  assert.ok(!keys.includes("workflow"));
});

test("uncertain information does not count as an answer", () => {
  const questions = selectProjectQuestions({
    ...base, description: "Payment methods are TBD.",
    answers: [{ key: "outcome", question: "What problem should Restaurant solve, and what outcome would make it successful?", answer: "Not yet specified" }]
  });
  assert.ok(questions.some((q) => q.key === "outcome"));
});

test("legacy answers and semantic relevance work without an AI service", () => {
  const first = selectProjectQuestions(base);
  const saved = first[0]!;
  const scores = new Array(24).fill(0);
  const next = selectProjectQuestions({ ...base, answers: [{ question: saved.question, answer: "Reduce order processing time." }] }, scores);
  assert.ok(!next.some((q) => q.key === saved.key));
});
