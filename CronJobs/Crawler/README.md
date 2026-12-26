# Web-Watch Crawler

A run-once Node.js + TypeScript job that watches web pages for changes.

1. Fetches the watch list from `GET <API_BASE_URL>/api/v1/web-watch`.
2. Skips paused items (`isPaused: true`).
3. Renders every other page in headless Chromium (Playwright), so single-page applications work.
4. Compares the rendered content with the previous version stored in SQLite.
5. Inserts/updates the stored version, so the next run has something to compare against.
6. Reports the result with `POST <API_BASE_URL>/api/v1/web-watch/{id}/crawl` and body `{ "status": "..." }`.

| Status | Meaning |
|---|---|
| `CHANGE_DETECTED` | The page content differs from the stored version. |
| `NO_CHANGES` | The page content is the same. **Also reported on the first run for a URL** (no previous version exists, so it is only a baseline). Configurable with `FIRST_RUN_STATUS`. |
| `ERROR` | Anything failed while crawling or storing (timeout, HTTP error, empty page, bad selector, DB error). |

The process **exits after one pass**. Scheduling is done externally (Jenkins cron, see [Jenkins](#jenkins-integration)).

---

## Table of contents

1. [Architecture](#architecture)
2. [Prerequisites](#prerequisites)
3. [Local setup](#local-setup)
4. [Configuration](#configuration)
5. [Docker](#docker)
6. [Data persistence, backup and restore](#data-persistence-backup-and-restore)
7. [Jenkins integration](#jenkins-integration)
8. [Deploying to multiple environments](#deploying-to-multiple-environments)
9. [How change detection works](#how-change-detection-works)
10. [Exit codes](#exit-codes)
11. [Testing](#testing)
12. [Troubleshooting](#troubleshooting)

---

## Architecture

```
src/
├── index.ts                  entrypoint: config -> lock -> run -> exit code
├── app.ts                    wires dependencies together for one run
├── exitCodes.ts              exit code constants and decision logic
├── shutdown.ts               SIGINT/SIGTERM handling (graceful stop)
├── config/env.ts             environment loading + validation (zod)
├── types/index.ts            shared types
├── api/
│   ├── httpClient.ts         fetch wrapper: timeout, retry/backoff, bearer auth
│   ├── schemas.ts            validation of the watch list payload
│   └── watchApi.ts           getWatchList(), reportCrawlStatus()
├── crawler/
│   ├── browser.ts            launch/close Chromium, create contexts
│   └── pageFetcher.ts        render a page and return its HTML
├── content/
│   ├── dateScrubber.ts       scrubs dates, clock times and relative timestamps
│   ├── normalizer.ts         extracts clean block text (or normalized HTML in strict mode)
│   ├── hasher.ts             SHA-256
│   └── pageContent.ts        normalize + hash
├── db/
│   ├── connection.ts         open SQLite via node:sqlite (WAL mode)
│   ├── migrations.ts         create tables
│   └── snapshotRepository.ts getSnapshot(), upsertSnapshot()
├── services/
│   ├── changeDetector.ts     hash comparison -> status
│   ├── watchProcessor.ts     process ONE item end to end
│   └── crawlRunner.ts        process all active items with concurrency
├── lock/runLock.ts           prevents two runs using the same DB at once
└── utils/                    logger, retry
```

Per item flow (each item is isolated; one failing URL never stops the others):

```
render page -> normalize -> hash -> load previous -> compare -> upsert SQLite -> POST status
      \______ any failure here becomes status ERROR ______/
```

The SQLite write happens **before** the status POST. If the POST itself fails, it is retried with
exponential backoff and then logged (and counted in `reportFailures` in the run summary).

---

## Prerequisites

| For | You need |
|---|---|
| Local run | Node.js **22.13+** (22 LTS, 24 or 26) and npm. SQLite is built into Node (`node:sqlite`), so there are **no native modules to compile** (no Visual Studio / Python / node-gyp needed on Windows) |
| Docker run | Docker 24+ (Docker Compose v2 optional) |

---

## Local setup

```bash
# 1. install dependencies
npm ci

# 2. download Chromium for Playwright (+ OS libraries on Linux)
npx playwright install --with-deps chromium

# 3. create your environment file and edit it
cp .env.example .env

# 4a. development (runs TypeScript directly)
npm run dev

# 4b. or production style
npm run build
npm start
```

Other scripts: `npm run typecheck`, `npm test`.

---

## Configuration

All settings come from environment variables (a `.env` file is loaded automatically when present).
The configuration is validated at startup and the process exits with code `1` and a clear message if
a value is invalid. Empty values (`KEY=`) are treated as "not set".

| Variable | Default | Description |
|---|---|---|
| `API_BASE_URL` | **required** | Base URL of the Web-Watch API (`<HOST>`), e.g. `https://watch.example.com` |
| `API_KEY` | _unset_ | If set, sent as `Authorization: Bearer <API_KEY>` |
| `API_TIMEOUT_MS` | `15000` | Timeout per API request |
| `API_MAX_RETRIES` | `3` | Retries (exponential backoff) on network errors, HTTP 5xx, 408, 429 |
| `APP_ENV` | `development` | Free-form label added to every log line |
| `LOG_LEVEL` | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` |
| `CRAWL_CONCURRENCY` | `3` | Pages crawled in parallel |
| `PAGE_TIMEOUT_MS` | `45000` | Navigation timeout per page |
| `CONTENT_SELECTOR` | _unset_ | CSS selector (e.g. `main`); when set only that element's HTML is compared |
| `USER_AGENT` | _unset_ | Custom browser user agent |
| `BROWSER_NO_SANDBOX` | `false` | Adds `--no-sandbox` to Chromium. Needed inside Docker (the image sets it to `true`) |
| `FIRST_RUN_STATUS` | `NO_CHANGES` | Status for a page with no stored version: `NO_CHANGES` or `CHANGE_DETECTED` |
| `CHANGE_DETECTION_MODE` | `smart` | `smart` (ignores date/time ticks and minor edits) or `strict` (exact normalized HTML hash) |
| `MAJOR_CHANGE_THRESHOLD` | `0.15` | Word-change ratio (`0 < x <= 1`) required to classify an edit as a major update |
| `MIN_CHANGED_WORDS` | `10` | Minimum changed words for a major update on normal-length pages |
| `MIN_ADDED_WORDS` | `15` | Minimum newly added words to report `CHANGE_DETECTED` even on large pages |
| `IGNORE_DATES_AND_TIMES` | `true` | Replace `<time>` elements, dates, clock times and relative timestamps (`5m ago`) before comparing |
| `IGNORE_SELECTORS` | _unset_ | Optional comma-separated CSS selectors to strip before comparing (e.g. `.clock,footer`) |
| `FAIL_ON_ITEM_ERROR` | `false` | `true` = exit code `1` if any URL ended with `ERROR` |
| `DB_PATH` | `./data/crawler.db` | SQLite file. In Docker: `/data/crawler.db` |
| `LOCK_PATH` | `<dir of DB_PATH>/crawler.lock` | Lock file preventing overlapping runs |
| `LOCK_STALE_MS` | `7200000` | A lock older than this (2 h) is treated as abandoned |

### API contract used

`GET /api/v1/web-watch` returns an array. Only `id`, `label`, `URL` and `isPaused` are used; other
fields (`lastRun`, `lastSeen`, `status`, ...) are ignored. Entries that fail validation are skipped and
counted in a warning log.

`POST /api/v1/web-watch/{id}/crawl` with `Content-Type: application/json`:

```json
{ "status": "CHANGE_DETECTED" }
```

---

## Docker

The image is based on the official Playwright image, so Chromium and all system libraries are included.
It is a multi-stage build, runs as the non-root `pwuser`, and executes one crawl then exits.

> **Version pairing:** the `playwright` version in `package.json` and `ARG PLAYWRIGHT_VERSION` in the
> `Dockerfile` must match. The build fails with a clear message if they drift. Update both together.

### Build

```bash
docker build -t web-crawler:latest .
```

### Run with plain Docker

```bash
docker run --rm --init --shm-size=1g \
  --env-file .env \
  -v crawler-data:/data \
  web-crawler:latest
```

### Run with Docker Compose

```bash
cp .env.example .env     # edit API_BASE_URL etc.
docker compose build
docker compose run --rm crawler
```

> **Networking:** inside the container `localhost` is the container itself. If the API runs on the Docker
> host use `API_BASE_URL=http://host.docker.internal:3000` (the compose file maps this name on Linux too),
> or use the API's real hostname.

`--shm-size=1g` (or `ipc: host`) is recommended because Chromium crashes with Docker's default 64 MB `/dev/shm`.

---

## Data persistence, backup and restore

The SQLite database lives in **`/data`**, which is declared as a Docker `VOLUME`:

- `docker-compose.yml` mounts the **named volume** `crawler-data` at `/data`.
- Stopping, removing (`docker rm`, `--rm`) or rebuilding the container **does not delete the data**.
- Only `docker compose down -v` or `docker volume rm crawler-data` removes it. Avoid these.

Even if you forget `-v`, Docker creates an anonymous volume for `/data`; you will not see your data
on the next run, so always pass the named volume (or a bind mount).

### Bind mount alternative (fixed host directory)

```bash
sudo mkdir -p /var/lib/web-crawler
# the container user is pwuser; check its UID and chown the directory to it
UID_PW=$(docker run --rm web-crawler:latest id -u pwuser)
sudo chown -R "$UID_PW":"$UID_PW" /var/lib/web-crawler

docker run --rm --init --shm-size=1g --env-file .env \
  -v /var/lib/web-crawler:/data web-crawler:latest
```

### Backup

Run when no crawl is in progress:

```bash
docker run --rm -v crawler-data:/data -v "$(pwd)":/backup busybox \
  tar czf /backup/crawler-data-$(date +%F).tgz -C /data .
```

### Restore

```bash
docker run --rm -v crawler-data:/data -v "$(pwd)":/backup busybox \
  sh -c "cd /data && tar xzf /backup/crawler-data-YYYY-MM-DD.tgz"
```

### Inspect the data

```bash
docker run --rm -v crawler-data:/data keinos/sqlite3 \
  sqlite3 /data/crawler.db "select watch_id, url, content_hash, updated_at from page_snapshots;"
```

### Table

```sql
page_snapshots(
  watch_id       TEXT PRIMARY KEY,  -- id from the API
  url            TEXT NOT NULL,
  content_hash   TEXT NOT NULL,     -- SHA-256 of the normalized content
  content        TEXT NOT NULL,     -- normalized text (or HTML in strict/legacy rows)
  content_format TEXT NOT NULL,     -- 'text' | 'html'
  first_seen_at  TEXT NOT NULL,
  updated_at     TEXT NOT NULL
)
```

---

## Jenkins integration

Scheduling is owned by Jenkins; the container simply runs once per build.

**Important points**

1. **Pin the job to one agent.** A Docker named volume lives on one Docker host. If the job runs on a
   different agent, it will start with an empty database (every page looks like a first run). Use a node
   label, or use a bind mount to a fixed path on a dedicated agent.
2. **Disable concurrent builds.** The app also has a lock file in the data volume as a second layer of
   protection (a second run exits with code `2`).
3. **Keep secrets out of the repo.** Store your `.env` content as a Jenkins "Secret file" credential.

### Sample `Jenkinsfile`

```groovy
pipeline {
  agent { label 'docker-crawler' }          // always the same agent -> same volume

  options {
    disableConcurrentBuilds()
    timeout(time: 1, unit: 'HOURS')
  }

  triggers { cron('H/30 * * * *') }          // every ~30 minutes

  environment { IMAGE = 'web-crawler:latest' }

  stages {
    stage('Checkout')    { steps { checkout scm } }
    stage('Build image') { steps { sh 'docker build -t $IMAGE .' } }
    stage('Crawl') {
      steps {
        withCredentials([file(credentialsId: 'web-crawler-env', variable: 'ENV_FILE')]) {
          script {
            int rc = sh(returnStatus: true, script: '''
              docker run --rm --init --shm-size=1g \
                --env-file "$ENV_FILE" \
                -v crawler-data:/data \
                $IMAGE
            ''')
            if (rc == 2)      { unstable('Skipped: another crawl run was active') }
            else if (rc != 0) { error("Crawler exited with code ${rc}") }
          }
        }
      }
    }
  }
}
```

To avoid rebuilding on every run, build and push the image from a separate pipeline and `docker pull` it here.

---

## Deploying to multiple environments

Use one env file per environment; the code is identical everywhere.

```
.env.dev        API_BASE_URL=https://watch-dev.example.com      APP_ENV=development
.env.staging    API_BASE_URL=https://watch-staging.example.com  APP_ENV=staging
.env.prod       API_BASE_URL=https://watch.example.com          APP_ENV=production   API_KEY=...
```

```bash
docker run --rm --init --shm-size=1g --env-file .env.prod -v crawler-data-prod:/data web-crawler:latest
```

Use a **separate volume per environment** (`crawler-data-dev`, `crawler-data-prod`, ...) so snapshots
never mix. Real `.env*` files are git-ignored and excluded from the Docker image.

---

## How change detection works

Modern pages contain constant noise (nonces, tracking scripts, live clocks, "5 mins ago" labels, CSS class hashes, view counters). Comparing raw HTML or exact hashes would report false changes on almost every run, so in the default `smart` mode:

1. **Render**: open the page in Chromium, wait for `domcontentloaded`, then wait (up to 15 s) for the
   network to go idle so single-page apps finish rendering. Sites that never go idle (ads, polling) are
   not an error; whatever has rendered by then is used.
2. **Extract & scrub**: parse HTML with `node-html-parser`, strip `<script>`, `<style>`, `<noscript>`,
   `<iframe>`, `<svg>`, `<template>`, and any `IGNORE_SELECTORS`, extract visible block-separated text
   (ignoring CSS class/attribute churn), and scrub `<time>` tags, dates, clock times, and relative
   timestamps when `IGNORE_DATES_AND_TIMES=true`.
3. **Fast-path hash**: compute SHA-256 of the normalized text. If it matches the stored hash, immediately
   report `NO_CHANGES`.
4. **Significance diff**: when the hash differs, run a line-and-word diff against the stored baseline:
   - Identical moved/reordered blocks are ignored.
   - **New additions** (at least `MIN_ADDED_WORDS` newly added words in new lines or expanded blocks)
     report `CHANGE_DETECTED` even on very large pages.
   - **Major updates** (word-change ratio >= `MAJOR_CHANGE_THRESHOLD` and enough changed words) report
     `CHANGE_DETECTED`.
   - **Minor updates** below both thresholds report `NO_CHANGES` **and preserve the previous baseline**
     so gradual edits accumulate across runs instead of drifting undetected.

Notes and tuning:

- A page that renders to **empty content** is reported as `ERROR` and the stored baseline is **not**
  overwritten (protects against bot-block pages or blank renders).
- If the stored URL for an `id` differs from the URL now returned by the API, the item is treated as a
  new baseline (`FIRST_RUN_STATUS`).
- Legacy `'html'` snapshots in SQLite are automatically converted to comparable text on the fly during the
  first run after upgrading so existing watches do not trigger false `CHANGE_DETECTED` alerts.
- Set `CHANGE_DETECTION_MODE=strict` to revert to exact normalized-HTML hash matching.
- Use `CONTENT_SELECTOR` (include) and `IGNORE_SELECTORS` (exclude) together to focus on the exact
  regions that matter.

---

## Exit codes

| Code | Meaning |
|---|---|
| `0` | Run completed. Per-URL failures were already reported to the API as `ERROR` and do **not** fail the job |
| `1` | Fatal failure (invalid env, DB error, browser cannot start, watch list API unreachable after retries), **or** any URL ended in `ERROR` while `FAIL_ON_ITEM_ERROR=true` |
| `2` | Skipped because another run holds the lock |
| `130` | Interrupted by SIGINT/SIGTERM (in-flight pages finish, remaining ones are skipped) |

A lock left behind by a hard kill (`SIGKILL`, host crash) is detected as abandoned when it belongs to the
same container host and its process is gone, or when it is older than `LOCK_STALE_MS`.

---

## Testing

```bash
npm test          # unit tests (vitest)
npm run typecheck # strict TypeScript, no emit
```

Covered: configuration validation, normalizer, hashing, change detection, retry/backoff, SQLite
repository (in-memory), run lock, per-item processing (first run, change, error, empty page, report
failure) and the run orchestration.

---

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `Invalid environment configuration` | A variable is missing or malformed; the message names it |
| `browserType.launch: Executable doesn't exist` (local) | Run `npx playwright install --with-deps chromium` |
| Chromium crashes / "Target closed" in Docker | Add `--shm-size=1g` (or `--ipc=host`); keep `BROWSER_NO_SANDBOX=true` |
| `ExperimentalWarning: SQLite is an experimental feature` in the logs | Harmless on some Node versions (`node:sqlite` is built in). Silence it with `NODE_NO_WARNINGS=1` if you like |
| `Cannot find module 'node:sqlite'` | Node is older than 22.13. Upgrade Node (`nvm install 22`) |
| `ECONNREFUSED localhost:...` in Docker | `localhost` is the container; use `host.docker.internal` or the real hostname |
| Every page is `NO_CHANGES` after moving the Jenkins job | Different agent = different volume = empty DB. Pin the job to one agent |
| Exit code `2` repeatedly | A previous run is stuck or was hard-killed; delete `/data/crawler.lock` or wait for `LOCK_STALE_MS` |
| Many `ERROR` statuses with timeouts | Increase `PAGE_TIMEOUT_MS`, lower `CRAWL_CONCURRENCY`, or check the site blocks bots |
| `permission denied` on `/data` with a bind mount | `chown` the host directory to the container's `pwuser` UID |
| False `CHANGE_DETECTED` on a busy site | Set `CONTENT_SELECTOR` to the stable content region |
