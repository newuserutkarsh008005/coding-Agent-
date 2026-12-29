import assert from "node:assert/strict";
import { test } from "node:test";
import type { IncomingMessage, ServerResponse } from "node:http";
import { handleRequest, requestIdFromHeader } from "../src/server.ts";

function invoke(method: string, url: string, headers: Record<string, string> = {}) {
  const responseHeaders = new Map<string, string>();
  let status = 0;
  let body = "";
  const request = { method, url, headers } as unknown as IncomingMessage;
  const response = {
    setHeader(name: string, value: string) { responseHeaders.set(name, value); },
    writeHead(code: number) { status = code; },
    end(value: string) { body = value; }
  } as unknown as ServerResponse;
  handleRequest(request, response);
  return { status, headers: responseHeaders, body: JSON.parse(body) as unknown };
}

test("accepts safe request IDs and rejects unsafe ones", () => {
  assert.equal(requestIdFromHeader("abc-123"), "abc-123");
  assert.match(requestIdFromHeader("secret\nvalue"), /^[a-f0-9-]{36}$/);
  assert.match(requestIdFromHeader(["a", "b"]), /^[a-f0-9-]{36}$/);
});

test("health and unknown routes use the documented envelopes", () => {
  const health = invoke("GET", "/v1/health", { "x-request-id": "test-1" });
  assert.equal(health.status, 200);
  assert.equal(health.headers.get("x-request-id"), "test-1");
  assert.deepEqual(health.body, { data: { status: "ok" }, meta: { requestId: "test-1" } });
  const missing = invoke("GET", "/unknown");
  assert.equal(missing.status, 404);
  const body = missing.body as { error: { code: string }; meta: { requestId: string } };
  assert.equal(body.error.code, "NOT_FOUND");
  assert.equal(body.meta.requestId, missing.headers.get("x-request-id"));
});
