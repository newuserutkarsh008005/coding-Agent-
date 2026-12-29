import { PrismaClient } from "@prisma/client";

export { PrismaClient };
export * from "@prisma/client";

export function createDatabaseClient(): PrismaClient {
  return new PrismaClient();
}
