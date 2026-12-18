# Aether architecture

```text
Next.js frontend
  -> Express TypeScript backend
       -> MongoDB: accounts, projects, documents, chunks, requirements
       -> Neo4j: graph features
       -> FastAPI Python service (internal key)
            -> Document parsing, chunking, E5 embeddings
            -> Existing RAG retrieval and Gemini question answering
            -> Separate requirement extraction pipeline
```

- Browser application data passes through the backend.
- The backend verifies JWT authentication and project membership before reading project files or results.
- The AI service does not connect directly to MongoDB or Neo4j. Node reads project documents, validates membership, and persists chunk generations and extraction results.
- RAG question answering and requirement extraction are separate AI flows.
- New requirements are stored with source references and `pending_review` status. A person must review them.
- Chunk reprocessing stages a new generation, atomically makes it active, then deletes the replaced generation.
- RAG search and answer generation remain project-authorized and return source passage details.
- Configure Atlas using `docs/document_chunks.vector-index.json`; its filter fields are required by the vector query.
