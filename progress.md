# CyberSentinel — progress.md

Source of truth for the build: `CYBERSENTINEL_SPEC_v2.md` (supersedes `CYBERSENTINEL_SPEC.md` v1, kept for reference only).
Update this file after EVERY completed task. Any new agent: read the v2 spec, then this file, then continue from "Next up".

## Current status
- Phase: 3 complete; Phase 4 in progress. Phase 2 real-GitHub check DEFERRED by the owner (2026-12-03).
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
- [x] Auth (httpOnly cookie JWT, roles)
- [x] Pipeline: normalize → redact → dedupe → enrich → baselines
- [x] GitHub webhook (raw body, per-connector HMAC, delivery-ID dedupe) + test script
- [x] Synthetic stream (event-time compression)
- [x] CSV/JSON upload
- [x] SSE live feed + Live Events page; Connectors page
- [x] Detection engine (event-time windows, rehydration, baseline gating) + R001–R008 + tests
- [x] Exit: dev-split detection metrics from a real run (see below)
- [x] Exit: replay speed does not change detection (plan equality + batch-size invariance tests)
- [x] Exit: synthetic events appear live and rules fire (checked in a browser)
- [ ] Exit: a REAL GitHub webhook appears in the feed (only the signed test script so far; needs the owner's repo and a tunnel)

### Phase 2 measured results (2026-12-03)
- Dev split, 5 scenarios: precision 88.6 %, recall 95.1 % (39/41), false-positive rate 3.3 %; 6 baseline events flagged.
  The scenarios and rules have the same author, so treat these as optimistic.
- Misses: d02 "repo made public" and "branch protection disabled" (rule R009, Tier 2).
- False positives: planned admin creation, role grant, scheduled key rotation, hotel login, bot token.
  Baseline flags: first-ever logins from the office IP.
- Throughput, local: ~1,500 events/s ordinary traffic; ~690–950 events/s during a 2k–20k brute force (target ≥ 200).
- Tests: 58 passing. Lint and client build clean.

## Phase 3 — Correlation + Scoring
- [x] Correlator (strong/weak keys, 60-min window, 24 h span cap, merge) + kill chain + attack graph
- [x] Risk (max-plus) + confidence modules with worked-example tests
- [x] Incident model + trigger + Incidents page
- [x] Exit: correlation F1/ARI recorded; bot-account no-snowball test passes


### Phase 3 measured results (2026-12-03, dev split, same-author scenarios)
- Grouping: pairwise precision 99.6 %, recall 96.7 %, F1 98.1 %, mean ARI 0.640 (d03 scores 0: it has no attack).
- Stage coverage 93.3 %; risk band matched on 3/3 attack scenarios.
- 3 incidents contain no attack: planned admin work (2, d03) and a bot token (1, d05). These are rule false positives carried forward.
- d02 grouping recall is low because the two events needing R009 (Tier 2) are not flagged.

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
| 2026-12-03 | Fixed quadratic cost during floods (8k-event brute force: 134 → 784 events/s) | Found by measurement; regression test added |
| 2026-12-03 | Adopted spec v2 (tiers, 4-condition eval, verification-before-risk, max-plus risk, approval outside graph, single code paths) | See spec v2 Appendix A |

## Known deviations from spec
- Node 24 instead of Node 20 (spec §4): Node 20 is past end-of-life and geoip-lite 2 requires Node 24.
- Project root is this folder itself, not a `cybersentinel/` subfolder (spec §5).
- API binds to 127.0.0.1 by default (`HOST`), and the dev database port is bound to localhost only.
- Spec §8 fixed: detection runs BEFORE the baseline learns the event (the old order made R003 impossible).
- Spec §7.2 fixed: replay speed changes delivery pacing only, not event timestamps.
- Baseline learns events whose only alerts are below severity 40; events in actionable alerts are never learned.
- Registration: open only for the first account (admin); afterwards admin-only. There is no UI yet to add users.
- Mutating API calls need an `X-CS-Request` header (CSRF guard) in place of the Content-Type check in §19.
- GitHub event time = receipt time (commit timestamps are client-controlled). GitHub sends no actor IP, so IP rules cannot apply to it.
- R007's "5× baseline" branch also needs ≥ 5 MB and ≥ 5 samples (config/detection.json).
- Each detection window keeps at most 1,000 events per entity.
- Timestamps more than 10 minutes in the future are rejected.
- Risk velocity compares against max(user baseline, 1 event/min); without a floor any activity saturated it (config/risk.json).
- A target account and a username share one key namespace, so a newly created account links to its later activity.
- Synthetic stream offers dev scenarios only, so held-out test scenarios are never seen while building.

## Known issues / blockers
- Replaying a scenario again within minutes adds to the earlier run's alerts (counts double), because both end "now". Needs a "reset synthetic data" action before the demo (Phase 6).
- Baseline limitation: a stolen-password login that raises only R003 teaches that IP after one alert.
- Events arriving out of order across batches are not re-evaluated (e.g. failures delivered after the success).
- Clearing the database while the API runs leaves stale detection state; restart the API afterwards.
- Repo lives inside OneDrive: syncing `node_modules` can cause file-lock errors. Consider moving it or excluding it from sync.
- Public dataset licence/fit not yet verified (spec §17.2)
- Groq model IDs and rate limits not yet chosen (fill GROQ_TEXT_MODEL, EVAL_JUDGE_MODEL, GROQ_*_LIMIT)

## Next up
1. Owner: deliver one real GitHub webhook (README, "Try it" step 3) or agree to defer that check.
2. Phase 3: correlation, kill chain, attack graph, risk + confidence, Incidents page.
3. Before Phase 4, owner: Groq API key and model IDs (GROQ_TEXT_MODEL, EVAL_JUDGE_MODEL, rate limits) in .env.
