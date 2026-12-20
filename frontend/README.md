# Aether frontend

This is the small JavaScript UI for trying Aether's registration, login, and project APIs. It uses Next.js, React, Tailwind CSS, and the browser `fetch` API.

## Run it

```powershell
npm install
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm run dev
```

Open `http://localhost:3000`. The API URL is in `.env.local`. The current UI stores its bearer token in local storage so the protected dashboard can call the backend.

Open a project and select **Requirements** to review and edit requirements, map links, inspect history, and explore the approved graph. The graph uses React Flow and can be synced to Neo4j from the workspace.
