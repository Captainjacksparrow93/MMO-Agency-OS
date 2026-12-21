# Connecting Monk OS to n8n

Monk OS pushes every important change to **webhooks** and accepts commands on a **REST API**. n8n sits in the middle for WhatsApp/email and other automations.

## 1. Receive events (Monk OS → n8n)

1. In n8n add a **Webhook** trigger node (POST). Copy its production URL.
2. In Monk OS: **Settings → Webhooks (n8n) → Add webhook**. Paste the URL and pick events:
   - `notification.*` — nudges and the morning digest (for WhatsApp/email)
   - `task.*`, `checklist.*`, `comment.created` — task changes
   - `client.health_changed` — health score moves
   - `*` — everything
3. Copy the **signing secret** shown after saving.

Every request has:

| Header             | Meaning                                                               |
| ------------------ | --------------------------------------------------------------------- |
| `X-Monk-Event`     | event type, e.g. `notification.created`                               |
| `X-Monk-Delivery`  | event id — **dedupe on it** (an event can arrive twice after a retry) |
| `X-Monk-Signature` | `t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`             |

Body: `{ id, type, createdAt, actor: { type, id }, payload, app: "monk-os", version: 1 }`.

**Verify the signature** in a Code node (reject if older than 5 minutes):

```js
const crypto = require("crypto");
const secret = $env.MONK_WEBHOOK_SECRET;
const [t, v1] = $json.headers["x-monk-signature"].split(",").map((p) => p.split("=")[1]);
const raw = JSON.stringify($json.body); // enable "Raw body" on the Webhook node and use it here if available
const expected = crypto.createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
if (expected !== v1 || Math.abs(Date.now() / 1000 - Number(t)) > 300)
  throw new Error("Bad signature");
return $input.all();
```

Failed deliveries (non-2xx or timeout after 8 s) are retried by the dispatcher (up to 8 attempts); webhooks that already received the event aren't sent it again.

## 2. WhatsApp / email nudges

`notification.created` payload:

```json
{
  "kind": "assigned",
  "title": "You were assigned BIO-2701-RL-03",
  "body": "Biotane · Instagram · Reel #3 — …",
  "url": "https://<APP_URL>/tasks/BIO-2701-RL-03",
  "recipient": {
    "name": "Pranjal",
    "email": "pranjal@…",
    "phone": "+91…",
    "channels": { "email": true, "whatsapp": true }
  }
}
```

`notification.digest` (daily at 06:00 IST) has `recipient`, `text` (ready to send) and `sections` (due today, overdue, waiting for review, ready to send to client, SOP updated).

Suggested flow: **Webhook → Verify → Switch on `recipient.channels`** → WhatsApp node (Twilio / WhatsApp Cloud API) with `recipient.phone` and `text`/`title`, and an Email node with `recipient.email`. People choose what they receive under **Account → Notifications**; in-app notifications (the bell) always show.

Set `APP_URL` (e.g. `https://os.monkmediaone.com`) in the environment so links in messages are absolute.

## 3. Act on Monk OS (n8n / agents → Monk OS)

Create a key in **Settings → API keys & agents** (pick scopes; it's shown once). Call the API with `Authorization: Bearer mos_live_…`.

`GET /api/v1` lists every endpoint with JSON Schemas generated from the same Zod contracts the app validates with — usable directly as tool definitions for an AI agent.

Examples:

```bash
curl -H "Authorization: Bearer $MONK_KEY" "https://<APP_URL>/api/v1/tasks?client=BIO&status=OPEN"
curl -H "Authorization: Bearer $MONK_KEY" -X POST "https://<APP_URL>/api/v1/tasks/BIO-2701-RL-03/comments" -d '{"body":"SOP check: logo too small"}'
curl -H "Authorization: Bearer $MONK_KEY" -X POST "https://<APP_URL>/api/v1/tasks/BIO-2701-RL-03/transitions" -d '{"transition":"submit"}'
```

Agents go through the same permission checks (their scopes), state machine and checklist gates as people, and every action is logged as "🤖 <agent name>".
