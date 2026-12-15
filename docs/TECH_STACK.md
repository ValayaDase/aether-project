# Aether technology stack

## Frontend: `frontend/`

- Next.js and React
- JavaScript
- Tailwind CSS
- `fetch` for API requests

The frontend owns screens and forms. It calls the Node API and does not connect directly to either database.

## Application backend: `backend/`

- Node.js, Express, and TypeScript
- MongoDB Atlas through Mongoose
- Neo4j AuraDB through the Neo4j driver
- Zod for request and environment validation
- bcryptjs for password hashing
- JSON Web Tokens for bearer authentication

This service owns registration, login, projects, project membership, document metadata, file uploads, and database access.

## AI services: `ai-services/`

- Python and FastAPI
- Node calls the AI service over HTTP with a timeout.

This folder is the home for future AI work such as RAG and agents. The current service contains only health and connection-check endpoints. RAG, embeddings, retrieval, and agents are not implemented in Phase 1.

## Local document storage

Uploaded files are stored in `backend/uploads/documents/` for local development. Document metadata and extracted text are stored in MongoDB. For a deployed system, replace local disk storage with a managed object store.
