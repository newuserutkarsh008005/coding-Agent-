import { createApiServer } from "./server.ts";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth/config.ts";
import { createDatabaseClient } from "@platform/database";

const port = Number(process.env.PORT ?? "3001");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

const database = createDatabaseClient();
createApiServer(toNodeHandler(auth), database).listen(port, "0.0.0.0", () => {
  process.stdout.write(JSON.stringify({ event: "api.started", port }) + "\n");
});
