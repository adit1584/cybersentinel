# CyberSentinel

Agentic, evidence-grounded security monitoring and investigation system.
Spec: `CYBERSENTINEL_SPEC_v2.md` · Status: `progress.md`

## Run locally

Needs Node 24+ and Docker (running).

```sh
npm install
npm run setup    # creates .env with generated secrets
npm run db:up    # local MongoDB with vector search
npm run dev      # API on :5000, UI on :5173
```

`npm test` and `npm run lint` check the code. Tests need the database running.
