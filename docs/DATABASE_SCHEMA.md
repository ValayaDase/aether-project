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
- `extractedText` (plain extracted text; no chunking or embeddings)
- `sourceMetadata` (file extension and extraction details)
- timestamps

Original files are stored under `backend/uploads/documents/` for local development. The database stores a generated storage name, not an absolute file path.

## Neo4j

The backend verifies the AuraDB connection and exposes its health status. No graph schema or graph operations are implemented in this foundation stage.
