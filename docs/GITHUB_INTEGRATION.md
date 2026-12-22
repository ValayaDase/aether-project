# GitHub integration

Aether uses GitHub App installation authentication only. The existing Aether JWT remains the login mechanism. No GitHub OAuth client credentials or redirect URI are required. Gemini is not used.

## Configuration

Set these values in backend/.env. Keep the existing PEM file in place.

~~~env
GITHUB_APP_ID=your_app_id
GITHUB_APP_SLUG=your_app_slug
GITHUB_PRIVATE_KEY_PATH=secrets/your-key.pem
FRONTEND_URL=http://localhost:3000
BACKEND_URL=http://localhost:5000
~~~

Relative PEM paths resolve from the backend working directory. Keep secrets out of Git. Set HTTPS public URLs in production.

In GitHub App settings, set the **Setup URL** to

~~~text
http://localhost:5000/api/github/install/callback
~~~

The OAuth redirect URI is not required. Leave user authorization during installation unchecked. Set Metadata and Contents to read-only. Pull requests may be read-only for future analysis. Webhooks can remain disabled.

## Installation and ownership

Open an Aether project as its owner or admin and select **Connect GitHub**. GitHub returns the installation ID and a one-time state. The backend checks the browser-bound state, project membership and the installation's association with the configured App. It records a pending claim and returns to the project selector.

For an App already installed, use **Register existing installation** in the repository selector and enter its installation ID. This also creates a pending claim that requires independent approval.

GitHub explicitly warns that the setup URL's installation ID can be spoofed. App authentication proves that an installation belongs to the App, but cannot establish which Aether user controls the GitHub account. See [GitHub's setup URL guidance](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-setup-url). A pending claim grants no repository access.

An Aether operator must independently verify the association with the GitHub account owner or organization administrator through a trusted channel before approving it. Verify the Aether user ID, installation ID and account identity together. Do not approve based only on the callback or a user-submitted ID. Approval grants access to all repositories selected for that installation. Each installation is assigned to one Aether user and can be reused across that user's projects.

From the backend directory, an operator with trusted database access can run

~~~powershell
npm run github:app -- list
npm run github:app -- approve AETHER_USER_ID INSTALLATION_ID --confirm-ownership
~~~

After approval, the user refreshes the repository selector and chooses a repository and branch. This manual approval is necessary for first-time ownership verification without OAuth or webhooks. Existing OAuth-era records are not trusted automatically. Reconnect to create a pending claim, then approve it independently.

Legacy encrypted OAuth token fields can be removed from MongoDB after backing up and confirming the migration

~~~powershell
npm run github:app -- remove-legacy-tokens --confirm
~~~

Installation tokens are generated server-side by Octokit and never stored or returned to the browser. Repository access is checked against the installation's repository list before branch access or linking. Only project owners and admins can change connections. Disconnecting removes the project mapping and leaves the App installed.

## API

All routes except the installation callback require the existing Bearer JWT. Responses follow the existing success/data format.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | /api/github/install | Body { projectId }. Returns the installation URL. |
| POST | /api/github/install/existing | Body { projectId, installationId }. Registers an existing installation for verification. |
| GET | /api/github/install/callback | Consumes state, checks the App installation and redirects to the project. |
| GET | /api/github/repositories?page=1&q= | Lists approved installations' repositories, pending count and pagination. |
| GET | /api/github/repositories/:owner/:repo/branches?installationId=123&page=1 | Lists branches after access verification. |
| POST | /api/github/connect | Body { projectId, installationId, repositoryId, owner, repoName, selectedBranch }. |
| GET | /api/github/project/:projectId | Returns the saved mapping or null. |
| DELETE | /api/github/project/:projectId | Removes the project mapping. |

## Testing

Start MongoDB and run the backend and frontend in separate terminals

~~~powershell
cd E:\aether\backend
npm install
npm run dev
~~~

~~~powershell
cd E:\aether\frontend
npm install
npm run dev
~~~

Open the project page, connect, approve the pending claim through the trusted operator procedure, refresh the selector, select a branch and confirm. Reload the page to verify persistence. Test changing and disconnecting the mapping. Run Codebase Analysis after connecting.

Read-only GitHub checks

~~~powershell
cd E:\aether\backend
$env:NODE_USE_SYSTEM_CA="1"
npm run github:app -- check
npm run github:app -- check INSTALLATION_ID
~~~

The check authenticates the App and, if one installation exists or an ID is provided, generates an installation token and checks repository and branch listing when a repository is available. The system CA setting may be needed on Windows with a trusted corporate certificate. Do not disable TLS validation.

Run backend tests and frontend lint/build

~~~powershell
cd E:\aether\backend
npm test
npm run build
cd E:\aether\frontend
npm run lint
npm run build
~~~

The optional MongoDB state integration test requires a disposable local database. Set GITHUB_TEST_MONGODB_URI to mongodb://127.0.0.1:27029/aether_github_test before running backend tests. It is skipped without that variable.

## Limitations

Installation access covers every repository granted to the App, including private repositories. Approval therefore requires an operator trusted to authorize that entire scope. Webhook processing and automatic revocation monitoring are not implemented. GitHub permissions and installation availability are checked on subsequent API requests.



## Codebase analysis

Grant the GitHub App **Contents: Read-only** and **Metadata: Read-only**. For an existing installation, approve the updated permissions in GitHub and grant access to the desired repository. Verify with `npm run github:app -- check`. The app needs a verified Aether installation and a saved project repository and branch mapping.

Open the project page and select **Start Codebase Analysis**. The selected branch is pinned to its latest commit SHA. Progress, findings and counts appear in Codebase Intelligence. Select **Analyse again** to check for changes. Unchanged files reuse parsed facts and changed graph elements are updated in Neo4j. Deleted files and symbols are removed. If the graph projection is missing, analysis restores it.

The API uses authenticated project membership. Owners and admins can start analysis and suggest links. The endpoints below are relative to `/api/github/codebase/:projectId`.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /analyze | Start or recheck analysis |
| GET | /status | Read progress, commit, findings and counts |
| GET | /revision | Check the selected branch's latest commit |
| GET | /graph | Explore up to 100 nodes with optional search, kind, type and focus filters |
| POST | /traces | Suggest links to approved requirements |

Empty and insufficient repositories do not produce a graph. A ready graph contains meaningful implementation and structural evidence. A partial graph contains usable structures with unsupported, skipped or failed files. File metadata is retained for recognized unsupported languages. JavaScript, TypeScript, JSX, TSX, Python and Java use syntax parsers. Static resolution is conservative and may omit dynamic calls and aliases.

Neo4j stores `AetherCode` nodes with repository, directory, file, module, class, function, method, endpoint, component, model and dependency labels. Relationships include CONTAINS, DEFINES, IMPORTS, DEPENDS_ON, CALLS, EXPOSES, ACCESSES and RENDERS where supported by source evidence. Stable IDs are scoped to the project, repository and branch. MongoDB stores analysis status, commit, parsed facts and graph metadata. Raw source files are not stored.

To suggest intent links, approve requirements and sync the Intent Graph first. The service combines keyword overlap, connected code symbols and local multilingual E5 embeddings through the Python service. It stores inferred RELATED_TO edges with evidence and confidence. Unmatched requirements remain unmapped. Links are suggestions and require human review. Re-analysis or Intent Graph sync clears previous suggestions. No Gemini requests are made.

Optional backend settings are `CODEBASE_MAX_FILES` (default 250 changed files per run), `CODEBASE_MAX_FILE_BYTES` (default 262144) and `CODEBASE_MAX_TOTAL_BYTES` (default 8388608). Large trees, graph size and trace matching have additional safety limits. Configure Neo4j and the shared `AI_INTERNAL_API_KEY` for graph storage and E5 matching. The first E5 request may download the model.
