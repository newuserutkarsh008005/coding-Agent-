import { createHmac, createSign, timingSafeEqual } from "node:crypto";

export interface GitHubAppCredentials {
  appId: string;
  privateKey: string;
}

export function githubAppCredentials(env: NodeJS.ProcessEnv): GitHubAppCredentials {
  const appId = env.GITHUB_APP_ID;
  const privateKey = env.GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!appId || !/^[0-9]+$/.test(appId) || !privateKey?.includes("PRIVATE KEY")) {
    throw new Error("GitHub App ID and private key must be configured");
  }
  return { appId, privateKey };
}

export function createAppJwt(credentials: GitHubAppCredentials, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", typ: "JWT" });
  const payload = encode({ iat: nowSeconds - 60, exp: nowSeconds + 8 * 60, iss: credentials.appId });
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${payload}`);
  signer.end();
  return `${header}.${payload}.${signer.sign(credentials.privateKey).toString("base64url")}`;
}

export async function createInstallationToken(
  installationId: bigint,
  credentials: GitHubAppCredentials,
  request: typeof fetch = fetch,
  repositoryIds?: number[]
): Promise<string> {
  const response = await request(`https://api.github.com/app/installations/${installationId}/access_tokens`, {
    method: "POST",
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${createAppJwt(credentials)}`,
      "x-github-api-version": "2022-11-28",
      "content-type": "application/json"
    },
    body: JSON.stringify(repositoryIds ? { repository_ids: repositoryIds } : {})
  });
  if (!response.ok) throw new Error(`GitHub installation token request failed with status ${response.status}`);
  const body = await response.json() as { token?: unknown; expires_at?: unknown };
  if (typeof body.token !== "string" || typeof body.expires_at !== "string") {
    throw new Error("GitHub returned an invalid installation token response");
  }
  const expiresAt = Date.parse(body.expires_at);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + 90 * 60 * 1000) {
    throw new Error("GitHub returned an invalid installation token expiration");
  }
  return body.token;
}

export async function githubJsonRequest<T>(
  path: string,
  token: string,
  options: { method?: "GET" | "POST" | "PATCH"; body?: unknown } = {},
  request: typeof fetch = fetch
): Promise<T> {
  const response = await request(`https://api.github.com${path}`, {
    method: options.method ?? "GET",
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28",
      ...(options.body === undefined ? {} : { "content-type": "application/json" })
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) })
  });
  if (!response.ok) {
    const error = new Error(`GitHub API request failed with status ${response.status}`);
    Object.assign(error, { status: response.status });
    throw error;
  }
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

export async function githubRequest<T>(path: string, token: string, request: typeof fetch = fetch): Promise<T> {
  const response = await request(`https://api.github.com${path}`, {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28"
    }
  });
  if (!response.ok) throw new Error(`GitHub API request failed with status ${response.status}`);
  return await response.json() as T;
}

export async function getAppInstallation(
  installationId: bigint,
  credentials: GitHubAppCredentials,
  request: typeof fetch = fetch
): Promise<{ id: number; account: { login: string; type: string } | null; permissions: Record<string, string>; suspended_at: string | null }> {
  const data = await githubRequest<{
    id: number;
    account: { login: string; type: string } | null;
    permissions: Record<string, string>;
    suspended_at: string | null;
  }>(`/app/installations/${installationId}`, createAppJwt(credentials), request);
  if (!Number.isSafeInteger(data.id) || BigInt(data.id) !== installationId || !data.account || typeof data.account.login !== "string") {
    throw new Error("GitHub returned an invalid installation response");
  }
  return data;
}

export async function listInstallationRepositories(
  token: string,
  request: typeof fetch = fetch
): Promise<Array<{
  id: number; owner: { login: string }; name: string; full_name: string;
  default_branch: string | null; private: boolean; archived: boolean; permissions: Record<string, boolean>;
}>> {
  type Repository = {
    id: number; owner: { login: string }; name: string; full_name: string;
    default_branch: string | null; private: boolean; archived: boolean; permissions: Record<string, boolean>;
  };
  const repositories: Repository[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const response = await request(`https://api.github.com/installation/repositories?per_page=100&page=${page}`, {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28"
      }
    });
    if (!response.ok) throw new Error(`GitHub API request failed with status ${response.status}`);
    const data = await response.json() as { repositories?: Repository[] };
    if (!Array.isArray(data.repositories)) throw new Error("GitHub returned an invalid repository list");
    if (!data.repositories.every((repository) => Number.isSafeInteger(repository.id)
      && typeof repository.owner?.login === "string" && typeof repository.name === "string"
      && typeof repository.full_name === "string" && typeof repository.private === "boolean"
      && typeof repository.archived === "boolean"
      && (typeof repository.default_branch === "string" || repository.default_branch === null)
      && repository.permissions !== null && typeof repository.permissions === "object" && !Array.isArray(repository.permissions))) {
      throw new Error("GitHub returned an invalid repository record");
    }
    repositories.push(...data.repositories);
    if (!response.headers.get("link")?.includes('rel="next"')) return repositories;
  }
  throw new Error("GitHub repository list exceeded the supported page limit");
}

export function verifyGitHubWebhook(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !/^sha256=[a-f0-9]{64}$/i.test(signatureHeader)) return false;
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`);
  const actual = Buffer.from(signatureHeader);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
