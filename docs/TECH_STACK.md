# Aether technology stack

## Frontend: `frontend/`

- Next.js App Router and React
- JavaScript
- CSS theme and Tailwind tooling
- `fetch` for API requests
- React Flow (`@xyflow/react`) for the approved requirement graph

The frontend owns screens and forms. It calls the Node API and does not connect directly to either database.

## Application backend: `backend/`

- Node.js, Express, and TypeScript
- MongoDB Atlas through Mongoose
- Neo4j AuraDB through the Neo4j driver
- Zod for request and environment validation
- bcryptjs for password hashing
- JSON Web Tokens for bearer authentication

This service owns registration, login, projects, project membership, document metadata, file uploads, requirement review and versioning, graph projection, and database access.

## AI services: `ai-services/`

- Python and FastAPI
- Gemini client configuration shared by AI features
- Existing RAG helper modules for chunking, embedding, vector retrieval, and answer generation
- Separate structured requirement extraction with source checks and quality analysis
- Node calls protected AI endpoints over HTTP with timeouts.

The AI service does not read application databases; project authorization and persistence remain in Node. Document indexing and RAG questions go through Node, then FastAPI runs shared parsing, chunking, embeddings and the Gemini flow. Requirement extraction is a separate local-first flow with Gemini review for uncertain chunks and relationships.

## Local document storage

Uploaded files are stored in `backend/uploads/documents/` for local development. Document metadata and extracted text are stored in MongoDB. For a deployed system, replace local disk storage with a managed object store.
