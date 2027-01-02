# --- Build stage ---
FROM node:22-alpine AS builder
WORKDIR /app

# Puppeteer's own Chrome is built for glibc and cannot run on Alpine; the
# runtime stages install Alpine's chromium instead (see below).
ENV PUPPETEER_SKIP_DOWNLOAD=true

COPY package*.json ./
RUN npm install

COPY . .
RUN NODE_OPTIONS=--max-old-space-size=4096 npm run prepare && NODE_OPTIONS=--max-old-space-size=4096 npm run build && npm prune --omit=dev

# --- Development stage ---
# Source is mounted via volume at runtime — do not COPY . here.
# npm install runs at container startup (not build time) so native binaries
# are always resolved for linux/arm64-musl, never inherited from the Mac host.
FROM node:22-alpine AS development
WORKDIR /app

# Headless Chrome for the PDF and map engines. Alpine's build, because
# Puppeteer's bundled Chrome is glibc-only. mesa-egl is the software WebGL
# the map engine renders with (this chromium has no SwiftShader). The fonts
# give rendered pages real glyphs instead of empty boxes.
RUN apk add --no-cache chromium mesa-egl nss freetype harfbuzz ca-certificates ttf-freefont font-noto
ENV PUPPETEER_SKIP_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser

ENV NODE_ENV=development

EXPOSE 5173

CMD ["sh", "-c", "npm install && npm run dev -- --host 0.0.0.0"]

# --- Backfill stage ---
# Kept above the production stage: builds without a --target use the last
# stage, so production must stay last.
# One-off data jobs run from source with tsx (scripts/), which the production
# stage prunes away. Built and run by .github/workflows/backfill-addresses.yml;
# svelte-kit sync generates the tsconfig paths tsx resolves $lib through.
FROM node:22-alpine AS backfill
WORKDIR /app
ENV PUPPETEER_SKIP_DOWNLOAD=true

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run prepare

CMD ["npx", "tsx", "scripts/backfill-addresses.ts"]

# --- Import worker stage ---
# Runs one contact import as a Kubernetes Job (see functions.service.ts). Only the
# function's own code and dependencies, no app and no Chromium. Kept above the
# production stage, which must stay last.
FROM node:22-alpine AS import-worker
LABEL org.opencontainers.image.source="https://github.com/joeldesante/turfbuilder"
WORKDIR /app
COPY functions/packages/imports/import-contacts/package*.json ./
RUN npm ci --omit=dev
COPY functions/packages/imports/import-contacts/ ./
# The contact export Job runs from the same image; its packages are among the ones above.
COPY functions/packages/exports/export-contacts/*.js ./export-contacts/
USER 1000
CMD ["node", "run-job.js"]

# --- Production stage ---
FROM node:22-alpine AS production
WORKDIR /app

# Headless Chrome for the PDF and map engines. Alpine's build, because
# Puppeteer's bundled Chrome is glibc-only. mesa-egl is the software WebGL
# the map engine renders with (this chromium has no SwiftShader). The fonts
# give rendered pages real glyphs instead of empty boxes.
RUN apk add --no-cache chromium mesa-egl nss freetype harfbuzz ca-certificates ttf-freefont font-noto
ENV PUPPETEER_SKIP_DOWNLOAD=true \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser

COPY --from=builder /app/build ./build
COPY --from=builder /app/node_modules ./node_modules
COPY migrations ./migrations
COPY package.json package-lock.json* ./
COPY policies.toml ./policies.toml

ENV HOST=0.0.0.0
ENV PORT=3000
ENV NODE_ENV=production

EXPOSE 3000

CMD ["node", "build"]
