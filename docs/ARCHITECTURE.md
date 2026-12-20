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
- The review service validates requirements and stores versioned edits and links in MongoDB. The approved graph is derived from accepted records and returned to React Flow.
- Neo4j receives an explicit, project-scoped graph snapshot on sync. Changes in MongoDB require another sync. The UI always reads the current MongoDB graph.
- Python extraction supplies quality findings and suggested dependencies. TypeScript validates subsequent edits and checks dependencies before approval. Suggested links become graph relationships only after a reviewer saves and approves them.
