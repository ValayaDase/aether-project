# Aether

Aether is split into three parts:

- `frontend/` — Next.js and React UI in JavaScript.
- `backend/` — Express API in TypeScript for authentication, access control, projects, and documents.
- `ai-services/` — Python/FastAPI service for future AI features. RAG, embeddings, retrieval, and agents are not implemented yet.

## Requirements

- Node.js 20.9 or newer
- MongoDB Atlas credentials
- Neo4j AuraDB credentials (the server starts if Neo4j is unavailable, but its health endpoint will report an error)
- Python 3.10 or newer for the FastAPI service

## 1. Start the backend

In a terminal:

```powershell
cd backend
npm install
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Fill in `MONGODB_URI`, `JWT_SECRET`, and the Neo4j settings in `backend/.env`. Keep the file private; it is ignored by Git. Use a random JWT secret with at least 32 characters.

If an existing Neo4j password was exposed, rotate it in Aura before saving its replacement in `.env`.

```powershell
npm run dev
```

The API runs at `http://localhost:5000`. Start MongoDB locally or use MongoDB Atlas. Neo4j is checked at startup but is optional for the current CRUD features.

## 2. Start the frontend

In a second terminal:

```powershell
cd frontend
npm install
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm run dev
```

Open `http://localhost:3000`, register a user, and create a project. The dashboard and API use a bearer token stored in browser local storage for this basic development UI.

## 3. Start the AI service

Install Python first if it is not already available. Then:

```powershell
cd ai-services
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
python -m app.main
```

The service currently exposes `GET /health` and `POST /echo` as connection checks. The backend checks it through `GET /api/health/ai-service`.

## Documents

Upload documents through `POST /api/projects/:projectId/documents` using multipart field `file`. PDF, DOCX, TXT, and Markdown are supported up to 10 MB. Files are kept in `backend/uploads/documents/`; metadata and extracted text are stored in MongoDB. This is local development storage, not a deployment storage service.

See `docs/API_CONTRACT.md` for the Phase 1 API routes.
See `docs/FILE_GUIDE.md` for a plain-language guide to the source files.
