import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { PrismaClient } from "@platform/database";
import { sendJson } from "./http.ts";

const MAX_REQUEST_ID_LENGTH = 128;

export function requestIdFromHeader(value: string | string[] | undefined): string {
  if (typeof value === "string" && value.length <= MAX_REQUEST_ID_LENGTH && /^[a-zA-Z0-9._-]+$/.test(value)) {
    return value;
  }
  return randomUUID();
}

export function handleRequest(request: IncomingMessage, response: ServerResponse): void {
  const requestId = requestIdFromHeader(request.headers["x-request-id"]);
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.setHeader("x-request-id", requestId);
  response.setHeader("cache-control", "no-store");

  if (request.method === "GET" && request.url === "/v1/health") {
    response.writeHead(200);
    response.end(JSON.stringify({ data: { status: "ok" }, meta: { requestId } }));
    return;
  }

  if (request.method === "GET" && (request.url === "/" || request.url === "/auth/callback")) {
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.writeHead(200);
    response.end("<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><title>Sign-in complete</title><main><h1>Sign-in link verified</h1><p>Your session is active in this browser. The web application is not connected yet.</p><p>You can check the authenticated account at <a href=\"/v1/me\">/v1/me</a>.</p></main></html>");
    return;
  }

  response.writeHead(404);
  response.end(JSON.stringify({
    error: { code: "NOT_FOUND", message: "Route not found" },
    meta: { requestId }
  }));
}

export function createApiServer(
  authHandler?: (request: IncomingMessage, response: ServerResponse) => Promise<void>,
  database?: PrismaClient
) {
  return createServer((request, response) => {
    const requestId = requestIdFromHeader(request.headers["x-request-id"]);
    if (authHandler && request.url?.startsWith("/v1/auth")) {
      void authHandler(request, response).catch(() => {
        if (!response.headersSent) {
          const requestId = requestIdFromHeader(request.headers["x-request-id"]);
          response.setHeader("content-type", "application/json; charset=utf-8");
          response.setHeader("x-request-id", requestId);
          response.writeHead(500);
          response.end(JSON.stringify({
            error: { code: "INTERNAL_ERROR", message: "Authentication request failed" },
            meta: { requestId }
          }));
        } else {
          response.destroy();
        }
      });
      return;
    }
    if (database && request.url?.startsWith("/v1/") && request.url !== "/v1/health") {
      if (request.url === "/v1/github/webhooks" && request.method === "POST") {
        void handleGitHubWebhook(request, response, database, requestId).catch(() => {
          if (!response.headersSent) {
            response.writeHead(500, { "content-type": "application/json", "x-request-id": requestId, "cache-control": "no-store" });
            response.end(JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "Webhook processing failed" }, meta: { requestId } }));
          } else response.destroy();
        });
        return;
      }
      void import("./routes.ts").then(({ handlePlatformRoute }) =>
        handlePlatformRoute(request, response, database, requestId)
      ).catch(() => {
        if (!response.headersSent) {
          response.writeHead(500, {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "no-store",
            "x-request-id": requestId
          });
          response.end(JSON.stringify({
            error: { code: "INTERNAL_ERROR", message: "Request failed" }, meta: { requestId }
          }));
        } else response.destroy();
      });
      return;
    }
    handleRequest(request, response);
  });
}

async function handleGitHubWebhook(
  request: IncomingMessage,
  response: ServerResponse,
  database: PrismaClient,
  requestId: string
): Promise<void> {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  const deliveryId = request.headers["x-github-delivery"];
  const event = request.headers["x-github-event"];
  if (!secret || typeof deliveryId !== "string" || deliveryId.length > 128 || !/^[a-zA-Z0-9-]+$/.test(deliveryId)
    || typeof event !== "string" || event.length > 100 || !/^[a-zA-Z0-9_]+$/.test(event)) {
    sendJson(response, 400, requestId, { error: { code: "INVALID_WEBHOOK", message: "Required webhook headers are missing" }, meta: { requestId } });
    return;
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += part.length;
    if (size > 1_048_576) {
      sendJson(response, 413, requestId, { error: { code: "PAYLOAD_TOO_LARGE", message: "Webhook payload exceeds the size limit" }, meta: { requestId } });
      return;
    }
    chunks.push(part);
  }
  const rawBody = Buffer.concat(chunks);
  const supplied = request.headers["x-hub-signature-256"];
  if (typeof supplied !== "string" || !/^sha256=[a-f0-9]{64}$/i.test(supplied)) {
    sendJson(response, 401, requestId, { error: { code: "INVALID_SIGNATURE", message: "Webhook signature is invalid" }, meta: { requestId } });
    return;
  }
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`);
  if (expected.length !== Buffer.byteLength(supplied) || !timingSafeEqual(expected, Buffer.from(supplied))) {
    sendJson(response, 401, requestId, { error: { code: "INVALID_SIGNATURE", message: "Webhook signature is invalid" }, meta: { requestId } });
    return;
  }
  let payload: {
    action?: string;
    installation?: { id?: number; suspended_at?: string | null; permissions?: Record<string, string> };
    repositories_removed?: Array<{ id?: number }>;
  };
  try {
    payload = JSON.parse(rawBody.toString("utf8")) as typeof payload;
  } catch {
    sendJson(response, 400, requestId, { error: { code: "INVALID_WEBHOOK", message: "Webhook payload is invalid" }, meta: { requestId } });
    return;
  }
  try {
    await database.gitHubWebhookDelivery.create({
      data: { id: deliveryId, event, action: payload.action ?? null, status: "RECEIVED" }
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      const prior = await database.gitHubWebhookDelivery.findUnique({ where: { id: deliveryId }, select: { status: true } });
      if (!prior || prior.status !== "FAILED") {
        response.writeHead(202, { "x-request-id": requestId });
        response.end();
        return;
      }
      const retry = await database.gitHubWebhookDelivery.updateMany({
        where: { id: deliveryId, status: "FAILED" },
        data: { status: "RECEIVED", receivedAt: new Date(), processedAt: null }
      });
      if (retry.count !== 1) {
        response.writeHead(202, { "x-request-id": requestId });
        response.end();
        return;
      }
    } else {
      throw error;
    }
  }
  try {
    if (event === "installation" && typeof payload.installation?.id === "number") {
      const installationId = BigInt(payload.installation.id);
      const installation = await database.gitHubInstallation.findUnique({
        where: { githubInstallationId: installationId }, select: { id: true, workspaceId: true }
      });
      if (payload.action === "deleted") {
        const updated = await database.gitHubInstallation.updateMany({
          where: { githubInstallationId: installationId },
          data: { status: "REVOKED" }
        });
        if (updated.count > 0 && installation) await database.auditEvent.create({
          data: { workspaceId: installation.workspaceId, actorUserId: null, action: "github.installation.revoked",
            targetType: "github_installation", targetId: installation.id, requestId, metadata: { reason: "deleted" } }
        });
      } else if (payload.action === "suspend" || payload.action === "unsuspend") {
        const updated = await database.gitHubInstallation.updateMany({
          where: { githubInstallationId: installationId },
          data: {
            status: payload.action === "suspend" ? "REVOKED" : "ACTIVE",
            suspendedAt: payload.action === "suspend" ? new Date(payload.installation.suspended_at ?? Date.now()) : null
          }
        });
        if (updated.count > 0 && installation) await database.auditEvent.create({
          data: { workspaceId: installation.workspaceId, actorUserId: null,
            action: payload.action === "suspend" ? "github.installation.revoked" : "github.installation.resumed",
            targetType: "github_installation", targetId: installation.id, requestId,
            metadata: { reason: payload.action } }
        });
      } else if (payload.action === "new_permissions_accepted" && payload.installation.permissions && installation) {
        await database.gitHubInstallation.update({
          where: { githubInstallationId: installationId }, data: { permissions: payload.installation.permissions }
        });
        await database.auditEvent.create({
          data: { workspaceId: installation.workspaceId, actorUserId: null, action: "github.installation.permissions_updated",
            targetType: "github_installation", targetId: installation.id, requestId }
        });
      }
    }
    if (event === "installation_repositories" && payload.action === "removed"
      && typeof payload.installation?.id === "number" && Array.isArray(payload.repositories_removed)) {
      const installation = await database.gitHubInstallation.findUnique({
        where: { githubInstallationId: BigInt(payload.installation.id) }, select: { id: true, workspaceId: true }
      });
      if (installation) {
        const repositoryIds = payload.repositories_removed
          .map((repository) => repository.id)
          .filter((id): id is number => typeof id === "number" && Number.isSafeInteger(id))
          .map((id) => BigInt(id));
        if (repositoryIds.length > 0) {
          const removed = await database.connectedRepository.deleteMany({
            where: { installationId: installation.id, githubRepositoryId: { in: repositoryIds } }
          });
          if (removed.count > 0) {
            await database.auditEvent.create({
              data: { workspaceId: installation.workspaceId, actorUserId: null, action: "github.repository.access_revoked",
                targetType: "github_installation", targetId: installation.id, requestId,
                metadata: { removedCount: removed.count } }
            });
          }
        }
      }
    }
    await database.gitHubWebhookDelivery.update({ where: { id: deliveryId }, data: { status: "PROCESSED", processedAt: new Date() } });
  } catch (error) {
    await database.gitHubWebhookDelivery.update({ where: { id: deliveryId }, data: { status: "FAILED" } });
    throw error;
  }
  response.writeHead(202, { "x-request-id": requestId });
  response.end();
}

