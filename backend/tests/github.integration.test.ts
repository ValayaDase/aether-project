import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import mongoose from "mongoose";

const uri = process.env.GITHUB_TEST_MONGODB_URI;

test("GitHub installation flow protects claims, links and disconnects", { skip: !uri }, async () => {
  if (!uri || !/^mongodb:\/\/127\.0\.0\.1:[0-9]+\/aether_github_test$/.test(uri)) {
    throw new Error("Use an isolated local aether_github_test database");
  }
  const dir = await mkdtemp(path.join(tmpdir(), "aether-github-test-"));
  const keyPath = path.join(dir, "test.pem");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  await writeFile(keyPath, privateKey);
  Object.assign(process.env, {
    MONGODB_URI: uri, JWT_SECRET: "local-test-secret-12345678901234567890",
    NEO4J_URI: "bolt://127.0.0.1:1", NEO4J_USERNAME: "test", NEO4J_PASSWORD: "test",
    GITHUB_APP_ID: "123", GITHUB_APP_SLUG: "aether-test", GITHUB_PRIVATE_KEY_PATH: keyPath
  });
  const { beginGitHub, finishInstall, registerInstallation, findReturnProject, listRepositories, listBranches,
    connectRepository, getConnection, disconnectRepository } = await import("../services/github.service.js");
  const { GitHubState, GitHubInstallation, GitHubConnection } = await import("../models/GitHub.js");
  const { default: Project } = await import("../models/Project.js");
  const { default: Member } = await import("../models/ProjectMember.js");
  await mongoose.connect(uri);
  const userId = new mongoose.Types.ObjectId().toString();
  const otherId = new mongoose.Types.ObjectId().toString();
  const projectId = new mongoose.Types.ObjectId().toString();
  const nonce = "a".repeat(43);
  const originalFetch = globalThis.fetch;
  const repo = { id: 55, name: "demo", full_name: "acme/demo", owner: { login: "acme" },
    private: true, visibility: "private", default_branch: "main", html_url: "https://github.com/acme/demo", description: null };
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const route = url.pathname;
    let body: unknown;
    if (route === "/app/installations/42") {
      body = { id: 42, app_id: 123, permissions: { contents: "read" }, account: { login: "acme", type: "Organization" },
        created_at: "2026-01-01T00:00:00Z", suspended_at: null };
    } else if (route === "/app/installations/42/access_tokens" && init?.method === "POST") {
      body = { token: "test-installation-token", expires_at: new Date(Date.now() + 3600000).toISOString(), permissions: {} };
    } else if (route === "/installation/repositories") {
      body = { total_count: 1, repositories: [repo] };
    } else if (route === "/repos/acme/demo") {
      body = repo;
    } else if (route === "/repos/acme/demo/branches") {
      body = [{ name: "main", protected: false }];
    } else if (route === "/repos/acme/demo/branches/main") {
      body = { name: "main", protected: false };
    } else {
      return new Response(JSON.stringify({ message: "Not found" }), { status: 404, headers: { "content-type": "application/json" } });
    }
    const response = new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    Object.defineProperty(response, "url", { value: url.toString() });
    return response;
  };
  try {
    await Project.create({ _id: projectId, ownerId: userId, name: "GitHub test" });
    await Member.create({ projectId, userId, role: "owner" });
    await assert.rejects(beginGitHub(otherId, projectId, nonce), /Project not found/);
    const url = new URL(await beginGitHub(userId, projectId, nonce));
    assert.equal(url.origin, "https://github.com");
    const state = url.searchParams.get("state") || "";
    assert.equal(await findReturnProject(state, "b".repeat(43)), null);
    await assert.rejects(finishInstall(state, "42", "b".repeat(43)), /expired/);
    assert.equal(await findReturnProject(state, nonce), projectId);
    assert.deepEqual(await finishInstall(state, "42", nonce), { projectId, status: "pending" });
    await assert.rejects(finishInstall(state, "42", nonce), /expired/);
    assert.equal((await listRepositories(userId, 1)).repositories.length, 0);
    await assert.rejects(listBranches(userId, 42, "acme", "demo", 1), /not approved/);
    // Simulate the trusted operator's independently verified approval.
    await GitHubInstallation.updateOne({ userId, installationId: 42 }, { status: "active", verifiedAt: new Date() });
    assert.equal((await registerInstallation(userId, projectId, 42)).status, "connected");
    await assert.rejects(registerInstallation(otherId, projectId, 42), /Project not found/);
    assert.equal((await listRepositories(userId, 1, "demo")).repositories[0]?.repositoryId, 55);
    assert.equal((await listRepositories(otherId, 1)).repositories.length, 0);
    assert.equal((await listBranches(userId, 42, "acme", "demo", 1)).branches[0]?.name, "main");
    await assert.rejects(listBranches(userId, 42, "acme", "other", 1), /outside/);
    await connectRepository(userId, { projectId, installationId: 42, repositoryId: 55,
      owner: "acme", repoName: "demo", selectedBranch: "main" });
    assert.equal((await getConnection(projectId, userId))?.selectedBranch, "main");
    await assert.rejects(getConnection(projectId, otherId), /Project not found/);
    await disconnectRepository(projectId, userId);
    assert.equal(await getConnection(projectId, userId), null);
    assert.equal(await GitHubInstallation.countDocuments({ userId, installationId: 42, status: "active" }), 1);
  } finally {
    globalThis.fetch = originalFetch;
    await GitHubState.deleteMany({ projectId });
    await GitHubConnection.deleteMany({ projectId });
    await GitHubInstallation.deleteMany({ userId });
    await Member.deleteMany({ projectId });
    await Project.deleteOne({ _id: projectId });
    await mongoose.disconnect();
    await rm(dir, { recursive: true, force: true });
  }
});

