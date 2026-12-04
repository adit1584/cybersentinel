# CyberSentinel — progress.md

Source of truth for the build: `CYBERSENTINEL_SPEC_v2.md` (supersedes `CYBERSENTINEL_SPEC.md` v1, kept for reference only).
Update this file after EVERY completed task. Any new agent: read the v2 spec, then this file, then continue from "Next up".

## Current status
- Phase: 0–4 complete; Phase 6 built; Phase 5 TOOLING built but the evaluation is NOT run. Tier 2 built. Real-GitHub check still open. See HANDOFF.md.
- Tier: 1 not done (needs the evaluation, spec §22). Tier 2 built early at the owner's request. Tier 3: only MITRE tags and a log collector.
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
- [x] llmClient (limiter, retry, JSON, logging, dev cache off in EVAL_MODE)
- [x] RAG (chunk, embed, index script, retriever, seed runbooks + SOURCES.md)
- [x] Prompts + Zod schemas + nodes (master, logAnalysis, threatIntel, correlation, verification, riskAssessment, responsePlanning)
- [x] Job runner + Investigation persistence + SSE progress
- [x] Incident Detail (Timeline & Graph, Findings, Agent Trace tabs)
- [x] Exit (scripted model): fake-ID claim rejected; no-docs run completes; cited, verified/rejected findings shown in the UI
- [x] Exit (REAL model): compromised-admin scenario produced a verified, cited reconstruction (investigation started by API call; the automatic trigger is tested with the scripted model only)

### Phase 4 verification (2026-12-03)
- 111 tests passing. Agent tests use a scripted stand-in model that misbehaves on purpose: they test the guard rails, NOT analysis quality.
- Real, not stubbed: embeddings (all-MiniLM-L6-v2), MongoDB $vectorSearch (expected runbook in top 3 for 5/5 queries), PDF text extraction, browser walk-through of incident pages.

### First real-model runs (2026-12-03, openai/gpt-oss-120b, prompts p1 → p4)
Single runs on two dev scenarios. These are observations, NOT evaluation results.
- Time 3–5 minutes per investigation, mostly waiting for the 8,000 tokens/minute limit; 11k–19k tokens each.
- Attack (d01): core facts correct (14 failures, takeover, new admin, secret access, key, 480 MB). Last run: 13 claims verified, 4 rejected.
- Harmless (d03), p1–p3: proposed disabling the new employee and blocking the admin's own usual address.
- Harmless (d03), p4: proposed only review_permissions and notify. Risk stayed High 78 (rule false positive).
- Fixed after these runs: checker did not know alert code meanings (passed "known address" for a foreign IP);
  events named only in a claimed order were hidden from the checker; revisions duplicated claims; an invented
  e-mail address as a notify target; no "usual address" facts or proportionality guidance; "Claim H6" ids.
- Still seen: response plan varies between runs at temperature 0, and the last d01 plan had NO action on the
  compromised account itself; the checker is inconsistent about "after X" claims; one assessment listed as
  uncertain something the evidence shows.
- Not tested with the real model: prompt injection, d02/d04/d05, PDF runbooks.

## Phase 5 — Evaluation
- [x] Conditions B0, B1, A1 (A2 = production)
- [x] Auto-judge (different model) + human label sampler + kappa
- [x] Prompt-injection suite (24 payloads; written, NOT run against the model)
- [ ] Tag `eval-freeze`
- [ ] ≥ 8 test scenarios written after freeze (author recorded); public slice converted (licence verified)
- [ ] Run all conditions × splits × 3 runs; human labels; SUMMARY.md generated
- [ ] Threats-to-validity note

## Phase 6 — Response, Reports, Hardening, Docs
- [x] Actions tab: approve/reject + comment + simulation log
- [x] Markdown report (verified + rejected findings, risk & confidence breakdowns, model IDs)
- [x] Hardening (Zod everywhere, rate limits, helmet, upload magic-byte checks, UI states)
- [x] README (< 15 min setup), Mermaid diagrams, screenshots, demo script

### Final build (2026-12-03)
- 139 tests; lint and build clean. Test files run one at a time (parallel runs timed out on one database).
- 10 dev scenarios, rules R001–R012: precision 91.3 %, recall 98.8 %, FPR 3.5 %; pairwise F1 99.8 %, mean ARI 0.667, stage coverage 92.9 %, band accuracy 100 %, 4 incidents with no attack. Same-author data: optimistic.
- Evaluation tooling smoke-tested with the real model (B0, B1, judge, sheet, summary; one A2 run). Injection suite exercised only with the scripted model.
- NOT verified on final code: a real-model A2 run (stopped by low memory) and a clean install from the zip.
- "< 15 minutes setup" and "demo 3 times in a row" have NOT been checked by a person.

### Re-check on the owner's machine (2026-12-04)
- Installed Git (was missing; `npm run eval` needs it). Docker Desktop started; `npm run db:up` healthy.
- HANDOFF §3.1: lint clean; `npm test` 139/139 passed (no K1 crash this run); build OK; 10 dev scenarios valid;
  `npm run eval -- --split dev` reproduces precision 91.3 %, recall 98.8 %, FPR 3.5 %, pairwise F1 99.8 %.
- `npm run dev`: health ok with DB connected; API refuses unauthenticated calls (401).

### UI redesign, pass 1 (2026-12-04)
- Theme tokens in `client/src/index.css`: Tailwind's slate scale retuned to one cool graphite family and cyan/sky
  merged into a single desaturated teal accent, so every page changed without per-page edits. Geist and Geist Mono
  are self-hosted (`@fontsource-variable/*`, no external requests). Faint ambient gradient and grain, a single
  focus-visible ring, skeleton/rise/pulse animations, reduced-motion support.
- `ui.jsx`: square severity badges with a dot and mono score (Low no longer uses the accent colour), button hover,
  press and disabled states, ghost variant, `Skeleton`, `PageLoading`, `EmptyState`, `Eyebrow`, `BrandMark`.
- `Layout.jsx`: sticky blurred header, brand mark, underline for the current page, skip link, 1440 px max width,
  nav on its own scrolling row on phones, clearer "cannot reach the API" state, page fade-in.
- Overview: page heading, mono figures, highlighted Critical tile, gridded hour chart, skeleton loading.
- Login: brand, clearer copy, grid backdrop. Favicon and description meta added.
- Not yet restyled page by page: Live Events, Incidents, Incident Detail tabs, Response, Reports, Connectors
  (they already pick up the new tokens, fonts, buttons and badges).

### UI redesign, pass 2 and sign-up (2026-12-04)
- Owner's decisions: opt-in open sign-up; "command center" visual direction.
- `ALLOW_SIGNUP` (default false). On: `/api/auth/register` lets anyone create an analyst account and signs
  them in; asking for admin is refused. `/api/auth/status` also returns `signupOpen`. Tests in
  `server/test/signup.test.js`; 142 tests pass.
- New `/signup` page (first-admin setup, open sign-up, or an "invite-only" explanation when off) with
  client-side validation, a strength meter and show/hide password. Login and sign-up share a split-screen
  layout with an animated attack-path network.
- Restyled Live Events, Incidents, Incident Detail (risk and confidence dials, rule list, sticky tabs,
  timeline rail, themed graph), Response (segmented filter, action cards), Reports, Connectors (grouped
  sections) and both drawers (above the sticky header, Esc closes the evidence drawer too).
- Live Events source filter now includes `webhook`.

### Warm light theme (2026-12-04, owner's request: light, warm, not white)
- `client/src/index.css` re-maps Tailwind's scales instead of editing every class: slate is REVERSED and
  warm (slate-950 = sand page, slate-900 = ivory card, slate-50 = espresso ink); cyan/sky are a deep
  pine-green accent with low numbers as the dark text shades; status colours darkened for text on light.
  The comment at the top of that file explains the mapping; read it before adding colour classes.
- Simpler navigation (owner's request): nav is Overview, Live Events, Incidents, Response, Reports,
  Sources, Upload, plus Admin for admins only (the header Upload button was removed at the owner's request). Header (owner's request): logo alone at the top left, the menu as a floating rounded bar centred on the page, and the account (initial + Sign out) in its own rounded box at the top right. Below lg the menu drops to a second row; sticky offsets below it are top-32, lg:top-16.
  New `/upload` page (drag and drop, detects logs vs runbooks by extension, checks type and 10 MB
  limit in the browser, matches columns automatically with an "Adjust" option, results with next
  steps, sample CSV download, runbook list). New `/admin` page (people with role cards, thresholds);
  analysts who open it are sent to the overview (the server already refuses their admin calls).
  `/connectors` is now `/sources` (old links redirect) and only holds the demo stream and GitHub.
  Overview has role-aware quick actions. UploadCard and RunbookCard were replaced and removed.
- New logo: an "S" of two linked scan arcs on a pine tile, from a watch node to a coral "caught
  threat" dot. `BrandMark` and `Logo` (mark + "Cyber" semibold / "Sentinel" regular) in `ui.jsx`;
  the same artwork is in `client/public/favicon.svg`.
- Hard-coded colours (auth illustration, graph nodes, drawer and button shadows, favicon, theme-color)
  updated to match. Cards are solid ivory, not translucent.

## Acceptance checklist (spec §18)
- [ ] All items ticked

## Decisions log
| Date | Decision | Reason |
|---|---|---|
| 2026-12-03 | Prompts p4: usual/new address notes, "no takeover sign" note, proportionate actions; block_ip on a usual address discarded in code | Real runs recommended disruptive actions on harmless activity (tuned on dev scenarios only) |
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
- Runbook chunks are ~150 words (spec said 500 tokens; the embedding model truncates at 256).
- Models: openai/gpt-oss-120b (judge: gpt-oss-20b). The Llama models on Groq were shut down in August 2026.
- The model cites short labels (E1, C1); the server maps them to ids. Identical consecutive events share one label.
- "partial" verdicts are rejected. The 60 s timeout applies to each model request, not to time waiting for rate-limit room.
- Auto-investigation waits for 20 s without new alerts (INVESTIGATION_SETTLE_SECONDS) and never re-runs by itself.
- Actions aimed at an account, address or host absent from the incident are discarded.
- Prompt limits: 35 evidence lines of ≤ 320 characters; verification in batches of 5.
- Model download prefers IPv4 (the IPv6 route to huggingface.co resets on the owner's network); cached in .models/.
- Synthetic stream offers dev scenarios only, so held-out test scenarios are never seen while building.

## Known issues / blockers
- The verification agent is a model and can pass false claims. Phase 5 must measure this with human labels.
- Proposed actions can miss important steps (e.g. no action on the compromised account). Do not present the list as complete.
- With AUTO_INVESTIGATE=true every eligible incident spends 11k–19k of the 200k daily free tokens.
- The "latency" shown in the agent trace includes time waiting for the rate limit.
- Intermittent crash in the test runner (UNRESOLVED): server/test/api.test.js sometimes kills its worker with exit 0xC0000409 on Windows (6/40 runs on Phase 4 code, 2/30 on Phase 3 code, so it predates Phase 4). No message is printed. The real server did not crash in 4,200 mixed requests. Rerun npm test if it happens; a run with this error proves nothing either way. Lazy-loading the PDF library did not fix it.
- Free-plan limits (200k tokens/day) will make Phase 5 (4 conditions × ~18 scenarios × 3 runs) take many days, unless the plan is upgraded or the run count reduced.
- If two incidents merge while one is being investigated, that run's proposed actions can be left on the removed incident.
- Replaying a scenario again within minutes adds to the earlier run's alerts (counts double), because both end "now". Needs a "reset synthetic data" action before the demo (Phase 6).
- Baseline limitation: a stolen-password login that raises only R003 teaches that IP after one alert.
- Events arriving out of order across batches are not re-evaluated (e.g. failures delivered after the success).
- Clearing the database while the API runs leaves stale detection state; restart the API afterwards.
- Repo lives inside OneDrive: syncing `node_modules` can cause file-lock errors. Consider moving it or excluding it from sync.
- Public dataset licence/fit not yet verified (spec §17.2)
- GROQ_API_KEY is set in .env. The account allows 8,000 tokens/minute; .env still says GROQ_TPM_LIMIT=6000 (slower than needed).

## Next up
Follow HANDOFF.md: manual testing (section 3), then freeze, test scenarios and the evaluation (section 4).

## Page clean-up

- Sources and Upload merged into one **Data** page (`client/src/pages/Data.jsx`): upload and runbooks on top, demo stream and GitHub below. `/sources`, `/upload` and `/connectors` redirect to `/data`. Menu: Overview, Live Events, Incidents, Response, Reports, Data, Admin (admins only). The other pages are all required by the spec and were kept.


## UI audit fixes (UI UX Pro Max checklist + unslop detector)

- Hand cursor on all clickable controls (Tailwind v4 had reset buttons to the arrow).
- Contrast: slate-500 darkened to oklch 0.5 (about 5.2:1 on the page); text that used slate-600 (about 2.4:1) now uses slate-500.
- Detection thresholds: plain-language rule and field names with units and ranges, loading/empty states, "was N" markers, Undo, range check, saved note.
- Sortable columns (`SortTh` + `lib/sort.js`) on Incidents and Live Events; search box on Incidents.
- `ConfirmButton` (in-place confirm, Escape cancels) replaces `window.confirm` for Reset demo data and Delete connector.
- Motion: page fade 220 ms; no `transition-all` (listed properties only).
- Phone menu shows a right-edge fade while more items are off screen; the header has a soft fade so content no longer shows through the floating logo.
- Focus moves to `<main>` after each page change, for keyboard and screen-reader users.
- Detector items deliberately not changed: palette class names (the theme re-maps them), logo SVG colours, intentional arbitrary sizes, the 700 ms risk dial.
