# File guide

This guide explains the main files in the current foundation in plain language.

## Backend (`backend/`)

- `server.ts` — creates the Express app, adds security middleware and routes, connects to databases, and starts the API.
- `config/env.ts` — checks required environment settings before the server starts.
- `config/database.ts` — connects Mongoose to the MongoDB URL in `.env`.
- `config/neo4j.ts` — creates the Neo4j driver using credentials from `.env`.
- `models/User.ts` — describes the user record stored in MongoDB.
- `models/Project.ts` — describes a project and its owner.
- `models/ProjectMember.ts` — stores which users belong to each project and their roles.
- `models/Document.ts` — stores uploaded document details, extracted text, and the active chunk generation.
- `models/DocumentChunk.ts` — stores document chunks and embeddings with per-generation unique chunk indexes.
- `models/Requirement.ts` and `models/RequirementExtraction.ts` — store reviewable requirements and extraction run details.
- `services/auth.service.ts` — hashes passwords, checks login details, and creates JWTs.
- `services/project.service.ts` — creates projects and applies project membership and role rules.
- `services/document-parser.service.ts` — extracts plain text from PDF, DOCX, TXT, and Markdown files.
- `services/ai-service.client.ts` — calls FastAPI health, indexing, requirement extraction, and RAG answer endpoints with timeouts.
- `services/documentChunk.service.ts` — requests embeddings, stages chunk replacements, switches active generations, removes replaced chunks, and searches active project chunks.
- `scripts/setup-vector-index.ts` — creates or updates the Atlas vector index and waits until it is ready.
- `services/rag.service.ts` — sends project questions to FastAPI while retaining Node-side authentication.
- `services/requirement.service.ts` — forwards selected project documents to FastAPI and saves extraction results.
- `services/requirement-review.service.ts` — saves versions, checks links and approval, builds the approved graph, and syncs it to Neo4j.
- `services/requirement-validation.ts` — detects similar wording, suggests links, checks dependency cycles, and filters approved graph data.
- `tests/requirement-validation.test.ts` — tests validation and graph rules.
- `controllers/` — handles auth, project, document, chunk, and requirement requests.
- `routes/` — connects URL paths to controllers and protects routes, including requirements routes.
- `middleware/auth.middleware.ts` — checks a bearer JWT and identifies the signed-in user.
- `middleware/upload.middleware.ts` — checks document format and size, then saves the file locally.
- `middleware/error.middleware.ts` — turns request and server errors into consistent JSON responses.
- `utils/async-handler.ts` — forwards errors from asynchronous route functions to the error handler.
- `utils/http-error.ts` — carries a safe HTTP status code with an expected application error.
- `package.json` — lists backend packages and commands.
- `tsconfig.json` — sets TypeScript compilation options. There is intentionally no `src/` directory.
- `.env.example` — shows which backend settings must be supplied; it contains no real credentials.

## Frontend (`frontend/`)

- `src/app/layout.js` — wraps every page and sets the browser title.
- `src/app/page.js` — sends the home page to the protected dashboard.
- `src/app/login/page.js` — login form and token saving.
- `src/app/register/page.js` — account registration form.
- `src/app/dashboard/page.js` — checks the signed-in user, lists projects, creates projects, and logs out.
- `src/lib/api.js` — sends requests to the backend and attaches the saved bearer token.
- `src/app/projects/[projectId]/requirements/page.js` — review workspace with editing, findings, links, history, and graph tabs.
- `src/components/RequirementGraph.js` — displays approved nodes and links using React Flow.
- `src/app/globals.css` — simple shared styling for the testing UI.
- `next.config.js` — configures Tailwind CSS for the installed Next.js bundler.
- `eslint.config.mjs` — sets up JavaScript lint rules.
- `package.json` — lists frontend packages and commands.
- `.env.example` — contains the public backend URL used by the browser.

Frontend source is JavaScript. React Flow renders the approved graph.

## AI service (`ai-services/`)

- `app/main.py` — creates the FastAPI app and defines health, echo, document chunking, RAG question answering, and requirement extraction endpoints.
- `app/schemas.py` — validates echo and structured requirement extraction/classification/quality data.
- `app/gemini_client.py` — creates the Gemini client used by RAG answers.
- `app/requirement_extraction.py` — applies local requirement rules and uses Gemini to review uncertain extraction and relationship cases.
- `app/requirement_extraction.py` — reuses parser output, cleaner, and chunker for extraction, classification, quality review, evidence validation, and proposed dependencies.
- `tests/test_requirement_dependencies.py` — checks that only valid dependency suggestions are returned.
- `app/embeddings/embedding_service.py` — lazily loads multilingual E5 and produces query/passage vectors with the correct task prefix.
- `app/retrieval/vector_search.py` — makes query vectors and calls the Node project-authorized active-chunk search API.
- `app/rag/rag_service.py` and `app/rag/prompt.py` — retrieve project evidence, create a grounded Gemini response, and return cited source chunks.
- `app/__init__.py` — marks `app` as a Python package.
- `requirements.txt` — lists the Python packages to install in the virtual environment.
- `.env.example` — shows the small set of AI service settings.
- `pyrefly.toml` — tells Pyrefly to inspect Python packages from `.venv`.
- `.venv/` — local Python environment containing FastAPI, Pydantic, and related installed packages; this folder is generated and should not be committed.

The RAG question-answering path and requirement extraction path are separate. MongoDB access and project authorization remain in the Node backend.

## Project documentation (`docs/`)

- `TECH_STACK.md` — records the responsibility of each language and framework.
- `ARCHITECTURE.md` — shows how the browser, API, databases, and AI service communicate.
- `DATABASE_SCHEMA.md` — summarizes the MongoDB records.
- `API_CONTRACT.md` — lists the API routes available in this foundation.
- `IMPLEMENTATION_PLAN.md` — explains what is complete and what remains for local setup.
- `PROJECT_OVERVIEW.md` — describes the long-term product direction.

## GitHub integration files

- `backend/models/GitHub.ts` defines installation, connection and temporary state models.
- `backend/services/github.service.ts` handles GitHub App access and project authorization.
- `backend/routes/github.routes.ts` exposes the GitHub endpoints and callbacks.
- `backend/scripts/github-app.ts` checks App access and supports trusted operator approval.
- `backend/tests/github.integration.test.ts` checks state and authorization with an optional local MongoDB.
- `frontend/src/components/CodebaseIntegration.js` renders the project connection and selector.
- [GitHub integration](GITHUB_INTEGRATION.md) covers configuration and testing.

## Codebase analysis files

- `backend/services/codebase.service.ts` handles parsing, readiness, incremental graph updates and trace suggestions.
- `backend/tests/codebase.test.ts` checks parsing, graph links and readiness.
- `frontend/src/components/CodebaseIntelligence.js` displays status and the React Flow explorer.
- `ai-services/app/main.py` exposes the authenticated E5 embeddings endpoint.
