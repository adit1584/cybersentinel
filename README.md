# CyberSentinel

An agentic, evidence-grounded security monitoring and investigation system. It collects security
events, detects suspicious activity with fixed rules, groups it into incidents, and has AI agents
investigate each one. Every claim is checked against stored evidence, and response actions need a
person's approval and are only simulated.

**Research question:** does a coordinated, evidence-grounded agent workflow with deterministic
detection and verification give more accurate and traceable investigations than a single LLM with the
same data? **Not answered yet** — see `HANDOFF.md`.

| Read | For |
|---|---|
| `HANDOFF.md` | What is left to do and how to test it |
| `progress.md` | History, measured results, departures from the spec |
| `CYBERSENTINEL_SPEC_v2.md` | The specification |

## Run locally

Needs Node 24+, Docker (running) and git. Developed on Windows 11.

```sh
npm install
npm run setup    # creates .env with generated secrets (never overwrites)
npm run db:up    # local MongoDB with vector search
npm run dev      # API on :5000, UI on http://localhost:5173
```

The first account becomes the admin. After that only an admin can add users, unless you set
`ALLOW_SIGNUP=true` in `.env`: then anyone who can reach the app can sign up at `/signup`, always as
an analyst.

### AI investigation

Put a Groq API key in `.env` as `GROQ_API_KEY=...` and restart. Incident event data is sent to Groq.
Default model `openai/gpt-oss-120b`; on the free plan one investigation takes 3–5 minutes and about
11,000–19,000 of the 200,000 daily tokens. Eligible incidents are investigated automatically
(`AUTO_INVESTIGATE=false` turns that off). Without a key everything else still works.

Runbook search runs locally; the first start downloads a ~23 MB embedding model into `.models/`.

Treat findings and proposed actions as suggestions to check: the checking agent is itself a model and
has passed a false claim before.

### Try it with the demo log

`samples/demo-attack.csv` is a made-up account takeover (37 events, fictional people, documentation
IP ranges). Drop it on the **Data** page and import it: it fires 8 rules and opens one Critical
incident. `node samples/make-demo-log.mjs` rewrites it with current timestamps.

## Screenshots

**Overview:** the last 24 hours at a glance, with one-click shortcuts.
![Overview](docs/screenshots/overview-v2.png)

**Incident:** risk and confidence, the rules that fired, and the attack as a graph and timeline.
![Incident](docs/screenshots/incident-v2.png)

**Live events:** every event as it arrives, sortable and filterable, with alerts alongside.
![Live events](docs/screenshots/live-events-v2.png)

**Data:** drop a CSV or JSON log; columns are matched automatically before import.
![Data](docs/screenshots/data-v2.png)

## Architecture

```mermaid
flowchart TD
  S[GitHub · generic webhook · synthetic stream · CSV/JSON upload] --> P[Pipeline: validate, redact, dedupe, enrich]
  P --> DB[(MongoDB: events, baselines)]
  DB --> D[Detection: rules R001-R012]
  D --> C[Correlation: incidents, graph, risk]
  C --> Q[Job runner]
  Q --> W[Agent workflow]
  RB[(Runbooks + vector index)] --> W
  W --> A[Proposed actions]
  A --> H{Analyst approves?}
  H -->|yes| L[Simulation log only]
  H -->|no| X[Rejected]
  C --> UI[React dashboard and reports]
  W --> UI
```

### Investigation workflow

```mermaid
flowchart LR
  M[Master] --> LA[Log analysis]
  M --> TI[Threat intelligence]
  LA --> CO[Correlation]
  TI --> CO
  CO --> V[Verification]
  V -->|rejected hypotheses, once| CO
  V --> R[Risk explanation]
  R --> RP[Response planning]
```

The risk **score** is computed by code (`base + (100 − base) × context`); the model only explains it.

## Commands

```sh
npm test                       # needs the database running; see HANDOFF.md, known problem K1
npm run lint
npm run build
npm run scenarios:check        # validate scenario files
npm run eval -- --split dev    # detection and grouping, no model needed
node scripts/send-github-test-webhook.js --url <connector url> --secret <secret> --event member
node scripts/cs-collector.js --file app.jsonl --url <generic webhook url> --secret <secret>
node scripts/make-handoff-zip.js
```

The model evaluation commands are in `HANDOFF.md` section 4. Events: `member`, `deploy_key`, `push`,
`public`.

## Layout

```
client/   React dashboard
server/   API, pipeline, rules, correlation, agents, reports; tests in server/test
data/     scenarios (dev; test is yours to write), runbooks, threat indicators
eval/     evaluation conditions, judge, labelling, injection suite, results
scripts/  setup, scenario generator, webhook sender, log collector, zip
```
