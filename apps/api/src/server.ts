import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@platform/database";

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

