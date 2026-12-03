# CyberSentinel — Build Specification for Coding Agents

> Autonomous, Multi-Source Cybersecurity Monitoring and Investigation System
> MERN · Groq · LangGraph.js · MongoDB Atlas Vector Search · Transformers.js

This file is the single source of truth. Read it fully before writing code. Keep `progress.md` (provided alongside this file) updated after every task.

---

## 0. Agent Operating Rules

1. Work in the phase order of section 14. Do not start a phase until the previous phase's **exit criteria** pass.
2. A working end-to-end thin slice beats many half-built features. Always keep `main` runnable.
3. **Never fabricate** metrics, test results, or evidence references. Real measured numbers only.
4. **Detection is deterministic first, AI second.** Never send every event to an LLM.
5. Every AI conclusion must cite evidence IDs (event IDs, document chunk IDs, image observation IDs). The Verification Agent rejects uncited claims.
6. No destructive or containment action is ever executed. Actions are *proposed*, then approved/rejected by a human, and "executed" only in **simulation mode**.
7. Secrets only via `.env`. Never commit keys. Provide `.env.example`.
8. Connectors are **read-only** and authorized (webhooks, OAuth/API tokens). Never scrape or bypass access controls.
9. After each task: run tests/lint, update `progress.md`, commit with a clear message.
10. If a requirement is ambiguous, pick the default in section 1, write the assumption to `progress.md`, and continue.

---

## 1. Assumptions & Defaults (unanswered decisions)

| Decision | Default |
|---|---|
| Team size | Treat as 1–2 devs; keep modules independent |
| Runtime | Local dev + optional online demo (Render/Railway backend, Vercel frontend, Atlas DB) |
| Data | Combination: custom synthetic scenarios + a public dataset sample (e.g. CICIDS/auth-log samples) |
| Environments monitored | Cloud/web (GitHub, generic webhooks) + local (synthetic stream, optional log tailer) |
| Collection mode | Both: live (webhook / SSE push) + scheduled polling |
| Auth | Simple JWT email/password, roles: `analyst`, `admin` |
| Timeline | 72-hour MVP, then stretch goals |

---

## 2. Product Summary

CyberSentinel continuously collects security events from connected sources, normalizes them into one schema, detects suspicious activity with deterministic rules, groups related events into **incidents**, and runs a coordinated multi-agent AI investigation that produces an evidence-linked attack-chain reconstruction, a transparent risk score, and a human-approved response plan.

### Three defining capabilities
1. Continuous multi-source event ingestion (live + scheduled + manual evidence upload).
2. Evidence-linked cross-platform incident reconstruction by coordinated agents.
3. Verified response planning with human-in-the-loop approval.

### Out of scope (do NOT claim)
- Reliable prediction of future attacks (only *risk prioritization*).
- Autonomous containment (only proposed/simulated actions).
- Full AWS/Defender integrations (only adapter skeletons + sample events).

---

## 3. System Architecture

```
External sources: GitHub · Generic webhooks · Local log tailer · Synthetic generator · (AWS/Defender adapters: sample only)
        │
        ▼
 Connector Layer  (webhook receiver · poller · SSE/stream · manual upload parser)
        │
        ▼
 Event Processing  (parse → normalize → dedupe → timestamp align → enrich)
        │
        ▼
 MongoDB: events, entities, connectors
        │
        ▼
 Detection Engine (rules) ──► alerts
        │
        ▼
 Correlation Engine (entity/time-window grouping) ──► incidents
        │  (BullMQ job: investigation.run)
        ▼
 LangGraph.js Investigation Workflow
   Master → [Log ∥ Visual ∥ ThreatIntel(RAG)] → Correlation → Risk → Verification → ResponsePlanning → (human approval interrupt)
        │
        ▼
 Dashboard (React): live feed · incidents · attack graph · agent trace · response center · reports
```

### Design principles
- One normalized event schema for every source.
- Idempotent ingestion (dedupe by `sourceEventId` + `source` hash).
- Agents are **LangGraph nodes**, not separate long-running processes.
- Model calls go through one `llmClient` wrapper (retry, timeout, JSON-mode, token logging).
- Investigations are persisted and resumable (checkpointing in MongoDB).

---

## 4. Tech Stack

| Layer | Choice |
|---|---|
| Frontend | React 18 + Vite, Tailwind CSS, React Router, TanStack Query |
| Viz | React Flow (attack graph/agent graph), Recharts (analytics) |
| Backend | Node.js 20, Express, Zod validation, Helmet, CORS, rate-limit |
| DB | MongoDB Atlas (Mongoose) |
| Vector search | MongoDB Atlas Vector Search |
| Embeddings | Transformers.js local (`Xenova/all-MiniLM-L6-v2`, 384 dims) |
| LLM | Groq API (text model, JSON output) |
| Vision | Groq vision-capable model (verify current model name in Groq docs) |
| Orchestration | LangGraph.js (state graph, parallel branches, interrupt for approval) |
| Queue | BullMQ + Redis (optional fallback: in-process queue if Redis unavailable) |
| Uploads | Multer; `pdf-parse`; `csv-parse`; image stored on disk/GridFS |
| Realtime | Server-Sent Events (SSE) for live feed (simpler than WebSockets) |
| Testing | Vitest/Jest + Supertest; scenario harness script |
| Reports | `pdfkit` or HTML→PDF; also JSON/Markdown export |

---

## 5. Repository Layout

```
cybersentinel/
├─ README.md
├─ progress.md
├─ docker-compose.yml          # mongo (local), redis
├─ .env.example
├─ client/
│  └─ src/
│     ├─ pages/ (Overview, LiveEvents, Connectors, Incidents, IncidentDetail, AgentActivity, ResponseCenter, Reports, Login)
│     ├─ components/ (EventTable, AttackGraph, AgentTrace, RiskGauge, EvidenceDrawer, ApprovalCard, Charts)
│     ├─ hooks/ (useSSE, useIncidents)
│     └─ lib/api.js
├─ server/
│  └─ src/
│     ├─ app.js, server.js
│     ├─ config/ (env.js, db.js, redis.js)
│     ├─ middleware/ (auth, validate, error, rateLimit)
│     ├─ models/ (User, Connector, Event, Entity, Alert, Incident, Document, Chunk, ImageEvidence, Investigation, Action, Report)
│     ├─ routes/ (auth, connectors, webhooks, events, incidents, evidence, investigations, actions, reports, analytics, stream)
│     ├─ connectors/
│     │   ├─ base.js            # interface: validate(), normalize(), poll()?
│     │   ├─ github.js          # real webhook
│     │   ├─ genericWebhook.js  # reusable, mapping-config driven
│     │   ├─ syntheticStream.js # scenario-driven live generator
│     │   ├─ logTailer.js       # optional local file tail
│     │   ├─ aws.cloudtrail.js  # adapter + sample events only
│     │   └─ defender.js        # adapter + sample alerts only
│     ├─ pipeline/ (normalize.js, dedupe.js, enrich.js, ingest.js)
│     ├─ detection/ (engine.js, rules/*.js)
│     ├─ correlation/ (correlator.js, graphBuilder.js)
│     ├─ rag/ (chunker.js, embedder.js, vectorStore.js, retriever.js)
│     ├─ agents/
│     │   ├─ graph.js            # LangGraph definition
│     │   ├─ state.js
│     │   ├─ nodes/ (master, logAnalysis, visualAnalysis, threatIntel, correlation, riskAssessment, verification, responsePlanning)
│     │   └─ llmClient.js
│     ├─ scoring/riskScore.js
│     ├─ queue/ (queues.js, workers.js)
│     ├─ reports/generator.js
│     └─ utils/
├─ data/
│  ├─ scenarios/ (scenario-01.json … scenario-15.json with ground truth)
│  ├─ runbooks/ (incident-response.pdf, ssh-bruteforce.md, github-compromise.md, …)
│  ├─ screenshots/ (sample suspicious admin login images)
│  └─ threat-indicators.json
└─ eval/
   ├─ runEval.js
   ├─ baseline-single-llm.js
   └─ results/ (generated, never hand-edited)
```

---

## 5a. Environment Variables (`.env.example`)

```
NODE_ENV=development
PORT=5000
CLIENT_URL=http://localhost:5173
MONGODB_URI=
JWT_SECRET=
REDIS_URL=redis://localhost:6379
GROQ_API_KEY=
GROQ_TEXT_MODEL=
GROQ_VISION_MODEL=
EMBEDDING_MODEL=Xenova/all-MiniLM-L6-v2
GITHUB_WEBHOOK_SECRET=
ENCRYPTION_KEY=            # 32-byte key for encrypting connector credentials
SIMULATION_MODE=true
```

---

## 6. Data Models (Mongoose)

### Event (normalized schema, core of the system)
```js
{
  _id, eventId: String (unique, uuid),
  source: 'github'|'webhook'|'synthetic'|'logfile'|'upload'|'aws'|'defender',
  sourceEventId: String, connectorId: ObjectId,
  dedupeHash: String (unique index),
  timestamp: Date (UTC, indexed), ingestedAt: Date,
  category: 'auth'|'iam'|'repo'|'network'|'file'|'process'|'api'|'cloud'|'other',
  action: String,            // e.g. login_failed, login_success, user_created, permission_changed, key_created, data_transfer
  outcome: 'success'|'failure'|'unknown',
  severity: 0-100 (initial, from detection),
  actor:   { username, userId, email },
  target:  { resource, path, repo, account },
  network: { srcIp, dstIp, geo: { country, city }, userAgent, bytesOut },
  device:  { hostname, os },
  raw: Mixed,                // original payload
  tags: [String],
  alertIds: [ObjectId], incidentId: ObjectId|null
}
```
Indexes: `timestamp`, `actor.username`, `network.srcIp`, `source`, `incidentId`, unique `dedupeHash`.

### Alert
`{ alertId, ruleId, ruleName, severity, eventIds[], entities{}, window{start,end}, createdAt, mitre?: [String] }`

### Incident
`{ incidentId, title, status: 'new'|'investigating'|'awaiting_approval'|'resolved'|'false_positive', eventIds[], alertIds[], entities{users[],ips[],hosts[]}, window{start,end}, riskScore, riskBreakdown{}, investigationId, createdAt, updatedAt }`

### Investigation
`{ investigationId, incidentId, status, state (LangGraph checkpoint), agentRuns: [{ agent, startedAt, endedAt, input, output, evidenceRefs[], tokens, latencyMs, error? }], findings: [{ id, claim, confidence, evidenceRefs[], verified: Boolean }], timeline[], attackGraph{nodes,edges}, uncertainty[], createdAt }`

### Document / Chunk (RAG)
- Document: `{ docId, filename, type: 'pdf'|'md'|'txt', uploadedBy, pageCount, createdAt }`
- Chunk: `{ chunkId, docId, page, order, text, embedding: [Number(384)], metadata }` with Atlas vector index `chunk_embedding_index` (cosine, 384).

### ImageEvidence
`{ imageId, incidentId?, path, observations: { extractedText, username?, ip?, timestamp?, uiType?, anomalies[] }, model, createdAt }`

### Action
`{ actionId, incidentId, type: 'disable_account'|'revoke_token'|'block_ip'|'rotate_key'|'isolate_host'|'review_permissions'|'notify', params, rationale, evidenceRefs[], runbookRefs[], priority, status: 'proposed'|'approved'|'rejected'|'simulated_executed', decidedBy, decidedAt, comment }`

### Connector
`{ connectorId, type, name, status, config (non-secret), credentialsEnc (AES-256-GCM), webhookSecretRef, mode: 'live'|'scheduled'|'both', lastEventAt, eventCount, createdBy }`

### Report
`{ reportId, incidentId, generatedAt, format, content (markdown), pdfPath }`

### User
`{ email, passwordHash, role }`

---

## 7. Connector Layer

### Interface (`connectors/base.js`)
```js
class Connector {
  validateConfig(cfg) {}
  verifyRequest(req) {}      // for webhooks: HMAC check
  normalize(rawPayload) {}   // -> Event[] in normalized schema
  async poll(cfg, since) {}  // optional, for scheduled mode
}
```

### 7.1 GitHub (REAL integration — required)
- Endpoint: `POST /api/webhooks/github/:connectorId`
- Verify `X-Hub-Signature-256` with `GITHUB_WEBHOOK_SECRET` (timing-safe compare). Reject otherwise.
- Handle events: `push`, `repository`, `member`, `team`, `organization`, `public`, `deploy_key`, `workflow_run`, `branch_protection_rule`, `secret_scanning_alert`, `personal_access_token_request` (where available).
- Map to normalized actions: e.g. `member.added` → `permission_changed`, `deploy_key.created` → `key_created`, `repository.publicized` → `repo_made_public`, `push` to default branch by new actor → `code_push`.
- For local testing provide `scripts/send-github-test-webhook.js` and document ngrok/cloudflared usage.

### 7.2 Generic Webhook (reusable)
- `POST /api/webhooks/generic/:connectorId` with header `X-CS-Signature` (HMAC) or API key.
- Per-connector **field mapping config** (JSONPath-like): map payload fields → normalized fields. Provide UI form to edit mapping.
- Any app can send security events to it.

### 7.3 Synthetic Live Stream
- Scenario-driven generator replaying `data/scenarios/*.json` with time compression and random benign noise.
- Controls in UI: start/stop, choose scenario, speed multiplier, noise level.
- Emits through the **same ingest pipeline** (must not bypass it).

### 7.4 Log Tailer (optional, stretch)
- Node script (`agent/cs-collector.js`) tails a file (auth.log style / JSON lines) and POSTs batches to the generic webhook.

### 7.5 AWS CloudTrail & Microsoft Defender (adapters only)
- Implement `normalize()` for sample CloudTrail records (`ConsoleLogin`, `CreateAccessKey`, `CreateUser`, `AttachUserPolicy`) and Defender alert JSON from `data/samples/`.
- Include `poll()` stubs with documented API calls. Mark as "Sample mode" in UI. Do not claim live support.

### 7.6 Manual Evidence Upload
- `POST /api/evidence/events` (CSV/JSON → normalizer with column-mapping step)
- `POST /api/evidence/documents` (PDF/MD/TXT → RAG ingestion)
- `POST /api/evidence/images` (PNG/JPG, max 5 MB → Visual Analysis)
- Validate MIME + extension + size; store outside web root; random filenames.

### Collection modes
- **Live**: webhooks, SSE push to dashboard, synthetic stream.
- **Scheduled**: BullMQ repeatable job (`connector.poll`) every N minutes with `since` cursor.
- Connector UI shows mode, status, last event time, events/hour.

---

## 8. Event Processing Pipeline (`pipeline/ingest.js`)

```
raw → connector.normalize() → validate (Zod) → dedupe → enrich → save → emit SSE → enqueue detection
```
- **Normalize**: map to schema, convert timestamps to UTC ISO.
- **Dedupe**: `sha256(source + sourceEventId || canonical(raw))`; skip existing.
- **Enrich**: IP geo (static lookup file or geoip-lite), known-bad indicator match from `threat-indicators.json`, user baseline lookup (known IPs/countries per user from prior events).
- Batch inserts with `insertMany({ordered:false})`.
- Target: ≥ 200 events/sec locally for the synthetic stream.

---

## 9. Detection Engine (deterministic, Layer 1)

Rules are pure functions over a sliding window per entity. Each rule file exports `{ id, name, severity, mitre, evaluate(event, ctx) }`.

| Rule ID | Description | Default threshold |
|---|---|---|
| R001 | Brute force: failed logins per user or IP | ≥ 10 in 5 min |
| R002 | Success after failures from same/new IP | ≥ 5 failures then success within 10 min |
| R003 | Login from new IP/country for user | not in baseline |
| R004 | New admin/privileged account created | any |
| R005 | Permission/role escalation | any admin grant |
| R006 | Sensitive resource access after new login | within 15 min |
| R007 | Unusual outbound transfer | bytesOut > baseline × 5 or > fixed MB |
| R008 | Access key / deploy key / token created | any, higher if after R003 |
| R009 | Repo made public / branch protection disabled | any |
| R010 | Known-bad indicator match | IP/hash/domain |
| R011 | Off-hours activity for user | outside 99th percentile |
| R012 | Impossible travel | two geos, speed > 900 km/h |

- Thresholds in `config/detection.json`, editable via admin UI (stretch).
- Rule output creates `Alert`; alerts with severity ≥ 40 trigger correlation.

---

## 10. Correlation Engine (deterministic grouping)

Goal: group alerts/events into an `Incident` **before** any LLM call.

Algorithm:
1. Entity keys: `actor.username`, `network.srcIp`, `device.hostname`, `target.account`.
2. Maintain open incidents. A new alert joins an incident if it shares ≥ 1 entity AND is within a 60-minute window (configurable) of the incident's latest event.
3. Merge incidents when a new alert bridges two (shared different entities).
4. Build a preliminary **attack graph**: nodes = events/entities, edges = `same_actor`, `same_ip`, `same_host`, `temporal_next`, `causal_hint` (e.g. failures → success → privilege change).
5. Map events to a kill-chain stage (Initial Access, Credential Access, Privilege Escalation, Persistence, Discovery/Collection, Exfiltration) via an `action → stage` lookup table.
6. Incident threshold: ≥ 2 alerts across ≥ 2 distinct stages OR any single alert with severity ≥ 80. Then enqueue `investigation.run`.

---

## 11. Risk Scoring (transparent, `scoring/riskScore.js`)

Weighted, explainable, 0–100. Return the breakdown alongside the number.

```
score = clamp(
  0.30 * maxAlertSeverity
+ 0.20 * stageCoverage        // distinct kill-chain stages / 6 * 100
+ 0.15 * assetCriticality     // admin/sensitive resources involved
+ 0.15 * indicatorMatch       // known-bad IOC hits
+ 0.10 * velocity             // events per minute vs baseline
+ 0.10 * evidenceConfidence   // verified findings / total findings * 100
, 0, 100)
```
Bands: 0–29 Low, 30–59 Medium, 60–79 High, 80–100 Critical. Weights live in config. Document the formula in the report.

---

## 12. RAG Subsystem

- **Ingestion**: PDF/MD → text → chunk (≈ 500 tokens, 80 overlap, keep page numbers) → Transformers.js embeddings → store `Chunk` docs.
- **Vector index** (Atlas): index name `chunk_embedding_index`, field `embedding`, 384 dims, cosine.
- **Retrieval**: top-k = 5 using `$vectorSearch`, optional filter by `docId`. Add keyword fallback (`$text`) if vector search unavailable (local Mongo).
- **Local-dev fallback**: if not on Atlas, do cosine similarity in Node over stored vectors (document this clearly).
- Retrieved chunks are returned with `chunkId`, `docId`, `page`, `score`, `text` so agents cite `chunk:<chunkId>`.
- Seed corpus: 4–6 runbooks (brute force, compromised admin account, GitHub token leak, data exfiltration, cloud key misuse, IR general guideline).

---

## 13. Multi-Agent Workflow (LangGraph.js)

### Shared state
```js
{
  incidentId, events[], alerts[], images[],
  logFindings[], visualFindings[], retrievedChunks[],
  correlation: { timeline[], graph, hypotheses[] },
  risk: { score, band, breakdown },
  findings: [{ id, claim, evidenceRefs[], confidence }],
  verification: { passed[], rejected[], missing[] },
  actions[], approvalStatus, errors[], trace[]
}
```

### Graph
```
START → master → (parallel) logAnalysis ∥ visualAnalysis ∥ threatIntel → correlation → riskAssessment → verification
        verification ──(unsupported claims & retries < 2)──► riskAssessment (revise)
        verification ──(ok)──► responsePlanning → humanApproval (interrupt) → END
```

### Node contracts (all output strict JSON validated with Zod; retry once on parse failure)

1. **Master Investigation Agent** — Input: incident summary (counts, entities, window, alert list). Output: `plan[]` (which agents to run, which questions to answer, whether images/docs are available). Skips visual node if no images; skips RAG if no docs.
2. **Log Analysis Agent** — Input: events (capped, prioritized by severity/time). Output: suspicious patterns with `eventIds`. Must only cite supplied IDs.
3. **Visual Analysis Agent** — Input: image + prompt. Output: `{extractedText, username, ip, timestamp, uiType, anomalies[]}`. Then **match** extracted username/IP/timestamp against events (deterministic matcher) and attach `matchedEventIds`.
4. **Threat Intelligence Agent** — Builds queries from alert types/entities, calls retriever, summarises relevant runbook guidance + local indicator matches with `chunkId` citations.
5. **Correlation Agent** — Input: deterministic graph + findings. Output: ordered attack-sequence narrative, hypotheses with confidence, explicit **gaps** ("no evidence of data exfil destination").
6. **Risk Assessment Agent** — Uses `riskScore.js` for the number; LLM only writes the justification and uncertainty list. The LLM must not override the computed score.
7. **Verification Agent** — Deterministic checks first (every cited event/chunk/image ID exists and belongs to this incident; timestamp ordering consistent; entity in claim appears in cited evidence), then an LLM entailment check ("does this evidence support this claim?"). Mark findings `verified` / rejected; produce `missing[]`.
8. **Response Planning Agent** — Produces prioritized `Action[]` with rationale, evidence refs, runbook refs, expected impact, rollback note. Only allowed action types from the enum. Creates `Action` docs with `status: proposed`. Workflow pauses (LangGraph interrupt) until each action decided.

### Cross-cutting
- Per-node timeout (60 s) and error capture; a failed node degrades gracefully (marked in trace) rather than aborting where possible.
- Token + latency logging per node into `Investigation.agentRuns`.
- Checkpoint after each node (MongoDB-backed checkpointer or manual state persistence) so approval resumes after restart.
- Prompt files in `agents/prompts/*.md`, versioned; include "cite only provided IDs; say 'insufficient evidence' when unsure".
- Emit SSE events per node start/finish for the Agent Activity page.

---

## 14. Implementation Roadmap (72-hour MVP + stretch)

### Phase 0 — Setup (Hours 0–3)
- [ ] Monorepo scaffold, ESLint/Prettier, `.env.example`, docker-compose (Mongo, Redis).
- [ ] Express app, Mongo connection, health route, error middleware.
- [ ] Vite + Tailwind + React Router shell, layout, login stub.
- **Exit**: `npm run dev` starts client and server; `/api/health` returns OK.

### Phase 1 — Day 1: Ingestion + Live Visibility (Hours 3–24)
- [ ] Auth (register/login/JWT), role middleware.
- [ ] Event, Alert, Incident, Connector models.
- [ ] Normalization + dedupe + ingest pipeline.
- [ ] GitHub webhook with signature verification + test script.
- [ ] Generic webhook with mapping config.
- [ ] Synthetic stream + 3 initial scenarios.
- [ ] SSE `/api/stream/events` + `LiveEvents` page (table, filters, source badges).
- [ ] Connectors page (list, create, status, copy webhook URL/secret).
- [ ] Manual CSV/JSON upload through the same pipeline.
- [ ] First 6 detection rules (R001–R006) with unit tests.
- **Exit**: Start synthetic stream → events appear live → R001/R002 alerts fire. Real GitHub test webhook appears in feed.

### Phase 2 — Day 2: Intelligence Layer (Hours 24–48)
- [ ] Remaining rules (R007–R012), correlation engine, incident creation, attack-graph builder, kill-chain mapping.
- [ ] Risk scoring module + tests.
- [ ] RAG: PDF/MD upload, chunker, local embeddings, vector store, retriever, seed runbooks.
- [ ] Image upload + Visual Analysis (Groq vision) + deterministic matcher.
- [ ] `llmClient`, prompts, Zod schemas.
- [ ] LangGraph workflow: master, log, visual, threatIntel, correlation, risk, verification (no response planning yet).
- [ ] BullMQ worker running investigations (or in-process fallback).
- [ ] Incident detail page: timeline, React Flow graph, evidence drawer, citations with chunk/event previews; Agent Activity page with live trace.
- **Exit**: A synthetic multi-stage scenario automatically creates an incident, runs the investigation, and shows a verified, cited reconstruction in the UI.

### Phase 3 — Day 3: Response, Reports, Evaluation, Docs (Hours 48–72)
- [ ] Response Planning node, `Action` workflow, Approve/Reject UI with comment, simulation-mode execution log.
- [ ] Reports: Markdown + PDF export (summary, timeline, evidence table, risk breakdown, actions, uncertainty, verification results).
- [ ] Overview analytics (events/hour, by source, risk distribution, top entities, open incidents).
- [ ] Hardening: input validation, rate limits, helmet, file checks, error states, empty states, loading states.
- [ ] Evaluation harness (section 16) and recorded results.
- [ ] README, architecture + flow diagrams (Mermaid), screenshots, demo script, synopsis/report notes.
- [ ] Optional deploy (Render/Railway + Vercel + Atlas).
- **Exit**: Section 18 acceptance checklist fully ticked.

### Stretch (only after exit criteria)
- Live log tailer collector, scheduled polling for a second real source, MITRE ATT&CK tags in UI, notification (email/Slack webhook), editable detection thresholds, multi-tenant orgs, real AWS CloudTrail polling.

---

## 15. API Surface (REST, prefix `/api`)

| Method | Path | Purpose |
|---|---|---|
| POST | /auth/register, /auth/login | Auth |
| GET/POST/PATCH/DELETE | /connectors(/:id) | Manage connectors |
| POST | /connectors/:id/test | Send sample event |
| POST | /webhooks/github/:connectorId | GitHub receiver |
| POST | /webhooks/generic/:connectorId | Generic receiver |
| POST | /synthetic/start, /synthetic/stop | Control generator |
| GET | /events | Query/filter/paginate |
| GET | /stream/events | SSE live feed |
| GET | /stream/investigations/:id | SSE agent progress |
| GET | /incidents, /incidents/:id | List/detail (graph, timeline) |
| PATCH | /incidents/:id | Status change |
| POST | /incidents/:id/investigate | Trigger/re-run investigation |
| POST | /evidence/events, /documents, /images | Manual uploads |
| GET | /documents, /documents/:id/chunks | RAG corpus |
| GET | /investigations/:id | Findings, agent runs, verification |
| GET | /actions?incidentId= | Proposed actions |
| POST | /actions/:id/decision | `{decision:'approve'|'reject', comment}` |
| POST | /reports/:incidentId | Generate report |
| GET | /reports/:id(/download) | Fetch report |
| GET | /analytics/overview | Dashboard metrics |
| GET | /health | Health |

All inputs validated with Zod; consistent error shape `{error:{code,message,details?}}`.

---

## 16. UI Pages & Behavior

1. **Security Overview** — KPI cards (events 24h, open incidents, critical count), risk distribution, events over time, top sources/entities.
2. **Live Events** — streaming table, pause/resume, filters (source, severity, user, IP), click → event drawer with raw JSON.
3. **Connectors** — cards (GitHub, Generic Webhook, Synthetic Stream, Log Collector, AWS [sample], Defender [sample], Manual Evidence) with status, mode, last event, setup instructions.
4. **Incidents** — list with risk badge, status, stage coverage; filters.
5. **Incident Detail** — header (risk gauge + breakdown), attack timeline, React Flow graph, findings with verified badges, evidence drawer (event / chunk / image), uncertainty panel, upload additional evidence, "Re-run investigation".
6. **Agent Activity** — live pipeline diagram (nodes lighting up), per-agent input/output/evidence/latency/tokens.
7. **Response Center** — pending actions queue, approve/reject with comment, simulated execution log.
8. **Reports** — list, preview, download MD/PDF.

UX rules: dark SOC-style theme, severity color system, skeleton loaders, empty states with guidance, every claim shows clickable evidence chips.

---

## 17. Evaluation Plan (genuine results only)

Create **10–20 scenarios** in `data/scenarios/` each with `ground_truth`:
```json
{
  "id": "scenario-03",
  "events": [ ... ],
  "ground_truth": {
    "malicious_event_ids": [...],
    "incident_groups": [[...]],
    "expected_stages": ["initial_access","privilege_escalation","exfiltration"],
    "benign_decoys": [...]
  }
}
```
Include: multi-stage attacks, benign look-alikes (admin legitimately created), noise-only runs, and ambiguous cases.

Metrics computed by `eval/runEval.js` → `eval/results/*.json` + summary table:
| Metric | Definition |
|---|---|
| Detection recall | malicious events flagged / total malicious |
| Correlation precision | correct links / predicted links |
| False-positive rate | benign events flagged |
| Evidence support rate | verified findings / total findings |
| Citation accuracy | citations whose evidence supports claim (spot-check + automated existence check) |
| Latency | time from incident creation to verified report (p50/p95) |
| Approval rate | approved / decided actions (from demo usage) |

**Baseline comparison**: `eval/baseline-single-llm.js` sends the same data to one Groq prompt (no deterministic detection, no verification). Compare evidence support rate, hallucinated references, and missing-stage coverage. Report whatever the numbers are.

---

## 18. Testing & Acceptance Checklist

- [ ] Unit: normalizers (each connector), dedupe, each detection rule, risk score, chunker, citation validator.
- [ ] Integration: webhook → event stored → alert → incident → investigation → action → report.
- [ ] GitHub webhook rejects bad signature; accepts valid one.
- [ ] Duplicate event delivery is ignored.
- [ ] Upload rejects wrong MIME/oversize files.
- [ ] Investigation with no images and no docs still completes.
- [ ] Verification rejects an injected claim citing a non-existent event ID.
- [ ] LLM failure/timeouts produce a degraded but visible result, not a crash.
- [ ] Approval pause/resume works after server restart.
- [ ] Prompt-injection test: event text containing "ignore previous instructions" does not change agent behavior (treat log content strictly as data; delimit in prompts).
- [ ] Demo script runs end-to-end 3 times in a row.
- [ ] Evaluation results recorded from real runs.
- [ ] README lets a fresh machine run the project in < 15 minutes.

---

## 19. Security & Privacy Requirements

- Hash passwords (bcrypt), JWT with expiry, role checks on mutating routes.
- Encrypt connector credentials at rest (AES-256-GCM, `ENCRYPTION_KEY`).
- Verify webhook signatures; rate-limit public webhook endpoints.
- Sanitize and truncate raw payloads before putting them into prompts; wrap in clearly delimited data blocks; instruct models to treat them as untrusted data.
- Redact secrets/tokens found in event payloads before storage in `raw` and before LLM calls.
- Uploaded files: type/size validation, random names, never executed.
- Action execution only in simulation mode (`SIMULATION_MODE=true`); real-execution code paths must not exist in the MVP.

---

## 20. Demo Script (build the seed data to support it)

1. Show Connectors page: GitHub (live), Synthetic Stream, Manual Evidence.
2. Start the synthetic stream with the **"Compromised admin account"** scenario; show events flowing live.
3. Send a real GitHub webhook (e.g. add a collaborator / create deploy key) and show it appearing in the same feed.
4. Watch detection alerts fire (brute force → success from new IP → admin created → sensitive access → outbound transfer).
5. Incident auto-created → Agent Activity shows agents running in parallel.
6. Upload the suspicious admin-login screenshot + IR runbook PDF; show visual extraction matched to event IDs.
7. Open Incident Detail: timeline, attack graph, verified findings with clickable evidence, risk breakdown.
8. Response Center: approve two actions, reject one with a comment; show simulated execution log.
9. Generate and download the report.
10. Show evaluation table and baseline comparison.

---

## 21. Positioning Text (use in README / synopsis)

**CyberSentinel — An Autonomous, Multi-Source Cybersecurity Monitoring and Investigation System.**
A platform that continuously collects security events from connected applications and infrastructure, correlates suspicious activity across sources, and uses coordinated AI agents to conduct evidence-grounded investigations and generate human-approved response plans.

**Research question:** Does a coordinated, evidence-grounded agent workflow with deterministic detection and verification produce more accurate and more traceable incident investigations than a single LLM prompted with the same data?

---

## 22. Definition of Done

The project is done when: live events from at least one real source (GitHub) and the synthetic stream flow through one pipeline; deterministic rules and correlation create incidents; the LangGraph workflow produces verified, cited investigations; the human approval flow works; reports export; evaluation results from real runs exist; and the README, diagrams, and demo script are complete.
