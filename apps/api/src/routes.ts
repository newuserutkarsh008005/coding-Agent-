import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { PrismaClient, WorkspaceRole } from "@platform/database";
import { authorizeWorkspace } from "./authorization.ts";
import type { getCurrentUser as GetCurrentUser } from "./auth/session.ts";
import { brevoConfigFromEnv, sendTransactionalEmail } from "./auth/brevo.ts";
import { objectBody, readJson, sendJson, stringField } from "./http.ts";

const roles = new Set<WorkspaceRole>(["OWNER", "ADMIN", "MEMBER"]);
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export async function handlePlatformRoute(
  request: IncomingMessage,
  response: ServerResponse,
  db: PrismaClient,
  requestId: string,
  resolveUser: typeof GetCurrentUser = async (headers, database) => {
    const { getCurrentUser } = await import("./auth/session.ts");
    return getCurrentUser(headers, database);
  }
): Promise<boolean> {
  const url = new URL(request.url ?? "/", "http://localhost");
  const user = await resolveUser(request.headers, db);
  if (url.pathname === "/v1/me" && request.method === "GET") {
    if (!user) {
      sendJson(response, 401, requestId, { error: { code: "UNAUTHENTICATED", message: "Sign in required" }, meta: { requestId } });
      return true;
    }
    sendJson(response, 200, requestId, {
      data: { user: { id: user.id, name: user.name } },
      meta: { requestId }
    });
    return true;
  }
  if (url.pathname === "/v1/me/deactivate" && request.method === "POST") {
    if (!user) {
      sendJson(response, 401, requestId, { error: { code: "UNAUTHENTICATED", message: "Sign in required" }, meta: { requestId } });
      return true;
    }
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { deactivatedAt: new Date() } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      const memberships = await tx.workspaceMember.findMany({ where: { userId: user.id }, select: { workspaceId: true } });
      for (const membership of memberships) {
        await tx.auditEvent.create({
          data: { workspaceId: membership.workspaceId, actorUserId: user.id, action: "user.deactivated",
            targetType: "user", targetId: user.id, requestId }
        });
      }
    });
    sendJson(response, 200, requestId, { data: { deactivated: true, sessionsRevoked: true }, meta: { requestId } });
    return true;
  }
  if (!user) {
    sendJson(response, 401, requestId, { error: { code: "UNAUTHENTICATED", message: "Sign in required" }, meta: { requestId } });
    return false;
  }
  if (request.method === "POST" && url.pathname === "/v1/invitations/accept") {
    const body = objectBody(await readJson(request).catch(() => null));
    const token = body && stringField(body, "token", 128);
    if (!token) {
      sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "Invitation token is required" }, meta: { requestId } });
      return true;
    }
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const accepted = await db.$transaction(async (tx) => {
      const invitation = await tx.workspaceInvitation.findUnique({ where: { tokenHash } });
      if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()
        || invitation.emailNormalized !== user.email.toLowerCase()) return null;
      const result = await tx.workspaceInvitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() }
      });
      if (result.count !== 1) return null;
      await tx.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId: invitation.workspaceId, userId: user.id } },
        create: { workspaceId: invitation.workspaceId, userId: user.id, role: invitation.role },
        update: { role: invitation.role }
      });
      await tx.auditEvent.create({
        data: {
          workspaceId: invitation.workspaceId, actorUserId: user.id, action: "invitation.accepted",
          targetType: "invitation", targetId: invitation.id, requestId
        }
      });
      return { workspaceId: invitation.workspaceId, role: invitation.role };
    });
    if (!accepted) {
      sendJson(response, 404, requestId, { error: { code: "INVITATION_INVALID", message: "Invitation is invalid or expired" }, meta: { requestId } });
      return true;
    }
    sendJson(response, 200, requestId, { data: accepted, meta: { requestId } });
    return true;
  }
  if (request.method === "GET" && url.pathname === "/v1/workspaces") {
    const memberships = await db.workspaceMember.findMany({
      where: { userId: user.id },
      include: { workspace: { include: { organization: true } } },
      orderBy: { createdAt: "asc" }
    });
    sendJson(response, 200, requestId, {
      data: { workspaces: memberships.map(({ role, workspace }) => ({
        id: workspace.id, name: workspace.name, slug: workspace.slug, role,
        organization: { id: workspace.organization.id, name: workspace.organization.name, slug: workspace.organization.slug }
      })) },
      meta: { requestId }
    });
    return true;
  }
  if (request.method === "POST" && url.pathname === "/v1/organizations") {
    const body = objectBody(await readJson(request).catch(() => null));
    const name = body && stringField(body, "name");
    const slug = body && stringField(body, "slug", 80);
    if (!name || !slug || !slugPattern.test(slug)) {
      sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "Valid name and lowercase slug are required" }, meta: { requestId } });
      return true;
    }
    try {
      const result = await db.$transaction(async (tx) => {
        const organization = await tx.organization.create({
          data: { name, slug, ownerUserId: user.id },
          select: { id: true, name: true, slug: true }
        });
        const workspace = await tx.workspace.create({
          data: { organizationId: organization.id, name: "Default workspace", slug: "default" },
          select: { id: true, name: true, slug: true }
        });
        await tx.workspaceMember.create({ data: { workspaceId: workspace.id, userId: user.id, role: "OWNER" } });
        await tx.auditEvent.create({
          data: {
            workspaceId: workspace.id, actorUserId: user.id, action: "organization.created",
            targetType: "organization", targetId: organization.id, requestId
          }
        });
        return { organization, workspace };
      });
      sendJson(response, 201, requestId, { data: result, meta: { requestId } });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "P2002") {
        sendJson(response, 409, requestId, { error: { code: "SLUG_CONFLICT", message: "Organization slug is unavailable" }, meta: { requestId } });
      } else throw error;
    }
    return true;
  }
  const workspaceMatch = url.pathname.match(/^\/v1\/workspaces\/([^/]+)(?:\/(projects|members|invitations))?$/);
  if (workspaceMatch) {
    const workspaceId = decodeURIComponent(workspaceMatch[1]!);
    const child = workspaceMatch[2];
    const permission = child === "projects" ? (request.method === "POST" ? "projects:manage" : "projects:read")
      : child === "invitations" ? "invitations:manage"
      : child === "members" ? (request.method === "GET" ? "members:read" : "members:manage")
      : request.method === "GET" ? "workspace:read" : "workspace:update";
    const role = await authorizeWorkspace(db, user.id, workspaceId, permission);
    if (!role) {
      sendJson(response, 404, requestId, { error: { code: "NOT_FOUND", message: "Resource not found" }, meta: { requestId } });
      return true;
    }
    if (!child && request.method === "GET") {
      const workspace = await db.workspace.findUnique({
        where: { id: workspaceId }, select: { id: true, name: true, slug: true, organizationId: true, createdAt: true }
      });
      sendJson(response, 200, requestId, { data: { workspace, role }, meta: { requestId } });
      return true;
    }
    if (child === "projects" && request.method === "GET") {
      const projects = await db.project.findMany({
        where: { workspaceId }, select: { id: true, name: true, slug: true, createdAt: true }, orderBy: { createdAt: "asc" }
      });
      sendJson(response, 200, requestId, { data: { projects }, meta: { requestId } });
      return true;
    }
    if (child === "projects" && request.method === "POST") {
      const body = objectBody(await readJson(request).catch(() => null));
      const name = body && stringField(body, "name");
      const slug = body && stringField(body, "slug", 80);
      if (!name || !slug || !slugPattern.test(slug)) {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "Valid name and lowercase slug are required" }, meta: { requestId } });
        return true;
      }
      try {
        const project = await db.$transaction(async (tx) => {
          const created = await tx.project.create({ data: { workspaceId, name, slug } });
          await tx.auditEvent.create({
            data: { workspaceId, actorUserId: user.id, action: "project.created", targetType: "project", targetId: created.id, requestId }
          });
          return created;
        });
        sendJson(response, 201, requestId, { data: { project }, meta: { requestId } });
      } catch (error) {
        if ((error as { code?: string }).code === "P2002") {
          sendJson(response, 409, requestId, { error: { code: "SLUG_CONFLICT", message: "Project slug is unavailable" }, meta: { requestId } });
        } else throw error;
      }
      return true;
    }
    if (child === "members" && request.method === "GET") {
      const members = await db.workspaceMember.findMany({
        where: { workspaceId }, select: { userId: true, role: true, createdAt: true, user: { select: { name: true, email: true } } }
      });
      sendJson(response, 200, requestId, { data: { members }, meta: { requestId } });
      return true;
    }
    if (child === "members" && request.method === "PATCH") {
      const body = objectBody(await readJson(request).catch(() => null));
      const targetUserId = body && stringField(body, "userId", 128);
      const nextRole = body?.role;
      if (!targetUserId || !roles.has(nextRole as WorkspaceRole) || nextRole === "OWNER") {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "Valid userId and role are required" }, meta: { requestId } });
        return true;
      }
      const target = await db.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
        select: { id: true, role: true }
      });
      if (!target) {
        sendJson(response, 404, requestId, { error: { code: "NOT_FOUND", message: "Member not found" }, meta: { requestId } });
        return true;
      }
      if (target.role === "OWNER" || targetUserId === user.id) {
        sendJson(response, 409, requestId, { error: { code: "OWNER_ROLE_PROTECTED", message: "Owner membership cannot be changed here" }, meta: { requestId } });
        return true;
      }
      const updated = await db.$transaction(async (tx) => {
        const member = await tx.workspaceMember.update({
          where: { id: target.id }, data: { role: nextRole as WorkspaceRole },
          select: { userId: true, role: true, updatedAt: true }
        });
        await tx.auditEvent.create({
          data: { workspaceId, actorUserId: user.id, action: "member.role_changed", targetType: "user", targetId: targetUserId, requestId,
            metadata: { previousRole: target.role, nextRole: nextRole as WorkspaceRole } }
        });
        return member;
      });
      sendJson(response, 200, requestId, { data: { member: updated }, meta: { requestId } });
      return true;
    }
    if (child === "members" && request.method === "DELETE") {
      const targetUserId = url.searchParams.get("userId");
      if (!targetUserId) {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "userId is required" }, meta: { requestId } });
        return true;
      }
      const target = await db.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: targetUserId } }, select: { id: true, role: true }
      });
      if (!target || target.role === "OWNER" || targetUserId === user.id) {
        sendJson(response, target ? 409 : 404, requestId, {
          error: { code: target ? "OWNER_ROLE_PROTECTED" : "NOT_FOUND", message: target ? "Owner or current membership cannot be removed here" : "Member not found" },
          meta: { requestId }
        });
        return true;
      }
      await db.$transaction(async (tx) => {
        await tx.workspaceMember.delete({ where: { id: target.id } });
        await tx.auditEvent.create({
          data: { workspaceId, actorUserId: user.id, action: "member.removed", targetType: "user", targetId: targetUserId, requestId }
        });
      });
      sendJson(response, 200, requestId, { data: { removed: true }, meta: { requestId } });
      return true;
    }
    if (child === "invitations" && request.method === "POST") {
      const body = objectBody(await readJson(request).catch(() => null));
      const email = body && stringField(body, "email", 254)?.toLowerCase();
      const inviteRole = body?.role;
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !roles.has(inviteRole as WorkspaceRole) || inviteRole === "OWNER") {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "Valid email and invite role are required" }, meta: { requestId } });
        return true;
      }
      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(rawToken).digest("hex");
      const invitation = await db.$transaction(async (tx) => {
        const created = await tx.workspaceInvitation.create({
          data: {
            workspaceId, emailNormalized: email, role: inviteRole as WorkspaceRole, tokenHash,
            invitedByUserId: user.id, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
          },
          select: { id: true, emailNormalized: true, role: true, expiresAt: true }
        });
        await tx.auditEvent.create({
          data: { workspaceId, actorUserId: user.id, action: "invitation.created", targetType: "invitation", targetId: created.id, requestId }
        });
        return created;
      });
      const inviteUrl = new URL("/accept-invitation", process.env.BETTER_AUTH_URL ?? "http://localhost:3001");
      inviteUrl.searchParams.set("token", rawToken);
      try {
        await sendTransactionalEmail({
          email,
          url: inviteUrl.toString(),
          subject: "You’re invited to a workspace",
          html: `<p>You were invited to join a workspace as ${inviteRole}.</p><p><a href="${inviteUrl.toString()}">Accept invitation</a></p><p>This link expires in seven days.</p>`,
          text: `You were invited to join a workspace as ${inviteRole}. Accept: ${inviteUrl.toString()} (expires in seven days).`
        }, brevoConfigFromEnv(process.env));
      } catch {
        await db.workspaceInvitation.update({
          where: { id: invitation.id }, data: { revokedAt: new Date() }
        });
        sendJson(response, 503, requestId, { error: { code: "INVITATION_EMAIL_FAILED", message: "Invitation email could not be sent" }, meta: { requestId } });
        return true;
      }
      sendJson(response, 201, requestId, { data: { invitation }, meta: { requestId } });
      return true;
    }
    if (child === "invitations" && request.method === "DELETE") {
      const invitationId = url.searchParams.get("invitationId");
      if (!invitationId) {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "invitationId is required" }, meta: { requestId } });
        return true;
      }
      const result = await db.workspaceInvitation.updateMany({
        where: { id: invitationId, workspaceId, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() }
      });
      if (result.count !== 1) {
        sendJson(response, 404, requestId, { error: { code: "NOT_FOUND", message: "Invitation not found" }, meta: { requestId } });
        return true;
      }
      await db.auditEvent.create({
        data: { workspaceId, actorUserId: user.id, action: "invitation.revoked", targetType: "invitation", targetId: invitationId, requestId }
      });
      sendJson(response, 200, requestId, { data: { revoked: true }, meta: { requestId } });
      return true;
    }
  }
  sendJson(response, 404, requestId, { error: { code: "NOT_FOUND", message: "Route not found" }, meta: { requestId } });
  return true;
}
