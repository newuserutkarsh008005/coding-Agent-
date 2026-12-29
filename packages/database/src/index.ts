import { PrismaClient } from "@prisma/client";

export { PrismaClient };

export function createDatabaseClient(): PrismaClient {
  return new PrismaClient();
}
