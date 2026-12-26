# Web-Watch Crawler: Implementation Summary
 
Reference document summarizing what was built, why, how it was verified, and what to watch for.
Last updated: 2026-12-18.
 
---
 
## 1. Purpose
 
A run-once Node.js + TypeScript job that:
 
1. Fetches a watch list from `GET <API_BASE_URL>/api/v1/web-watch`.
2. Skips items with `isPaused: true`.
3. Renders each remaining URL in headless Chromium (Playwright) so single-page applications work.
4. Compares the rendered content with the previous version stored in SQLite.
5. Inserts or updates the stored version for the next run.
6. Reports the outcome with `POST <API_BASE_URL>/api/v1/web-watch/{id}/crawl` and body `{ "status": "<STATUS>" }`.
 
| Status | When |
|---|---|
| `CHANGE_DETECTED` | Major content update or substantive new addition detected (or any normalized HTML diff in `strict` mode) |
| `NO_CHANGES` | Normalized content is identical, differences are only date/time ticks or minor edits below threshold, **or** the URL has never been seen before (first run) |
| `ERROR` | Any failure while crawling or storing |
 
---
 
## 2. Decisions and rationale
 
| # | Decision | Rationale |
|---|---|---|
| 1 | **Run-once process, no scheduler.** `node-cron` was removed. | Jenkins owns the schedule. The container starts, crawls, exits. |
| 2 | **First sighting of a URL reports `NO_CHANGES`** (configurable via `FIRST_RUN_STATUS`). | Confirmed by the product owner: the first run is only a baseline. |
| 3 | **Change detection uses canonical text extraction + diff significance scoring** (with SHA-256 fast-path). | Raw HTML and exact hashes report false changes on date/time ticks, CSS class churn, and tiny counter edits. Diffing lets us ignore minor noise while catching major updates and new additions. |
| 4 | **DB write happens before the status POST.** | Matches the requirement order. Any crawl/DB failure maps to `ERROR`. |
| 5 | **Per-item isolation.** Each item has its own try/catch and its own browser context. | One bad URL must never stop the run. |
| 6 | **Empty rendered content is an `ERROR`** and does not overwrite the baseline. | Protects against bot-block pages and blank renders silently becoming the new "truth". |
| 7 | **URL change for an existing `id` is treated as a new baseline.** | A stored snapshot of a different URL is not comparable. |
| 8 | **Lock file in the data volume** plus Jenkins `disableConcurrentBuilds()`. | Two processes must not write the same SQLite file or double-report. |
| 9 | **SQLite via Node's built-in `node:sqlite`.** | See section 8 (history). Removes the native module and all compile problems. |
| 10 | **Watch list entries are validated individually.** Invalid ones are skipped and counted. | One malformed entry should not break the whole run. Only `id`, `label`, `URL`, `isPaused` are used. |
 
---
 
## 3. Technology stack
 
| Concern | Choice | Version |
|---|---|---|
| Runtime | Node.js | **>= 22.13** (built-in `node:sqlite`) |
| Language | TypeScript, `strict: true`, no `any` | ^5.7 |
| Crawling | Playwright (Chromium) | **1.66.1** (exact pin, must match Docker image) |
| HTML Parsing | `node-html-parser` | ^9.0 |
| Diffing | `diff` (`jsdiff`) | ^9.0 |
| Storage | `node:sqlite` (`DatabaseSync`), WAL mode | built in |
| Validation | zod | ^4.6 |
| Logging | pino (JSON logs) | ^9.5 |
| Concurrency | p-limit | 3.1.0 (last CommonJS release) |
| Env loading | dotenv | ^16.4 |
| Tests | vitest | ^3.2 (older 2.x cannot load `node:sqlite`) |
| HTTP | native `fetch` with timeout and retry wrapper | built in |
 
Build output is CommonJS (`tsc -p tsconfig.build.json` into `dist/`).
 
---
 
## 4. Project layout
 
```
src/
├── index.ts                  entrypoint: config -> lock -> run -> exit code
├── app.ts                    wires dependencies for one run
├── exitCodes.ts              exit code constants + decision logic
├── shutdown.ts               SIGINT/SIGTERM -> AbortSignal
├── config/env.ts             env loading + validation (zod) -> AppConfig
├── types/index.ts            shared types
├── api/
│   ├── httpClient.ts         fetch wrapper: timeout, retry with backoff, bearer auth
│   ├── schemas.ts            watch list validation
│   └── watchApi.ts           getWatchList(), reportCrawlStatus()
├── crawler/
│   ├── browser.ts            launch/close Chromium, create contexts
│   └── pageFetcher.ts        render page, return HTML (or selector innerHTML)
├── content/
│   ├── dateScrubber.ts       scrub date/time/relative-time patterns
│   ├── normalizer.ts         extract clean block text (or normalized HTML)
│   ├── hasher.ts             SHA-256
│   └── pageContent.ts        normalize + hash
├── db/
│   ├── connection.ts         open DB, pragmas
│   ├── migrations.ts         create tables
│   └── snapshotRepository.ts getSnapshot(), upsertSnapshot()
├── services/
│   ├── changeDetector.ts     pure comparison logic
│   ├── watchProcessor.ts     one item end to end
│   └── crawlRunner.ts        all active items, concurrency-limited
├── lock/runLock.ts           run lock with stale detection
└── utils/                    logger, retry
tests/                        9 test files, 37 tests
Dockerfile, docker-compose.yml, .dockerignore, .env.example, README.md
```
 
Coding rules followed: one responsibility per function, one concern per file, explicit parameter and return types, dependencies injected (API, repository, page fetcher, browser launcher) so logic is unit-testable.
 
---
 
## 5. Run flow
 
```
start
 ├─ load + validate env            (invalid -> exit 1)
 ├─ register SIGINT/SIGTERM handlers
 ├─ acquire run lock               (held -> exit 2)
 ├─ open SQLite, run migrations
 ├─ GET watch list                 (fails after retries -> exit 1)
 ├─ filter out paused items; if none, finish without launching a browser
 ├─ launch Chromium once
 ├─ for each active item (concurrency-limited, skipped if shutdown requested):
 │     try
 │       render page -> normalize -> hash
 │       reject empty content
 │       load previous snapshot (ignored if stored URL differs)
 │       status = compare (first run -> FIRST_RUN_STATUS)
 │       upsert snapshot
 │     catch -> status = ERROR
 │     POST status (retried with backoff; failure is logged and counted)
 ├─ close browser, close DB, release lock
 └─ exit with code
```
 
### Rendering
 
`goto(..., waitUntil: 'domcontentloaded')`, then wait for `networkidle` capped at 15 s (a timeout here is ignored, because ad-heavy or polling sites never go idle). Then `page.content()`, or `innerHTML` of `CONTENT_SELECTOR` if set. Each page uses a fresh browser context, always closed in `finally`.
 
### Normalization

In `smart` mode (default), parses HTML with `node-html-parser`, drops non-content tags (`script`, `style`, `noscript`, `iframe`, `svg`, `template`) and any `IGNORE_SELECTORS`, extracts visible block-separated text lines, and scrubs `<time>` elements, dates, clock times, and relative timestamps (`IGNORE_DATES_AND_TIMES=true`). In `strict` mode, falls back to regex HTML normalization.

### Significance scoring

SHA-256 equality short-circuits to `NO_CHANGES`. Otherwise `evaluateChange()` runs a line-and-word diff (`diffLines` / `diffWords`) after cancelling moved identical lines and pairing similar modified lines. It reports `CHANGE_DETECTED` only for substantive new additions (`>= MIN_ADDED_WORDS`) or major updates (`changeRatio >= MAJOR_CHANGE_THRESHOLD` and enough changed words). Minor ignored edits preserve the existing baseline in SQLite so gradual edits accumulate instead of drifting undetected.
 
---
 
## 6. Data model
 
```sql
CREATE TABLE IF NOT EXISTS page_snapshots (
  watch_id       TEXT PRIMARY KEY,   -- id from the API
  url            TEXT NOT NULL,
  content_hash   TEXT NOT NULL,      -- SHA-256 of normalized content
  content        TEXT NOT NULL,      -- normalized text (or HTML in legacy/strict rows)
  content_format TEXT NOT NULL DEFAULT 'text',
  first_seen_at  TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
```
 
Upsert with `INSERT ... ON CONFLICT(watch_id) DO UPDATE`. `first_seen_at` is preserved on update. Pragmas: `journal_mode=WAL`, `busy_timeout=5000`, `synchronous=NORMAL`.
 
---
 
## 7. Configuration (`.env.example`)
 
| Variable | Default | Purpose |
|---|---|---|
| `API_BASE_URL` | required | `<HOST>` of the Web-Watch API |
| `API_KEY` | unset | Optional bearer token |
| `API_TIMEOUT_MS` / `API_MAX_RETRIES` | 15000 / 3 | Retry on network errors, 5xx, 408, 429 |
| `APP_ENV`, `LOG_LEVEL` | development, info | Log labelling and verbosity |
| `CRAWL_CONCURRENCY` | 3 | Parallel pages |
| `PAGE_TIMEOUT_MS` | 45000 | Navigation timeout |
| `CONTENT_SELECTOR` | unset | Compare only this element |
| `USER_AGENT` | unset | Custom UA |
| `BROWSER_NO_SANDBOX` | false | `--no-sandbox` (set true in Docker by the image) |
| `FIRST_RUN_STATUS` | NO_CHANGES | Status for never-seen URLs |
| `CHANGE_DETECTION_MODE` | smart | `smart` (noise-tolerant diff) or `strict` (exact HTML hash) |
| `MAJOR_CHANGE_THRESHOLD` | 0.15 | Fraction of words changed for a major update |
| `MIN_CHANGED_WORDS` | 10 | Minimum changed words on normal pages for a major update |
| `MIN_ADDED_WORDS` | 15 | Minimum newly added words for a new addition |
| `IGNORE_DATES_AND_TIMES` | true | Scrub `<time>`, dates, clock times, relative times |
| `IGNORE_SELECTORS` | unset | Comma-separated CSS selectors to exclude |
| `FAIL_ON_ITEM_ERROR` | false | Exit 1 if any URL ended in `ERROR` |
| `DB_PATH` | ./data/crawler.db | `/data/crawler.db` in Docker |
| `LOCK_PATH`, `LOCK_STALE_MS` | auto, 7200000 | Lock file location and abandonment threshold |
 
Validated at startup; empty values are treated as unset.
 
---
 
## 8. Issues encountered and how they were resolved
 
| Issue | Cause | Resolution |
|---|---|---|
| `npm install` failed on Windows asking for Visual Studio (`better-sqlite3` 11.10.0, Node 26.13.1) | No prebuilt binary for Node 26 (ABI 147) and v11 cannot compile against Node 26 headers, so npm fell back to node-gyp | Attempted upgrade to `better-sqlite3` 13.2.0 (N-API). |
| Same compile failure with 13.2.0 | v13 still ran `node-gyp rebuild` on the user's machine; prebuilt coverage for Windows + Node 26 could not be confirmed | **Removed the native dependency entirely** and moved to built-in `node:sqlite`. |
| Vitest failed to load `node:sqlite` ("Failed to load url sqlite") | Vite 5 era tooling strips the `node:` prefix | Upgraded vitest 2.x to 3.x. Vitest 5 hit an ERESOLVE peer conflict and was not pursued. |
| `npm audit` flagged high-severity advisories on `playwright` (<1.55.1) and `zod` | Old pinned versions | Upgraded to Playwright 1.66.1 and zod 4.x. Production audit reported 0 vulnerabilities. |
| Test mock site produced false `CHANGE_DETECTED` | A bug in the test mock (live timestamp left in page content), not in the crawler | Fixed the mock; results then matched expectations. |
 
---
 
## 9. Exit codes
 
| Code | Meaning |
|---|---|
| 0 | Run completed. Per-URL failures were already reported as `ERROR` and do not fail the job |
| 1 | Fatal (bad env, browser cannot start, DB error, watch list API unreachable), or any `ERROR` item when `FAIL_ON_ITEM_ERROR=true` |
| 2 | Another run holds the lock |
| 130 | Interrupted by SIGINT/SIGTERM (in-flight pages finish, the rest are skipped) |
 
### Run lock
 
Created with an exclusive `wx` write containing pid, hostname and start time. A lock is treated as stale if it is older than `LOCK_STALE_MS`, or if it belongs to the same host and its process is gone (or is the current PID, which happens when a container restarts). Locks from other hosts are only cleared by age, because PIDs are meaningless across containers. Released in `finally` and on graceful shutdown.
 
---
 
## 9b. Docker and deployment
 
- Base image `mcr.microsoft.com/playwright:v<PLAYWRIGHT_VERSION>-noble`. Multi-stage build (compile, prune dev deps, copy `dist` and production `node_modules`).
- The build fails early if the installed `playwright` version differs from `ARG PLAYWRIGHT_VERSION`. **Update `package.json` and the Dockerfile ARG together.**
- Runs as non-root `pwuser`. `BROWSER_NO_SANDBOX=true`, `DB_PATH=/data/crawler.db` are set in the image.
- **Persistence:** `/data` is a declared `VOLUME`; compose mounts the named volume `crawler-data`. Stopping, removing or rebuilding the container does not wipe the DB. Only `down -v` / `docker volume rm` does.
- Run with `--init --shm-size=1g` (Chromium needs more than the default 64 MB `/dev/shm`).
- `restart: "no"` because it is a run-once job.
- Inside a container `localhost` is the container; use `host.docker.internal` or a real hostname for the API.
 
### Jenkins
 
- Pin the job to **one agent** (named volumes are per Docker host). A different agent means an empty DB and every page looks like a first run.
- `disableConcurrentBuilds()` plus the app lock.
- Treat exit code 2 as UNSTABLE, other non-zero codes as failure. A sample Jenkinsfile is in `README.md`.
- Store the env file as a Jenkins secret file credential.
 
---
 
## 10. Verification performed
 
| Check | Result |
|---|---|
| `tsc --noEmit` (strict) and `tsc` build | Pass |
| Unit tests (9 files, 37 tests): env validation, normalizer, hasher, change detector, retry/backoff, SQLite repository (in-memory), run lock, watch processor (first run, change, error, empty page, report failure), crawl runner | Pass |
| End-to-end against a mock API and mock SPA with **real Chromium** and the file-backed SQLite DB | Run 1 `NO_CHANGES`; run 2 `NO_CHANGES` despite a changing script nonce; run 3 `CHANGE_DETECTED` after content changed; JS-rendered content captured; paused item skipped; unreachable URL reported `ERROR`; snapshot persisted |
| Exit codes 0 / 1 (bad env, browser launch failure) / 2 (lock held) | Pass |
| Lock file cleaned up after normal and failed runs | Pass |
 
Test environment: Linux, Node 22.
 
### Not verified
 
- `docker build` / `docker run` (no Docker daemon was available). Confirm the `v1.66.1-noble` image tag exists and that its Node is >= 22.13.
- Installation and run on the user's Windows machine with Node 26 after the `node:sqlite` change.
- The Jenkins pipeline.
- Behaviour against the real Web-Watch API (only a mock was used) and real target sites such as India TV.
 
---
 
## 11. Known limitations and trade-offs
 
1. **A failed status POST can lose a change notification.** The snapshot is updated before the POST. If a `CHANGE_DETECTED` POST fails after retries, the next run compares against the new snapshot and reports `NO_CHANGES`. The failure is logged and counted in `reportFailures`, but not re-sent. Possible fix: store a "pending status" per item and re-send it first on the next run (an outbox).
2. **Regex normalization is not a full HTML parser.** It is tuned for noise removal. Edge cases (unusual markup) may leave noise or over-strip.
3. **Visible dynamic content still counts as change** (tickers, "last updated" clocks, rotating headlines). Use `CONTENT_SELECTOR` per deployment. It is global, not per-URL.
4. **`networkidle` is capped at 15 s.** Slow SPAs may be captured before final render and produce flapping results.
5. **No bot-evasion.** Sites that block headless browsers will return blocks or errors. An empty page is an `ERROR`, but a non-empty block page would be stored as content.
6. **One row per watch id; no history.** Only the latest content is kept. Past versions and diffs are not stored.
7. **`node:sqlite` may print an `ExperimentalWarning`** on some Node versions. Harmless (`NODE_NO_WARNINGS=1` silences it).
8. **No ESLint/Prettier configuration.** Quality is enforced through strict TypeScript and tests only.
9. **Hard kills leave a lock** until it is detected as stale (same host with dead PID, or `LOCK_STALE_MS`).
 
---
 
## 12. Possible future work
 
- Outbox for unreported statuses (limitation 1).
- Per-watch `CONTENT_SELECTOR` or ignore rules (would need an API field).
- Store a change history table and expose a text diff using the stored normalized content.
- Switch normalization to a real HTML parser if edge cases appear.
- Add ESLint and a CI pipeline (typecheck, tests, image build).
- Optional metrics output (run summary is already logged as JSON at the end of each run).
 
---
 
## 13. Quick start
 
```bash
# local (Node 22.13+)
npm ci
npx playwright install --with-deps chromium
cp .env.example .env        # set API_BASE_URL
npm run dev                 # or: npm run build && npm start
 
# docker
docker build -t web-crawler:latest .
docker run --rm --init --shm-size=1g --env-file .env -v crawler-data:/data web-crawler:latest
```
 
Full installation, deployment, backup/restore and troubleshooting details are in `README.md`.