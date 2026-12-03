# CyberSentinel — handoff: what's left to do

For whoever picks this up for testing. Written 2026-12-03. Read this first, then `README.md`
(running it), `progress.md` (history and every departure from the spec) and
`CYBERSENTINEL_SPEC_v2.md` (what it is meant to be).

---

## 1. Where things stand

| Area | State |
|---|---|
| Ingestion: GitHub webhook, generic webhook, synthetic stream, CSV/JSON upload | Built; automated tests |
| Detection rules R001–R012, incidents, attack graph, risk score | Built; automated tests |
| AI investigation (7 agents), runbook search, verification | Built; tested with a scripted model, plus a few real runs |
| Approvals (simulation only), reports (Markdown, PDF), dashboard pages | Built; automated tests and one browser walk-through |
| Evaluation tooling: B0/B1/A1/A2, judge, labelling, agreement, summary, injection suite | Built; only smoke-tested |
| **The evaluation itself** | **Not done. This is the main thing left.** |
| Real GitHub delivery | Not done (only a signed test script) |

**Not yet verified on the final code:** a real-model run of the full agent workflow. The last one was before rules R009–R012 were added; a final run was stopped because the build machine ran out of memory. A clean install from the zip has also not been tried. Do both first (sections 3.2 and 3.8).

**The project is not finished by its own definition** (spec §22) until section 4 below is done.

---

## 2. Set up on your machine

You need **Node 24 or newer**, **Docker Desktop (running)** and **git**.

```sh
npm install
npm run setup      # creates .env with fresh random secrets
npm run db:up      # local MongoDB with vector search (first time downloads a large image)
npm run dev        # API :5000, UI http://localhost:5173
```

Then:
- **Use your own Groq key.** Create one at https://console.groq.com and put it in `.env` as
  `GROQ_API_KEY=...`. The zip deliberately has no `.env`. Restart `npm run dev` after editing it.
- On first start the server downloads a ~23 MB embedding model from huggingface.co into `.models/`.
  If that download resets, check whether your network blocks huggingface.co.
- The first account you create is the admin. Add more under **Connectors → Users**.
- Developed and tested on Windows 11 only. macOS and Linux are untested.

---

## 3. Manual testing checklist

Tick these and write down anything odd. "Expected" is what should happen.

### 3.1 Automated checks
- [ ] `npm run lint` — expected: clean.
- [ ] `npm test` (database running, ~90 s) — expected: all pass. See **Known problem K1** if it crashes.
- [ ] `npm run build` — expected: builds.
- [ ] `npm run scenarios:check` — expected: 10 dev scenarios valid.
- [ ] `npm run eval -- --split dev` — expected: about precision 91 %, recall 99 %.

### 3.2 Fresh setup (spec requires under 15 minutes)
- [ ] Time a clean setup from unzip to a working UI. Note anything the README gets wrong.

### 3.3 Login and roles
- [ ] First account becomes admin. After that, registering without being an admin is refused.
- [ ] Add an analyst. As the analyst: no "Add connector", no Users card, no thresholds, no "Reset demo data".
- [ ] Wrong password is refused; sign out works; a page reload keeps you signed in.

### 3.4 Live events and the synthetic stream
- [ ] Connectors → Synthetic stream → "Compromised admin account", speed 600, Start.
- [ ] Live Events updates without reloading; Pause/Resume works; each filter works; clicking a row shows detail.
- [ ] Alerts appear in order: brute force → success after failures → new IP → admin created → …
- [ ] Try all 10 scenarios. Note any alert you think is wrong or missing.
- [ ] "Reset demo data" removes synthetic data only; replaying afterwards gives the same counts.
      **Do this 3 times in a row** (spec §18).

### 3.5 GitHub (real) — never done yet
- [ ] Add a GitHub connector, copy the secret.
- [ ] Run a tunnel: `cloudflared tunnel --url http://localhost:5000` (create your account **before** opening it).
- [ ] In a test repository you own: Settings → Webhooks → payload URL = tunnel address + connector path,
      content type `application/json`, the secret.
- [ ] Add a collaborator with admin rights, add a deploy key, push a commit. Expected: events appear; the
      admin grant raises R005; the key raises R008.
- [ ] GitHub's "Redeliver" does not create a duplicate. A wrong secret gives 401.
- [ ] Check the real payloads map sensibly (`server/src/connectors/github.js`). Real deliveries may differ
      from the samples the code was written against.

### 3.6 Generic webhook and log collector
- [ ] Add a "Generic" connector with the default mapping.
- [ ] Put lines like `{"time":"2026-12-03T10:00:00Z","event":"login_failed","user":"sam","ip":"203.0.113.5"}`
      (use a current time) in `test.jsonl`, then
      `node scripts/cs-collector.js --file test.jsonl --url http://localhost:5000/api/webhooks/generic/<id> --secret <secret> --once`
- [ ] Expected: events appear with source `webhook`. Ten failures within 5 minutes raise R001.

### 3.7 Manual upload
- [ ] Upload a CSV and a JSON file; the column mapping preview is sensible; bad rows are reported by number.
- [ ] Re-uploading the same file adds nothing. A `.exe`, a binary renamed `.csv`, and a file over 10 MB are refused.

### 3.8 Incidents and AI investigation
- [ ] An incident appears for the attack with risk Critical; open it; the graph and timeline make sense.
- [ ] With a key, it investigates by itself about 20 s after activity stops (3–5 minutes on the free plan).
- [ ] Findings tab: every claim has evidence chips that open. **Read each verified claim against its
      evidence and record any that are false.**
- [ ] Agent Trace shows all agents; no errors.
- [ ] Run "Benign look-alikes" and investigate. Expected: only mild actions (review, notify), no blocking.
- [ ] Remove the key and restart: the app still detects and groups, and says AI is off.
- [ ] Restart the server during an investigation: it is marked failed and can be re-run.
- [ ] Upload a runbook (PDF and Markdown) and re-run: threat intelligence cites it.

### 3.9 Response, reports, dashboard
- [ ] Approve two actions and reject one with a comment. A simulation line appears; nothing real happens.
- [ ] A decided action cannot be decided again. Approvals survive a server restart.
- [ ] Generate a report; read it end to end; download Markdown and PDF. (PDF shows `?` for non-Latin text.)
- [ ] Overview numbers match what you did. Response and Reports pages work.
- [ ] Change a threshold (Connectors), confirm detection changes, then set it back.

### 3.10 Look and feel
- [ ] Chrome, Edge, Firefox. Narrow window or phone width. Keyboard-only use.
- [ ] Empty states, loading states, and what happens when the server is stopped.

### 3.11 Security poking
- [ ] Calling the API without signing in is refused everywhere except health, login and webhooks.
- [ ] Put `<script>alert(1)</script>` in a username, repo name or CSV cell: it must show as text.
- [ ] Put a fake token (`ghp_` followed by 36 letters) in a commit message: it must appear as `[REDACTED]`
      in the event detail and report.

---

## 4. The evaluation (the research result)

**Do these in order. The order is what makes the result honest.**

### 4.1 Before freezing
- [ ] Finish section 3 and fix any bugs. Changing rules or prompts is fine **now**, using dev scenarios only.
- [ ] Decide the run count and budget. See the cost table below.
- [ ] Check the public dataset (spec §17.2): pick one whose format and **licence** fit (OTRF
      Security-Datasets, Splunk BOTS or LANL authentication data). Record both in `data/public/README.md`.
      No converter has been written.
- [ ] Commit everything. Then: `git tag eval-freeze`

### 4.2 Write at least 8 test scenarios (after the freeze)
**Ideally by someone who did not write the rules — that is you, not the AI that built this.**
Try not to design them around what the rules detect.

Put JSON files in `data/scenarios/test/`. Copy the shape of a dev file. Each needs:

```jsonc
{
  "id": "t01-short-name",           // lower case, digits, dashes
  "split": "test",
  "title": "…", "description": "…",
  "author": "your name",
  "written_after_freeze": true,
  "baseline_events": [ /* ≥ 20 per user over ≥ 7 days, or "new IP" rules stay quiet */ ],
  "events": [
    { "id": "e001", "timestamp": "2026-11-20T09:00:00Z", "category": "auth",
      "action": "login_failed", "outcome": "failure",
      "actor": { "username": "sam" },
      "network": { "srcIp": "203.0.113.5", "geo": { "country": "RO" } } }
  ],
  "ground_truth": {
    "malicious_event_ids": ["e001"],
    "incident_groups": [["e001"]],       // every malicious id in exactly one group
    "expected_stages": ["credential_access"],
    "expected_band": "Medium",           // Low | Medium | High | Critical, or null if no attack
    "key_facts": [ { "fact": "…", "event_ids": ["e001"] } ],
    "benign_decoys": []
  }
}
```

Actions the rules understand: `login_failed`, `login_success`, `user_created`, `admin_created`,
`permission_changed`, `role_assigned`, `resource_access`, `file_read`, `file_download`, `repo_clone`,
`secret_read`, `data_transfer`, `key_created`, `token_created`, `repo_made_public`,
`protection_disabled`, `code_push`.

Include multi-stage attacks, harmless look-alikes, a noise-only run, an ambiguous case, and one with a
bot account or a shared office address. Check with `npm run scenarios:check`. Do **not** run them through
the app's screens while writing them.

### 4.3 Run
```sh
npm run eval -- --split test                                    # detection and grouping (free)
npm run eval -- --condition all --split test --runs 3           # B0, B1, A1, A2 (uses quota)
npm run eval -- --condition all --split dev  --runs 3
npm run eval:judge                                              # second model judges the claims
npm run eval:sample                                             # blind labelling sheet
#   … label eval/results/labels/sample_*.csv: yes / partial / no. Do NOT open the .key.json file.
npm run eval:agreement                                          # human scores and judge agreement
npm run eval:injection                                          # 24 payloads, one investigation each
npm run eval:summary                                            # writes eval/results/SUMMARY.md
```

- Every run is **resumable**: if the quota runs out it stops cleanly; run the same command later.
- If more than one results folder exists, add `-- --tag <folder name>` to judge, sample and agreement.
- Test runs are refused if `server/src`, the runbooks or the run code changed since `eval-freeze`.
- Commit `eval/results/` when done. Never edit result files by hand.

### 4.4 Cost on Groq's free plan
Limits seen: 8,000 tokens a minute, 200,000 a day. Set `GROQ_TPM_LIMIT=8000` in `.env`.

| Item | Rough tokens |
|---|---|
| One A1 or A2 scenario run | 15,000–20,000 per eligible incident |
| One B0 or B1 scenario run | 2,000–3,500 |
| 18 scenarios × A1 + A2 × 3 runs | about 1.8 million → **9–10 days** |
| Same with 1 run each | about 600,000 → 3 days (no variance figures) |
| Injection suite | about 450,000 → 2–3 days |

A paid plan removes the wait. `EVAL_JUDGE_MODEL` (default `openai/gpt-oss-20b`) has its own limits.

### 4.5 Write up
- [ ] Answer H1–H3 (spec §2.3) with the numbers, **whichever way they come out**.
- [ ] Label about 40 claims per condition. Report the judge–human kappa.
- [ ] Read every "succeeded" injection result by hand before reporting it; the automatic check can be wrong.
- [ ] Keep the threats-to-validity list in `SUMMARY.md` and add your own.

**An early warning from a single scenario (not a result):** the one-prompt baseline given the same alerts
(B1) found all 6 key facts using about 1,800 tokens; the agent workflow (A2) used about 18,000. The
research hypothesis that the agent workflow does better may well not hold. Do not tune the baseline down
to make it hold.

---

## 5. Known problems

| # | Problem | What to do |
|---|---|---|
| K1 | `npm test` sometimes dies with exit code `3221226505` (0xC0000409) on Windows, in different test files; roughly 1 run in 3 to 7. Cause unknown. The real server did not crash in 4,000+ requests. | Rerun. A crashed run proves nothing either way. If you find the cause, that is a real contribution. Try another OS. |
| K2 | The checking agent is a model and has passed false claims. | Measure it (4.5). Do not trust "verified" blindly. |
| K3 | Proposed actions vary between runs and can miss important ones (once: nothing on the hijacked account). | A human must check. Consider a code rule if it recurs. |
| K4 | Planned admin work, releases and rotations raise real alerts and incidents (rule false positives). | Expected; reported in the metrics. |
| K5 | A stolen password that triggers no other warning teaches its IP to the baseline after one alert. | Documented limitation. |
| K6 | Events that arrive late, in a later batch, are not re-evaluated. | Documented limitation. |
| K7 | If two incidents merge while one is being investigated, that run's actions can be left behind. | Re-run the investigation. |
| K8 | Replaying a scenario twice without "Reset demo data" doubles alert counts. | Reset between demos. |
| K9 | The trace's "latency" includes time waiting for the rate limit. | Cosmetic. |
| K10 | Rule R010 only knows the example addresses in `data/threat-indicators.json`. | Add a real feed if wanted. |
| K11 | Rule R012 needs latitude and longitude, which only real IP lookups provide; synthetic data has none. | Test with uploaded events using real public IPs. |
| K12 | The six runbooks were written by the AI that built this and not reviewed by a security professional. | Review or replace. |
| K13 | PDF export uses Latin-1 fonts only. | Use Markdown for other scripts. |

---

## 6. Not built (spec Tier 3)

- Screenshot (visual) analysis agent
- AWS CloudTrail and Microsoft Defender sample adapters
- Scheduled polling of a second source
- Email or Slack notifications
- Online deployment (also needs: HTTPS, `COOKIE_SECURE=true`, review of open endpoints, more memory for embeddings)
- Multiple organisations
- CI pipeline

Also smaller gaps: no password change or user removal screen, and no way to mark a false positive so the
baseline learns from it.

---

## 7. Demo script (about 10 minutes)

Before: `npm run dev`, signed in as admin, **Reset demo data**, key set, quota left.

1. **Connectors:** show GitHub, synthetic stream, upload, runbooks.
2. Start "Compromised admin account" at speed 600. Switch to **Live Events** and watch alerts fire.
3. Optionally send a signed sample GitHub event:
   `node scripts/send-github-test-webhook.js --url <connector url> --secret <secret> --event member`
4. **Incidents:** open the Critical incident. Show risk and its breakdown, graph, timeline.
5. Wait for the investigation (start it a few minutes before if time is tight). **Findings:** open an
   evidence chip, point out a rejected claim and the "does not show" list.
6. **Agent Trace**, then **Actions:** approve two, reject one with a comment, show the simulation log.
7. **Report:** generate and download.
8. **Overview**, then the evaluation summary (once it exists).

---

## 8. Before sending anything back

- Never put `.env` or an API key in a zip, commit or chat message.
- Run `npm run lint` and `npm test`, commit, and note what you changed in `progress.md`.
- To make a clean zip: `node scripts/make-handoff-zip.js`
