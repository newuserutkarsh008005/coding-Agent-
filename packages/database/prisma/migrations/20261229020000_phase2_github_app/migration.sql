CREATE TYPE "GitHubInstallationStatus" AS ENUM ('ACTIVE', 'REVOKED');

CREATE TABLE "GitHubInstallation" (
  "id" TEXT NOT NULL,
  "githubInstallationId" BIGINT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "accountLogin" TEXT NOT NULL,
  "accountType" TEXT NOT NULL,
  "status" "GitHubInstallationStatus" NOT NULL DEFAULT 'ACTIVE',
  "suspendedAt" TIMESTAMP(3),
  "permissions" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GitHubInstallation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ConnectedRepository" (
  "id" TEXT NOT NULL,
  "installationId" TEXT NOT NULL,
  "githubRepositoryId" BIGINT NOT NULL,
  "ownerLogin" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "fullName" TEXT NOT NULL,
  "defaultBranch" TEXT,
  "isPrivate" BOOLEAN NOT NULL,
  "isArchived" BOOLEAN NOT NULL DEFAULT false,
  "permissions" JSONB NOT NULL,
  "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ConnectedRepository_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GitHubWebhookDelivery" (
  "id" TEXT NOT NULL,
  "event" TEXT NOT NULL,
  "action" TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  "status" TEXT NOT NULL,
  CONSTRAINT "GitHubWebhookDelivery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GitHubInstallationState" (
  "id" TEXT NOT NULL,
  "stateHash" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GitHubInstallationState_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GitHubInstallation_githubInstallationId_key" ON "GitHubInstallation"("githubInstallationId");
CREATE INDEX "GitHubInstallation_workspaceId_status_idx" ON "GitHubInstallation"("workspaceId", "status");
CREATE UNIQUE INDEX "ConnectedRepository_installationId_githubRepositoryId_key" ON "ConnectedRepository"("installationId", "githubRepositoryId");
CREATE INDEX "ConnectedRepository_ownerLogin_name_idx" ON "ConnectedRepository"("ownerLogin", "name");
CREATE INDEX "GitHubWebhookDelivery_receivedAt_idx" ON "GitHubWebhookDelivery"("receivedAt");
CREATE UNIQUE INDEX "GitHubInstallationState_stateHash_key" ON "GitHubInstallationState"("stateHash");
CREATE INDEX "GitHubInstallationState_workspaceId_expiresAt_idx" ON "GitHubInstallationState"("workspaceId", "expiresAt");

ALTER TABLE "GitHubInstallation" ADD CONSTRAINT "GitHubInstallation_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ConnectedRepository" ADD CONSTRAINT "ConnectedRepository_installationId_fkey"
  FOREIGN KEY ("installationId") REFERENCES "GitHubInstallation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GitHubInstallationState" ADD CONSTRAINT "GitHubInstallationState_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GitHubInstallationState" ADD CONSTRAINT "GitHubInstallationState_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
