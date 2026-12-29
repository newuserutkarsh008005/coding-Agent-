import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import type { IncomingMessage, ServerResponse } from "node:http";
import { PrismaClient } from "@platform/database";
import { handlePlatformRoute } from "../src/routes.ts";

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
