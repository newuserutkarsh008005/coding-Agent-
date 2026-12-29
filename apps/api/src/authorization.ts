import type { PrismaClient, WorkspaceRole } from "@platform/database";

export type Role = WorkspaceRole;
const permissions: Record<Role, ReadonlySet<string>> = {
  OWNER: new Set(["workspace:read", "workspace:update", "workspace:delete", "members:read", "members:manage", "projects:read", "projects:manage", "invitations:manage", "github:manage"]),
  ADMIN: new Set(["workspace:read", "workspace:update", "members:read", "members:manage", "projects:read", "projects:manage", "invitations:manage", "github:manage"]),
  MEMBER: new Set(["workspace:read", "projects:read"])
};

export async function workspaceRole(db: PrismaClient, userId: string, workspaceId: string): Promise<Role | null> {
  const member = await db.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: { role: true }
  });
  return member?.role ?? null;
}

export async function authorizeWorkspace(
  db: PrismaClient,
  userId: string,
  workspaceId: string,
  permission: string
): Promise<Role | null> {
  const role = await workspaceRole(db, userId, workspaceId);
  return role && permissions[role]?.has(permission) ? role : null;
}
