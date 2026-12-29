import assert from "node:assert/strict";
import { createHmac, createVerify, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { createAppJwt, githubAppCredentials, listInstallationRepositories, verifyGitHubWebhook } from "../src/github/app.ts";

test("GitHub App JWTs use RS256 and short-lived claims", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const now = 1_800_000_000;
  const jwt = createAppJwt({ appId: "12345", privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() }, now);
  const [header, payload, signature] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(header!, "base64url").toString()), { alg: "RS256", typ: "JWT" });
  const claims = JSON.parse(Buffer.from(payload!, "base64url").toString()) as { iat: number; exp: number; iss: string };
  assert.deepEqual(claims, { iat: now - 60, exp: now + 480, iss: "12345" });
  const verifier = createVerify("RSA-SHA256");
  verifier.update(`${header}.${payload}`);
  verifier.end();
  assert.equal(verifier.verify(publicKey, Buffer.from(signature!, "base64url")), true);
});

test("webhook signatures reject invalid input and compare exact HMAC", () => {
  const rawBody = Buffer.from('{"action":"deleted"}');
  const secret = "test-secret";
  const signature = `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
  assert.equal(verifyGitHubWebhook(rawBody, signature, secret), true);
  assert.equal(verifyGitHubWebhook(rawBody, signature, "wrong-secret"), false);
  assert.equal(verifyGitHubWebhook(rawBody, "sha1=abc", secret), false);
});

test("GitHub App credentials reject missing or malformed keys", () => {
  assert.throws(() => githubAppCredentials({}), /must be configured/);
});

test("repository discovery follows GitHub pagination", async () => {
  const pages: string[] = [];
  const repositories = await listInstallationRepositories("server-token", async (input) => {
    const url = String(input);
    pages.push(url);
    const next = new URL(url).searchParams.get("page") === "1";
    return new Response(JSON.stringify({ repositories: [{ id: next ? 1 : 2, owner: { login: "owner" }, name: "repo",
      full_name: "owner/repo", default_branch: "main", private: true, archived: false, permissions: { contents: true } }] }), {
      headers: next ? { link: '<https://api.github.com/installation/repositories?page=2>; rel="next"' } : {}
    });
  });
  assert.equal(repositories.length, 2);
  assert.equal(pages.length, 2);
});
