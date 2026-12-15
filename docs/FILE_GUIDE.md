# File guide

This guide explains the main files in the current foundation in plain language.

## Backend (`backend/`)

- `server.ts` — creates the Express app, adds security middleware and routes, connects to databases, and starts the API.
- `config/env.ts` — checks required environment settings before the server starts.
- `config/database.ts` — connects Mongoose to the MongoDB URL in `.env`.
- `config/neo4j.ts` — creates the Neo4j driver using credentials from `.env`.
- `models/User.ts` — describes the user record stored in MongoDB.
- `models/Project.ts` — describes a project and its owner.
- `models/ProjectMember.ts` — stores which users belong to each project and their roles.
- `models/Document.ts` — stores uploaded document details and extracted text.
- `services/auth.service.ts` — hashes passwords, checks login details, and creates JWTs.
- `services/project.service.ts` — creates projects and applies project membership and role rules.
- `services/document-parser.service.ts` — extracts plain text from PDF, DOCX, TXT, and Markdown files.
- `services/ai-service.client.ts` — calls the FastAPI health endpoint with a timeout.
- `controllers/` — reads API request data, calls services, and sends responses for auth, projects, and documents.
- `routes/` — connects URL paths to controllers and protects routes.
- `middleware/auth.middleware.ts` — checks a bearer JWT and identifies the signed-in user.
- `middleware/upload.middleware.ts` — checks document format and size, then saves the file locally.
- `middleware/error.middleware.ts` — turns request and server errors into consistent JSON responses.
- `utils/async-handler.ts` — forwards errors from asynchronous route functions to the error handler.
- `utils/http-error.ts` — carries a safe HTTP status code with an expected application error.
- `package.json` — lists backend packages and commands.
- `tsconfig.json` — sets TypeScript compilation options. There is intentionally no `src/` directory.
- `.env.example` — shows which backend settings must be supplied; it contains no real credentials.

## Frontend (`frontend/`)

- `src/app/layout.js` — wraps every page and sets the browser title.
- `src/app/page.js` — sends the home page to the protected dashboard.
- `src/app/login/page.js` — login form and token saving.
- `src/app/register/page.js` — account registration form.
- `src/app/dashboard/page.js` — checks the signed-in user, lists projects, creates projects, and logs out.
- `src/lib/api.js` — sends requests to the backend and attaches the saved bearer token.
- `src/app/globals.css` — simple shared styling for the testing UI.
- `next.config.js` — configures Tailwind CSS for the installed Next.js bundler.
- `eslint.config.mjs` — sets up JavaScript lint rules.
- `package.json` — lists frontend packages and commands.
- `.env.example` — contains the public backend URL used by the browser.

Frontend source is JavaScript. The TypeScript starter files and unused graph, HTTP-client, and icon dependencies were removed.

## AI service (`ai-services/`)

- `app/main.py` — creates the FastAPI app, reads its name and port from environment settings, and defines health and echo endpoints.
- `app/schemas.py` — validates the example request and response bodies.
- `app/__init__.py` — marks `app` as a Python package.
- `requirements.txt` — lists the Python packages to install in the virtual environment.
- `.env.example` — shows the small set of AI service settings.
- `README.md` — explains how to create the virtual environment and start the service.

No RAG, embeddings, retrieval, intent extraction, or agents are present yet. Those features belong in this folder when you implement them later.

## Project documentation (`docs/`)

- `TECH_STACK.md` — records the responsibility of each language and framework.
- `ARCHITECTURE.md` — shows how the browser, API, databases, and AI service communicate.
- `DATABASE_SCHEMA.md` — summarizes the MongoDB records.
- `API_CONTRACT.md` — lists the API routes available in this foundation.
- `IMPLEMENTATION_PLAN.md` — explains what is complete and what remains for local setup.
- `PROJECT_OVERVIEW.md` — describes the long-term product direction.
