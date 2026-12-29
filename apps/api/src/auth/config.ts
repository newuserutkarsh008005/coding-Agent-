import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { magicLink } from "better-auth/plugins/magic-link";
import { createDatabaseClient } from "@platform/database";
import { brevoConfigFromEnv, sendSignInLink } from "./brevo.ts";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const authSecret = required("BETTER_AUTH_SECRET");
if (authSecret.length < 32) {
  throw new Error("BETTER_AUTH_SECRET must contain at least 32 characters");
}

const database = createDatabaseClient();

export const auth = betterAuth({
  baseURL: required("BETTER_AUTH_URL"),
  basePath: "/v1/auth",
  secret: authSecret,
  database: prismaAdapter(database, { provider: "postgresql" }),
  emailAndPassword: { enabled: false },
  socialProviders: {
    github: {
      clientId: required("GITHUB_CLIENT_ID"),
      clientSecret: required("GITHUB_CLIENT_SECRET")
    }
  },
  account: {
    accountLinking: {
      enabled: true,
      disableImplicitLinking: true
    }
  },
  session: {
    cookieCache: { enabled: false }
  },
  plugins: [
    magicLink({
      expiresIn: 5 * 60,
      storeToken: "hashed",
      rateLimit: { window: 60, max: 5 },
      sendMagicLink: async ({ email, url }) => {
        await sendSignInLink(email, url, brevoConfigFromEnv(process.env));
      }
    })
  ]
});
