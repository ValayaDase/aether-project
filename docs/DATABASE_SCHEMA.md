# MongoDB data models

## User

- `name`
- `email` (unique, lower case)
- `password` (bcrypt hash; excluded from normal queries)
- `isActive`
- timestamps

## Project

- `name`
- `description`
- `ownerId` (User reference)
- `status` (`active` or `archived`)
- timestamps

## ProjectMember

- `projectId` (Project reference)
- `userId` (User reference)
- `role` (`owner`, `admin`, or `member`)
- unique membership per project/user pair
- timestamps

## Document

- `projectId` (Project reference)
- `uploadedBy` (User reference)
- `originalName`, `storageName`, `fileType`, `mimeType`, and `fileSize`
- `extractedText` (plain extracted text)
- `activeChunkGeneration` (generation currently used for vector search)
- `sourceMetadata` (file extension and extraction details)
- timestamps

Original files are stored under `backend/uploads/documents/` for local development. The database stores a generated storage name, not an absolute file path.

## DocumentChunk

- `projectId`, `documentId`, and `generation`
- `chunkIndex`, `text`, and 384-dimensional `embedding`
- unique index on `{ documentId, generation, chunkIndex }`
- `Document.activeChunkGeneration` points to the live set. Reprocessing stages a full replacement, switches the pointer, then removes old chunks.

## RequirementExtraction

- unique `extractionId`, `projectId`, `requestedBy`, selected `documentIds` and names
- `status` (`processing`, `completed`, or `failed`), other statements, processed chunk count, result count, and safe failure message
- timestamps

## Requirement

- project/source document references, extraction ID and extraction-local requirement ID
- description, type, primary category, tags, priority, and status
- source document/page/section, original supporting text, and confidence
- quality analysis, improvement suggestions, and issue findings
- newly extracted records use `pending_review`; they are never automatically approved

## Neo4j

The backend verifies the AuraDB connection and exposes its health status. No graph schema or graph operations are implemented in this foundation stage.
