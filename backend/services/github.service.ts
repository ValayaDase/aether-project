import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { App, Octokit } from "octokit";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { GitHubConnection, GitHubInstallation, GitHubState } from "../models/GitHub.js";
import ProjectMember from "../models/ProjectMember.js";
import Project from "../models/Project.js";
import { HttpError } from "../utils/http-error.js";
import neo4jDriver from "../config/neo4j.js";

function config() {
  const { GITHUB_APP_ID: appId, GITHUB_APP_SLUG: slug, GITHUB_PRIVATE_KEY_PATH: keyPath } = env;
  if (!appId || !slug || !keyPath) throw new HttpError(503, "GitHub integration is not configured");
  return { appId, slug, keyPath };
}

export async function requireProjectAccess(projectId: string, userId: string, write = false) {
  if (!mongoose.isValidObjectId(projectId)) throw new HttpError(400, "Invalid project ID");
  const member = await ProjectMember.findOne({ projectId, userId });
  if (!member || !await Project.exists({ _id: projectId })) throw new HttpError(404, "Project not found");
  if (write && !["owner", "admin"].includes(member.role)) throw new HttpError(403, "Only project owners and admins can manage the codebase");
}

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

async function stateFor(userId: string, projectId: string, browserNonce: string) {
  const state = randomBytes(32).toString("base64url");
  await GitHubState.create({ hash: hash(state), browserHash: hash(browserNonce), userId, projectId,
    stage: "install", expiresAt: new Date(Date.now() + 10 * 60_000) });
  return state;
}

async function consumeState(state: string, browserNonce: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(state) || !/^[A-Za-z0-9_-]{43}$/.test(browserNonce)) {
    throw new HttpError(400, "Invalid or expired GitHub session");
  }
  const pending = await GitHubState.findOneAndDelete({
    hash: hash(state), browserHash: hash(browserNonce), stage: "install", expiresAt: { $gt: new Date() }
  });
  if (!pending) throw new HttpError(400, "Invalid or expired GitHub session");
  return pending;
}

async function appClient() {
  const { appId, keyPath } = config();
  const privateKey = await readFile(keyPath, "utf8");
  return new App({ appId, privateKey, Octokit: Octokit.defaults({ request: { timeout: 15000 } }) });
}

export async function verifyInstallation(installationId: number, requireContents = true) {
  if (!Number.isSafeInteger(installationId) || installationId <= 0) throw new HttpError(400, "Invalid installation");
  const app = await appClient();
  const result = await app.octokit.request("GET /app/installations/{installation_id}", { installation_id: installationId });
  const account = result.data.account;
  if (result.data.suspended_at || !account || !("login" in account) || String(result.data.app_id) !== config().appId) {
    throw new HttpError(403, "GitHub installation is unavailable");
  }
  const contentsPermission = result.data.permissions.contents ?? "none";
  if (requireContents && contentsPermission === "none") throw new HttpError(403, "GitHub App requires Contents read permission");
  return { accountLogin: account.login, accountType: account.type, installedAt: result.data.created_at, contentsPermission };
}

async function installationClient(installationId: number, readOnly = true) {
  const app = await appClient();
  const auth = await app.octokit.auth({ type: "installation", installationId,
    ...(readOnly ? { permissions: { contents: "read", metadata: "read" } } : {}) });
  if (!auth || typeof auth !== "object" || !("token" in auth)) throw new HttpError(502, "GitHub installation authentication failed");
  return new Octokit({ auth: auth.token, request: { timeout: 15000 } });
}

export async function checkGitHubApp(installationId?: number) {
  const app = await appClient();
  await app.octokit.request("GET /app");
  const installations = await app.octokit.paginate("GET /app/installations", { per_page: 100 });
  const id = installationId ?? (installations.length === 1 ? Number(installations[0]?.id) : undefined);
  if (!id) return { appAuthenticated: true, installationCount: installations.length };
  const details = await verifyInstallation(id, false);
  const client = await installationClient(id, false);
  const result = await client.request("GET /installation/repositories", { per_page: 1 });
  const repo = result.data.repositories[0];
  if (repo) await client.rest.repos.listBranches({ owner: repo.owner.login, repo: repo.name, per_page: 1 });
  return { appAuthenticated: true, installationAuthenticated: true, contentsPermission: details.contentsPermission,
    repositoryAvailable: !!repo, branchListingChecked: !!repo };
}

export async function beginGitHub(userId: string, projectId: string, browserNonce: string) {
  const { slug } = config();
  await requireProjectAccess(projectId, userId, true);
  const url = new URL("https://github.com/apps/" + encodeURIComponent(slug) + "/installations/new");
  url.searchParams.set("state", await stateFor(userId, projectId, browserNonce));
  return url.toString();
}

export async function finishInstall(state: string, installationId: string, browserNonce: string) {
  const pending = await consumeState(state, browserNonce);
  if (!/^[0-9]+$/.test(installationId)) throw new HttpError(400, "Invalid installation");
  return registerInstallation(String(pending.userId), String(pending.projectId), Number(installationId));
}

export async function registerInstallation(userId: string, projectId: string, id: number) {
  await requireProjectAccess(projectId, userId, true);
  const { contentsPermission: _permission, ...details } = await verifyInstallation(id);
  const client = await installationClient(id);
  await client.request("GET /installation/repositories", { per_page: 1 });
  const claimed = await GitHubInstallation.findOne({ installationId: id, status: "active", verifiedAt: { $type: "date" } });
  if (claimed) {
    if (String(claimed.userId) !== userId) throw new HttpError(403, "Installation is already linked to another account");
    return { projectId, status: "connected" };
  }
  // GitHub does not sign setup callbacks. A trusted operator must verify the
  // Aether-to-GitHub account association before this claim grants any access.
  await GitHubInstallation.findOneAndUpdate({
    userId, installationId: id, verifiedAt: { $exists: false }
  }, { ...details, status: "pending" }, { upsert: true, runValidators: true });
  return { projectId, status: "pending" };
}

type Repository = {
  id: number | bigint; name: string; full_name: string; owner: { login: string };
  visibility?: string; private: boolean; default_branch: string; html_url: string; description: string | null;
};

function repositoryData(repo: Repository, installationId: number) {
  return { repositoryId: Number(repo.id), name: repo.name, fullName: repo.full_name, owner: repo.owner.login,
    visibility: repo.visibility === "internal" ? "internal" : repo.private ? "private" : "public",
    defaultBranch: repo.default_branch, htmlUrl: repo.html_url, description: repo.description, installationId };
}

async function approvedClient(userId: string, installationId: number) {
  const installation = await GitHubInstallation.findOne({
    userId, installationId, status: "active", verifiedAt: { $type: "date" }
  });
  if (!installation) throw new HttpError(403, "GitHub installation is not approved for this account");
  return installationClient(installationId);
}

export async function codebaseSource(projectId: string, userId: string) {
  await requireProjectAccess(projectId, userId);
  const connection = await GitHubConnection.findOne({ projectId });
  if (!connection?.installationUserId) throw new HttpError(404, "Connect a GitHub repository first");
  const client = await approvedClient(String(connection.installationUserId), connection.installationId);
  // Check the repository ID as well as its name in case it was renamed or replaced.
  const repos = await client.paginate("GET /installation/repositories", { per_page: 100 });
  const repo = repos.find((item) => Number(item.id) === connection.repositoryId);
  if (!repo || repo.full_name.toLowerCase() !== connection.fullName.toLowerCase()) {
    throw new HttpError(403, "Repository access changed. Reconnect the repository.");
  }
  return { connection, client };
}

export async function deleteCodebaseProjection(projectId: string) {
  const session = neo4jDriver.session();
  try {
    await session.executeWrite((tx) => tx.run(
      "MATCH (n:AetherCode {projectId: $projectId}) DETACH DELETE n", { projectId }
    ));
  } catch {
    throw new HttpError(503, "Neo4j is unavailable. Retry when it is reachable.");
  } finally { await session.close(); }
}

export async function listRepositories(userId: string, page: number, query = "") {
  config();
  const installations = await GitHubInstallation.find({ userId, status: "active", verifiedAt: { $type: "date" } });
  const pending = await GitHubInstallation.countDocuments({ userId, status: "pending" });
  const repositories = [];
  const accounts = [];
  let hasMore = false;
  for (const installation of installations) {
    accounts.push({ installationId: installation.installationId, accountLogin: installation.accountLogin });
    const client = await approvedClient(userId, installation.installationId);
    if (query) {
      const all = await client.paginate("GET /installation/repositories", { per_page: 100 });
      const matches = all.filter((repo) => repo.full_name.toLowerCase().includes(query.toLowerCase()));
      repositories.push(...matches.slice((page - 1) * 50, page * 50).map((repo) => repositoryData(repo, installation.installationId)));
      if (matches.length > page * 50) hasMore = true;
    } else {
      const result = await client.request("GET /installation/repositories", { per_page: 50, page });
      repositories.push(...result.data.repositories.map((repo) => repositoryData(repo, installation.installationId)));
      if (result.headers.link?.includes('rel="next"')) hasMore = true;
    }
  }
  return { repositories, accounts, hasMore, pending };
}

async function verifiedRepository(userId: string, installationId: number, owner: string, repo: string) {
  const client = await approvedClient(userId, installationId);
  const all = await client.paginate("GET /installation/repositories", { per_page: 100 });
  const accessible = all.find((item) => item.full_name.toLowerCase() === (owner + "/" + repo).toLowerCase());
  if (!accessible) throw new HttpError(403, "Repository is outside this installation");
  const result = await client.rest.repos.get({ owner: accessible.owner.login, repo: accessible.name });
  if (result.data.id !== accessible.id) throw new HttpError(403, "Repository access denied");
  return { repo: repositoryData(result.data, installationId), client };
}

export async function isEmptyRepository(client: Octokit, owner: string, repo: string) {
  const info = await client.rest.repos.get({ owner, repo });
  if (info.data.size !== 0) return false;
  try {
    const branches = await client.rest.repos.listBranches({ owner, repo, per_page: 1 });
    return branches.data.length === 0;
  } catch (error) {
    if (typeof error === "object" && error && "status" in error && Number(error.status) === 409) return true;
    throw error;
  }
}

export async function listBranches(userId: string, installationId: number, owner: string, repo: string, page: number) {
  const verified = await verifiedRepository(userId, installationId, owner, repo);
  let result;
  try {
    result = await verified.client.rest.repos.listBranches({ owner, repo, per_page: 100, page });
  } catch (error) {
    if (typeof error === "object" && error && "status" in error && [404, 409].includes(Number(error.status)) &&
      await isEmptyRepository(verified.client, owner, repo)) {
      return { branches: [], defaultBranch: verified.repo.defaultBranch, hasMore: false };
    }
    throw error;
  }
  return { branches: result.data.map((branch) => ({ name: branch.name, protected: branch.protected })),
    defaultBranch: verified.repo.defaultBranch, hasMore: !!result.headers.link?.includes('rel="next"') };
}

export async function connectRepository(userId: string, input: {
  projectId: string; installationId: number; repositoryId: number; owner: string; repoName: string; selectedBranch: string;
}) {
  await requireProjectAccess(input.projectId, userId, true);
  const { repo, client } = await verifiedRepository(userId, input.installationId, input.owner, input.repoName);
  if (repo.repositoryId !== input.repositoryId) throw new HttpError(400, "Repository ID does not match");
  try {
    await client.rest.repos.getBranch({ owner: repo.owner, repo: repo.name, branch: input.selectedBranch });
  } catch (error) {
    if (!(typeof error === "object" && error && "status" in error && [404, 409].includes(Number(error.status)) &&
      input.selectedBranch === repo.defaultBranch && await isEmptyRepository(client, repo.owner, repo.name))) throw error;
  }
  const previous = await GitHubConnection.findOne({ projectId: input.projectId });
  if (previous?.analysis && (previous.repositoryId !== repo.repositoryId || previous.selectedBranch !== input.selectedBranch)) {
    if (previous.analysis.status === "running" || new Date(previous.analysis.traceLeaseUntil || 0) > new Date()) {
      throw new HttpError(409, "Wait for analysis or trace matching to finish before changing the repository");
    }
    await deleteCodebaseProjection(input.projectId);
    await GitHubConnection.updateOne({ _id: previous._id }, { $unset: { analysis: "" } });
  }
  return GitHubConnection.findOneAndUpdate({ projectId: input.projectId }, {
    installationId: input.installationId, installationUserId: userId, repositoryId: repo.repositoryId,
    owner: repo.owner, repoName: repo.name, fullName: repo.fullName, visibility: repo.visibility,
    defaultBranch: repo.defaultBranch, selectedBranch: input.selectedBranch, htmlUrl: repo.htmlUrl,
    connectedAt: new Date(), syncStatus: "not_started", lastSyncedAt: null
  }, { upsert: true, returnDocument: "after", runValidators: true });
}

export async function getConnection(projectId: string, userId: string) {
  await requireProjectAccess(projectId, userId);
  return GitHubConnection.findOne({ projectId }).select("-installationUserId");
}

export async function disconnectRepository(projectId: string, userId: string) {
  await requireProjectAccess(projectId, userId, true);
  const connection = await GitHubConnection.findOne({ projectId });
  if (connection?.analysis?.status === "running" || new Date(connection?.analysis?.traceLeaseUntil || 0) > new Date()) {
    throw new HttpError(409, "Wait for analysis or trace matching to finish before disconnecting");
  }
  if (connection?.analysis?.snapshot) await deleteCodebaseProjection(projectId);
  await GitHubConnection.deleteOne({ projectId });
}

export function githubError(error: unknown): never {
  if (error instanceof HttpError) throw error;
  const status = typeof error === "object" && error !== null && "status" in error ? Number(error.status) : 0;
  const headers = typeof error === "object" && error !== null && "response" in error
    ? (error.response as { headers?: Record<string, string> } | undefined)?.headers : undefined;
  if (status === 429 || (status === 403 && (headers?.["x-ratelimit-remaining"] === "0" || headers?.["retry-after"]))) {
    throw new HttpError(429, "GitHub rate limit reached. Retry later.");
  }
  if (status === 403) throw new HttpError(403, "GitHub denied access. Check installation permissions.");
  if (status === 401) throw new HttpError(502, "GitHub App authentication failed. Check the App configuration.");
  if (status === 404) throw new HttpError(404, "GitHub repository, branch or installation not found");
  throw new HttpError(502, "GitHub request failed. Check the App configuration and try again.");
}

export async function findReturnProject(state: string, browserNonce: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(state) || !/^[A-Za-z0-9_-]{43}$/.test(browserNonce)) return null;
  const pending = await GitHubState.findOne({ hash: hash(state), browserHash: hash(browserNonce),
    stage: "install", expiresAt: { $gt: new Date() } }).select("projectId");
  return pending ? String(pending.projectId) : null;
}

