# Aether -- Project Overview

> This document describes the long-term product direction. It is not a list of features already implemented. Phase 1 currently provides authentication, projects, document storage, and service foundations; AI/RAG work belongs in `ai-services/` and remains future work.

## 1. Project Identity

**Project name:** Aether\
**Project type:** Intent-aware engineering intelligence platform\
**Primary domain:** AI-assisted software engineering\
**Core idea:** Preserve project intent and continuously verify that
software implementation remains aligned with that intent.

## 2. Problem Statement

AI coding agents can generate and modify code quickly, but they may not
consistently retain the complete context of a project. Requirements,
architectural decisions, constraints and assumptions can be
misunderstood, overlooked or become outdated as development progresses.

This creates several problems:

-   Requirements may be missed or implemented incorrectly.
-   Architectural decisions may be silently changed.
-   Developers may lose track of why a particular implementation exists.
-   It can be difficult to connect requirements with files, functions
    and tests.
-   AI-generated changes may introduce security, quality or regression
    issues.
-   Teams may lack evidence showing whether a requirement has actually
    been satisfied.

Aether provides an intent-management and verification layer between
project requirements, developers, codebases and external AI coding
agents.

## 3. Proposed Solution

Aether ingests project documents such as PRDs, SRS documents, ADRs and
README files. It extracts structured project intent, lets a human review
and approve that information, and stores approved intent in a versioned
Intent Graph.

External AI coding agents can request relevant approved context through
the Model Context Protocol (MCP). Aether tracks code changes through
repository and developer-workspace integrations, maps implementation
evidence to requirements, and verifies pull requests against approved
intent.

Aether does not replace coding agents and does not independently take
ownership of code generation. It supplies context, tracks
implementation, verifies changes and helps developers act on findings.

## 4. Core Objectives

1.  Extract requirements, decisions, constraints, assumptions and
    workflows from project documents.
2.  Let humans validate extracted information before it becomes
    authoritative.
3.  Maintain a versioned Intent Graph.
4.  Provide task-relevant approved context to external coding agents.
5.  Understand repository structure and code entities.
6.  Track local and GitHub code changes.
7.  Map implementation evidence to approved requirements.
8.  Verify changes against requirements, architecture, security rules
    and tests.
9.  Provide evidence-backed findings.
10. Support correction and re-verification loops.

## 5. Core Concepts

### 5.1 Project Intent

The expected behavior and rules of a software project. It includes:

-   Requirements
-   Architectural decisions
-   Constraints
-   Assumptions
-   User workflows
-   Acceptance criteria

### 5.2 Intent Graph

A structured graph containing approved intent items and their
relationships. It preserves history and supports traceability.

Example relationships:

-   depends_on
-   conflicts_with
-   supersedes
-   related_to
-   implemented_by
-   tested_by

### 5.3 Implementation Layer

Represents the actual codebase:

-   Repositories
-   Modules
-   Files
-   Functions
-   Classes
-   API endpoints
-   Tests
-   Pull requests and commits

The intent layer and implementation layer must remain distinct. A
detected code change is evidence of implementation activity, not proof
that a requirement is complete.

### 5.4 External Coding Agents

Tools such as Claude Code, Cursor, Codex or other MCP-compatible coding
agents. They generate or modify code. Aether provides approved context
and verification feedback.

## 6. Internal Agent Roles

Aether will use no more than three internal agent roles.

### Intent Agent

-   Extracts structured intent from documents.
-   Retrieves relevant project context.
-   Identifies possible ambiguity or conflict.
-   Prepares proposed intent updates.

### Orchestrator Agent

-   Coordinates workflows.
-   Identifies impacted intent and code entities.
-   Selects required verification operations.
-   Coordinates re-verification and consolidates results.

### Verification Agent

-   Reasons about requirement compliance.
-   Reviews architecture conformance.
-   Interprets code-quality and security findings.
-   Evaluates test evidence.
-   Produces evidence-backed findings.

Routine checks such as compilation, linting, secret scanning, dependency
auditing and test execution should be performed by deterministic tools
rather than separate agents.

## 7. Primary User Workflow

1.  User creates an Aether project.
2.  User uploads PRD, SRS, ADR and other project documents.
3.  Aether parses documents and extracts text.
4.  RAG retrieves relevant source passages.
5.  Intent Agent proposes structured requirements, decisions,
    constraints, assumptions and workflows.
6.  User reviews and approves the extracted intent.
7.  Aether creates or updates the Intent Graph.
8.  User connects a GitHub repository and local VS Code workspace.
9.  An external coding agent requests task-relevant context through MCP.
10. The coding agent implements the task.
11. Aether detects code changes and maps possible implementation
    evidence to requirements.
12. Developer opens a pull request.
13. Aether runs relevant verification checks.
14. Aether presents findings with evidence and source references.
15. Developer selects findings to address.
16. External coding agent receives approved correction context through
    MCP.
17. Updated changes are detected and re-verified.
18. Human reviewer makes the final merge decision.

## 8. Scope

### Core MVP

-   Authentication and project management.
-   PDF, DOCX and Markdown upload.
-   Document parsing and chunking.
-   Embedding generation and vector retrieval.
-   RAG-based requirement extraction.
-   Human review and approval.
-   Intent Graph visualization.
-   GitHub repository connection.
-   Basic VS Code change tracking.
-   MCP-based context retrieval.
-   Pull request verification.
-   Basic feedback and re-verification.

### Later / Advanced Scope

-   Multi-repository projects.
-   Advanced cross-module impact analysis.
-   Advanced temporal graph queries.
-   Jira integration.
-   Slack notifications.
-   Advanced project health analytics.
-   Expanded language and framework support.

## 9. Non-Goals and Guardrails

-   Aether is not a replacement for Claude Code, Cursor or other coding
    agents.
-   Aether does not automatically merge pull requests.
-   Extracted intent is not authoritative until reviewed and approved.
-   Implementation detected is not equivalent to verified.
-   Aether should not ingest all Slack conversations by default.
-   The initial product should avoid unnecessary microservices and
    infrastructure.

## 10. Success Criteria

A successful Aether MVP should demonstrate that:

-   A user can upload project documents and extract structured intent.
-   A human can approve and edit the extracted intent.
-   Approved intent is represented in a traceable graph.
-   An MCP-compatible coding agent can retrieve relevant approved
    context.
-   Code changes can be associated with potentially impacted
    requirements.
-   A pull request can trigger verification.
-   Findings include evidence, affected requirements and file
    references.
-   Updated code can be re-verified while preserving history.
