import test from "node:test";
import assert from "node:assert/strict";

Object.assign(process.env, {
  MONGODB_URI: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/test",
  JWT_SECRET: process.env.JWT_SECRET || "test-secret-with-at-least-32-characters",
  NEO4J_URI: process.env.NEO4J_URI || "bolt://127.0.0.1:7687",
  NEO4J_USERNAME: process.env.NEO4J_USERNAME || "neo4j",
  NEO4J_PASSWORD: process.env.NEO4J_PASSWORD || "test"
});
const { parseSource, buildGraph, assessReadiness } = await import("../services/codebase.service.js");

function file(path: string, language: string, source: string) {
  return { path, language, sha: "abc", state: "parsed" as const, facts: parseSource(source, path, language) };
}
function summary(sourceFiles: number) {
  return { readiness: "insufficient" as "empty" | "insufficient" | "partial" | "ready", languages: [],
    sourceFiles, parsedFiles: sourceFiles, unsupportedFiles: 0, skippedFiles: 0, failedFiles: 0,
    symbols: 0, imports: 0, resolvedLinks: 0, nodes: 0, relationships: 0, modules: 0, findings: [],
    added: 0, modified: 0, deleted: 0, reused: 0 };
}
function graph(files: ReturnType<typeof file>[]) { return buildGraph("project", 1, "owner/repo", "main", files); }

test("JS and TS resolve imports and real calls without treating imports as calls", () => {
  const files = [
    file("src/orders.ts", "TypeScript", "export function saveOrder(id: number) { return id + 1; }"),
    file("src/api.js", "JavaScript", "import { saveOrder } from './orders'; export function submit(id) { return saveOrder(id); }"),
    file("src/unused.js", "JavaScript", "import { saveOrder } from './orders'; export function other() { return 1; }")
  ];
  const first = graph(files);
  assert.equal(first.edges.filter((e) => e.type === "CALLS").length, 1);
  assert.equal(first.edges.filter((e) => e.type === "IMPORTS").length, 2);
  assert.deepEqual(graph(files), first);
  const smaller = graph(files.slice(0, 1));
  assert.ok(first.nodes.length > smaller.nodes.length);
  assert.equal(new Set(first.nodes.map((n) => n.id)).size, first.nodes.length);
});

test("JSX components and Express routes are detected from syntax", () => {
  const ui = file("page.tsx", "TypeScript", "function Card() { return <div/>; } export function Page() { return <Card/>; }");
  const api = file("api.ts", "TypeScript", "import express from 'express'; const router = express.Router(); router.get('/orders', list); function list() { return 1 + 1; }");
  assert.ok(ui.facts.symbols.some((s) => s.kind === "Component" && s.name === "Page"));
  assert.ok(graph([ui]).edges.some((e) => e.type === "RENDERS"));
  assert.ok(api.facts.symbols.some((s) => s.kind === "APIEndpoint" && s.name === "GET /orders"));
});

test("Python and Java parse classes, methods and actual calls", () => {
  const py = file("orders.py", "Python", "class Orders:\n    def save(self):\n        return self.validate()\n    def validate(self):\n        return True\n");
  const java = file("Orders.java", "Java", "package app; public class Orders { public void save() { validate(); } public void validate() {} }");
  for (const item of [py, java]) {
    assert.ok(item.facts.symbols.some((s) => s.kind === "Class" && s.name === "Orders"));
    assert.ok(graph([item]).edges.some((e) => e.type === "CALLS"));
  }
  assert.throws(() => parseSource("def broken(:\n", "bad.py", "Python"));
  assert.throws(() => parseSource("function broken( {", "bad.ts", "TypeScript"));
});

test("Java persistence and Spring annotations produce real model and endpoint nodes", () => {
  const java = file("User.java", "Java", 'import jakarta.persistence.Entity; import org.springframework.web.bind.annotation.GetMapping; @Entity public class User { @GetMapping("/users") public void list() {} }');
  assert.ok(java.facts.symbols.some((s) => s.kind === "DatabaseModel" && s.name === "User"));
  assert.ok(java.facts.symbols.some((s) => s.kind === "APIEndpoint" && s.name === "GET /users"));
});

test("incremental graph identities remain stable and deleted symbols disappear", () => {
  const original = file("orders.ts", "TypeScript", "export function save() { return validate(); } function validate() { return 1 + 2; }");
  const changed = file("orders.ts", "TypeScript", "export function save() { return 1 + 2; }");
  const before = graph([original]);
  const after = graph([changed]);
  assert.equal(before.nodes.find((n) => n.name === "save")?.id, after.nodes.find((n) => n.name === "save")?.id);
  assert.ok(before.nodes.some((n) => n.name === "validate"));
  assert.ok(!after.nodes.some((n) => n.name === "validate"));
  const ids = new Set(after.nodes.map((n) => n.id));
  assert.ok(after.edges.every((edge) => ids.has(edge.source) && ids.has(edge.target)));
});

test("readiness distinguishes empty, documentation, isolated code and structured code", () => {
  assert.equal(assessReadiness([], graph([]), 0, summary(0)).readiness, "empty");
  assert.equal(assessReadiness([], graph([]), 1, summary(0)).readiness, "insufficient");
  const isolated = [file("one.ts", "TypeScript", "function log() { console.log('hello'); }")];
  assert.equal(assessReadiness(isolated, graph(isolated), 1, summary(1)).readiness, "insufficient");
  const stub = [file("api.ts", "TypeScript", "import express from 'express'; const router = express.Router(); router.get('/orders', () => {});")];
  assert.equal(assessReadiness(stub, graph(stub), 1, summary(1)).readiness, "insufficient");
  const structured = [file("orders.py", "Python", "class Orders:\n    def save(self):\n        return self.validate()\n    def validate(self):\n        return True\n")];
  assert.equal(assessReadiness(structured, graph(structured), 1, summary(1)).readiness, "ready");
  assert.equal(assessReadiness(structured, graph(structured), 2, { ...summary(2), unsupportedFiles: 1 }).readiness, "partial");
});
