# Phase 1 API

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
- `DELETE /projects/:projectId/documents/:documentId`

Files use local disk storage in development. Upload extracts plain text only. There is no chunking, embedding, indexing, retrieval, or AI answer endpoint in this phase.
