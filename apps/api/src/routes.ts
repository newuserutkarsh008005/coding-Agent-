import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { PrismaClient, WorkspaceRole } from "@platform/database";
import { authorizeWorkspace } from "./authorization.ts";
import type { getCurrentUser as GetCurrentUser } from "./auth/session.ts";
import { brevoConfigFromEnv, sendTransactionalEmail } from "./auth/brevo.ts";
import { objectBody, readJson, sendJson, stringField } from "./http.ts";
import { createInstallationToken, getAppInstallation, githubAppCredentials, githubJsonRequest, listInstallationRepositories } from "./github/app.ts";

const roles = new Set<WorkspaceRole>(["OWNER", "ADMIN", "MEMBER"]);
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const safeGitRef = (ref: string) => /^[A-Za-z0-9._/-]+$/.test(ref) && !ref.startsWith("/") && !ref.endsWith("/")
  && !ref.includes("..") && !ref.includes("//") && !ref.includes("@{") && !ref.endsWith(".") && !ref.endsWith(".lock");

export async function handlePlatformRoute(
  request: IncomingMessage,
  response: ServerResponse,
  db: PrismaClient,
  requestId: string,
  resolveUser: typeof GetCurrentUser = async (headers, database) => {
    const { getCurrentUser } = await import("./auth/session.ts");
    return getCurrentUser(headers, database);
  }
): Promise<boolean> {
  const url = new URL(request.url ?? "/", "http://localhost");
  const user = await resolveUser(request.headers, db);
  if (url.pathname === "/v1/me" && request.method === "GET") {
    if (!user) {
      sendJson(response, 401, requestId, { error: { code: "UNAUTHENTICATED", message: "Sign in required" }, meta: { requestId } });
      return true;
    }
    sendJson(response, 200, requestId, {
      data: { user: { id: user.id, name: user.name } },
      meta: { requestId }
    });
    return true;
  }
  if (url.pathname === "/v1/me/deactivate" && request.method === "POST") {
    if (!user) {
      sendJson(response, 401, requestId, { error: { code: "UNAUTHENTICATED", message: "Sign in required" }, meta: { requestId } });
      return true;
    }
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { deactivatedAt: new Date() } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      const memberships = await tx.workspaceMember.findMany({ where: { userId: user.id }, select: { workspaceId: true } });
      for (const membership of memberships) {
        await tx.auditEvent.create({
          data: { workspaceId: membership.workspaceId, actorUserId: user.id, action: "user.deactivated",
            targetType: "user", targetId: user.id, requestId }
        });
      }
    });
    sendJson(response, 200, requestId, { data: { deactivated: true, sessionsRevoked: true }, meta: { requestId } });
    return true;
  }
  if (!user) {
    sendJson(response, 401, requestId, { error: { code: "UNAUTHENTICATED", message: "Sign in required" }, meta: { requestId } });
    return false;
  }
  if (request.method === "GET" && url.pathname === "/v1/github/installations/callback") {
    const installationIdText = url.searchParams.get("installation_id");
    const state = url.searchParams.get("state");
    if (!installationIdText || !/^\d{1,20}$/.test(installationIdText) || !state || state.length > 256) {
      sendJson(response, 400, requestId, { error: { code: "INVALID_CALLBACK", message: "Installation callback parameters are invalid" }, meta: { requestId } });
      return true;
    }
    const stateHash = createHash("sha256").update(state).digest("hex");
    const pending = await db.gitHubInstallationState.findUnique({ where: { stateHash } });
    if (!pending || pending.userId !== user.id || pending.expiresAt <= new Date() || pending.consumedAt) {
      sendJson(response, 400, requestId, { error: { code: "INSTALLATION_STATE_INVALID", message: "Installation state is invalid or expired" }, meta: { requestId } });
      return true;
    }
    const consumed = await db.gitHubInstallationState.updateMany({
      where: { id: pending.id, userId: user.id, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() }
    });
    if (consumed.count !== 1) {
      sendJson(response, 400, requestId, { error: { code: "INSTALLATION_STATE_INVALID", message: "Installation state is invalid or expired" }, meta: { requestId } });
      return true;
    }
    try {
      const credentials = githubAppCredentials(process.env);
      const installation = await getAppInstallation(BigInt(installationIdText), credentials);
      const result = await db.$transaction(async (tx) => {
        const existing = await tx.gitHubInstallation.findUnique({ where: { githubInstallationId: BigInt(installation.id) } });
        if (existing && existing.workspaceId !== pending.workspaceId) throw new Error("INSTALLATION_ALREADY_BOUND");
        const saved = await tx.gitHubInstallation.upsert({
          where: { githubInstallationId: BigInt(installation.id) },
          create: {
            githubInstallationId: BigInt(installation.id), workspaceId: pending.workspaceId,
            accountLogin: installation.account!.login, accountType: installation.account!.type,
            permissions: installation.permissions, status: installation.suspended_at ? "REVOKED" : "ACTIVE",
            suspendedAt: installation.suspended_at ? new Date(installation.suspended_at) : null
          },
          update: {
            accountLogin: installation.account!.login, accountType: installation.account!.type,
            status: installation.suspended_at ? "REVOKED" : "ACTIVE",
            suspendedAt: installation.suspended_at ? new Date(installation.suspended_at) : null,
            permissions: installation.permissions
          },
          select: { id: true, accountLogin: true, accountType: true, status: true }
        });
        await tx.auditEvent.create({
          data: { workspaceId: pending.workspaceId, actorUserId: user.id, action: "github.installation.connected", targetType: "github_installation", targetId: saved.id, requestId }
        });
        return saved;
      });
      sendJson(response, 200, requestId, { data: { installation: result }, meta: { requestId } });
    } catch (error) {
      if ((error as Error).message === "INSTALLATION_ALREADY_BOUND") {
        sendJson(response, 409, requestId, { error: { code: "INSTALLATION_ALREADY_BOUND", message: "This GitHub installation is already connected to another workspace" }, meta: { requestId } });
      } else if (!process.env.GITHUB_APP_ID || !process.env.GITHUB_APP_PRIVATE_KEY) {
        sendJson(response, 503, requestId, { error: { code: "GITHUB_NOT_CONFIGURED", message: "GitHub App is not configured" }, meta: { requestId } });
      } else throw error;
    }
    return true;
  }
  const githubWorkspaceMatch = url.pathname.match(/^\/v1\/workspaces\/([^/]+)\/github(?:\/(repositories))?$/);
  if (githubWorkspaceMatch) {
    const workspaceId = decodeURIComponent(githubWorkspaceMatch[1]!);
    const allowed = await authorizeWorkspace(db, user.id, workspaceId, "github:manage");
    if (!allowed) {
      sendJson(response, 404, requestId, { error: { code: "NOT_FOUND", message: "Resource not found" }, meta: { requestId } });
      return true;
    }
    if (!githubWorkspaceMatch[2] && request.method === "POST") {
      const appSlug = process.env.GITHUB_APP_SLUG;
      if (!appSlug || !/^[a-z0-9-]+$/i.test(appSlug)) {
        sendJson(response, 503, requestId, { error: { code: "GITHUB_NOT_CONFIGURED", message: "GitHub App slug is not configured" }, meta: { requestId } });
        return true;
      }
      const state = randomBytes(32).toString("base64url");
      await db.gitHubInstallationState.create({
        data: { stateHash: createHash("sha256").update(state).digest("hex"), workspaceId, userId: user.id,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000) }
      });
      const installUrl = new URL(`https://github.com/apps/${appSlug}/installations/new`);
      installUrl.searchParams.set("state", state);
      sendJson(response, 201, requestId, { data: { installUrl: installUrl.toString(), expiresInSeconds: 600 }, meta: { requestId } });
      return true;
    }
    if (githubWorkspaceMatch[2] === "repositories" && request.method === "GET") {
      const installation = await db.gitHubInstallation.findFirst({
        where: { workspaceId, status: "ACTIVE", suspendedAt: null }, orderBy: { createdAt: "desc" }, select: { id: true, githubInstallationId: true }
      });
      if (!installation) {
        sendJson(response, 404, requestId, { error: { code: "GITHUB_NOT_CONNECTED", message: "No active GitHub installation is connected" }, meta: { requestId } });
        return true;
      }
      try {
        const token = await createInstallationToken(installation.githubInstallationId, githubAppCredentials(process.env));
        const repositories = await listInstallationRepositories(token);
        sendJson(response, 200, requestId, { data: { repositories: repositories.map((repo) => ({
          id: repo.id, owner: repo.owner.login, name: repo.name, fullName: repo.full_name,
          defaultBranch: repo.default_branch, isPrivate: repo.private, isArchived: repo.archived, permissions: repo.permissions
        })) }, meta: { requestId } });
      } catch {
        sendJson(response, 502, requestId, { error: { code: "GITHUB_UNAVAILABLE", message: "GitHub repository discovery failed" }, meta: { requestId } });
      }
      return true;
    }
    if (githubWorkspaceMatch[2] === "repositories" && request.method === "POST") {
      const body = objectBody(await readJson(request).catch(() => null));
      const repoIdText = body && stringField(body, "repositoryId", 20);
      if (!repoIdText || !/^\d+$/.test(repoIdText)) {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "A numeric repositoryId is required" }, meta: { requestId } });
        return true;
      }
      const installation = await db.gitHubInstallation.findFirst({
        where: { workspaceId, status: "ACTIVE", suspendedAt: null }, orderBy: { createdAt: "desc" }
      });
      if (!installation) {
        sendJson(response, 404, requestId, { error: { code: "GITHUB_NOT_CONNECTED", message: "No active GitHub installation is connected" }, meta: { requestId } });
        return true;
      }
      try {
        const token = await createInstallationToken(installation.githubInstallationId, githubAppCredentials(process.env));
        const repos = await listInstallationRepositories(token);
        const repo = repos.find((candidate) => String(candidate.id) === repoIdText);
        if (!repo) {
          sendJson(response, 404, requestId, { error: { code: "REPOSITORY_NOT_ACCESSIBLE", message: "Repository is not accessible to this installation" }, meta: { requestId } });
          return true;
        }
        const saved = await db.$transaction(async (tx) => {
          const connected = await tx.connectedRepository.upsert({
            where: { installationId_githubRepositoryId: { installationId: installation.id, githubRepositoryId: BigInt(repo.id) } },
            create: { installationId: installation.id, githubRepositoryId: BigInt(repo.id), ownerLogin: repo.owner.login,
              name: repo.name, fullName: repo.full_name, defaultBranch: repo.default_branch, isPrivate: repo.private,
              isArchived: repo.archived, permissions: repo.permissions },
            update: { ownerLogin: repo.owner.login, name: repo.name, fullName: repo.full_name, defaultBranch: repo.default_branch,
              isPrivate: repo.private, isArchived: repo.archived, permissions: repo.permissions },
            select: { id: true, fullName: true, defaultBranch: true, isPrivate: true }
          });
          await tx.auditEvent.create({ data: { workspaceId, actorUserId: user.id, action: "github.repository.connected",
            targetType: "repository", targetId: connected.id, requestId } });
          return connected;
        });
        sendJson(response, 201, requestId, { data: { repository: saved }, meta: { requestId } });
      } catch {
        sendJson(response, 502, requestId, { error: { code: "GITHUB_UNAVAILABLE", message: "GitHub repository selection failed" }, meta: { requestId } });
      }
      return true;
    }
    sendJson(response, 405, requestId, { error: { code: "METHOD_NOT_ALLOWED", message: "Method not allowed" }, meta: { requestId } });
    return true;
  }
  const repositoryRoute = url.pathname.match(/^\/v1\/workspaces\/([^/]+)\/github\/repositories\/([^/]+)(?:\/(branches|commits|pulls))?$/);
  if (repositoryRoute) {
    const workspaceId = decodeURIComponent(repositoryRoute[1]!);
    const repositoryId = decodeURIComponent(repositoryRoute[2]!);
    const allowed = await authorizeWorkspace(db, user.id, workspaceId, "github:manage");
    if (!allowed) {
      sendJson(response, 404, requestId, { error: { code: "NOT_FOUND", message: "Resource not found" }, meta: { requestId } });
      return true;
    }
    const repository = await db.connectedRepository.findFirst({
      where: { id: repositoryId, installation: { workspaceId, status: "ACTIVE", suspendedAt: null } },
      include: { installation: { select: { githubInstallationId: true } } }
    });
    if (!repository) {
      sendJson(response, 404, requestId, { error: { code: "NOT_FOUND", message: "Resource not found" }, meta: { requestId } });
      return true;
    }
    const githubRepoId = Number(repository.githubRepositoryId);
    if (!Number.isSafeInteger(githubRepoId)) {
      sendJson(response, 503, requestId, { error: { code: "GITHUB_ID_UNSUPPORTED", message: "Repository ID cannot be safely scoped" }, meta: { requestId } });
      return true;
    }
    let token: string;
    try {
      token = await createInstallationToken(repository.installation.githubInstallationId, githubAppCredentials(process.env), fetch, [githubRepoId]);
    } catch {
      sendJson(response, 502, requestId, { error: { code: "GITHUB_UNAVAILABLE", message: "GitHub authorization failed" }, meta: { requestId } });
      return true;
    }
    const repoPath = `/repos/${encodeURIComponent(repository.ownerLogin)}/${encodeURIComponent(repository.name)}`;
    const action = repositoryRoute[3];
    if (action === "branches" && request.method === "GET") {
      try {
        const branches = await githubJsonRequest<Array<{ name: string; protected: boolean; commit: { sha: string } }>>(`${repoPath}/branches?per_page=100`, token);
        sendJson(response, 200, requestId, { data: { branches: branches.map((branch) => ({ name: branch.name, protected: branch.protected, commitSha: branch.commit.sha })) }, meta: { requestId } });
      } catch {
        sendJson(response, 502, requestId, { error: { code: "GITHUB_UNAVAILABLE", message: "GitHub branch discovery failed" }, meta: { requestId } });
      }
      return true;
    }
    if (action === "commits" && request.method === "GET") {
      const branch = url.searchParams.get("branch") ?? repository.defaultBranch;
      if (!branch || branch.length > 255 || !safeGitRef(branch)) {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "A valid branch is required" }, meta: { requestId } });
        return true;
      }
      try {
        const commits = await githubJsonRequest<Array<{ sha: string; commit: { message: string; author: { date: string } | null } }>>(`${repoPath}/commits?sha=${encodeURIComponent(branch)}&per_page=30`, token);
        sendJson(response, 200, requestId, { data: { commits: commits.map((commit) => ({ sha: commit.sha, message: commit.commit.message, authoredAt: commit.commit.author?.date ?? null })) }, meta: { requestId } });
      } catch {
        sendJson(response, 502, requestId, { error: { code: "GITHUB_UNAVAILABLE", message: "GitHub commit discovery failed" }, meta: { requestId } });
      }
      return true;
    }
    if (action === "branches" && request.method === "POST") {
      const body = objectBody(await readJson(request).catch(() => null));
      const branchName = body && stringField(body, "branchName", 200);
      const baseBranch = body && stringField(body, "baseBranch", 200);
      const branch = branchName ?? "";
      const base = baseBranch ?? repository.defaultBranch ?? "";
      if (!branch.startsWith("codex/") || !safeGitRef(branch) || !safeGitRef(base) || branch === repository.defaultBranch) {
        sendJson(response, 400, requestId, { error: { code: "INVALID_BRANCH", message: "Use a valid codex/ branch name and a valid base branch" }, meta: { requestId } });
        return true;
      }
      try {
        const baseRef = await githubJsonRequest<{ object: { sha: string } }>(`${repoPath}/git/ref/heads/${encodeURIComponent(base)}`, token);
        const created = await githubJsonRequest<{ ref: string; object: { sha: string } }>(`${repoPath}/git/refs`, token,
          { method: "POST", body: { ref: `refs/heads/${branch}`, sha: baseRef.object.sha } });
        await db.auditEvent.create({ data: { workspaceId, actorUserId: user.id, action: "github.branch.created",
          targetType: "repository", targetId: repository.id, requestId, metadata: { branch: created.ref, baseBranch: base, sha: created.object.sha } } });
        sendJson(response, 201, requestId, { data: { branch: created.ref, commitSha: created.object.sha }, meta: { requestId } });
      } catch (error) {
        const status = (error as { status?: number }).status;
        sendJson(response, status === 422 ? 409 : 502, requestId, { error: { code: status === 422 ? "BRANCH_EXISTS_OR_INVALID_BASE" : "GITHUB_UNAVAILABLE", message: status === 422 ? "Branch already exists or the base branch is invalid" : "GitHub branch creation failed" }, meta: { requestId } });
      }
      return true;
    }
    if (action === "commits" && request.method === "POST") {
      const body = objectBody(await readJson(request, 6_500_000).catch(() => null));
      const branch = body && stringField(body, "branch", 200);
      const message = body && stringField(body, "message", 2000);
      const files = body?.files;
      const validBranch = !!branch && branch.startsWith("codex/") && safeGitRef(branch);
      const validFiles = Array.isArray(files) && files.length > 0 && files.length <= 50 && files.every((entry) => {
        const file = objectBody(entry);
        const path = file && stringField(file, "path", 500);
        return !!path && typeof file?.content === "string" && !path.startsWith("/") && !path.includes("\\")
          && !path.split("/").some((part) => part === ".." || part === ".") && !/^\.git(?:\/|$)/i.test(path)
          && !/^\.github\/workflows(?:\/|$)/i.test(path) && Buffer.byteLength(file.content, "utf8") <= 262_144;
      });
      if (!validBranch || !message || !validFiles) {
        sendJson(response, 400, requestId, { error: { code: "INVALID_COMMIT", message: "Provide a codex/ branch, message, and up to 50 safe text files" }, meta: { requestId } });
        return true;
      }
      const totalBytes = (files as Array<{ content: string }>).reduce((total, file) => total + Buffer.byteLength(file.content, "utf8"), 0);
      if (totalBytes > 1_048_576) {
        sendJson(response, 413, requestId, { error: { code: "PAYLOAD_TOO_LARGE", message: "Commit contents exceed 1 MiB" }, meta: { requestId } });
        return true;
      }
      try {
        const branchInfo = await githubJsonRequest<{ protected: boolean }>(`${repoPath}/branches/${encodeURIComponent(branch!)}`, token);
        if (branchInfo.protected) {
          sendJson(response, 403, requestId, { error: { code: "PROTECTED_BRANCH", message: "Direct commits to protected branches are blocked" }, meta: { requestId } });
          return true;
        }
        const ref = await githubJsonRequest<{ object: { sha: string } }>(`${repoPath}/git/ref/heads/${encodeURIComponent(branch!)}`, token);
        const baseCommit = await githubJsonRequest<{ tree: { sha: string } }>(`${repoPath}/git/commits/${ref.object.sha}`, token);
        const tree = [] as Array<{ path: string; mode: "100644"; type: "blob"; sha: string }>;
        for (const item of files as Array<{ path: string; content: string }>) {
          const blob = await githubJsonRequest<{ sha: string }>(`${repoPath}/git/blobs`, token, { method: "POST", body: { content: item.content, encoding: "utf-8" } });
          tree.push({ path: item.path, mode: "100644", type: "blob", sha: blob.sha });
        }
        const newTree = await githubJsonRequest<{ sha: string }>(`${repoPath}/git/trees`, token, { method: "POST", body: { base_tree: baseCommit.tree.sha, tree } });
        const commit = await githubJsonRequest<{ sha: string }>(`${repoPath}/git/commits`, token, { method: "POST", body: { message, tree: newTree.sha, parents: [ref.object.sha] } });
        await githubJsonRequest(`${repoPath}/git/refs/heads/${encodeURIComponent(branch!)}`, token, { method: "PATCH", body: { sha: commit.sha, force: false } });
        await db.auditEvent.create({ data: { workspaceId, actorUserId: user.id, action: "github.commit.pushed",
          targetType: "repository", targetId: repository.id, requestId, metadata: { branch, commitSha: commit.sha, fileCount: tree.length } } });
        sendJson(response, 201, requestId, { data: { branch, commitSha: commit.sha, fileCount: tree.length }, meta: { requestId } });
      } catch (error) {
        const status = (error as { status?: number }).status;
        sendJson(response, status === 409 || status === 422 ? 409 : 502, requestId, { error: { code: status === 409 || status === 422 ? "BRANCH_UPDATE_CONFLICT" : "GITHUB_UNAVAILABLE", message: status === 409 || status === 422 ? "Branch changed during commit creation" : "GitHub commit creation failed" }, meta: { requestId } });
      }
      return true;
    }
    if (action === "pulls" && request.method === "POST") {
      const body = objectBody(await readJson(request).catch(() => null));
      const title = body && stringField(body, "title", 250);
      const head = body && stringField(body, "head", 200);
      const base = body && stringField(body, "base", 200);
      const description = body?.body;
      if (!title || !head?.startsWith("codex/") || !safeGitRef(head) || !base || !safeGitRef(base)
        || (description !== undefined && (typeof description !== "string" || description.length > 10_000))) {
        sendJson(response, 400, requestId, { error: { code: "INVALID_PULL_REQUEST", message: "Valid title, codex/ head branch, base branch and description are required" }, meta: { requestId } });
        return true;
      }
      try {
        const pull = await githubJsonRequest<{ number: number; html_url: string; state: string }>(`${repoPath}/pulls`, token,
          { method: "POST", body: { title, head, base, body: description ?? "" } });
        await db.auditEvent.create({ data: { workspaceId, actorUserId: user.id, action: "github.pull_request.created",
          targetType: "repository", targetId: repository.id, requestId, metadata: { number: pull.number, head, base } } });
        sendJson(response, 201, requestId, { data: { number: pull.number, url: pull.html_url, state: pull.state }, meta: { requestId } });
      } catch (error) {
        const status = (error as { status?: number }).status;
        sendJson(response, status === 422 ? 409 : 502, requestId, { error: { code: status === 422 ? "PULL_REQUEST_CONFLICT" : "GITHUB_UNAVAILABLE", message: status === 422 ? "GitHub rejected the pull request" : "GitHub pull request creation failed" }, meta: { requestId } });
      }
      return true;
    }
    if (action === "pulls" && request.method === "GET") {
      const number = url.searchParams.get("number");
      if (!number || !/^\d{1,10}$/.test(number)) {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "A pull request number is required" }, meta: { requestId } });
        return true;
      }
      try {
        const pull = await githubJsonRequest<{ number: number; html_url: string; state: string; merged: boolean; head: { ref: string; sha: string }; base: { ref: string }; mergeable: boolean | null }>(`${repoPath}/pulls/${number}`, token);
        sendJson(response, 200, requestId, { data: { number: pull.number, url: pull.html_url, state: pull.state, merged: pull.merged,
          head: { branch: pull.head.ref, sha: pull.head.sha }, baseBranch: pull.base.ref, mergeable: pull.mergeable }, meta: { requestId } });
      } catch {
        sendJson(response, 502, requestId, { error: { code: "GITHUB_UNAVAILABLE", message: "GitHub pull request lookup failed" }, meta: { requestId } });
      }
      return true;
    }
    sendJson(response, 405, requestId, { error: { code: "METHOD_NOT_ALLOWED", message: "Method not allowed" }, meta: { requestId } });
    return true;
  }
  if (request.method === "POST" && url.pathname === "/v1/invitations/accept") {
    const body = objectBody(await readJson(request).catch(() => null));
    const token = body && stringField(body, "token", 128);
    if (!token) {
      sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "Invitation token is required" }, meta: { requestId } });
      return true;
    }
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const accepted = await db.$transaction(async (tx) => {
      const invitation = await tx.workspaceInvitation.findUnique({ where: { tokenHash } });
      if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()
        || invitation.emailNormalized !== user.email.toLowerCase()) return null;
      const result = await tx.workspaceInvitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() }
      });
      if (result.count !== 1) return null;
      await tx.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId: invitation.workspaceId, userId: user.id } },
        create: { workspaceId: invitation.workspaceId, userId: user.id, role: invitation.role },
        update: { role: invitation.role }
      });
      await tx.auditEvent.create({
        data: {
          workspaceId: invitation.workspaceId, actorUserId: user.id, action: "invitation.accepted",
          targetType: "invitation", targetId: invitation.id, requestId
        }
      });
      return { workspaceId: invitation.workspaceId, role: invitation.role };
    });
    if (!accepted) {
      sendJson(response, 404, requestId, { error: { code: "INVITATION_INVALID", message: "Invitation is invalid or expired" }, meta: { requestId } });
      return true;
    }
    sendJson(response, 200, requestId, { data: accepted, meta: { requestId } });
    return true;
  }
  if (request.method === "GET" && url.pathname === "/v1/workspaces") {
    const memberships = await db.workspaceMember.findMany({
      where: { userId: user.id },
      include: { workspace: { include: { organization: true } } },
      orderBy: { createdAt: "asc" }
    });
    sendJson(response, 200, requestId, {
      data: { workspaces: memberships.map(({ role, workspace }) => ({
        id: workspace.id, name: workspace.name, slug: workspace.slug, role,
        organization: { id: workspace.organization.id, name: workspace.organization.name, slug: workspace.organization.slug }
      })) },
      meta: { requestId }
    });
    return true;
  }
  if (request.method === "POST" && url.pathname === "/v1/organizations") {
    const body = objectBody(await readJson(request).catch(() => null));
    const name = body && stringField(body, "name");
    const slug = body && stringField(body, "slug", 80);
    if (!name || !slug || !slugPattern.test(slug)) {
      sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "Valid name and lowercase slug are required" }, meta: { requestId } });
      return true;
    }
    try {
      const result = await db.$transaction(async (tx) => {
        const organization = await tx.organization.create({
          data: { name, slug, ownerUserId: user.id },
          select: { id: true, name: true, slug: true }
        });
        const workspace = await tx.workspace.create({
          data: { organizationId: organization.id, name: "Default workspace", slug: "default" },
          select: { id: true, name: true, slug: true }
        });
        await tx.workspaceMember.create({ data: { workspaceId: workspace.id, userId: user.id, role: "OWNER" } });
        await tx.auditEvent.create({
          data: {
            workspaceId: workspace.id, actorUserId: user.id, action: "organization.created",
            targetType: "organization", targetId: organization.id, requestId
          }
        });
        return { organization, workspace };
      });
      sendJson(response, 201, requestId, { data: result, meta: { requestId } });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "P2002") {
        sendJson(response, 409, requestId, { error: { code: "SLUG_CONFLICT", message: "Organization slug is unavailable" }, meta: { requestId } });
      } else throw error;
    }
    return true;
  }
  const workspaceMatch = url.pathname.match(/^\/v1\/workspaces\/([^/]+)(?:\/(projects|members|invitations))?$/);
  if (workspaceMatch) {
    const workspaceId = decodeURIComponent(workspaceMatch[1]!);
    const child = workspaceMatch[2];
    const permission = child === "projects" ? (request.method === "POST" ? "projects:manage" : "projects:read")
      : child === "invitations" ? "invitations:manage"
      : child === "members" ? (request.method === "GET" ? "members:read" : "members:manage")
      : request.method === "GET" ? "workspace:read" : "workspace:update";
    const role = await authorizeWorkspace(db, user.id, workspaceId, permission);
    if (!role) {
      sendJson(response, 404, requestId, { error: { code: "NOT_FOUND", message: "Resource not found" }, meta: { requestId } });
      return true;
    }
    if (!child && request.method === "GET") {
      const workspace = await db.workspace.findUnique({
        where: { id: workspaceId }, select: { id: true, name: true, slug: true, organizationId: true, createdAt: true }
      });
      sendJson(response, 200, requestId, { data: { workspace, role }, meta: { requestId } });
      return true;
    }
    if (child === "projects" && request.method === "GET") {
      const projects = await db.project.findMany({
        where: { workspaceId }, select: { id: true, name: true, slug: true, createdAt: true }, orderBy: { createdAt: "asc" }
      });
      sendJson(response, 200, requestId, { data: { projects }, meta: { requestId } });
      return true;
    }
    if (child === "projects" && request.method === "POST") {
      const body = objectBody(await readJson(request).catch(() => null));
      const name = body && stringField(body, "name");
      const slug = body && stringField(body, "slug", 80);
      if (!name || !slug || !slugPattern.test(slug)) {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "Valid name and lowercase slug are required" }, meta: { requestId } });
        return true;
      }
      try {
        const project = await db.$transaction(async (tx) => {
          const created = await tx.project.create({ data: { workspaceId, name, slug } });
          await tx.auditEvent.create({
            data: { workspaceId, actorUserId: user.id, action: "project.created", targetType: "project", targetId: created.id, requestId }
          });
          return created;
        });
        sendJson(response, 201, requestId, { data: { project }, meta: { requestId } });
      } catch (error) {
        if ((error as { code?: string }).code === "P2002") {
          sendJson(response, 409, requestId, { error: { code: "SLUG_CONFLICT", message: "Project slug is unavailable" }, meta: { requestId } });
        } else throw error;
      }
      return true;
    }
    if (child === "members" && request.method === "GET") {
      const members = await db.workspaceMember.findMany({
        where: { workspaceId }, select: { userId: true, role: true, createdAt: true, user: { select: { name: true, email: true } } }
      });
      sendJson(response, 200, requestId, { data: { members }, meta: { requestId } });
      return true;
    }
    if (child === "members" && request.method === "PATCH") {
      const body = objectBody(await readJson(request).catch(() => null));
      const targetUserId = body && stringField(body, "userId", 128);
      const nextRole = body?.role;
      if (!targetUserId || !roles.has(nextRole as WorkspaceRole) || nextRole === "OWNER") {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "Valid userId and role are required" }, meta: { requestId } });
        return true;
      }
      const target = await db.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
        select: { id: true, role: true }
      });
      if (!target) {
        sendJson(response, 404, requestId, { error: { code: "NOT_FOUND", message: "Member not found" }, meta: { requestId } });
        return true;
      }
      if (target.role === "OWNER" || targetUserId === user.id) {
        sendJson(response, 409, requestId, { error: { code: "OWNER_ROLE_PROTECTED", message: "Owner membership cannot be changed here" }, meta: { requestId } });
        return true;
      }
      const updated = await db.$transaction(async (tx) => {
        const member = await tx.workspaceMember.update({
          where: { id: target.id }, data: { role: nextRole as WorkspaceRole },
          select: { userId: true, role: true, updatedAt: true }
        });
        await tx.auditEvent.create({
          data: { workspaceId, actorUserId: user.id, action: "member.role_changed", targetType: "user", targetId: targetUserId, requestId,
            metadata: { previousRole: target.role, nextRole: nextRole as WorkspaceRole } }
        });
        return member;
      });
      sendJson(response, 200, requestId, { data: { member: updated }, meta: { requestId } });
      return true;
    }
    if (child === "members" && request.method === "DELETE") {
      const targetUserId = url.searchParams.get("userId");
      if (!targetUserId) {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "userId is required" }, meta: { requestId } });
        return true;
      }
      const target = await db.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: targetUserId } }, select: { id: true, role: true }
      });
      if (!target || target.role === "OWNER" || targetUserId === user.id) {
        sendJson(response, target ? 409 : 404, requestId, {
          error: { code: target ? "OWNER_ROLE_PROTECTED" : "NOT_FOUND", message: target ? "Owner or current membership cannot be removed here" : "Member not found" },
          meta: { requestId }
        });
        return true;
      }
      await db.$transaction(async (tx) => {
        await tx.workspaceMember.delete({ where: { id: target.id } });
        await tx.auditEvent.create({
          data: { workspaceId, actorUserId: user.id, action: "member.removed", targetType: "user", targetId: targetUserId, requestId }
        });
      });
      sendJson(response, 200, requestId, { data: { removed: true }, meta: { requestId } });
      return true;
    }
    if (child === "invitations" && request.method === "POST") {
      const body = objectBody(await readJson(request).catch(() => null));
      const email = body && stringField(body, "email", 254)?.toLowerCase();
      const inviteRole = body?.role;
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !roles.has(inviteRole as WorkspaceRole) || inviteRole === "OWNER") {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "Valid email and invite role are required" }, meta: { requestId } });
        return true;
      }
      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(rawToken).digest("hex");
      const invitation = await db.$transaction(async (tx) => {
        const created = await tx.workspaceInvitation.create({
          data: {
            workspaceId, emailNormalized: email, role: inviteRole as WorkspaceRole, tokenHash,
            invitedByUserId: user.id, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
          },
          select: { id: true, emailNormalized: true, role: true, expiresAt: true }
        });
        await tx.auditEvent.create({
          data: { workspaceId, actorUserId: user.id, action: "invitation.created", targetType: "invitation", targetId: created.id, requestId }
        });
        return created;
      });
      const inviteUrl = new URL("/accept-invitation", process.env.BETTER_AUTH_URL ?? "http://localhost:3001");
      inviteUrl.searchParams.set("token", rawToken);
      try {
        await sendTransactionalEmail({
          email,
          url: inviteUrl.toString(),
          subject: "You’re invited to a workspace",
          html: `<p>You were invited to join a workspace as ${inviteRole}.</p><p><a href="${inviteUrl.toString()}">Accept invitation</a></p><p>This link expires in seven days.</p>`,
          text: `You were invited to join a workspace as ${inviteRole}. Accept: ${inviteUrl.toString()} (expires in seven days).`
        }, brevoConfigFromEnv(process.env));
      } catch {
        await db.workspaceInvitation.update({
          where: { id: invitation.id }, data: { revokedAt: new Date() }
        });
        sendJson(response, 503, requestId, { error: { code: "INVITATION_EMAIL_FAILED", message: "Invitation email could not be sent" }, meta: { requestId } });
        return true;
      }
      sendJson(response, 201, requestId, { data: { invitation }, meta: { requestId } });
      return true;
    }
    if (child === "invitations" && request.method === "DELETE") {
      const invitationId = url.searchParams.get("invitationId");
      if (!invitationId) {
        sendJson(response, 400, requestId, { error: { code: "INVALID_INPUT", message: "invitationId is required" }, meta: { requestId } });
        return true;
      }
      const result = await db.workspaceInvitation.updateMany({
        where: { id: invitationId, workspaceId, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() }
      });
      if (result.count !== 1) {
        sendJson(response, 404, requestId, { error: { code: "NOT_FOUND", message: "Invitation not found" }, meta: { requestId } });
        return true;
      }
      await db.auditEvent.create({
        data: { workspaceId, actorUserId: user.id, action: "invitation.revoked", targetType: "invitation", targetId: invitationId, requestId }
      });
      sendJson(response, 200, requestId, { data: { revoked: true }, meta: { requestId } });
      return true;
    }
  }
  sendJson(response, 404, requestId, { error: { code: "NOT_FOUND", message: "Route not found" }, meta: { requestId } });
  return true;
}
