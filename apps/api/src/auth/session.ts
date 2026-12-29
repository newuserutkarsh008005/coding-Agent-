import { fromNodeHeaders } from "better-auth/node";
import type { PrismaClient } from "@platform/database";

export async function getCurrentUser(headers: NodeJS.Dict<string | string[]>, db: PrismaClient) {
  const { auth } = await import("./config.ts");
  const session = await auth.api.getSession({ headers: fromNodeHeaders(headers) });
  if (!session || !session.user.emailVerified) return null;
  const activeUser = await db.user.findFirst({
    where: { id: session.user.id, deactivatedAt: null },
    select: { id: true }
  });
  if (!activeUser) return null;
  return { id: session.user.id, email: session.user.email, name: session.user.name };
}
