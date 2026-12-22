# Implementation status

## Phase 2 — Requirement validation and intent graph

- The project requirement workspace lists, searches, edits, categorizes, approves, and rejects requirements. Manual entries reuse the existing creation API.
- Validation flags similar wording, extraction-time duplicate findings, vague language, and possible missing category coverage. Findings are suggestions for human review.
- Reviewers can add dependency, related, and conflict links. Python extraction suggests dependencies and conflicts for review. Explicit references can also suggest dependencies. Dependency cycles are rejected.
- Only accepted requirements and links between accepted requirements appear in the React Flow graph. Dependencies must be approved first. Approved dependents must be returned to review before their dependency can be changed.
- Edits return requirements to review. Each update records the previous version, editor, and timestamp. Older records start at version 1.
- The graph is generated from MongoDB records. The workspace can copy the approved graph to Neo4j. Sync is explicit, so repeat it after changes before using the Neo4j projection.
- Backend validation and graph unit tests run with `npm test` in `backend/`. Run `npm run build` in both Node services to check compilation.
- Run `python -m unittest discover -s tests` in `ai-services/` with the virtual environment activated to test dependency suggestions.

## Phase 1 foundation

## Implemented in the codebase

- **Frontend foundation:** Next.js App Router pages are JavaScript (`.js`), with registration, login, project creation/listing, document upload, and requirements review screens.
- **Backend foundation:** Express and TypeScript; Zod validation; password hashing; JWT authentication; project membership authorization; MongoDB persistence; document CRUD and upload parsing.
- **Document parsing:** PDF, DOCX, TXT, and Markdown parser paths exist in both the upload preview flow and AI service parser.
- **Chunk/embedding helpers:** Python token chunker and multilingual E5 embedding generation are implemented.
- **Vector storage/search code:** Node stores chunks with per-document generations and supports MongoDB Atlas vector search over active generations.
- **RAG path:** Upload triggers FastAPI parsing/chunking/embedding, Node atomically stores a new generation, and authorized project questions retrieve active chunks and return Gemini answers with source passages.
- **Requirements extraction:** Ollama extracts and assesses requirements from the user's local model. Source quotes are checked before project-scoped persistence and human review. Gemini is reserved for RAG answers.
- **Basic visual UI:** Shared dark teal, muted green, and lime palette, responsive layouts, small SVG icons, and reduced-motion-friendly transitions.

## External setup and runtime verification still needed

1. Run `cd backend; npm run setup:vector-index` using an Atlas account that can create vector indexes. The script creates or updates `document_chunks_vector_index` on `documentchunks` and waits until it is queryable. Its definition is also checked into [the index JSON](document_chunks.vector-index.json).
2. Run the services against live MongoDB/Atlas, verify the configured Ollama model, and make a real Gemini RAG question call. Compilation and import checks do not prove external service credentials, network access, model downloads, and Atlas index readiness.

## Environment and operational notes

- `ai-services/requirements.txt` includes `pypdf` (the parser's actual import) and `python-multipart` (FastAPI file uploads).
- Set the same private `AI_INTERNAL_API_KEY` in `backend/.env` and `ai-services/.env`. The Node client forwards this key only server-to-server.
- Set `GEMINI_API_KEY` in `ai-services/.env` for RAG answers. Start Ollama with the configured model for requirement extraction.
- The multilingual E5 model loads on first indexing or query; the machine needs access to its model files (or a pre-cached copy).
- The backend TypeScript and frontend JavaScript must stay separate; no frontend TypeScript was introduced.

## GitHub codebase integration

The project detail page includes optional GitHub installation, repository and branch selection, and connection management. Codebase analysis parses the selected branch, projects structural evidence into Neo4j and offers incremental re-analysis and intent link suggestions. Configure the GitHub App and verify the real installation flow using [the setup guide](GITHUB_INTEGRATION.md).
