# Aether architecture

```text
Next.js frontend
  -> Express TypeScript backend
       -> MongoDB: accounts, projects, documents, chunks, requirements
       -> Neo4j: graph features
       -> FastAPI Python service (internal key)
            -> Document parsing, chunking, E5 embeddings
            -> Existing RAG retrieval and Gemini question answering
            -> Ollama requirement extraction
```

- Browser application data passes through the backend.
- The backend verifies JWT authentication and project membership before reading project files or results.
- The AI service does not connect directly to MongoDB or Neo4j. Node reads project documents, validates membership, and persists chunk generations and extraction results.
- RAG question answering and requirement extraction are separate AI flows.
- New requirements are stored with source references and `pending_review` status. A person must review them.
- Chunk reprocessing stages a new generation, atomically makes it active, then deletes the replaced generation.
- RAG search and answer generation remain project-authorized and return source passage details.
- Configure Atlas using `docs/document_chunks.vector-index.json`; its filter fields are required by the vector query.
- The review service validates requirements and stores versioned edits and links in MongoDB. The approved graph is derived from accepted records and returned to React Flow.
- Neo4j receives an explicit, project-scoped graph snapshot on sync. Changes in MongoDB require another sync. The UI always reads the current MongoDB graph.
- Python extraction supplies quality findings and suggested dependencies. TypeScript validates subsequent edits and checks dependencies before approval. Suggested links become graph relationships only after a reviewer saves and approves them.

Requirement extraction sends document chunks to the configured local Ollama model. It extracts requirements, classifies them, assesses quality, and suggests improvements. Requests contain up to three source chunks with nearby context. Exact source quotes are verified in Python. Invalid responses split into smaller Ollama requests and may use separate extraction, classification and quality requests. A final request finds cross-chunk duplicates, conflicts and dependencies. Gemini remains in the RAG answer flow. Extraction logs include request and local token counts without source text. Project setup shows a lightweight Ollama model status and checks it again before extraction.

Each chunk includes its section and up to 500 characters from adjacent chunks in the same document for reference resolution when sent for review. Extraction quotes must come from the target chunk. Relationship review includes each selected candidate's description, supporting quote, document, page and section to help identify links across batches.

## Project clarification questions

The backend selects up to five missing questions from `backend/config/project-questions.json`. Each rule defines a question, priority, applicability patterns and evidence patterns. Project descriptions, non-rejected requirements and saved answers determine which questions remain relevant. Question keys prevent repeats. The bank covers general project needs and common domains such as orders, bookings, inventory, learning and devices.

The selector optionally ranks relevance with the local multilingual E5 service. It falls back to rules when the service is unavailable or the short timeout expires. Set `CLARIFICATION_USE_E5=false` in the backend to use rules alone. Semantic similarity does not mark a question answered. The clarification flow makes zero Gemini calls. New domains and language patterns can be added to the JSON bank.

## GitHub integration

The Express API uses Octokit for installation authentication. MongoDB stores approved installation ownership and project repository mappings. The project page provides repository and branch selection. See [GitHub integration](GITHUB_INTEGRATION.md).

## Codebase analysis

The Express service retrieves a pinned GitHub commit and parses supported files with language-specific syntax parsers. MongoDB stores job leases, analysis metadata and parsed facts. Neo4j stores a project-scoped Codebase Graph and inferred links to approved Intent Graph nodes. React Flow explores filtered graph pages. The Python service supplies local E5 embeddings for optional trace suggestions. See [GitHub integration](GITHUB_INTEGRATION.md) for limits and setup.
