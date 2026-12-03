# CyberSentinel

Agentic, evidence-grounded security monitoring and investigation system.
Spec: `CYBERSENTINEL_SPEC_v2.md` · Status: `progress.md`

**Built so far:** event ingestion (GitHub webhooks, synthetic stream, CSV/JSON upload), rules
R001–R008, live dashboard. **Not built yet:** incidents, AI investigation, response, reports.

## Run locally

Needs Node 24+ and Docker (running).

```sh
npm install
npm run setup    # creates .env with generated secrets (never overwrites)
npm run db:up    # local MongoDB with vector search
npm run dev      # API on :5000, UI on http://localhost:5173
```

The first account you create becomes the admin. After that only an admin can add accounts.

## Try it

1. **Connectors → Synthetic stream:** pick "Compromised admin account", press Start, then open
   **Live Events**.
2. **Connectors → GitHub webhooks:** add a connector, copy the secret, then send a signed sample:
   ```sh
   node scripts/send-github-test-webhook.js --url http://localhost:5000/api/webhooks/github/<id> --secret <secret> --event member
   ```
   Events: `member`, `deploy_key`, `push`, `public`.
3. **Real GitHub deliveries** need a public address, for example
   `cloudflared tunnel --url http://localhost:5000`. Use the tunnel address plus the connector path
   as the webhook URL, content type `application/json`, and the connector secret. Registration is
   closed once an admin exists, so create your account before opening a tunnel.

## Check the code

```sh
npm test                    # needs the database running
npm run lint
npm run eval -- --split dev # detection precision/recall on the dev scenarios
```
