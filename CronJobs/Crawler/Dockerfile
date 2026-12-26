# Keep PLAYWRIGHT_VERSION identical to the "playwright" version pinned in package.json.
# The base image ships Chromium + system libraries for exactly that version.
ARG PLAYWRIGHT_VERSION=1.66.1
# Note: the app needs Node >= 22.13 (built-in node:sqlite); the Playwright base image's Node must satisfy this.

# ---------- build stage ----------
FROM mcr.microsoft.com/playwright:v${PLAYWRIGHT_VERSION}-noble AS build
ARG PLAYWRIGHT_VERSION
WORKDIR /app

ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

COPY package.json package-lock.json ./
RUN npm ci

# Fail the build early if package.json and the base image drift apart.
RUN node -e "const v=require('./node_modules/playwright/package.json').version; if (v !== process.env.PLAYWRIGHT_VERSION) { console.error('playwright ' + v + ' does not match base image ' + process.env.PLAYWRIGHT_VERSION); process.exit(1); }"

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# ---------- runtime stage ----------
FROM mcr.microsoft.com/playwright:v${PLAYWRIGHT_VERSION}-noble AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    DB_PATH=/data/crawler.db \
    BROWSER_NO_SANDBOX=true

COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist

# /data holds the SQLite DB (and lock file). Declared as a VOLUME so the data
# outlives the container; mount a named volume or host directory here.
RUN mkdir -p /data && chown -R pwuser:pwuser /data /app
VOLUME ["/data"]

USER pwuser

# Run-once job: crawl everything, then exit with a meaningful exit code.
CMD ["node", "dist/index.js"]
