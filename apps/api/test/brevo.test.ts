import assert from "node:assert/strict";
import { test } from "node:test";
import { brevoConfigFromEnv, sendSignInLink } from "../src/auth/brevo.ts";

const config = { apiKey: "private-test-key", senderEmail: "sender@example.com", senderName: "Platform" };

test("requires a configured sender and key", () => {
  assert.throws(() => brevoConfigFromEnv({ BREVO_API_KEY: "key" }), /configured/);
  assert.deepEqual(brevoConfigFromEnv({
    BREVO_API_KEY: "key",
    BREVO_SENDER_EMAIL: "sender@example.com"
  }), { apiKey: "key", senderEmail: "sender@example.com", senderName: "AI Software Engineering Platform" });
});

test("sends a sign-in link without logging or exposing the key in content", async () => {
  let request: Request | undefined;
  await sendSignInLink("person@example.com", "https://app.example.com/auth?token=a&b=c", config, async (input, init) => {
    request = new Request(input, init);
    return new Response(JSON.stringify({ messageId: "test" }), { status: 201 });
  });
  assert(request);
  assert.equal(request.headers.get("api-key"), "private-test-key");
  const body = await request.json() as { htmlContent: string; textContent: string };
  assert.match(body.htmlContent, /a&amp;b=c/);
  assert.doesNotMatch(JSON.stringify(body), /private-test-key/);
});

test("reports delivery failure without copying provider response", async () => {
  await assert.rejects(
    () => sendSignInLink("person@example.com", "https://app.example.com/sign-in", config,
      async () => new Response("secret provider diagnostic", { status: 429 })),
    (error: unknown) => error instanceof Error
      && error.message === "Email delivery failed with status 429"
  );
});

test("rejects non-HTTPS sign-in links outside localhost", async () => {
  await assert.rejects(
    () => sendSignInLink("person@example.com", "http://app.example.com/sign-in", config,
      async () => { throw new Error("should not send"); }),
    /must use HTTPS/
  );
});
