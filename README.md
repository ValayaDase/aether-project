# Aether

Aether is split into three services:

- `frontend/` — Next.js and React UI written in JavaScript.
- `backend/` — Express API written in TypeScript for authentication, project access, document CRUD, and persistence.
- `ai-services/` — Python/FastAPI for local Ollama requirement extraction, embeddings, and Gemini-powered RAG answers.

## Current status

The foundation includes account registration/login, JWT protected routes, project membership, document upload and text parsing, chunk and embedding helpers, MongoDB vector search storage, requirement extraction with source evidence, and a simple project UI.

The RAG path now includes document indexing, safe chunk-generation replacement, project-scoped vector retrieval, a grounded answer endpoint, and a simple question interface. Requirement extraction remains a separate flow. Atlas must have the vector index below before vector retrieval can run.

Phase 2 adds a requirement workspace at `/projects/:projectId/requirements`. Review findings, edit categories and links, approve dependencies, inspect version history, and view the approved graph in React Flow. The graph is generated from MongoDB. Use **Sync to Neo4j** to copy the current approved graph, and repeat the sync after changes.

Run `cd backend; npm test` for the validation and graph rule tests.

## Requirements

- Node.js 20.9 or newer
- MongoDB connection string
- Python 3.10 or newer
- Ollama with `qwen2.5:3b` for requirement extraction
- Gemini API key for RAG answers
- Neo4j settings are required by backend environment validation. A live Neo4j connection is needed for graph sync.

## Run locally

### Backend

```powershell
cd backend
npm install
Copy-Item .env.example .env # edit with real values; keep it private
npm run dev
```

Set `MONGODB_URI`, a random `JWT_SECRET` (at least 32 characters), and Neo4j settings in `backend/.env`. Set `AI_INTERNAL_API_KEY` to the same random value used by `ai-services/.env`.

### AI service

```powershell
cd ai-services
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env # edit with real values; keep it private
python -m app.main
```

Set `GEMINI_API_KEY` for RAG answers and the shared `AI_INTERNAL_API_KEY` in `ai-services/.env`. Install Ollama, run `ollama pull qwen2.5:3b`, and make its API available at `http://127.0.0.1:11434`. Configure `OLLAMA_BASE_URL` and `OLLAMA_MODEL` if the server or model differs.

### Frontend

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open `http://localhost:3000`, create an account and a project, upload documents (indexing starts after upload), ask questions over indexed documents, and review extracted requirements. The UI uses the Node API; it never connects directly to a database or the AI service.

## Atlas vector index

Set the Atlas URI in `backend/.env`, then run `cd backend; npm run setup:vector-index`. This creates or updates `document_chunks_vector_index` on the `documentchunks` collection, waits until Atlas reports it ready, and uses the definition in [docs/document_chunks.vector-index.json](docs/document_chunks.vector-index.json). That definition declares the 384-dimensional `embedding` vector and `projectId` and `generation` filter fields. MongoDB requires those filter fields in the index for the current query ([driver index docs](https://www.mongodb.com/docs/drivers/node/current/indexes/), [Vector Search query docs](https://www.mongodb.com/docs/vector-search/query/aggregation-stages/vector-search-stage/)).

See [the API contract](docs/API_CONTRACT.md), [implementation status](docs/IMPLEMENTATION_PLAN.md), and [file guide](docs/FILE_GUIDE.md).

## GitHub codebase connections

Project owners and admins can connect a GitHub repository and branch from the project page. The integration uses a GitHub App and Octokit. See [GitHub setup, API and testing](docs/GITHUB_INTEGRATION.md). GitHub configuration is optional.
