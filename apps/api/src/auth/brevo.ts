export interface BrevoConfig {
  apiKey: string;
  senderEmail: string;
  senderName: string;
}

export function brevoConfigFromEnv(env: NodeJS.ProcessEnv): BrevoConfig {
  const apiKey = env.BREVO_API_KEY;
  const senderEmail = env.BREVO_SENDER_EMAIL;
  const senderName = env.BREVO_SENDER_NAME ?? "AI Software Engineering Platform";
  if (!apiKey || !senderEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
    throw new Error("Brevo sender and API credentials must be configured");
  }
  return { apiKey, senderEmail, senderName };
}

export async function sendSignInLink(
  email: string,
  url: string,
  config: BrevoConfig,
  send: typeof fetch = fetch
): Promise<void> {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && parsed.hostname === "localhost")) {
    throw new Error("Sign-in link must use HTTPS outside localhost");
  }
  const response = await send("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "api-key": config.apiKey
    },
    body: JSON.stringify({
      sender: { email: config.senderEmail, name: config.senderName },
      to: [{ email }],
      subject: "Sign in to AI Software Engineering Platform",
      htmlContent: `<p>Use this link to sign in:</p><p><a href="${escapeHtml(url)}">Sign in</a></p><p>If you did not request it, ignore this email.</p>`,
      textContent: `Use this link to sign in: ${url}\nIf you did not request it, ignore this email.`
    })
  });
  if (!response.ok) {
    // Brevo error bodies may contain addresses or other customer data.
    throw new Error(`Email delivery failed with status ${response.status}`);
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&"'<>]/g, (character) => ({
    "&": "&amp;",
    '"': "&quot;",
    "'": "&#39;",
    "<": "&lt;",
    ">": "&gt;"
  })[character]!);
}
