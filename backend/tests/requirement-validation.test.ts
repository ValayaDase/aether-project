import test from "node:test";
import assert from "node:assert/strict";
import { approvedGraph, createsDependencyCycle, similarity, suggestLinks, validateRequirements } from "../services/requirement-validation.js";

const items = [
  { _id: "a", description: "Users can securely sign in", status: "accepted", links: [{ targetId: "b", type: "depends_on" }] },
  { _id: "b", description: "The system stores user accounts", status: "accepted", links: [] },
  { _id: "c", description: "Users can securely sign in", status: "pending_review", links: [] }
];

test("detects duplicate wording and vague requirements", () => {
  assert.equal(similarity("A B", "b a"), 1);
  const result = validateRequirements(items);
  assert.deepEqual(result.find((r) => r.id === "a")?.duplicates, ["c"]);
  assert.ok(validateRequirements([{ _id: "x", description: "It must be fast", status: "pending_review" }])[0]?.findings.length);
});

test("prevents dependency cycles and excludes unapproved nodes", () => {
  assert.equal(createsDependencyCycle(items, "b", ["a"]), true);
  assert.equal(createsDependencyCycle(items, "c", ["a"]), false);
  const graph = approvedGraph(items);
  assert.deepEqual(graph.nodes.map((n) => n._id), ["a", "b"]);
  assert.deepEqual(graph.edges, [{ source: "a", target: "b", type: "depends_on" }]);
});

test("suggests explicit dependencies only within the same extraction", () => {
  const result = suggestLinks([
    { _id: "a", requirementId: "REQ-001", extractionId: "one", description: "Requires REQ-002", status: "pending_review" },
    { _id: "b", requirementId: "REQ-002", extractionId: "one", description: "Account creation", status: "accepted" },
    { _id: "c", requirementId: "REQ-002", extractionId: "two", description: "Other account", status: "accepted" }
  ]);
  assert.deepEqual(result[0]?.suggestions, [{ targetId: "b", type: "depends_on" }]);
});

test("maps AI dependency suggestions to project requirement IDs", () => {
  const result = suggestLinks([
    { _id: "a", requirementId: "REQ-001", extractionId: "one", description: "Display account settings", status: "pending_review", suggestedDependencies: ["REQ-002"] },
    { _id: "b", requirementId: "REQ-002", extractionId: "one", description: "Create account", status: "pending_review" },
    { _id: "c", requirementId: "REQ-002", extractionId: "two", description: "Other account", status: "pending_review" }
  ]);
  assert.deepEqual(result[0]?.suggestions, [{ targetId: "b", type: "depends_on" }]);
});
