import assert from "node:assert/strict";
import { createHash, createHmac, generateKeyPairSync, randomUUID } from "node:crypto";
import { test } from "node:test";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { PrismaClient } from "@platform/database";
import { handlePlatformRoute } from "../src/routes.ts";
import { createApiServer } from "../src/server.ts";

const db = new PrismaClient();

function invoke(method: string, url: string, user: { id: string; email: string; name: string }, body?: unknown) {
  const headers = new Map<string, string>();
  let status = 0;
  let responseBody: unknown;
  const request = {
    method, url, headers: {},
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body));
    }
  } as unknown as IncomingMessage;
  const response = {
    setHeader(name: string, value: string) { headers.set(name, value); },
    writeHead(code: number) { status = code; },
    end(value: string) { responseBody = JSON.parse(value); }
  } as unknown as ServerResponse;
  const resolveUser = async () => user;
  return handlePlatformRoute(request, response, db, randomUUID(), resolveUser)
    .then(() => ({ status, headers, body: responseBody as Record<string, any> }));
}

test("workspace APIs enforce tenant roles and invitations are scoped, single-use, and audited", async (context) => {
  try {
    await db.$connect();
  } catch {
    context.skip("PostgreSQL is unavailable; CI runs this test with its disposable PostgreSQL service");
    return;
  }
  const suffix = randomUUID();
  const owner = await db.user.create({ data: { id: randomUUID(), email: `owner-${suffix}@example.test`, name: "Owner", emailVerified: true } });
  const member = await db.user.create({ data: { id: randomUUID(), email: `member-${suffix}@example.test`, name: "Member", emailVerified: true } });
  const outsider = await db.user.create({ data: { id: randomUUID(), email: `outsider-${suffix}@example.test`, name: "Outsider", emailVerified: true } });
  const organization = await db.organization.create({ data: { name: "Test", slug: `org-${suffix}`, ownerUserId: owner.id } });
  const workspace = await db.workspace.create({ data: { organizationId: organization.id, name: "Test", slug: "default" } });
  await db.workspaceMember.createMany({ data: [
    { workspaceId: workspace.id, userId: owner.id, role: "OWNER" },
    { workspaceId: workspace.id, userId: member.id, role: "MEMBER" }
  ] });
  const ownerUser = { id: owner.id, email: owner.email, name: owner.name };
  const memberUser = { id: member.id, email: member.email, name: member.name };
  const outsiderUser = { id: outsider.id, email: outsider.email, name: outsider.name };

  const allowed = await invoke("GET", `/v1/workspaces/${workspace.id}`, ownerUser);
  assert.equal(allowed.status, 200);
  const denied = await invoke("GET", `/v1/workspaces/${workspace.id}`, outsiderUser);
  assert.equal(denied.status, 404);
  const memberCreate = await invoke("POST", `/v1/workspaces/${workspace.id}/projects`, memberUser, { name: "Blocked", slug: `blocked-${suffix}` });
  assert.equal(memberCreate.status, 404);
  const ownerCreate = await invoke("POST", `/v1/workspaces/${workspace.id}/projects`, ownerUser, { name: "Allowed", slug: `allowed-${suffix}` });
  assert.equal(ownerCreate.status, 201);
  const promote = await invoke("PATCH", `/v1/workspaces/${workspace.id}/members`, ownerUser, { userId: member.id, role: "ADMIN" });
  assert.equal(promote.status, 200);
  const demote = await invoke("PATCH", `/v1/workspaces/${workspace.id}/members`, ownerUser, { userId: member.id, role: "MEMBER" });
  assert.equal(demote.status, 200);

  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.GITHUB_APP_ID = "12345";
  process.env.GITHUB_APP_SLUG = "phase-two-test-app";
  process.env.GITHUB_APP_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  assert.equal((await invoke("POST", `/v1/workspaces/${workspace.id}/github`, memberUser)).status, 404);
  const startInstall = await invoke("POST", `/v1/workspaces/${workspace.id}/github`, ownerUser);
  assert.equal(startInstall.status, 201);
  const installUrl = startInstall.body.data.installUrl as string;
  const state = new URL(installUrl).searchParams.get("state");
  assert(state);
  const originalFetch = globalThis.fetch;
  let githubFetches = 0;
  globalThis.fetch = async (input, init) => {
    githubFetches += 1;
    const target = String(input);
    const method = init?.method ?? "GET";
    if (target.endsWith("/app/installations/987654321")) {
      return new Response(JSON.stringify({
        id: 987654321, account: { login: "test-owner", type: "Organization" },
        permissions: { contents: "read" }, suspended_at: null
      }), { status: 200 });
    }
    if (target.endsWith("/app/installations/987654321/access_tokens") && init?.method === "POST") {
      return new Response(JSON.stringify({ token: "server-only-token", expires_at: new Date(Date.now() + 60_000).toISOString() }), { status: 201 });
    }
    if (target.includes("/installation/repositories?")) {
      return new Response(JSON.stringify({ repositories: [{ id: 123456, owner: { login: "test-owner" }, name: "repo",
        full_name: "test-owner/repo", default_branch: "main", private: true, archived: false,
        permissions: { contents: true } }] }), { status: 200 });
    }
    if (target.endsWith("/branches?per_page=100")) {
      return new Response(JSON.stringify([{ name: "main", protected: true, commit: { sha: "base-sha" } }]), { status: 200 });
    }
    if (target.includes("/branches/codex%2F")) {
      return new Response(JSON.stringify({ protected: target.includes("protected") }), { status: 200 });
    }
    if (target.includes("/commits?sha=")) {
      return new Response(JSON.stringify([{ sha: "base-sha", commit: { message: "Initial", author: { date: new Date().toISOString() } } }]), { status: 200 });
    }
    if (target.endsWith("/git/ref/heads/main")) {
      return new Response(JSON.stringify({ object: { sha: "base-sha" } }), { status: 200 });
    }
    if (target.includes("/git/ref/heads/codex%2F")) {
      return new Response(JSON.stringify({ object: { sha: "base-sha" } }), { status: 200 });
    }
    if (target.endsWith("/git/commits/base-sha")) {
      return new Response(JSON.stringify({ tree: { sha: "base-tree-sha" } }), { status: 200 });
    }
    if (target.endsWith("/git/refs") && method === "POST") {
      return new Response(JSON.stringify({ ref: "refs/heads/codex/phase2", object: { sha: "base-sha" } }), { status: 201 });
    }
    if (target.endsWith("/git/blobs") && method === "POST") {
      return new Response(JSON.stringify({ sha: "blob-sha" }), { status: 201 });
    }
    if (target.endsWith("/git/trees") && method === "POST") {
      return new Response(JSON.stringify({ sha: "tree-sha" }), { status: 201 });
    }
    if (target.endsWith("/git/commits") && method === "POST") {
      return new Response(JSON.stringify({ sha: "new-commit-sha" }), { status: 201 });
    }
    if (target.includes("/git/refs/heads/codex%2Fphase2") && method === "PATCH") {
      return new Response(null, { status: 204 });
    }
    if (target.endsWith("/pulls") && method === "POST") {
      return new Response(JSON.stringify({ number: 7, html_url: "https://github.com/test-owner/repo/pull/7", state: "open" }), { status: 201 });
    }
    if (target.endsWith("/pulls/7")) {
      return new Response(JSON.stringify({ number: 7, html_url: "https://github.com/test-owner/repo/pull/7", state: "open", merged: false,
        head: { ref: "codex/phase2", sha: "new-commit-sha" }, base: { ref: "main" }, mergeable: true }), { status: 200 });
    }
    throw new Error(`Unexpected mocked GitHub request: ${target}`);
  };
  try {
    const callback = await invoke("GET", `/v1/github/installations/callback?installation_id=987654321&state=${encodeURIComponent(state)}`, ownerUser);
    assert.equal(callback.status, 200);
    assert.equal(callback.body.data.installation.accountLogin, "test-owner");
    const replay = await invoke("GET", `/v1/github/installations/callback?installation_id=987654321&state=${encodeURIComponent(state)}`, ownerUser);
    assert.equal(replay.status, 400);
    assert.equal(githubFetches, 1);

    const listed = await invoke("GET", `/v1/workspaces/${workspace.id}/github/repositories`, ownerUser);
    assert.equal(listed.status, 200);
    assert.equal(JSON.stringify(listed.body).includes("server-only-token"), false);
    const selected = await invoke("POST", `/v1/workspaces/${workspace.id}/github/repositories`, ownerUser, { repositoryId: "123456" });
    assert.equal(selected.status, 201);
    assert.equal(JSON.stringify(selected.body).includes("server-only-token"), false);
    const connectedId = selected.body.data.repository.id as string;
    assert.equal((await invoke("GET", `/v1/workspaces/${workspace.id}/github/repositories/${connectedId}/branches`, ownerUser)).status, 200);
    assert.equal((await invoke("GET", `/v1/workspaces/${workspace.id}/github/repositories/${connectedId}/commits?branch=main`, ownerUser)).status, 200);
    const protectedBranch = await invoke("POST", `/v1/workspaces/${workspace.id}/github/repositories/${connectedId}/branches`, ownerUser, { branchName: "main", baseBranch: "main" });
    assert.equal(protectedBranch.status, 400);
    const createdBranch = await invoke("POST", `/v1/workspaces/${workspace.id}/github/repositories/${connectedId}/branches`, ownerUser, { branchName: "codex/phase2", baseBranch: "main" });
    assert.equal(createdBranch.status, 201);
    const unsafeCommit = await invoke("POST", `/v1/workspaces/${workspace.id}/github/repositories/${connectedId}/commits`, ownerUser,
      { branch: "codex/phase2", message: "Add workflow", files: [{ path: ".github/workflows/unsafe.yml", content: "run: echo unsafe" }] });
    assert.equal(unsafeCommit.status, 400);
    const protectedCommit = await invoke("POST", `/v1/workspaces/${workspace.id}/github/repositories/${connectedId}/commits`, ownerUser,
      { branch: "codex/protected", message: "Blocked", files: [{ path: "src/index.ts", content: "export {};" }] });
    assert.equal(protectedCommit.status, 403);
    const pushedCommit = await invoke("POST", `/v1/workspaces/${workspace.id}/github/repositories/${connectedId}/commits`, ownerUser,
      { branch: "codex/phase2", message: "Add source", files: [{ path: "src/index.ts", content: "export {};" }] });
    assert.equal(pushedCommit.status, 201);
    const openedPull = await invoke("POST", `/v1/workspaces/${workspace.id}/github/repositories/${connectedId}/pulls`, ownerUser,
      { title: "Phase 2 changes", head: "codex/phase2", base: "main" });
    assert.equal(openedPull.status, 201);
    const pullStatus = await invoke("GET", `/v1/workspaces/${workspace.id}/github/repositories/${connectedId}/pulls?number=7`, ownerUser);
    assert.equal(pullStatus.status, 200);

    globalThis.fetch = originalFetch;
    process.env.GITHUB_WEBHOOK_SECRET = "phase-two-webhook-secret";
    const api = createApiServer(undefined, db);
    await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
    const port = (api.address() as AddressInfo).port;
    const rawBody = JSON.stringify({ action: "removed", installation: { id: 987654321 }, repositories_removed: [{ id: 123456 }] });
    const signature = `sha256=${createHmac("sha256", process.env.GITHUB_WEBHOOK_SECRET).update(rawBody).digest("hex")}`;
    const webhookHeaders = { "content-type": "application/json", "x-github-event": "installation_repositories", "x-github-delivery": randomUUID(), "x-hub-signature-256": signature };
    try {
      const invalid = await fetch(`http://127.0.0.1:${port}/v1/github/webhooks`, { method: "POST", headers: { ...webhookHeaders, "x-github-delivery": randomUUID(), "x-hub-signature-256": "sha256=invalid" }, body: rawBody });
      assert.equal(invalid.status, 401);
      const firstDelivery = await fetch(`http://127.0.0.1:${port}/v1/github/webhooks`, { method: "POST", headers: webhookHeaders, body: rawBody });
      assert.equal(firstDelivery.status, 202);
      const duplicate = await fetch(`http://127.0.0.1:${port}/v1/github/webhooks`, { method: "POST", headers: webhookHeaders, body: rawBody });
      assert.equal(duplicate.status, 202);
      assert.equal(await db.connectedRepository.count({ where: { installation: { workspaceId: workspace.id } } }), 0);
      assert.equal(await db.gitHubWebhookDelivery.count({ where: { id: webhookHeaders["x-github-delivery"] } }), 1);
      const suspendBody = JSON.stringify({ action: "suspend", installation: { id: 987654321, suspended_at: new Date().toISOString() } });
      const suspendSignature = `sha256=${createHmac("sha256", process.env.GITHUB_WEBHOOK_SECRET).update(suspendBody).digest("hex")}`;
      const suspended = await fetch(`http://127.0.0.1:${port}/v1/github/webhooks`, { method: "POST", body: suspendBody,
        headers: { "content-type": "application/json", "x-github-event": "installation", "x-github-delivery": randomUUID(), "x-hub-signature-256": suspendSignature } });
      assert.equal(suspended.status, 202);
      assert.equal((await db.gitHubInstallation.findUniqueOrThrow({ where: { githubInstallationId: 987654321n } })).status, "REVOKED");
      assert.equal((await invoke("GET", `/v1/workspaces/${workspace.id}/github/repositories`, ownerUser)).status, 404);
    } finally {
      await new Promise<void>((resolve, reject) => api.close((error) => error ? reject(error) : resolve()));
    }
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.GITHUB_APP_ID;
    delete process.env.GITHUB_APP_SLUG;
    delete process.env.GITHUB_APP_PRIVATE_KEY;
    delete process.env.GITHUB_WEBHOOK_SECRET;
  }

  const token = randomUUID();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const invitation = await db.workspaceInvitation.create({
    data: { workspaceId: workspace.id, emailNormalized: member.email.toLowerCase(), role: "MEMBER", tokenHash, invitedByUserId: owner.id, expiresAt: new Date(Date.now() + 60_000) }
  });
  const wrongEmail = await invoke("POST", "/v1/invitations/accept", outsiderUser, { token });
  assert.equal(wrongEmail.status, 404);
  const accepted = await invoke("POST", "/v1/invitations/accept", memberUser, { token });
  assert.equal(accepted.status, 200);
  const reused = await invoke("POST", "/v1/invitations/accept", memberUser, { token });
  assert.equal(reused.status, 404);
  const expiredToken = randomUUID();
  await db.workspaceInvitation.create({
    data: { workspaceId: workspace.id, emailNormalized: member.email.toLowerCase(), role: "MEMBER",
      tokenHash: createHash("sha256").update(expiredToken).digest("hex"), invitedByUserId: owner.id,
      expiresAt: new Date(Date.now() - 1_000) }
  });
  assert.equal((await invoke("POST", "/v1/invitations/accept", memberUser, { token: expiredToken })).status, 404);
  const revokedToken = randomUUID();
  await db.workspaceInvitation.create({
    data: { workspaceId: workspace.id, emailNormalized: member.email.toLowerCase(), role: "MEMBER",
      tokenHash: createHash("sha256").update(revokedToken).digest("hex"), invitedByUserId: owner.id,
      expiresAt: new Date(Date.now() + 60_000), revokedAt: new Date() }
  });
  assert.equal((await invoke("POST", "/v1/invitations/accept", memberUser, { token: revokedToken })).status, 404);
  const remove = await invoke("DELETE", `/v1/workspaces/${workspace.id}/members?userId=${member.id}`, ownerUser);
  assert.equal(remove.status, 200);
  assert.equal((await invoke("GET", `/v1/workspaces/${workspace.id}`, memberUser)).status, 404);
  const audit = await db.auditEvent.findFirst({ where: { workspaceId: workspace.id, targetId: invitation.id, action: "invitation.accepted" } });
  assert(audit);

  const sessionToken = randomUUID();
  await db.session.create({
    data: { id: randomUUID(), userId: owner.id, token: sessionToken, expiresAt: new Date(Date.now() + 60_000) }
  });
  const deactivated = await invoke("POST", "/v1/me/deactivate", ownerUser);
  assert.equal(deactivated.status, 200);
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: owner.id } })).deactivatedAt instanceof Date, true);
  assert.equal(await db.session.count({ where: { userId: owner.id } }), 0);
  assert(await db.auditEvent.findFirst({ where: { workspaceId: workspace.id, targetId: owner.id, action: "user.deactivated" } }));
  await db.$transaction(async (tx) => {
    await tx.auditEvent.deleteMany({ where: { workspaceId: workspace.id } });
    await tx.connectedRepository.deleteMany({ where: { installation: { workspaceId: workspace.id } } });
    await tx.gitHubInstallation.deleteMany({ where: { workspaceId: workspace.id } });
    await tx.gitHubInstallationState.deleteMany({ where: { workspaceId: workspace.id } });
    await tx.workspaceInvitation.deleteMany({ where: { workspaceId: workspace.id } });
    await tx.project.deleteMany({ where: { workspaceId: workspace.id } });
    await tx.workspaceMember.deleteMany({ where: { workspaceId: workspace.id } });
    await tx.workspace.delete({ where: { id: workspace.id } });
    await tx.organization.delete({ where: { id: organization.id } });
    await tx.user.deleteMany({ where: { id: { in: [owner.id, member.id, outsider.id] } } });
  });
});

test.after(async () => db.$disconnect());

test("GitHub OAuth initiation returns a provider authorization redirect", async (context) => {
  try {
    await db.$connect();
  } catch {
    context.skip("PostgreSQL is unavailable; CI runs this test with its disposable PostgreSQL service");
    return;
  }
  process.env.BETTER_AUTH_URL ??= "http://localhost:3001";
  process.env.BETTER_AUTH_SECRET ??= "ci-only-secret-that-is-at-least-32-characters-long";
  process.env.GITHUB_CLIENT_ID ??= "ci-placeholder-client-id";
  process.env.GITHUB_CLIENT_SECRET ??= "ci-placeholder-client-secret";
  const { auth } = await import("../src/auth/config.ts");
  const response = await auth.handler(new Request("http://localhost:3001/v1/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider: "github", callbackURL: "http://localhost:3001/" })
  }));
  assert.equal(response.status, 200);
  const payload = await response.json() as { url?: string };
  assert.match(payload.url ?? "", /^https:\/\/github\.com\/login\/oauth\/authorize/);
});
