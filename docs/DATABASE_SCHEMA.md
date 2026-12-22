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
- `links` contains project requirement IDs and types `depends_on`, `related_to`, or `conflicts_with`
- `version` starts at 1, `changedBy` identifies the last reviewer, and `history` stores prior snapshots with timestamps
- edits to content or links return the record to `pending_review`
- older records without version fields are treated as version 1

## Neo4j

The optional Neo4j projection contains `AetherRequirement` nodes scoped by `projectId` and MongoDB requirement `id`. Directed `AETHER_LINK` relationships carry a `type` property. Sync replaces the project's projection with the current approved graph. MongoDB remains the source of truth. Project deletion removes a requested projection before deleting project data.

## GitHub models

- `GitHubInstallation` stores the Aether user reference, GitHub installation ID, account details, pending or active status and verification timestamp. Each verified installation belongs to one Aether user.
- `GitHubConnection` stores one repository and branch mapping per project, the installation and connecting user references, repository metadata and sync timestamps.
- `GitHubState` stores a hashed, browser-bound one-time state with a ten-minute expiry. MongoDB removes expired states through a TTL index.

The GitHub connection also stores codebase analysis status, lease, commit, parsed facts, graph metadata and suggested trace links. Neo4j stores `AetherCode` nodes and structural relationships scoped by project. Inferred `RELATED_TO` edges connect approved `AetherRequirement` nodes to code nodes and include confidence and keyword evidence.
