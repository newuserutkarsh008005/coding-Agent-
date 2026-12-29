import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";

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

  response.writeHead(404);
  response.end(JSON.stringify({
    error: { code: "NOT_FOUND", message: "Route not found" },
    meta: { requestId }
  }));
}

export function createApiServer(authHandler?: (request: IncomingMessage, response: ServerResponse) => Promise<void>) {
  return createServer((request, response) => {
    if (authHandler && request.url?.startsWith("/v1/auth/")) {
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
    handleRequest(request, response);
  });
}

