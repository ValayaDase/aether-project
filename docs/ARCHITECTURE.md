# Aether architecture

```text
Browser
  │ HTTP requests with a bearer token
  ▼
Next.js frontend (JavaScript)
  │ /api requests
  ▼
Express backend (TypeScript)
  ├── MongoDB Atlas: users, projects, memberships, document metadata/text
  ├── Neo4j AuraDB: future graph data
  ├── Local uploads folder: original files during development
  └── FastAPI service (HTTP with a request timeout)
        └── Future AI work belongs here
```

## Rules

- The browser talks only to the Node backend for application data.
- The backend checks authentication and project membership before returning project or document data.
- Passwords are stored as bcrypt hashes. JWTs are sent in the `Authorization: Bearer` header.
- The frontend stores its token in browser local storage for this basic testing UI. Production should move to a secure, HTTP-only cookie or add token revocation.
- The AI service does not access MongoDB or Neo4j directly. The Node backend remains responsible for application authorization and database access.
- RAG, embeddings, retrieval, and agents are future work inside `ai-services/`.
