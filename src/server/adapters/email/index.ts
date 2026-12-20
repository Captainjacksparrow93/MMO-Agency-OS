import "server-only";
import { env } from "@/lib/env";

/**
 * Email/notification adapter. "console" logs (dev). "webhook" POSTs the message
 * to EMAIL_WEBHOOK_URL (e.g. an n8n workflow that sends email/WhatsApp), which
 * keeps Monk OS free of any one email provider.
 */
export type OutboundMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  tags?: string[];
};

export interface EmailAdapter {
  readonly driver: string;
  send(msg: OutboundMessage): Promise<void>;
}

const consoleEmail: EmailAdapter = {
  driver: "console",
  async send(msg) {
    console.info(`[email:console] to=${msg.to} subject="${msg.subject}"\n${msg.text}`);
  },
};

function webhookEmail(url: string): EmailAdapter {
  return {
    driver: "webhook",
    async send(msg) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(msg),
      });
      if (!res.ok) throw new Error(`Email webhook failed: ${res.status}`);
    },
  };
}

export function email(): EmailAdapter {
  const e = env();
  if (e.EMAIL_DRIVER === "webhook" && e.EMAIL_WEBHOOK_URL) return webhookEmail(e.EMAIL_WEBHOOK_URL);
  return consoleEmail;
}
