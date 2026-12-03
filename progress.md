# CyberSentinel — progress.md

Source of truth for the build: `CYBERSENTINEL_SPEC_v2.md` (supersedes `CYBERSENTINEL_SPEC.md` v1, kept for reference only).
Update this file after EVERY completed task. Any new agent: read the v2 spec, then this file, then continue from "Next up".

## Current status
- Phase: 1 complete; Phase 2 in progress
- Tier: 1 (do not start Tier 2/3 until Tier 1 Definition of Done, spec §22)
- Last updated by: Claude Code
- Last updated at: 2026-12-03
- App runnable on main: yes (`npm run db:up && npm run dev`)
- Eval freeze tag (`eval-freeze`): not yet created

## Commands (fill in during Phase 0; every agent runs these before committing)
- Dev: `npm run dev`
- Test: `npm test`
- Lint: `npm run lint`
- Eval (detection): `npm run eval -- --split dev`  (agent conditions B0/B1/A1/A2 arrive in Phase 5)
- Rebuild dev scenarios: `npm run scenarios`

## Assumptions made (add as you go)
- Team size 1–2; local dev via docker-compose (mongodb-atlas-local); deploy is Tier 3.
- Tier 1 sources: GitHub webhook, synthetic stream, CSV/JSON upload.
- In-process job runner (no Redis); `$vectorSearch` only (no fallbacks).
- Approval is DB state outside the LangGraph graph.

## Phase 0 — Setup
- [x] git init, .gitignore, monorepo scaffold, lint/prettier
- [x] docker-compose (pinned mongodb-atlas-local tag), .env.example
- [x] Express + Mongo + /api/health (with DB status) + error middleware
- [x] Vite + Tailwind + Router shell
- [x] Root scripts: dev / test / lint / eval

## Phase 1 — Data & Evaluation Foundation
- [x] Event / Entity / Alert models + Zod normalized schema
- [x] Scenario format + loader
- [x] 5 dev scenarios with baseline history + ground truth (incl. benign look-alike, noise-only)
- [x] eval/runEval.js skeleton (detection metrics, commit hash in results)

## Phase 2 — Ingestion + Detection
- [ ] Auth (httpOnly cookie JWT, roles)
- [ ] Pipeline: normalize → redact → dedupe → enrich → baselines
- [ ] GitHub webhook (raw body, per-connector HMAC, delivery-ID dedupe) + test script
- [ ] Synthetic stream (event-time compression)
- [ ] CSV/JSON upload
- [ ] SSE live feed + Live Events page; Connectors page
- [ ] Detection engine (event-time windows, rehydration, baseline gating) + R001–R008 + tests
- [ ] Exit: dev-split detection metrics from a real run; 1× == 60× results

## Phase 3 — Correlation + Scoring
- [ ] Correlator (strong/weak keys, 60-min window, 24 h span cap, merge) + kill chain + attack graph
- [ ] Risk (max-plus) + confidence modules with worked-example tests
- [ ] Incident model + trigger + Incidents page
- [ ] Exit: correlation F1/ARI recorded; bot-account no-snowball test passes

## Phase 4 — Agents + RAG
- [ ] llmClient (limiter, retry, JSON, logging, dev cache off in EVAL_MODE)
- [ ] RAG (chunk, embed, index script, retriever, seed runbooks + SOURCES.md)
- [ ] Prompts + Zod schemas + nodes (master, logAnalysis, threatIntel, correlation, verification, riskAssessment, responsePlanning)
- [ ] Job runner + Investigation persistence + SSE progress
- [ ] Incident Detail (Timeline & Graph, Findings, Agent Trace tabs)
- [ ] Exit: verified, cited reconstruction in UI; fake-ID claim rejected; no-docs run completes

## Phase 5 — Evaluation
- [ ] Conditions B0, B1, A1 (A2 = production)
- [ ] Auto-judge (different model) + human label sampler + kappa
- [ ] Prompt-injection suite (≥ 20 payloads)
- [ ] Tag `eval-freeze`
- [ ] ≥ 8 test scenarios written after freeze (author recorded); public slice converted (licence verified)
- [ ] Run all conditions × splits × 3 runs; human labels; SUMMARY.md generated
- [ ] Threats-to-validity note

## Phase 6 — Response, Reports, Hardening, Docs
- [ ] Actions tab: approve/reject + comment + simulation log
- [ ] Markdown report (verified + rejected findings, risk & confidence breakdowns, model IDs)
- [ ] Hardening (Zod everywhere, rate limits, helmet, upload magic-byte checks, UI states)
- [ ] README (< 15 min setup), Mermaid diagrams, screenshots, demo script

## Acceptance checklist (spec §18)
- [ ] All items ticked

## Decisions log
| Date | Decision | Reason |
|---|---|---|
| 2026-12-03 | Adopted spec v2 (tiers, 4-condition eval, verification-before-risk, max-plus risk, approval outside graph, single code paths) | See spec v2 Appendix A |

## Known deviations from spec
- Node 24 instead of Node 20 (spec §4): Node 20 is past end-of-life and geoip-lite 2 requires Node 24.
- Project root is this folder itself, not a `cybersentinel/` subfolder (spec §5).
- API binds to 127.0.0.1 by default (`HOST`), and the dev database port is bound to localhost only.

## Known issues / blockers
- Repo lives inside OneDrive: syncing `node_modules` can cause file-lock errors. Consider moving it or excluding it from sync.
- Public dataset licence/fit not yet verified (spec §17.2)
- Groq model IDs and rate limits not yet chosen (fill GROQ_TEXT_MODEL, EVAL_JUDGE_MODEL, GROQ_*_LIMIT)

## Next up
1. Phase 2: auth, ingest pipeline, connectors, rules R001–R008, live UI.
