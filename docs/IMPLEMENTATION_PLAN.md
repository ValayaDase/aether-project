# Aether implementation plan

## Phase 1: foundation

The folders have separate jobs:

1. `backend/`: Express configuration, MongoDB and Neo4j connections, authentication, access checks, project CRUD, and document management.
2. `frontend/`: a small JavaScript UI to try registration, login, project creation, and project listing.
3. `ai-services/`: a Python/FastAPI service boundary for future AI work. It currently exposes only health and connection-check endpoints.

### Implemented

- Backend configuration, CORS, Helmet, health checks, and centralized errors.
- User registration and login with password hashes and signed JWT bearer tokens.
- Current-user endpoint and client-side logout for stateless tokens.
- Project CRUD, project membership, role checks, and project-scoped access.
- PDF, DOCX, TXT, and Markdown upload, basic text extraction, metadata, list, details, and delete.
- Next.js JavaScript pages for login, registration, and a protected dashboard.
- FastAPI starter and a timed Node-to-Python health request.

### Still needed on this machine

- Install a Python interpreter, create `ai-services/.venv`, and install `requirements.txt`.
- Rotate the Neo4j password because the previous value was exposed, then update the ignored `backend/.env` file.
- Resolve the local TLS certificate trust issue for the Neo4j Aura connection.

## Future AI work

Implement RAG, embeddings, vector search, intent extraction, and agents inside `ai-services/` when that phase begins. Keep MongoDB/Neo4j access and application authorization in the Node backend. The current project contains no RAG implementation.
