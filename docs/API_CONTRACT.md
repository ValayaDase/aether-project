# Aether API

Base URL: `http://localhost:5000/api`

Successful responses use `{ "success": true, "data": ... }`. Errors use `{ "success": false, "message": "..." }`.

## Health

- `GET /health`
- `GET /health/mongodb`
- `GET /health/neo4j`
- `GET /health/ai-service` (calls FastAPI with a timeout)

## Authentication

- `POST /auth/register` — `{ "name", "email", "password" }`
- `POST /auth/login` — `{ "email", "password" }`
- `GET /auth/me` — bearer token required
- `POST /auth/logout` — bearer token required; client must discard its token

Registration and login return `{ user, token }` in `data`. Send the token as `Authorization: Bearer <token>`.

## Projects

All project routes require a bearer token.

- `POST /projects` — `{ "name", "description?" }`
- `GET /projects` — projects the current user belongs to, with their role
- `GET /projects/:projectId`
- `PUT /projects/:projectId` or `PATCH /projects/:projectId`
- `DELETE /projects/:projectId` — owner only
- `GET /projects/:projectId/members`
- `POST /projects/:projectId/members` — `{ "email", "role": "admin" | "member" }`
- `PATCH /projects/:projectId/members/:memberId` — owner changes role
- `DELETE /projects/:projectId/members/:memberId`

## Documents

All document routes require a bearer token and project membership.

- `POST /projects/:projectId/documents` — multipart form field `file`; PDF, DOCX, TXT, or Markdown; maximum 10 MB
- `GET /projects/:projectId/documents` — metadata list
- `GET /projects/:projectId/documents/:documentId` — metadata and extracted text
- `POST /projects/:projectId/documents/:documentId/index` — parse, chunk, embed, and safely replace the document's searchable generation
- `DELETE /projects/:projectId/documents/:documentId`

Files use local disk storage in development. Upload extracts plain text and retains the original file for AI processing.

## Requirement extraction

All routes require a bearer token and project membership.

- `POST /projects/:projectId/requirements/extract` — JSON `{ "documentIds": ["..."] }`; select 1 to 10 documents in that project. Results are saved as `pending_review`.
- `GET /projects/:projectId/requirements` — list requirements; optional `status` and `documentId` filters.
- `GET /projects/:projectId/requirements/:requirementId` — read one requirement in the project.
- `POST /projects/:projectId/requirements/manual` — create a pending requirement with description, type, category, priority, and tags.
- `PATCH /projects/:projectId/requirements/:requirementId` — edit description, requirementType, primaryCategory, priority, tags, or links. Send `{ "status": "accepted" | "rejected" | "pending_review" }` separately for review. Content edits return the item to pending review.
- `GET /projects/:projectId/requirements/:requirementId/history` — current and previous versions, newest first.
- `GET /projects/:projectId/requirements/validation` — duplicate candidates, wording findings, suggested links, and categories to review.
- `GET /projects/:projectId/requirements/graph` — approved nodes and directed edges.
- `POST /projects/:projectId/requirements/graph/sync` — replace the project's Neo4j projection with the current approved graph.
- `POST /projects/:projectId/requirements/clarify` — generate optional project clarification questions.

Links use `{ "targetId": "<MongoDB requirement ID>", "type": "depends_on" | "related_to" | "conflicts_with" }`. A requirement can only be approved after its dependencies. Dependency cycles are rejected. An approved requirement with approved dependents cannot be edited or withdrawn until those dependents return to review.

Results include classification, priority, source/page/section, supporting text, confidence, quality analysis, suggestions, and issues. Assumptions, constraints, business rules, and informational statements are stored separately on the extraction record. Clients call through Node; FastAPI requires the shared `AI_INTERNAL_API_KEY`.

## Existing RAG chunk API

- `POST /document-chunks/store` — store or safely replace a document's chunk generation.
- `POST /document-chunks/search` — search active chunks for an authorized project.

Atlas index `document_chunks_vector_index` must include `generation` as a filter field for active-generation filtering.

## RAG question answering

All RAG routes require a bearer token and project membership.

- `POST /projects/:projectId/rag/ask` — JSON `{ "question": "..." }`; searches active indexed document chunks and returns a grounded answer with source snippets, document IDs, chunk numbers, and similarity scores.

FastAPI receives requests from the Node backend using the private service key. It forwards the user's bearer token to Node's protected chunk search, which checks project membership again.

## Local model status

`GET /health/ollama` requires the Aether bearer token and checks whether the configured Ollama server responds and has the selected model installed. The check lists model metadata only. It does not load or run inference.

## GitHub integration

See [GitHub integration](GITHUB_INTEGRATION.md) for the installation, repository, branch and project connection endpoints.

## Codebase analysis API

All routes require a bearer token and project membership. Analysis and trace suggestions require an owner or admin. Under `/api/github/codebase/:projectId`, POST `/analyze` starts or rechecks a job, GET `/status` returns progress and findings, GET `/revision` checks the latest commit, GET `/graph` returns a filtered graph page, and POST `/traces` suggests intent links. Graph query parameters are `search`, `kind`, `type` and `focus`. See [GitHub integration](GITHUB_INTEGRATION.md).
