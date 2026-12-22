import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import ts from "typescript";
import { parser as python } from "@lezer/python";
import { parse as parseJava, type CstNode, type CstElement } from "java-parser";
import { GitHubConnection } from "../models/GitHub.js";
import { codebaseSource, requireProjectAccess, isEmptyRepository } from "./github.service.js";
import neo4jDriver from "../config/neo4j.js";
import Requirement from "../models/Requirement.js";
import { requestEmbeddings } from "./ai-service.client.js";
import { HttpError } from "../utils/http-error.js";

type Kind = "Repository" | "Directory" | "File" | "Module" | "Class" | "Function" | "Method" |
  "APIEndpoint" | "Component" | "DatabaseModel" | "Dependency";
type Link = "CONTAINS" | "DEFINES" | "IMPORTS" | "CALLS" | "DEPENDS_ON" | "USES" | "EXPOSES" | "ACCESSES" | "RENDERS";
type SymbolFact = { key: string; parent: string; kind: Kind; name: string; line: number; endLine: number; meaningful: boolean; handler?: string };
type ImportFact = { spec: string; names: Array<{ local: string; name: string }> };
type CallFact = { from: string; name: string; receiver?: string; render?: boolean };
type Facts = { symbols: SymbolFact[]; imports: ImportFact[]; calls: CallFact[]; packageName?: string; defaultName?: string };
type FileFact = { path: string; sha: string; language: string; facts: Facts; state: "parsed" | "unsupported" | "skipped" | "failed" };
type CodeNode = { id: string; kind: Kind; name: string; path: string; language: string; line: number; endLine: number; parseStatus?: string };
type CodeEdge = { id: string; source: string; target: string; type: Link };
type Snapshot = { repositoryId: number; branch: string; commitSha: string; analysedAt: string;
  files: FileFact[]; nodes: CodeNode[]; edges: CodeEdge[]; summary: ReturnType<typeof emptySummary> };

const kinds: Kind[] = ["Repository", "Directory", "File", "Module", "Class", "Function", "Method",
  "APIEndpoint", "Component", "DatabaseModel", "Dependency"];
const links: Link[] = ["CONTAINS", "DEFINES", "IMPORTS", "CALLS", "DEPENDS_ON", "USES", "EXPOSES", "ACCESSES", "RENDERS"];
const extensions: Record<string, string> = {
  ".ts": "TypeScript", ".tsx": "TypeScript", ".js": "JavaScript", ".jsx": "JavaScript",
  ".mjs": "JavaScript", ".cjs": "JavaScript", ".py": "Python", ".java": "Java",
  ".go": "Go", ".rs": "Rust", ".rb": "Ruby", ".cs": "C#", ".php": "PHP", ".kt": "Kotlin", ".swift": "Swift", ".cpp": "C++", ".c": "C"
};
const supported = new Set(["TypeScript", "JavaScript", "Python", "Java"]);
const maxFiles = Math.min(500, Math.max(1, Number(process.env.CODEBASE_MAX_FILES) || 250));
const maxBytes = Math.min(1024 * 1024, Math.max(1024, Number(process.env.CODEBASE_MAX_FILE_BYTES) || 256 * 1024));
const hash = (...parts: Array<string | number>) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
const identifier = (value: string) => /^[\p{L}_$][\p{L}\p{N}_$]{0,99}$/u.test(value);
const specifier = (value: string) => value.length <= 180 && /^[@./\w$-]+$/.test(value) && !value.includes("..//");
const safeRoute = (value: string) => value.length <= 100 && /^\/[a-zA-Z0-9_/:{}.*-]*$/.test(value)
  && !value.split("/").some((part) => part.length > 32 || /^(token|secret|password|apikey|api-key)$/i.test(part));

function makeFacts(): Facts { return { symbols: [], imports: [], calls: [] }; }
function addSymbol(facts: Facts, kind: Kind, name: string, parent: string, line: number, endLine: number, meaningful = false) {
  if (kind !== "APIEndpoint" && !identifier(name)) return parent;
  const base = parent + "/" + kind + ":" + name;
  let key = base;
  let index = 1;
  while (facts.symbols.some((item) => item.key === key)) key = base + "#" + index++;
  facts.symbols.push({ key, parent, kind, name, line, endLine, meaningful });
  return key;
}

function parseScript(source: string, file: string): Facts {
  const facts = makeFacts();
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  if ((tree as ts.SourceFile & { parseDiagnostics: readonly unknown[] }).parseDiagnostics.length) throw new Error("Parse failed");
  const line = (pos: number) => tree.getLineAndCharacterOfPosition(pos).line + 1;
  function hasJsx(node: ts.Node): boolean {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) return true;
    return ts.forEachChild(node, hasJsx) || false;
  }
  function meaningful(node: ts.Node): boolean {
    if (ts.isCallExpression(node) || ts.isNewExpression(node) || ts.isIfStatement(node) ||
      ts.isForStatement(node) || ts.isSwitchStatement(node) || ts.isTryStatement(node) ||
      ts.isBinaryExpression(node) || ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) return true;
    return ts.forEachChild(node, meaningful) || false;
  }
  function visit(node: ts.Node, parent: string) {
    let scope = parent;
    const start = line(node.getStart(tree)), end = line(node.end);
    if (ts.isExportAssignment(node) && !node.isExportEquals && ts.isIdentifier(node.expression)) facts.defaultName = node.expression.text;
    if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) facts.defaultName = node.name.text;
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text;
      if (specifier(spec)) {
        const names: ImportFact["names"] = [];
        const clause = node.importClause;
        if (clause?.name) names.push({ local: clause.name.text, name: "default" });
        const bindings = clause?.namedBindings;
        if (bindings && ts.isNamedImports(bindings)) for (const el of bindings.elements) {
          names.push({ local: el.name.text, name: (el.propertyName || el.name).text });
        }
        facts.imports.push({ spec, names });
      }
    }
    if (ts.isClassDeclaration(node) && node.name) {
      scope = addSymbol(facts, "Class", node.name.text, parent, start, end, node.members.length > 0);
    } else if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name && ts.isIdentifier(node.name)) {
      const name = node.name.text;
      const kind = ts.isMethodDeclaration(node) ? "Method" : /^[A-Z]/.test(name) && hasJsx(node) ? "Component" : "Function";
      scope = addSymbol(facts, kind, name, parent, start, end, !!node.body && meaningful(node.body));
    } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) {
      const name = node.name.text;
      const kind = /^[A-Z]/.test(name) && hasJsx(node.initializer) ? "Component" : "Function";
      scope = addSymbol(facts, kind, name, parent, start, end, meaningful(node.initializer.body));
    }
    if (ts.isCallExpression(node)) {
      const expr = node.expression;
      const name = ts.isIdentifier(expr) ? expr.text : ts.isPropertyAccessExpression(expr) ? expr.name.text : "";
      const receiver = ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression) ? expr.expression.text :
        ts.isPropertyAccessExpression(expr) && expr.expression.kind === ts.SyntaxKind.ThisKeyword ? "this" : "";
      if (identifier(name)) facts.calls.push({ from: scope, name, ...(receiver ? { receiver } : {}) });
      if (ts.isPropertyAccessExpression(expr) && /^(get|post|put|patch|delete|options|head)$/i.test(name) &&
        ts.isIdentifier(expr.expression) && /^(app|router|server|api)$/i.test(expr.expression.text) &&
        facts.imports.some((item) => ["express", "fastify", "koa", "@koa/router"].includes(item.spec)) &&
        node.arguments[0] && ts.isStringLiteral(node.arguments[0]) && safeRoute(node.arguments[0].text)) {
        const handler = node.arguments.at(-1);
        const hasBody = !!handler && (ts.isArrowFunction(handler) || ts.isFunctionExpression(handler)) && meaningful(handler.body);
        addSymbol(facts, "APIEndpoint", name.toUpperCase() + " " + node.arguments[0].text, scope, start, end, hasBody);
        if (handler && ts.isIdentifier(handler)) facts.symbols.at(-1)!.handler = handler.text;
      }
      if (name === "model" && facts.imports.some((item) => item.spec === "mongoose") &&
        node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
        addSymbol(facts, "DatabaseModel", node.arguments[0].text, scope, start, end, true);
      }
      if (name === "require" && node.arguments[0] && ts.isStringLiteral(node.arguments[0]) && specifier(node.arguments[0].text)) {
        facts.imports.push({ spec: node.arguments[0].text, names: [] });
      }
    }
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ts.isIdentifier(node.tagName) && /^[A-Z]/.test(node.tagName.text)) {
      facts.calls.push({ from: scope, name: node.tagName.text, render: true });
    }
    ts.forEachChild(node, (child) => visit(child, scope));
  }
  visit(tree, "");
  return facts;
}

function parsePython(source: string): Facts {
  const facts = makeFacts();
  const tree = python.parse(source);
  function text(node: typeof tree.topNode) { return source.slice(node.from, node.to); }
  function visit(node: typeof tree.topNode, parent: string) {
    if (node.type.isError) throw new Error("Parse failed");
    let scope = parent;
    if (node.name === "ClassDefinition" || node.name === "FunctionDefinition") {
      const name = node.getChild("VariableName");
      const body = node.getChild("Body");
      if (name) {
        const kind = node.name === "ClassDefinition" ? "Class" : parent.includes("/Class:") ? "Method" : "Function";
        const line = source.slice(0, node.from).split("\n").length;
      const end = source.slice(0, node.to).trimEnd().split("\n").length;
        const logic = body ? /(?:\(|\bif\b|\bfor\b|\bwhile\b|\btry\b|[=+*])/.test(text(body)) : false;
        scope = addSymbol(facts, kind, text(name), parent, line, end, logic || kind === "Class");
        if (kind === "Class" && /^class\s+\w+\s*\(\s*models\.Model\s*\)/.test(text(node)) &&
          facts.imports.some((item) => item.spec.startsWith("django.db"))) {
          addSymbol(facts, "DatabaseModel", text(name), parent, line, end, true);
        }
      }
    }
    if (node.name === "ImportStatement") {
      const value = text(node);
      const from = /^from\s+([.\w]+)\s+import\s+(.+)/.exec(value);
      if (from && specifier(from[1]!)) {
        const names = from[2]!.replace(/[()]/g, "").split(",").map((part) => {
          const [name = "", alias] = part.trim().split(/\s+as\s+/);
          return { name, local: alias || name };
        }).filter((item) => identifier(item.local) && identifier(item.name));
        facts.imports.push({ spec: from[1]!, names });
      } else {
        const match = /^import\s+(.+)/.exec(value);
        for (const part of (match?.[1] || "").split(",")) {
          const [spec = "", alias] = part.trim().split(/\s+as\s+/);
          if (specifier(spec)) facts.imports.push({ spec, names: [{ local: alias || spec.split(".")[0]!, name: "*" }] });
        }
      }
    }
    if (node.name === "CallExpression") {
      const target = node.firstChild ? text(node.firstChild) : "";
      const parts = target.split(".");
      const name = parts.pop() || "";
      const receiver = parts.join(".");
      if (identifier(name)) facts.calls.push({ from: scope, name, ...(receiver ? { receiver } : {}) });
    }
    if (node.name === "DecoratedStatement") {
      const value = text(node);
      const route = /^@(?:app|router)\.(get|post|put|patch|delete)\(["']([^"']+)["']\)/i.exec(value);
      if (route && safeRoute(route[2]!) && facts.imports.some((item) => ["fastapi", "flask", "flask_restful"].includes(item.spec))) {
        const line = source.slice(0, node.from).split("\n").length;
        addSymbol(facts, "APIEndpoint", route[1]!.toUpperCase() + " " + route[2], parent, line, line, false);
      }
    }
    for (let child = node.firstChild; child; child = child.nextSibling) visit(child, scope);
  }
  visit(tree.topNode, "");
  return facts;
}

function parseJavaFile(source: string): Facts {
  const facts = makeFacts();
  const tree = parseJava(source);
  function children(node: CstNode): CstElement[] {
    return Object.values(node.children).flat().sort((a, b) => {
      const offset = (item: CstElement) => "location" in item ? item.location.startOffset : item.startOffset;
      return offset(a) - offset(b);
    });
  }
  function find(node: CstNode, name: string): CstNode | undefined {
    if (node.name === name) return node;
    for (const item of children(node)) if ("children" in item) {
      const result = find(item, name);
      if (result) return result;
    }
    return undefined;
  }
  function slice(node: CstNode) { return source.slice(node.location.startOffset, node.location.endOffset + 1); }
  function visit(node: CstNode, parent: string) {
    let scope = parent;
    if (node.name === "classDeclaration") {
      const modifiers = (node.children.classModifier || []).flatMap((item) => "children" in item ? [slice(item)] : []);
      const name = find(node, "typeIdentifier");
      if (name && modifiers.some((value) => /^@(?:[\w.]+\.)?Entity(?:\b|\()/.test(value)) &&
        facts.imports.some((item) => /^(jakarta|javax)\.persistence\./.test(item.spec))) {
        addSymbol(facts, "DatabaseModel", slice(name).trim(), parent, node.location.startLine, node.location.endLine, true);
      }
    }
    if (["normalClassDeclaration", "normalInterfaceDeclaration", "enumDeclaration"].includes(node.name)) {
      const name = find(node, "typeIdentifier");
      if (name) scope = addSymbol(facts, "Class", slice(name).trim(), parent, node.location.startLine, node.location.endLine, true);
    }
    if (node.name === "methodDeclaration" || node.name === "constructorDeclaration") {
      if (node.name === "methodDeclaration" && facts.imports.some((item) =>
        item.spec.startsWith("org.springframework.web.bind.annotation."))) {
        for (const modifier of node.children.methodModifier || []) {
          if (!("children" in modifier)) continue;
          const route = /^@(Get|Post|Put|Patch|Delete)Mapping\s*\(\s*(?:value\s*=\s*)?"([^"]+)"\s*\)/.exec(slice(modifier));
          if (route && safeRoute(route[2]!)) addSymbol(facts, "APIEndpoint",
            route[1]!.toUpperCase() + " " + route[2], parent, node.location.startLine, node.location.endLine, false);
        }
      }
      const name = find(node, "methodDeclarator") || find(node, "constructorDeclarator");
      if (name) {
        const method = /^([\w$]+)/.exec(slice(name))?.[1] || "";
        const body = find(node, "block");
        scope = addSymbol(facts, "Method", method, parent, node.location.startLine, node.location.endLine,
          !!body && /[=(]|\b(if|for|return|throw|while)\b/.test(slice(body)));
      }
    }
    if (node.name === "importDeclaration") {
      const spec = slice(node).replace(/^import\s+(static\s+)?/, "").replace(/;$/, "").trim();
      if (specifier(spec)) facts.imports.push({ spec, names: [{ local: spec.split(".").pop() || "", name: spec.split(".").pop() || "" }] });
    }
    if (node.name === "packageDeclaration") facts.packageName = slice(node).replace(/^package\s+|;$/g, "").trim();
    if (node.name === "primary") {
      const prefix = find(node, "primaryPrefix");
      const suffix = (node.children.primarySuffix || []).some((item) =>
        "children" in item && !!find(item, "methodInvocationSuffix"));
      const target = prefix ? slice(prefix) : "";
      if (suffix && /^[\w$]+$/.test(target)) facts.calls.push({ from: scope, name: target });
    }
    for (const item of children(node)) if ("children" in item) visit(item, scope);
  }
  visit(tree, "");
  return facts;
}

export function parseSource(source: string, file: string, language: string): Facts {
  if (language === "Python") return parsePython(source);
  if (language === "Java") return parseJavaFile(source);
  return parseScript(source, file);
}


function emptySummary() {
  return { readiness: "insufficient" as "empty" | "insufficient" | "ready" | "partial", languages: [] as string[],
    sourceFiles: 0, parsedFiles: 0, unsupportedFiles: 0, skippedFiles: 0, failedFiles: 0, symbols: 0,
    imports: 0, resolvedLinks: 0, nodes: 0, relationships: 0, modules: 0, findings: [] as string[],
    added: 0, modified: 0, deleted: 0, reused: 0 };
}

export function assessReadiness(files: FileFact[], graph: ReturnType<typeof buildGraph>, allFileCount: number,
  summary: ReturnType<typeof emptySummary>) {
  summary.modules = graph.nodes.filter((n) => n.kind === "Module").length;
  summary.symbols = files.reduce((count, file) => count + file.facts.symbols.length, 0);
  summary.imports = files.reduce((count, file) => count + file.facts.imports.length, 0);
  const modules = new Set(graph.nodes.filter((n) => n.kind === "Module").map((n) => n.id));
  summary.resolvedLinks = graph.edges.filter((edge) => ["CALLS", "RENDERS", "ACCESSES", "USES"].includes(edge.type) ||
    edge.type === "DEPENDS_ON" && modules.has(edge.target)).length;
  const implementation = files.some((file) => file.facts.symbols.some((s) =>
    ["Function", "Method", "Component", "APIEndpoint"].includes(s.kind) && s.meaningful));
  const structure = summary.resolvedLinks > 0 || files.some((file) => file.facts.symbols.some((s) =>
    s.kind === "Method" && s.meaningful || ["APIEndpoint", "Component", "DatabaseModel"].includes(s.kind) && s.meaningful));
  const meaningful = implementation && structure;
  if (!allFileCount && !summary.sourceFiles) {
    summary.readiness = "empty";
    summary.findings.push("This repository has no usable project files. Push your code and retry.");
  } else if (!meaningful) {
    summary.readiness = "insufficient";
    summary.findings.push(summary.sourceFiles ? "No meaningful implementation relationships were extracted." :
      "Only documentation or configuration files were found.");
    summary.findings.push("Push your latest implementation code to GitHub and analyse again.");
  } else {
    summary.readiness = summary.unsupportedFiles || summary.skippedFiles || summary.failedFiles ? "partial" : "ready";
    if (summary.unsupportedFiles) summary.findings.push("Some language files have metadata only.");
    if (summary.skippedFiles) summary.findings.push("Some files exceeded the configured extraction limits.");
    if (summary.failedFiles) summary.findings.push("Some source files could not be parsed.");
  }
  return summary;
}

export function buildGraph(projectId: string, repositoryId: number, repositoryName: string, branch: string, files: FileFact[]) {
  const nodes = new Map<string, CodeNode>();
  const edges = new Map<string, CodeEdge>();
  const nodeId = (...parts: string[]) => hash(projectId, repositoryId, branch, ...parts);
  function node(kind: Kind, name: string, file = "", language = "", line = 0, endLine = 0, key = "") {
    const id = nodeId(kind, file, key || name);
    nodes.set(id, { id, kind, name, path: file, language, line, endLine });
    return id;
  }
  function edge(source: string, target: string, type: Link) {
    if (source === target) return;
    const id = hash(source, type, target);
    edges.set(id, { id, source, target, type });
  }
  const root = node("Repository", repositoryName, "", "", 0, 0, String(repositoryId));
  const modules = new Map<string, string>();
  const symbols = new Map<string, Map<string, { id: string; fact: SymbolFact }>>();
  const packages = new Map<string, string>();
  for (const file of files) {
    const parts = file.path.split("/");
    let parent = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const dir = parts.slice(0, i + 1).join("/");
      const id = node("Directory", parts[i]!, dir);
      edge(parent, id, "CONTAINS");
      parent = id;
    }
    const fileId = node("File", parts.at(-1)!, file.path, file.language);
    nodes.get(fileId)!.parseStatus = file.state;
    edge(parent, fileId, "CONTAINS");
    if (!file.facts.symbols.length && !file.facts.imports.length && !file.facts.calls.length) continue;
    const moduleId = node("Module", file.path, file.path, file.language);
    modules.set(file.path, moduleId);
    edge(fileId, moduleId, "DEFINES");
    const map = new Map<string, { id: string; fact: SymbolFact }>();
    symbols.set(file.path, map);
    for (const fact of file.facts.symbols) {
      const id = node(fact.kind, fact.name, file.path, file.language, fact.line, fact.endLine, fact.key);
      map.set(fact.key, { id, fact });
      const owner = map.get(fact.parent)?.id || moduleId;
      edge(owner, id, fact.kind === "APIEndpoint" ? "EXPOSES" : "DEFINES");
      if (file.facts.packageName && fact.kind === "Class" && !fact.parent) {
        packages.set(file.facts.packageName + "." + fact.name, file.path);
      }
    }
  }
  function resolve(file: FileFact, spec: string): string | undefined {
    if (packages.has(spec)) return packages.get(spec);
    let base: string;
    if (file.language === "Python") {
      if (spec.startsWith(".")) {
        const dots = /^\.+/.exec(spec)?.[0].length || 1;
        const dir = path.posix.dirname(file.path);
        base = path.posix.normalize(path.posix.join(dir, ...Array(dots - 1).fill(".."), spec.slice(dots).replace(/\./g, "/")));
      } else base = spec.replace(/\./g, "/");
    } else {
      if (!spec.startsWith(".")) return undefined;
      base = path.posix.normalize(path.posix.join(path.posix.dirname(file.path), spec));
    }
    if (base.startsWith("../") || base === "..") return undefined;
    const stem = base.replace(/\.(js|jsx|mjs|cjs|ts|tsx)$/, "");
    return [base, ...[".ts", ".tsx", ".js", ".jsx", ".py", ".java", ".mjs", ".cjs"].map((ext) => stem + ext),
      base + "/index.ts", base + "/index.tsx", base + "/index.js", base + "/__init__.py"].find((p) => modules.has(p));
  }
  function uniqueSymbol(file: string, name: string, parent?: string) {
    const candidates = [...(symbols.get(file)?.values() || [])].filter((s) =>
      s.fact.name === name && (parent === undefined || s.fact.parent === parent) && !["APIEndpoint", "DatabaseModel"].includes(s.fact.kind));
    return candidates.length === 1 ? candidates[0] : undefined;
  }
  for (const file of files) {
    const moduleId = modules.get(file.path);
    if (!moduleId) continue;
    const imported = new Map<string, { file: string; name: string }>();
    for (const imp of file.facts.imports) {
      const target = resolve(file, imp.spec);
      if (target) {
        const targetId = modules.get(target)!;
        edge(moduleId, targetId, "IMPORTS");
        edge(moduleId, targetId, "DEPENDS_ON");
        for (const name of imp.names) imported.set(name.local, { file: target, name: name.name });
      } else if (!imp.spec.startsWith(".") && file.language !== "Python" || !target && file.language === "Python" && !imp.spec.startsWith(".")) {
        const dependency = node("Dependency", imp.spec, "", file.language);
        edge(moduleId, dependency, "IMPORTS");
        edge(moduleId, dependency, "DEPENDS_ON");
      }
    }
    const local = symbols.get(file.path);
    for (const item of local?.values() || []) {
      if (item.fact.kind !== "APIEndpoint" || !item.fact.handler) continue;
      const imp = imported.get(item.fact.handler);
      const target = uniqueSymbol(file.path, item.fact.handler, "") ||
        (imp && imp.name !== "*" && imp.name !== "default" ? uniqueSymbol(imp.file, imp.name, "") : undefined);
      if (target && ["Function", "Method"].includes(target.fact.kind)) edge(item.id, target.id, "USES");
    }
    for (const call of file.facts.calls) {
      const source = local?.get(call.from)?.id || moduleId;
      const scope = local?.get(call.from)?.fact;
      let target: ReturnType<typeof uniqueSymbol>;
      if (call.receiver === "this" || call.receiver === "self") {
        const parent = scope?.kind === "Method" ? scope.parent : undefined;
        if (parent) target = uniqueSymbol(file.path, call.name, parent);
      } else if (!call.receiver) {
        let current = call.from;
        while (true) {
          target = uniqueSymbol(file.path, call.name, current);
          if (target || !current) break;
          current = local?.get(current)?.fact.parent || "";
        }
        const imp = imported.get(call.name);
        if (!target && imp && imp.name !== "*") {
          const targetFile = files.find((f) => f.path === imp.file);
          const name = imp.name === "default" ? targetFile?.facts.defaultName : imp.name;
          if (name) target = uniqueSymbol(imp.file, name, "");
        }
      }
      if (target && source !== target.id) {
        if (call.render && target.fact.kind === "Component") edge(source, target.id, "RENDERS");
        else if (!call.render && ["Function", "Method"].includes(target.fact.kind)) edge(source, target.id, "CALLS");
      }
      if (call.receiver && !["this", "self"].includes(call.receiver)) {
        const imp = imported.get(call.receiver);
        const model = [...(symbols.get(imp?.file || file.path)?.values() || [])].filter((s) =>
          s.fact.kind === "DatabaseModel" && s.fact.name === (imp?.name || call.receiver));
        if (model.length === 1) edge(source, model[0]!.id, "ACCESSES");
      }
    }
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

function ignored(file: string) {
  const parts = file.toLowerCase().split("/");
  if (parts.some((part) => ["node_modules", "dist", "build", ".next", "coverage", ".git", "vendor", ".venv",
    "venv", "__pycache__", "target", "out", ".gradle", ".idea", "generated", "secrets", ".ssh"].includes(part))) return true;
  const name = parts.at(-1) || "";
  return parts.some((part) => /^(?:secrets?|credentials?|\.env.*)$/.test(part)) ||
    name.startsWith(".") || /(?:secret|credential|password|private.?key|\.pem$|\.key$|\.p12$|\.lock$|\.min\.|\.generated\.|\.map$|\.d\.ts$)/i.test(name)
    || /(?:package-lock|yarn\.lock|pnpm-lock|poetry\.lock|composer\.lock)/i.test(name) || /[\x00-\x1f\x7f]/.test(file);
}

type TreeFile = { path: string; sha: string; size?: number };
async function repositoryTree(client: Awaited<ReturnType<typeof codebaseSource>>["client"], owner: string, repo: string, sha: string) {
  const result = await client.rest.git.getTree({ owner, repo, tree_sha: sha, recursive: "1" });
  if (!result.data.truncated) return result.data.tree;
  // GitHub truncates large recursive trees. Walk subtrees with a hard safety limit.
  const files: typeof result.data.tree = [];
  const queue = [{ sha, prefix: "" }];
  let requests = 0;
  while (queue.length) {
    const item = queue.shift()!;
    if (++requests > 150 || files.length > 15000) throw new HttpError(422, "Repository tree exceeds the analysis limit.");
    const tree = await client.rest.git.getTree({ owner, repo, tree_sha: item.sha });
    if (tree.data.truncated) throw new HttpError(422, "GitHub returned a truncated repository tree.");
    for (const entry of tree.data.tree) {
      const file = item.prefix + (entry.path || "");
      if (ignored(file)) continue;
      if (entry.type === "tree" && entry.sha) queue.push({ sha: entry.sha, prefix: file + "/" });
      else files.push({ ...entry, path: file });
    }
  }
  return files;
}

async function inspectSource(projectId: string, userId: string, previous: Snapshot | null,
  progress: (stage: string) => Promise<void>): Promise<Snapshot> {
  const { connection, client } = await codebaseSource(projectId, userId);
  const { owner, repoName: repo, repositoryId, selectedBranch: branch } = connection;
  await progress("Fetching repository tree");
  let commitSha: string;
  let treeSha: string;
  try {
    const head = await client.rest.repos.getBranch({ owner, repo, branch });
    commitSha = head.data.commit.sha;
    const commit = await client.rest.git.getCommit({ owner, repo, commit_sha: commitSha });
    treeSha = commit.data.tree.sha;
  } catch (error) {
    const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 0;
    let empty = status === 409;
    if (status === 404) {
      empty = await isEmptyRepository(client, owner, repo);
    }
    if (empty) return { repositoryId, branch, commitSha: "", analysedAt: new Date().toISOString(),
      files: [], nodes: [], edges: [], summary: { ...emptySummary(), readiness: "empty",
        findings: ["This repository has no commits or source code. Push your project code and retry."] } };
    throw error;
  }
  const sameScope = previous && previous.repositoryId === repositoryId && previous.branch === branch;
  if (sameScope && previous.commitSha === commitSha && !previous.summary.skippedFiles && !previous.summary.failedFiles) return previous;
  const tree = await repositoryTree(client, owner, repo, treeSha);
  await progress("Inspecting source files");
  const allFiles: TreeFile[] = tree.filter((entry) => entry.type === "blob" && entry.mode !== "120000" && entry.path && entry.sha && !ignored(entry.path))
    .map((entry) => ({ path: entry.path!, sha: entry.sha!, ...(entry.size !== undefined ? { size: entry.size } : {}) }));
  const candidates = allFiles.filter((file) => extensions[path.posix.extname(file.path).toLowerCase()])
    .sort((a, b) => a.path.localeCompare(b.path));
  const summary = emptySummary();
  summary.sourceFiles = candidates.length;
  summary.languages = [...new Set(candidates.map((file) => extensions[path.posix.extname(file.path).toLowerCase()]!))].sort();
  const old = new Map((sameScope ? previous.files : []).map((file) => [file.path, file]));
  const files: FileFact[] = [];
  let fetchedBytes = 0;
  const totalBytes = Math.min(32 * 1024 * 1024, Math.max(maxBytes, Number(process.env.CODEBASE_MAX_TOTAL_BYTES) || 8 * 1024 * 1024));
  let parsedAttempts = 0;
  for (const candidate of candidates.slice(0, 2000)) {
    const language = extensions[path.posix.extname(candidate.path).toLowerCase()]!;
    const cached = old.get(candidate.path);
    if (cached) old.delete(candidate.path);
    if (cached?.sha === candidate.sha && ["parsed", "unsupported"].includes(cached.state)) {
      files.push(cached); summary.reused++;
      if (cached.state === "parsed") summary.parsedFiles++;
      continue;
    }
    if (cached) summary.modified++; else summary.added++;
    if (!supported.has(language)) {
      summary.unsupportedFiles++;
      files.push({ ...candidate, language, facts: makeFacts(), state: "unsupported" }); continue;
    }
    if (parsedAttempts >= maxFiles || (candidate.size ?? maxBytes + 1) > maxBytes || fetchedBytes + (candidate.size ?? maxBytes) > totalBytes) {
      summary.skippedFiles++;
      files.push({ ...candidate, language, facts: makeFacts(), state: "skipped" }); continue;
    }
    parsedAttempts++;
    const blob = await client.rest.git.getBlob({ owner, repo, file_sha: candidate.sha });
    if (blob.data.encoding !== "base64") throw new HttpError(502, "GitHub returned an unsupported file encoding");
    const bytes = Buffer.from(blob.data.content, "base64");
    fetchedBytes += bytes.length;
    let facts = makeFacts();
    let state: FileFact["state"] = "parsed";
    try {
      if (bytes.length > maxBytes || bytes.includes(0)) throw new Error("Binary or oversized");
      const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      facts = parseSource(source, candidate.path, language);
      summary.parsedFiles++;
    } catch { summary.failedFiles++; state = "failed"; }
    files.push({ ...candidate, language, facts, state });
    if (parsedAttempts % 10 === 0) await progress("Analysing AST structures");
  }
  summary.deleted = old.size;
  summary.skippedFiles += Math.max(0, candidates.length - 2000);
  summary.unsupportedFiles = files.filter((file) => !supported.has(file.language)).length;
  await progress("Building Codebase Graph");
  const graph = buildGraph(projectId, repositoryId, connection.fullName, branch, files);
  assessReadiness(files, graph, allFiles.length, summary);
  const canGenerate = summary.readiness === "ready" || summary.readiness === "partial";
  summary.nodes = canGenerate ? graph.nodes.length : 0;
  summary.relationships = canGenerate ? graph.edges.length : 0;
  const snapshot: Snapshot = { repositoryId, branch, commitSha, analysedAt: new Date().toISOString(),
    files, nodes: canGenerate ? graph.nodes : [], edges: canGenerate ? graph.edges : [], summary };
  if (snapshot.nodes.length > 10000 || snapshot.edges.length > 30000 || Buffer.byteLength(JSON.stringify(snapshot)) > 8 * 1024 * 1024) {
    throw new HttpError(422, "Analysis exceeds graph storage limits. Reduce CODEBASE_MAX_FILES.");
  }
  return snapshot;
}


async function projectGraph(projectId: string, next: Snapshot, previous: Snapshot | null) {
  const session = neo4jDriver.session();
  const same = previous && previous.repositoryId === next.repositoryId && previous.branch === next.branch;
  const oldNodes = new Map((same ? previous.nodes : []).map((n) => [n.id, n]));
  const oldEdges = new Map((same ? previous.edges : []).map((e) => [e.id, e]));
  const newNodes = new Map(next.nodes.map((n) => [n.id, n]));
  const newEdges = new Map(next.edges.map((e) => [e.id, e]));
  try {
    await session.executeWrite(async (tx) => {
      await tx.run("MATCH (:AetherRequirement {projectId: $projectId})-[r:RELATED_TO]->(:AetherCode {projectId: $projectId}) " +
        "WHERE r.codeTraceProjectId = $projectId DELETE r", { projectId });
      if (!same || !next.nodes.length) {
        await tx.run("MATCH (n:AetherCode {projectId: $projectId}) DETACH DELETE n", { projectId });
      } else {
        const removedEdges = [...oldEdges.keys()].filter((id) => !newEdges.has(id));
        await tx.run("MATCH ()-[r]->() WHERE r.projectId = $projectId AND r.codeEdgeId IN $ids DELETE r",
          { projectId, ids: removedEdges });
        await tx.run("MATCH (n:AetherCode {projectId: $projectId}) WHERE n.id IN $ids DETACH DELETE n",
          { projectId, ids: [...oldNodes.keys()].filter((id) => !newNodes.has(id)) });
      }
      for (const kind of kinds) {
        const changed = next.nodes.filter((n) => n.kind === kind && JSON.stringify(oldNodes.get(n.id)) !== JSON.stringify(n));
        if (!changed.length) continue;
        await tx.run("UNWIND $nodes AS row MERGE (n:AetherCode {projectId: $projectId, id: row.id}) " +
          "SET n:" + kind + ", n += row, n.repositoryId = $repositoryId, n.branch = $branch",
          { projectId, nodes: changed, repositoryId: next.repositoryId, branch: next.branch });
      }
      for (const type of links) {
        const added = next.edges.filter((e) => e.type === type && !oldEdges.has(e.id));
        if (!added.length) continue;
        await tx.run("UNWIND $edges AS row MATCH (a:AetherCode {projectId: $projectId, id: row.source}), " +
          "(b:AetherCode {projectId: $projectId, id: row.target}) " +
          "MERGE (a)-[r:" + type + " {codeEdgeId: row.id, projectId: $projectId}]->(b)", { projectId, edges: added });
      }
      await tx.run("MATCH (n:AetherCode {projectId: $projectId, kind: 'Repository'}) " +
        "SET n.commitSha = $sha, n.analysedAt = $at", { projectId, sha: next.commitSha, at: next.analysedAt });
    });
  } catch {
    throw new HttpError(503, "Neo4j is unavailable. The codebase graph was not updated.");
  } finally { await session.close(); }
}

async function hasProjection(projectId: string, snapshot: Snapshot) {
  if (!snapshot.nodes.length) return true;
  const session = neo4jDriver.session();
  try {
    const result = await session.executeRead((tx) => tx.run(
      "MATCH (n:AetherCode {projectId: $projectId, kind: 'Repository'}) RETURN n.commitSha AS sha", { projectId }));
    return result.records[0]?.get("sha") === snapshot.commitSha;
  } catch {
    throw new HttpError(503, "Neo4j is unavailable. Check connectivity and retry.");
  } finally { await session.close(); }
}

export async function codebaseStatus(projectId: string, userId: string) {
  await requireProjectAccess(projectId, userId);
  const connection = await GitHubConnection.findOne({ projectId });
  if (!connection) return { status: "not_connected" };
  const analysis = connection.analysis;
  const snapshot = analysis?.snapshot as Snapshot | undefined;
  const assessment = analysis?.assessment as Pick<Snapshot, "summary" | "commitSha" | "analysedAt"> | undefined;
  const expired = analysis?.status === "running" && new Date(analysis.leaseUntil || 0).getTime() < Date.now();
  return { status: expired ? "failed" : analysis?.status || "not_started", stage: expired ? "" : analysis?.stage || "",
    message: expired ? "The analysis was interrupted. Start it again to retry." : analysis?.message || "",
    repository: connection.fullName, branch: connection.selectedBranch,
    commitSha: assessment?.commitSha || snapshot?.commitSha || "", analysedAt: snapshot?.analysedAt || null,
    summary: assessment?.summary || snapshot?.summary || null,
    graphAvailable: analysis?.status === "complete" && !!snapshot?.nodes.length,
    traceCount: analysis?.traces?.length || 0, traces: analysis?.traces || [] };
}

export async function codebaseRevision(projectId: string, userId: string) {
  const { connection, client } = await codebaseSource(projectId, userId);
  const { owner, repoName: repo, selectedBranch: branch } = connection;
  try {
    const head = await client.rest.repos.getBranch({ owner, repo, branch });
    return { branch, commitSha: head.data.commit.sha };
  } catch (error) {
    const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 0;
    if (status === 409) return { branch, commitSha: "" };
    if (status === 404) {
      if (await isEmptyRepository(client, owner, repo)) return { branch, commitSha: "" };
      throw new HttpError(404, "Selected branch was not found. Reconnect the repository.");
    }
    throw error;
  }
}

async function runAnalysis(projectId: string, userId: string, jobId: string, previous: Snapshot | null) {
  const progress = async (stage: string) => {
    const result = await GitHubConnection.updateOne({ projectId, "analysis.jobId": jobId },
      { $set: { "analysis.stage": stage, "analysis.leaseUntil": new Date(Date.now() + 10 * 60_000) } });
    if (!result.matchedCount) throw new HttpError(409, "Analysis was cancelled");
  };
  try {
    const snapshot = await inspectSource(projectId, userId, previous, progress);
    await GitHubConnection.updateOne({ projectId, "analysis.jobId": jobId }, {
      $set: { "analysis.assessment": { summary: snapshot.summary, commitSha: snapshot.commitSha, analysedAt: snapshot.analysedAt } }
    });
    const projectionCurrent = previous ? await hasProjection(projectId, previous) : false;
    if (previous && projectionCurrent && snapshot === previous) {
      await GitHubConnection.updateOne({ projectId, "analysis.jobId": jobId }, {
        $set: { "analysis.status": "complete", "analysis.stage": "", "analysis.message": "Repository is already up to date." },
        $unset: { "analysis.jobId": "", "analysis.leaseUntil": "" }
      });
      return;
    }
    await progress("Validating and saving graph");
    if (snapshot.nodes.length || previous?.nodes.length) await projectGraph(projectId, snapshot, projectionCurrent ? previous : null);
    await GitHubConnection.updateOne({ projectId, "analysis.jobId": jobId,
      repositoryId: snapshot.repositoryId, selectedBranch: snapshot.branch }, {
      $set: { "analysis.status": "complete", "analysis.stage": "", "analysis.message": "", "analysis.snapshot": snapshot,
        "analysis.traces": [], lastSyncedAt: new Date() },
      $unset: { "analysis.jobId": "", "analysis.leaseUntil": "" }
    });
  } catch (error) {
    let message = "Analysis failed. Check GitHub access and Neo4j connectivity, then retry.";
    if (error instanceof HttpError) message = error.message;
    else if (typeof error === "object" && error && "status" in error) {
      const status = Number(error.status);
      if (status === 403 || status === 429) message = "GitHub denied access or reached its rate limit. Check permissions and retry later.";
      if (status === 404) message = "Selected branch or repository was not found. Reconnect it and retry.";
    }
    await GitHubConnection.updateOne({ projectId, "analysis.jobId": jobId }, {
      $set: { "analysis.status": "failed", "analysis.stage": "", "analysis.message": message },
      $unset: { "analysis.jobId": "", "analysis.leaseUntil": "" }
    }).catch(() => undefined);
  }
}

export async function startCodebaseAnalysis(projectId: string, userId: string) {
  await requireProjectAccess(projectId, userId, true);
  const connection = await GitHubConnection.findOne({ projectId });
  if (!connection) throw new HttpError(404, "Connect a GitHub repository first");
  await GitHubConnection.updateOne({ _id: connection._id, analysis: null }, { $set: { analysis: {} } });
  const jobId = randomUUID();
  const locked = await GitHubConnection.findOneAndUpdate({
    _id: connection._id, repositoryId: connection.repositoryId, selectedBranch: connection.selectedBranch,
    "analysis.traceLeaseUntil": { $not: { $gte: new Date() } },
    $or: [{ "analysis.status": { $ne: "running" } }, { "analysis.leaseUntil": { $lt: new Date() } }]
  }, { $set: { "analysis.status": "running", "analysis.stage": "Starting analysis", "analysis.message": "",
    "analysis.jobId": jobId, "analysis.leaseUntil": new Date(Date.now() + 10 * 60_000) } }, { returnDocument: "after" });
  if (!locked) throw new HttpError(409, "Codebase analysis is already running");
  const previous = locked.analysis?.snapshot as Snapshot | undefined;
  // The database lease prevents duplicate jobs. A restart can retry after the lease expires.
  void runAnalysis(projectId, userId, jobId, previous || null).catch(() => undefined);
  return { status: "running" };
}

const commonWords = new Set(["shall", "should", "must", "with", "from", "that", "this", "will", "have",
  "user", "users", "system", "application", "provide", "allow", "able", "function", "class", "service", "requirement"]);
function terms(text: string) {
  return new Set((text.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().match(/[a-z0-9]+/g) || [])
    .filter((word) => word.length >= 5 && !commonWords.has(word)));
}
function similarity(a: number[], b: number[]) {
  if (a.length !== b.length) return 0;
  const dot = a.reduce((sum, value, i) => sum + value * b[i]!, 0);
  const norm = Math.sqrt(a.reduce((sum, v) => sum + v * v, 0) * b.reduce((sum, v) => sum + v * v, 0));
  return norm ? Math.min(1, Math.max(0, dot / norm)) : 0;
}

export async function suggestCodeTraces(projectId: string, userId: string) {
  await requireProjectAccess(projectId, userId, true);
  const job = randomUUID();
  const connection = await GitHubConnection.findOneAndUpdate({
    projectId, "analysis.status": "complete", "analysis.traceLeaseUntil": { $not: { $gte: new Date() } }
  }, { $set: { "analysis.traceJobId": job, "analysis.traceLeaseUntil": new Date(Date.now() + 30 * 60_000) } },
  { returnDocument: "after" });
  const snapshot = connection?.analysis?.snapshot as Snapshot | undefined;
  if (!connection) throw new HttpError(409, "Complete analysis first or wait for the current trace job");
  try {
    if (!snapshot?.nodes.length) throw new HttpError(409, "A meaningful Codebase Graph is required");
    const requirements = await Requirement.find({ projectId, status: "accepted" })
      .select("requirementId description version").sort({ requirementId: 1 }).limit(101).lean();
    if (!requirements.length) throw new HttpError(409, "Approve requirements and sync the Intent Graph first");
    if (requirements.length > 100) throw new HttpError(422, "Trace matching supports up to 100 approved requirements");
    const connected = new Set(snapshot.edges.filter((e) => ["CALLS", "RENDERS", "EXPOSES", "ACCESSES"].includes(e.type))
      .flatMap((e) => [e.source, e.target]));
    const symbols = snapshot.nodes.filter((n) => ["Function", "Method", "Component", "APIEndpoint", "DatabaseModel"].includes(n.kind)
      && connected.has(n.id)).map((node) => ({ node, words: terms(node.name + " " + node.path) }));
    const pairs: Array<{ ri: number; ni: number; evidence: string[] }> = [];
    const candidates: typeof symbols = [];
    for (let ri = 0; ri < requirements.length; ri++) {
      const words = terms(requirements[ri]!.description);
      for (const symbol of symbols) {
        const evidence = [...symbol.words].filter((word) => words.has(word));
        if (!evidence.length) continue;
        let ni = candidates.indexOf(symbol);
        if (ni < 0) { if (candidates.length >= 200) continue; ni = candidates.push(symbol) - 1; }
        pairs.push({ ri, ni, evidence });
      }
    }
    const query = pairs.length ? await requestEmbeddings(requirements.map((r) => r.description.slice(0, 1000)), "query") : [];
    const passages = pairs.length ? await requestEmbeddings(candidates.map(({ node }) =>
      (node.kind + " " + node.name + " in " + node.path).slice(0, 1000)), "passage") : [];
    const ranked = pairs.map((pair) => ({ ...pair, confidence: similarity(query[pair.ri]!, passages[pair.ni]!) }))
      .filter((pair) => pair.confidence >= 0.82).sort((a, b) => b.confidence - a.confidence);
    const counts = new Map<number, number>();
    const traces = ranked.filter((pair) => {
      const count = counts.get(pair.ri) || 0;
      counts.set(pair.ri, count + 1);
      return count < 2;
    }).map((pair) => ({
      requirementId: String(requirements[pair.ri]!._id), requirementName: requirements[pair.ri]!.requirementId,
      nodeId: candidates[pair.ni]!.node.id, nodeName: candidates[pair.ni]!.node.name,
      confidence: pair.confidence, evidence: pair.evidence
    }));
    const session = neo4jDriver.session();
    try {
      await session.executeWrite(async (tx) => {
      await tx.run("MATCH (:AetherRequirement {projectId: $projectId})-[r:RELATED_TO]->(:AetherCode {projectId: $projectId}) " +
        "WHERE r.codeTraceProjectId = $projectId DELETE r", { projectId });
        const root = await tx.run("MATCH (n:AetherCode {projectId: $projectId, kind: 'Repository'}) RETURN n.commitSha AS sha", { projectId });
        if (root.records[0]?.get("sha") !== snapshot.commitSha) throw new HttpError(409, "Code graph is out of sync");
        const matched = await tx.run("UNWIND $requirements AS row MATCH (r:AetherRequirement {projectId: $projectId, id: row.id}) " +
          "WHERE r.version = row.version RETURN count(r) AS count", {
          projectId, requirements: requirements.map((r) => ({ id: String(r._id), version: r.version || 1 }))
        });
        if (matched.records[0]?.get("count").toNumber() !== requirements.length) {
          throw new HttpError(409, "Sync the approved Intent Graph before suggesting links");
        }
        await tx.run("MATCH (:AetherRequirement {projectId: $projectId})-[r:RELATED_TO]->(:AetherCode {projectId: $projectId}) " +
          "WHERE r.codeTraceProjectId = $projectId DELETE r", { projectId });
        await tx.run("UNWIND $traces AS row MATCH (r:AetherRequirement {projectId: $projectId, id: row.requirementId}), " +
          "(n:AetherCode {projectId: $projectId, id: row.nodeId}) " +
          "CREATE (r)-[:RELATED_TO {codeTraceProjectId: $projectId, inferred: true, confidence: row.confidence, evidence: row.evidence}]->(n)",
        { projectId, traces });
      });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(503, "Neo4j is unavailable. Trace suggestions were not saved.");
    } finally { await session.close(); }
    await GitHubConnection.updateOne({ projectId, "analysis.traceJobId": job }, { $set: { "analysis.traces": traces } });
    return { traces, examinedRequirements: requirements.length };
  } finally {
    await GitHubConnection.updateOne({ projectId, "analysis.traceJobId": job },
      { $unset: { "analysis.traceJobId": "", "analysis.traceLeaseUntil": "" } });
  }
}

export async function codebaseGraph(projectId: string, userId: string, options: {
  search: string; kind: string; type: string; focus: string;
}) {
  await requireProjectAccess(projectId, userId);
  const connection = await GitHubConnection.findOne({ projectId });
  const snapshot = connection?.analysis?.snapshot as Snapshot | undefined;
  if (!snapshot?.nodes.length || connection?.analysis?.status !== "complete") {
    throw new HttpError(404, "No current Codebase Graph is available");
  }
  if (options.kind && !kinds.includes(options.kind as Kind) || options.type && !links.includes(options.type as Link)) {
    throw new HttpError(400, "Invalid graph filter");
  }
  const matching = snapshot.nodes.filter((node) => (!options.kind || node.kind === options.kind) &&
    (!options.search || (node.name + " " + node.path).toLowerCase().includes(options.search.toLowerCase())));
  let selected = matching;
  if (options.focus) {
    const adjacent = new Set([options.focus]);
    for (const edge of snapshot.edges) if ((!options.type || edge.type === options.type) &&
      (edge.source === options.focus || edge.target === options.focus)) {
      adjacent.add(edge.source); adjacent.add(edge.target);
    }
    selected = matching.filter((n) => adjacent.has(n.id));
  } else if (!options.search && !options.kind) {
    const order: Kind[] = ["Repository", "Directory", "File", "Module", "Class", "Component", "APIEndpoint", "Function", "Method", "DatabaseModel", "Dependency"];
    selected = [...matching].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  }
  const page = selected.slice(0, 100);
  const session = neo4jDriver.session();
  try {
    const result = await session.executeRead(async (tx) => {
      const root = await tx.run("MATCH (n:AetherCode {projectId: $projectId, kind: 'Repository'}) RETURN n.commitSha AS sha", { projectId });
      if (root.records[0]?.get("sha") !== snapshot.commitSha) throw new Error("Graph revision mismatch");
      const rows = await tx.run("MATCH (a:AetherCode {projectId: $projectId})-[r]->(b:AetherCode {projectId: $projectId}) " +
        "WHERE a.id IN $ids AND b.id IN $ids AND type(r) IN $types " +
        "RETURN a.id AS source, b.id AS target, type(r) AS type, r.codeEdgeId AS id",
        { projectId, ids: page.map((n) => n.id), types: options.type ? [options.type] : links });
      return rows.records.map((r) => ({ id: String(r.get("id")), source: String(r.get("source")),
        target: String(r.get("target")), type: String(r.get("type")) }));
    });
    return { nodes: page, edges: result, total: selected.length, limited: selected.length > page.length };
  } catch {
    throw new HttpError(503, "Codebase graph is unavailable or out of sync. Retry analysis.");
  } finally { await session.close(); }
}


