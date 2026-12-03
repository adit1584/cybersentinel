# CyberSentinel

Agentic, evidence-grounded security monitoring and investigation system.
Spec: `CYBERSENTINEL_SPEC_v2.md` · Status: `progress.md`

**Built so far:** event ingestion (GitHub webhooks, synthetic stream, CSV/JSON upload), rules
R001–R008, incidents with an attack graph and risk score, runbook search, and the AI investigation
workflow, tried against a real model on two scenarios. **Not built yet:** approving actions,
reports, the model evaluation. Treat AI findings and proposed actions as suggestions to check: the
checking agent is itself a model and has passed a false claim before.

## Run locally

Needs Node 24+ and Docker (running).

```sh
npm install
npm run setup    # creates .env with generated secrets (never overwrites)
npm run db:up    # local MongoDB with vector search
npm run dev      # API on :5000, UI on http://localhost:5173
```

The first account you create becomes the admin. After that only an admin can add accounts.

## Turn on AI investigation

1. Create an API key at https://console.groq.com.
2. Put it in `.env` as `GROQ_API_KEY=...` (never commit it, never paste it into chat).
3. Restart `npm run dev`.

Defaults: `openai/gpt-oss-120b`, and the free-plan limits (30 requests and 8,000 tokens a minute,
200,000 tokens a day). Because of the per-minute limit, one investigation can take a few minutes.
Eligible incidents are investigated automatically after 20 quiet seconds
(`AUTO_INVESTIGATE=false` turns that off). Incident event data is sent to Groq.

Runbook search runs locally. On first start the server downloads a ~23 MB embedding model from
huggingface.co into `.models/`.

## Try it

1. **Connectors → Synthetic stream:** pick "Compromised admin account", press Start, then open
   **Live Events**.
2. **Connectors → GitHub webhooks:** add a connector, copy the secret, then send a signed sample:
   ```sh
   node scripts/send-github-test-webhook.js --url http://localhost:5000/api/webhooks/github/<id> --secret <secret> --event member
   ```
   Events: `member`, `deploy_key`, `push`, `public`.
3. **Incidents:** open one to see its graph, risk breakdown and, with a key, the findings and agent trace.
4. **Real GitHub deliveries** need a public address, for example
   `cloudflared tunnel --url http://localhost:5000`. Use the tunnel address plus the connector path
   as the webhook URL, content type `application/json`, and the connector secret. Registration is
   closed once an admin exists, so create your account before opening a tunnel.

## Check the code

```sh
npm test                    # needs the database running
npm run lint
npm run eval -- --split dev # detection precision/recall on the dev scenarios
```
