# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Writing Style

- Do not use emojis anywhere in documentation, markdown files, or code comments.

## Commits and Pull Requests

Every commit message and PR title starts with `TB-<ticket number>: ` (TB = TurfBuilder, the number is the GitHub issue), followed by one sentence:

```
TB-194: Fix CI and run tests on pull requests before merging
```

- Open an issue first if there isn't one. Branches are named `<number>-<slug>`, e.g. `194-fix-ci-tests-on-prs`
- Always branch from `staging` and open pull requests into `staging`, never from or into `main`. `staging` is the integration branch; `main` only receives staging when releasing. Update first: `git fetch origin && git switch -c <number>-<slug> --no-track origin/staging`. `--no-track` matters: without it the new branch's upstream is `origin/staging`, and `git push` refuses (or, forced, would push onto staging). Publish with `git push -u origin HEAD`, which creates `origin/<number>-<slug>` and makes that the upstream
- No other prefixes (`feat:`, `fix:`, ...)
- Enforced locally by `.githooks/commit-msg` (`npm install` sets `core.hooksPath` to `.githooks`) and on pull requests by the required "Commit Format" check (`.github/workflows/commit-format.yml`). Merge commits are exempt

## Commands

```bash
# Development
npm run dev              # SvelteKit dev server (Vite)
npm run build            # Production build
npm run preview          # Preview production build

# Testing
npm run test             # All tests (unit + component; e2e is bypassed, see Testing)
npm run test:unit        # Vitest (unit + component tests, incl. test:unit:mocks)
npm run test:unit:mocks  # Component specs that use vi.mock(), one process each
npm run test:watch       # Vitest interactive watch mode
npm run test:ui          # Vitest browser UI

# Run a single test file
npx vitest run src/path/to/Component.svelte.spec.ts

# Linting & type checking
npm run lint             # ESLint
npm run format           # Prettier
npm run check            # svelte-check (type checking)

# Storybook
npm run storybook        # Storybook dev server
```

## Tech Stack

- **Framework:** SvelteKit 5 with Svelte 5 runes, TypeScript strict mode
- **Database:** PostgreSQL + PostGIS (geospatial), accessed via `pg` driver
- **Auth:** better-auth (sessions, org membership) + custom RBAC + PostgreSQL RLS
- **Migrations:** node-pg-migrate SQL files in `migrations/`, run by `npm run migrate` and automatically before each deploy (`.github/workflows/deploy.yml`). First installs run `npm run migrate`, then `npm run setup`
- **Maps:** MapLibre GL + @geoman-io/maplibre-geoman-free
- **Styling:** Tailwind CSS 4
- **UI primitives:** Bits UI + Phosphor Svelte icons
- **Tables:** @tanstack/table-core
- **Validation:** Zod + zod-empty
- **Toasts:** svelte-sonner, through the `Toaster` component in the root layout
- **Object storage:** DigitalOcean Spaces (S3 API) via `@aws-sdk/client-s3`, for location photos and generated PDFs
- **PDF generation:** Puppeteer (headless Chromium) + Handlebars templates; MapLibre renders static maps in the same browser
- **Observability:** OpenTelemetry traces and logs to any OTLP endpoint (optional, set in the infra dashboard); structured JSON logs via pino (`$lib/server/logger`), never `console.*` in server code
- **Product analytics:** optional, behind an adapter (`$lib/server/analytics`, `$lib/client/analytics`); PostHog or off, chosen in the infra dashboard

## Environment Variables

Required in `.env`:

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL connection string. Default points to the Docker Compose container. |
| `BETTER_AUTH_SECRET` | Secret key for encrypting session cookies and sensitive auth data. Changing it invalidates all active sessions. Generate a new value for any non-local environment. |

Optional:

| Variable | Description |
|----------|-------------|
| `SPACES_ACCESS_KEY_ID` / `SPACES_SECRET_ACCESS_KEY` | Object storage credentials. Endpoint, region, and bucket are system settings (`spaces.*`), never env vars. Without them, photo uploads and PDF generation report that storage is not set up. |
| `APP_ENV` | Deployment environment (`development`, `staging`, `production`), stamped on every log line as `env`. Set in `.k8s/*.yaml`; unset means `development`. |
| `POD_NAME` / `NODE_NAME` | The pod and node name, set from the k8s downward API in `.k8s/*.yaml` and stamped on every log line as `pod` and `node`. Inside a cluster without them `pod` falls back to `HOSTNAME`; outside k8s neither is logged. |
| `LOG_LEVEL` | Minimum log level (`trace` to `fatal`). Defaults to `info`. |
| `LOG_METRICS_INTERVAL_MS` | Period of the process metrics line (CPU, memory, event loop, pools). Defaults to 30000; 0 turns it off. |
| `LOG_SLOW_QUERY_MS` | Queries and connection waits slower than this are logged as warnings. Defaults to 500. |
| `MAINTENANCE_MODE` | `true` puts the whole app into maintenance mode: `hooks.server.ts` answers every request with a 503 page (`MAINTENANCE` in `error-codes.ts`) before any database access, so nothing is read or written. Restart after changing it; use it while running a data migration. |
| `GIT_SHA` | Commit of the running build, shown on `/infra/system`. |
| `PUPPETEER_EXECUTABLE_PATH` | Chromium binary for Puppeteer. The Docker images set it to Alpine's `/usr/bin/chromium-browser` (Puppeteer's bundled Chrome is glibc-only); outside Docker, leave it unset and Puppeteer uses its own download. |

## Architecture Overview

This is a multi-tenant canvassing platform. All data is scoped to an `organization_id`. Two separate user audiences share the same codebase:

- **Volunteers** access `/o/[org_slug]/` — map view, survey submission
- **Staff (organizers)** access `/o/[org_slug]/s/` — manage turfs, surveys, responses, users, settings
- **Plugins** extend both surfaces at `/o/[org_slug]/s/plugins/[slug]/` and `/o/[org_slug]/plugins/[slug]/`

### Request lifecycle

1. `src/hooks.server.ts` resolves `locals.user` (from better-auth session) and `locals.organization` (org membership + resolved RBAC permissions) on every request
2. `/o/[org_slug]/+layout.server.ts` guards require `locals.user` + `locals.organization`
3. `/o/[org_slug]/s/+layout.server.ts` additionally requires `locals.organization.role` (staff), loads `activePlugins`
4. Route `+page.server.ts` / API handlers run queries inside `withOrgTransaction`, which sets PostgreSQL `app.current_org_id` for RLS
5. Route `+page.svelte` files are thin shells — all UI lives in `$pages` story components

### Database schemas

- `auth.*` — managed by better-auth: `user`, `session`, `account`, `organization`, `member`, `invitation`
- `public.*` — app tables: `turf`, `survey`, `response`, `location`, `plugin_installation`, `permission_role`, `permission_role_entry`
- `universe.*` — entities (people, addresses, contacts), buckets, lists, turfs, and `list_document` (generated list PDFs). Universe tables name the org column `org_id`, not `organization_id`
- **Locations are contacts at addresses.** A location is a `business` contact (`universe.org_contact`, name in `metadata`, kinds in `$lib/shared/contact-types`) pointing at an address entity (`universe.org_address`, S42 fields). Pages and the API keep the flat fields (`address_line_1`, `address_line_2`, `city`, `state_or_region`, `postal_code`, `country_code`); `$lib/shared/utils/location-address` maps them onto the address columns and `$lib/server/services/contact-columns.ts` maps them back in SQL. Current reads use the `universe.v_contacts` view (current contact at its current address, tentative suggestions hidden). `universe.org_location` and `v_locations` are retired: nothing reads or writes the table, and the view is gone

### Entity versioning

Universe entities (locations, people, organizations) are versioned: every update closes the current version (`valid_to = now()`) and inserts a new row. Never edit a version row in place.

Lists snapshot the entity versions that exist when they are created (`list_entry.record_id`, with `record_source` `org_person` or `org_contact`), and turfs are cut from lists with those same versions (`turf_location.contact_id`). A contact only names its address entity, so location entries and turf doors also record the address version (`address_id`, required). After creation, nothing about a list or its turfs changes when an entity is edited, moved, re-imported, or deleted. List- and turf-scoped queries join the recorded contact and address versions, never the current ones, and never filter on `valid_to`. Current-version reads (`valid_to IS NULL`, or `v_contacts`) belong to entity pages, the data browser, and building new lists. The one exception: a volunteer's own tentative addition, which they may still correct, moves its door to the corrected version.

### RBAC model

Permissions are resolved at request time by `resolveOrgPermissions()` and stored in `locals.organization.permissions`. A user can have permissions granted directly or via named roles. Owners (`org.role.is_owner === true`) bypass all checks. Always use `can()` — never raw table checks.

---

## Pages and Components

All pages and components must be defined in the `/stories` directory and they must be valid storybook stories. These components and pages can then be referenced in the application itself later.

All new components must have tests associated with them.

### Stories Directory Layout

```
src/stories/
  components/       ← reusable UI primitives
    actions/
    data-display/
    data-inputs/
    feedback/
    layout/
  pages/            ← full page templates (imported by route +page.svelte files)
    auth/
    invite/
    join/
    orgs/
    settings/
    survey/
    system/         ← legacy namespace; prefer descriptive names for new pages
```

Each component needs three files: `ComponentName.svelte`, `ComponentName.stories.svelte`, `ComponentName.svelte.spec.ts`.

### Path Aliases

Always use these aliases instead of relative paths:

| Alias | Resolves to |
|-------|-------------|
| `$components` | `src/stories/components` |
| `$pages` | `src/stories/pages` |
| `$config` | `src/config` |
| `$plugins` | `src/plugins` |

### Route File Convention

Route files (`+page.svelte`, `+layout.svelte`) must be thin shells — they import and render a page component from `$pages`, passing server data as props. All UI and logic belongs in the stories page component.

**Correct pattern:**
```svelte
<!-- src/routes/some/route/+page.svelte -->
<script lang="ts">
  import MyPage from '$pages/some/MyPage.svelte';
  const { data } = $props();
</script>
<MyPage {...data} />
```

Route files may define async event handlers (e.g. fetch calls + `invalidateAll()`) and pass them as callback props to the page component. This is the preferred pattern over SvelteKit form actions.

Use `+page@.svelte` to break out of a parent layout (e.g. full-screen map pages that should not render the staff sidebar).

### Toasts

Show transient messages (errors, confirmations) with `toast` from `svelte-sonner`; the `Toaster` in `src/routes/+layout.svelte` displays them, so pages never mount their own.

```ts
import { toast } from 'svelte-sonner';
toast.error('The PDF could not be generated.');
```

- Messages must be safe to show a user: never pass a raw exception or server error through. Write the message, or use one the server wrote for users (such as a list document's `error`)
- In component tests the root layout is absent: `render(Toaster)` alongside the component and assert with `page.getByText(...)` (toasts use `aria-live`, not `role="alert"`); call `toast.dismiss()` in `afterEach`

---

## Route Architecture

- **Volunteer-facing:** `/o/[org_slug]/` — canvassers; map, survey submission
- **Staff-facing:** `/o/[org_slug]/s/` — organizers; turfs, surveys, data, users, settings
- **Plugin pages (staff):** `/o/[org_slug]/s/plugins/[plugin_slug]/[...path]`
- **Plugin pages (volunteer):** `/o/[org_slug]/plugins/[plugin_slug]/[...path]`
- **Versioned API:** `/api/v1/`, laid out as `src/routes/api/v1/README.md` describes: collections are nested under their parent (`/api/v1/lists/[list_id]/documents`, `/api/v1/organizations/[organization_id]/...`), single resources are flat (`/api/v1/documents/[document_id]`). Outside `/o/[org_slug]`, so hooks do not resolve `locals.organization` and no layout guard runs. Each handler checks access itself (see `$lib/server/list-access.ts`): a flat URL carries no org id, so the handler finds which of the caller's orgs holds the row (RLS hides it from the others) and answers 404 when none does. Every endpoint lives here: there is no `+server.ts` outside `src/routes/api`, so no `/o/[org_slug]/s/api/`, none under the canvasser map (`/o/[org_slug]/map/[id]`), and photos are uploaded and shown through `/api/v1/organizations/[organization_id]/photo-uploads` and `/api/v1/photos/[...key]`; canvassers call `/api/v1/turfs/[turf_id]/...` and `/api/v1/doors/[door_id]/...`
- **All API lives in `/api/v1`:** there is no v2 and no `api/+server.ts` inside page routes. Handlers stay thin (`requireUser`, `parseId`, `parseBody` with a Zod schema, one service call). Page loads call services directly; everything else fetches `/api/v1` through `$lib/client/api`. Extend an existing endpoint rather than versioning it
- **Global utilities:** `/join` (turf code entry), `/orgs` (org picker), `/orgs/create`, `/invite/[token]`
- **Infrastructure:** `/infra/` — overview, metrics, organizations, users, admins, audit log, settings and email templates, system health, migrations (requires infra permissions). Admins also get a floating quick menu (`InfraQuickMenu`) on every other page
- `/auth/**` — managed by better-auth; do not modify

### Layout Guards

**Org layout** (`/o/[org_slug]/+layout.server.ts`): requires `locals.user` and `locals.organization`.

**Staff layout** (`/o/[org_slug]/s/+layout.server.ts`): additionally requires `locals.organization.role` (403 if absent), loads `activePlugins`.

Standard guard pattern:
```ts
if (!locals.user) throw redirect(303, '/auth/signin');
if (!locals.organization) throw redirect(303, '/orgs');
if (!locals.organization.role) throw error(403, 'Forbidden');
```

---

## Database Patterns

### Only services touch the database

Routes, `hooks.server.ts`, plugins, stories and `$lib/client` never import `$lib/server/database` or `pg` and never write SQL; they call a service in `$lib/server/services`. Public service functions take `userId` plus ids, check access, and open their own transaction (`surveys.service.ts` is the reference). Functions that take a `PoolClient` (`contacts.service`, `addresses.service`, `query...Page`) are internal to services. ESLint enforces this with no exceptions. See `src/routes/api/v1/README.md`.

### Inside services: `withOrgTransaction`

Use `withOrgTransaction` for all org-scoped queries. It begins a transaction, sets `app.current_org_id` for Row-Level Security, and handles commit/rollback automatically.

```ts
import { withOrgTransaction } from '$lib/server/database';

return withOrgTransaction(locals.organization!.id, async (client) => {
  const result = await client.query(
    `SELECT ... WHERE organization_id = $1`,
    [locals.organization!.id]
  );
  return { data: result.rows };
});
```

### When to use `POOL.connect()` directly

Only use `POOL.connect()` for queries that don't require RLS scoping (e.g. looking up an org by slug before `locals.organization` is set). Always release in a `finally` block.

```ts
const client = await POOL.connect();
try {
  const result = await client.query(`SELECT ... WHERE organization_id = $1`, [locals.organization!.id]);
} finally {
  client.release();
}
```

### Rules

- Use `POOL` for all application queries
- Use `AUTH_POOL` only when querying `auth.*` tables directly (it sets `search_path=auth`)
- Always use parameterized queries — never string interpolation
- Every query touching `survey`, `turf`, or any org-scoped table must include `AND organization_id = $N`
- Defense in depth: both the application-layer `organization_id` filter AND PostgreSQL RLS via `app.current_org_id` are required

---

## Permissions

Use `can()` from `$lib/auth-helpers` for all permission checks.

```ts
import { can } from '$lib/auth-helpers';
if (!can(locals.organization, 'survey', 'create')) throw error(403, 'Forbidden');
```

- Owners (`org.role.is_owner === true`) bypass all permission checks
- Staff guard (any role = staff access): check `locals.organization?.role` exists
- Permission keys use dot notation: `resource.action`
- Outside `/o/[org_slug]` (the `/api/v1` routes) `locals.organization` is not set, so `can()` has nothing to read. Use `canOrg(client, userId, orgId, key)` from `$lib/server/permissions` inside `withOrgTransaction`, as `requireListAccess()` does

### Organization permission keys

| Key | Description |
|-----|-------------|
| `system.access` | Access the staff dashboard (`/s/`) |
| `canvass.use` | Canvass in the field |
| `turf.read/create/update/delete` | Manage turfs |
| `location.read/create/update/delete` | Manage org-private locations |
| `survey.read/create/update/delete` | Manage surveys |
| `response.read/delete` | View and delete canvassing responses |
| `member.read/invite/update/delete` | Manage org members and invite links |
| `role.read/create/update/delete` | Manage permission roles |
| `plugin.manage` | Install and configure plugins |

### Infrastructure permissions

Resolved by `resolveInfraPermissions()` from `$lib/server/permissions`. Required for all `/infra/` routes.

| Key | Description |
|-----|-------------|
| `access` | Access the infra dashboard |
| `users.manage` | Manage users and grant or revoke infrastructure roles |
| `users.impersonate` | Sign in as another user |
| `orgs.manage` | Suspend, delete, restore, and transfer organizations; remove members |
| `settings.manage` | Manage system settings and email templates, read the email log, run migrations |
| `audit.read` | Read the infra audit log |

Services check access themselves with `requireInfraPermission(userId, key)` (403 when missing); `hooks.server.ts` resolves `locals.infrastructure.permissions` once per request. Every infra change calls `audit()`. Full guide: `docs/guides/infrastructure.md`.

Platform tables (no org RLS, on the schema spec's `RLS_EXEMPT` list): `activity_event`, `user_activity_day`, `infra_audit_log`, `email_log`. Orgs and users have soft-delete or suspension columns on `auth.organization` (`suspended_at`, `deleted_at`) and `auth.user` (`deleted_at`).

---

## Schema Management

Schema changes are node-pg-migrate SQL files in `migrations/`, applied in filename order, one transaction per file, before each deploy. Create one with `npm run migrate:create <name>` and apply it locally with `npm run migrate`. Never edit or rename a migration that has been merged: environments record applied files by name. A new migration should fail loudly rather than tolerate objects that already exist (the first ten files were moved from `setup-schema.ts` and are safe to rerun; that is the exception).

- **First install:** `npm run migrate`, then `npm run setup` (`scripts/setup.ts`). It saves `base_url` and `application_name`, creates the first admin with a verified email, and gives them every infrastructure permission. It asks for what is missing in a terminal; elsewhere pass flags and `--password-stdin` (`npm run setup -- --help`). The spec is `scripts/setup.spec.ts`
- **Contacts cutover (#237):** `20261109120000000_contacts-cutover` refuses to run while any `org_location` version has no contact. Before deploying it, put the app in maintenance mode (`MAINTENANCE_MODE=true`), run `scripts/backfill-addresses.ts --apply`, then deploy (which migrates) and turn maintenance mode off
- The app has no setup or migration page. While the database is not migrated, not set up, or unreachable, every request answers 503 with a plain page for the matching code in `src/lib/shared/registries/error-codes.ts`

### System Settings

Runtime configuration is stored in the `system_setting` table and managed at `/infra/settings`. The list of settings, their labels, validators, and defaults lives in `$lib/shared/registries/system-settings.ts`; the settings page and `PATCH /api/v1/system-settings` both read it, so add a setting there.

| Key | Description |
|-----|-------------|
| `base_url` | Public URL of the instance. Used for auth callbacks. |
| `application_name` | Display name shown in the UI and page title. |
| `html.header_content` | Raw HTML injected into `<head>` on every page (e.g. analytics scripts). |
| `links.analytics_url` / `links.tracing_url` / `links.custom` | External tool links shown in the infra sidebar and quick menu. |
| `activity.retention_days` | Days of activity history kept; 0 keeps everything. |
| `spaces.endpoint` | Object storage endpoint, e.g. `https://nyc3.digitaloceanspaces.com`. |
| `spaces.region` | Object storage region, e.g. `nyc3`. Empty means `us-east-1`. |
| `spaces.bucket` | Bucket for location photos and generated PDFs. |
| `analytics.provider` | `none` (default) or `posthog`. Off loads no analytics code in the server or browser. |
| `analytics.posthog.host` / `analytics.posthog.token` | PostHog ingestion address and public project token (`phc_...`). |
| `telemetry.traces_endpoint` / `telemetry.logs_endpoint` | OTLP over HTTP endpoints. Empty turns each export off. Auth headers come from `OTEL_EXPORTER_OTLP_TRACES_HEADERS` and `OTEL_EXPORTER_OTLP_LOGS_HEADERS`, never the database. For PostHog Logs: endpoint `<host>/i/v1/logs`, header `Authorization=Bearer <project token>`. |

Analytics and telemetry settings apply without a restart: every request reads them and the app reconfigures only when they change. They are kept out of `locals.config`, which is sent to every browser.

**Important:** `base_url` is read at auth instance startup. After saving a new value, restart the pods for it to take effect:
```bash
kubectl rollout restart deployment/turfbuilder-production -n turfbuilder
```

---

## List Documents (PDFs)

Staff generate a printable PDF of a location list (master list, turf checkout sheet, one page per turf with numbered maps) from the list page. Full guide: `docs/guides/list-documents.md`; API: `docs/api/documents.md`.

- **Flow:** `POST /api/v1/lists/[list_id]/documents` inserts a `pending` row in `universe.list_document`, soft-deletes the list's earlier documents (`deleted_at`, `superseded_by`), and starts `generateListDocument()` in the background (not awaited). The client (`$lib/client/list-document.ts`) polls `GET /api/v1/documents/[id]` and follows the presigned download link. `DELETE /api/v1/documents/[id]` soft-deletes.
- **Rendering:** `list-document.service.ts` loads data (every query filtered by `org_id`), draws all maps with one `openMapRenderer()` browser, fills the Handlebars template, prints with `generatePDF()`, uploads with `uploadObject()`. At most two Chromes per document.
- **Failure:** generation fails after `GENERATION_TIMEOUT_MS` (90s, under the client's 2 minute wait). On failure the documents it superseded are restored. Only `ListDocumentError` messages (and a storage-not-configured message) are stored in `error` and shown; everything else becomes a generic message and the real error is logged.
- **Template:** `src/lib/server/services/templates/list-document.html`, imported with `?raw`. Rules: inline styles only (no `<style>`, no `@page`); the outer layout table provides page margins; each turf is `<section style="break-before: page;">` with its heading in a repeating `<thead>`; the footer logo must be an `<img>` with a `data:` URI (inline `<svg>` in a fixed footer prints on page 1 only); no network resources; escaped `{{...}}` only; notes as Handlebars comments (`{{!-- --}}`), never HTML comments. Style: readability first (near-black, 8.5pt minimum, serif tables), then minimal ink (no fills, black and gray); no small all-caps labels.
- **Storage key:** `orgs/{org_id}/lists/{list_id}/documents/{document_id}.pdf` (from `listDocumentKey()`). Files are never hard-deleted by the app (retention: #174).
- **Chromium:** Docker images install Alpine `chromium` + `mesa-egl` + fonts. Containers run as root, so Chrome runs with `--no-sandbox` (moving to a worker: #181). Map tiles come from `tiles.openfreemap.org` at render time.

---

## Server Helpers

Small server-side helpers (a pure function, a response builder, an env flag check) go in `src/lib/server/utils/`, each with a `.spec.ts` beside it. Do not add loose files to the `src/lib/server/` root; that is for services, data access and infrastructure modules.

---

## Logging

Server code logs through `logger` from `$lib/server/logger` (pino, JSON on stdout), never `console.*`. Logs go to an aggregator and are used to find the cause of CPU spikes, memory spikes and other hard-to-trace problems, and they must never expose tenant data.

- **Log ids, counts, sizes and durations.** `organizationId`, `documentId`, `rowCount`, `durationMs`. Never names, emails, addresses, subjects, survey answers, URLs with values, or request bodies.
- **Errors go under `err`**: `logger.error({ err, organizationId }, 'What was being attempted and what happens next')`. The serializer drops database `detail` (it quotes row values), masks quoted values and emails in messages, and keeps only safe Postgres fields (`code`, `table`, `constraint`).
- **Validation failures use `zodIssues(error)`**, which keeps paths and codes and drops received values.
- **Request lines log the route pattern** (`/o/[org_slug]/s/turfs/[id]`), never the URL, because URLs carry org slugs, invite tokens and turf codes.
- Every line carries `env` (`APP_ENV`), and `trace_id` and `span_id` when OpenTelemetry is running. The logger works without OpenTelemetry.
- Already logged: one access line per request, a process metrics line every 30s, slow queries and connection waits, Chrome launches and closes with the live count, list document runs (phase timings, sizes, memory), storage uploads, mail sends, migrations, and import batches.
- Scripts in `scripts/` are CLI tools and print to the console on purpose.

## Product Analytics

Analytics is optional (this is open-source software and many installs will not use it), so nothing calls PostHog directly. Server code records events through the adapter, and the provider is chosen by the `analytics.*` settings:

```ts
import { analytics } from '$lib/server/analytics';
analytics.capture(userId, 'survey_deleted', { survey_id: surveyId }); // never awaited
```

- **Fire and forget.** `capture` and `captureException` never throw and are never awaited; a slow or down provider must not touch a request.
- **Ids and counts only**, as for logs. No names, emails, addresses, typed text, or URLs. Exceptions are scrubbed by the adapter.
- **Browser:** `$lib/client/analytics` starts PostHog only when it is on, with autocapture, session recording, automatic pageviews and exception autocapture off. `sanitizeEvent` swaps every URL for the route pattern and drops referrers and titles. Users are identified by id only, and nothing is tracked while an admin impersonates.
- **A new provider** implements `AnalyticsProvider` (`$lib/server/analytics/types.ts`), is loaded with a dynamic import in `configureAnalytics`, and gets an option in the `analytics.provider` setting.

---

## Plugin System

Plugins extend the platform with org-specific features. They are defined in `src/plugins/` and installed per-org via the `plugin_installation` table.

### Defining a plugin

Create `src/plugins/<slug>/index.ts` exporting a `PluginManifest`:

```ts
import type { PluginManifest } from '$plugins/types';

export const manifest: PluginManifest = {
  slug: 'my-plugin',
  name: 'My Plugin',
  description: '...',
  version: '1.0.0',
  navEntries: (orgSlug) => [{ label: 'My Plugin', href: `/o/${orgSlug}/s/plugins/my-plugin` }],
  pages: { index: StaffPage },        // staff-facing pages keyed by path segment
  volunteerPages: { index: VolPage }, // volunteer-facing pages
  serverLoad: async (path, event) => ({ ... }),
  apiHandlers: { 'GET:status': async (ctx) => ({ ... }) },
  hooks: {
    onTurfCreated: async (ctx, turf) => { ... },
    onSurveySubmitted: async (ctx, response) => { ... },
  },
};
```

Register the plugin in `src/plugins/registry.ts`.

### Plugin context

`PluginContext` provides `orgId`, `userId`, `userRole`, and `config`. It has no database handle: plugins read and change data through the services in `$lib/server/services`, like routes. Plugin API handlers are served at `/api/v1/organizations/[organization_id]/plugins/[slug]/api/[...path]`.

### Firing hooks

```ts
import { fireHook } from '$lib/server/hooks';
await fireHook('onTurfCreated', locals.organization!.id, locals.user!.id, locals.organization!.role, turf);
```

`fireHook` uses `Promise.allSettled` — plugin failures do not crash the request.

---

## Testing

### Test file placement

- Component tests: `src/stories/**/*.svelte.spec.ts` — run in a real Chromium browser via Playwright
- Server/logic tests: `src/**/*.spec.ts` (excluding `*.svelte.spec.ts`) — run in Node

### Component test pattern

```ts
import { render } from 'vitest-browser-svelte';
import { expect, test } from 'vitest';
import MyComponent from './MyComponent.svelte';

test('renders label', async () => {
  const { getByRole } = render(MyComponent, { props: { label: 'Hello' } });
  await expect.element(getByRole('button', { name: 'Hello' })).toBeVisible();
});
```

- Query priority: `getByRole` > `getByLabelText` > `getByPlaceholder` > `getByText` > `querySelector`
- All assertions must be `await expect.element(...)` (browser assertions are async)
- For context testing use `{ props, context }` form of `render()`
- `expect.requireAssertions: true` is enforced globally — every test must call `expect()`
- Test utilities and fixture components live in `src/stories/components/__tests__/`
- A component spec that calls `vi.mock()` must be added to `mockingSpecs` in `vite.config.ts`. Those specs run in the `client-mocks` project, one Vitest process per file (`scripts/test-mocking-specs.mjs`): browser-mode mocks are shared Playwright routes, and two files mocking the same module in one run crash it ("Route is already handled!")
- Mock constructors (anything called with `new`) with `vi.fn(function () { ... })`, never an arrow function
- Failure screenshots are off (`screenshotFailures: false`); don't turn them back on, they fill the disk
- Absent elements: use `.not.toBeInTheDocument()`; `.not.toBeVisible()` fails when the element doesn't exist

### E2E tests

**E2E is bypassed for now. Do not run it.** The suite needs more computing resources than the available machines have, so the `test:e2e` npm script was removed and the e2e jobs in `.github/workflows/test.yml` only run from a manual `workflow_dispatch`; they no longer gate pull requests. Do not run `npx playwright test` locally, and do not add e2e back to the merge gate without deciding that on purpose. The specs in `e2e/` are kept and several still fail (buckets, canvass, invites, members, surveys, data). The notes below describe how the suite works for whoever brings it back.

- `npx playwright test` (formerly `npm run test:e2e`) rebuilds the stack from `docker-compose.test.yml` from scratch (Postgres, the dev frontend, NATS, and an `adobe/s3mock` stand-in for Spaces), so stop the dev stack first: both use ports 5173 and 5432
- The `setup` project runs `npm run migrate` and `npm run setup` against `E2E_DATABASE_URL`; the app answers 503 until it has, so the Playwright web server waits on `/robots.txt`
- Projects in `playwright.config.ts`: `setup` runs first; `schema`, `auth`, and `list-documents` depend on it
- `e2e/helpers.ts`: `gotoHydrated()` waits for `document.body.dataset.hydrated`; `signInAsAdmin()` signs in as the account `npm run setup` creates (`test@example.com` / `Password123`)
- Staff pages require a verified email and tests cannot receive mail, so specs that visit `/o/[slug]/s/...` set `email_verified = true` for the user in the database first
- Tests talk to the database directly (`E2E_DATABASE_URL` in `.env.test`) to seed data and check results
- The schema spec fails any org-scoped table (`organization_id` or `org_id`) without forced row-level security and a policy, unless it is in the reviewed `RLS_EXEMPT` list
- `auth.spec.ts` › "signing in again is bypassed once a session exists" is parked with `test.fixme` until #179 decides the behavior
- CI (`.github/workflows/test.yml`) runs type check, server tests, and component tests on every pull request into `staging` or `main`, before the merge; e2e runs only from a manual dispatch
- CI splits e2e across six shard jobs (`--shard=N/6`, `E2E_SHARDED=1`), each with its own stack, plus one job for `e2e/instance.spec.ts` (tests that change instance-wide settings and must run alone); "E2E Tests" merges their blob reports into one HTML report and fails if any of them did. Locally the instance tests run as `setup`'s teardown, after everything else. Every test makes its own org (`e2e/fixtures/world.ts`), so the config is `fullyParallel`; a file whose tests depend on each other uses `test.describe.configure({ mode: 'serial' })`

---

## Svelte 5 Runes

Use Svelte 5 runes syntax throughout — not Svelte 4 stores for local state.

```ts
const { foo, bar } = $props();        // props
let count = $state(0);                 // reactive state
let double = $derived(count * 2);     // derived value
$effect(() => { /* side effect */ }); // effects
```

---

## Forms

Use the `Form` class from `$lib/client/formstorm/form.svelte.ts` for Zod-backed form state.

```ts
import { Form } from '$lib/client/formstorm/form.svelte.ts';
import { z } from 'zod';

const schema = z.object({ name: z.string().min(1) });
const form = new Form(schema, async (values) => { await save(values.name); }, { name: 'Initial' });

// Reactive getters: form.values, form.errors, form.touched, form.dirty, form.submitting, form.valid, form.errorMessage
// Methods: form.submit(), form.touch(field), form.validate(), form.reset(), form.setFieldError(field, msg), form.clearFieldError(field)
```

`Form` initializes values from the Zod schema via `zod-empty` and validates on submit.
