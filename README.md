# gcr-data-reconciliation

A small, standalone, **read-only** API. It never writes to any database —
its only job is to connect to every legacy GCR Supabase project, match their
data against the live `entity` table in cyber check, and report exactly
what's there and whether it already exists in production.

This exists so that reconciliation doesn't require gcr-api-clean to
permanently depend on five extra databases. Run this on demand, read the
report, decide what's worth importing — then use a small, targeted,
insert-only importer (same pattern as `import-legacy-menus.js` in
gcr-api-clean) for anything actually worth pulling in.

## Sources

| key | project | matched by |
|---|---|---|
| `gcr` | gulf coast radar | name only (no place_id column) |
| `launchgcr` | launch gcr | name only |
| `gcrbiz` | CultureReset's Project (`gcr_businesses` table) | `place_id` first, name fallback |
| `profiles` | profiles (`businesses` table) | name only; dev/test rows auto-excluded |

`dealorship` is intentionally not included — confirmed to hold nothing of
value here.

Every source is optional. Leave a source's env vars unset and it's reported
as "not configured" — nothing errors.

## Setup

```bash
npm install
cp .env.example .env   # fill in the URL/key pairs you want connected
npm start
```

Every request except `/health` requires `Authorization: Bearer <RECONCILE_API_TOKEN>`.

## Endpoints

- `GET /health` — no auth, just confirms the service is up
- `GET /sources` — which legacy projects are configured vs. missing credentials
- `GET /reconcile` — the main endpoint. Matches every row in every configured
  source against cyber check by `google_place_id` first, normalized business
  name second. Returns, per source: total rows, how many matched (and how),
  how many didn't, samples of unmatched/ambiguous names, and a census of
  which fields actually carry content (description, photos, menu, etc.) —
  so it's clear what's worth pulling in, not just whether a name matches.
  - `?only=gcrbiz,profiles` — restrict to specific sources
- `GET /source/:key/raw?limit=50` — raw rows from that source's configured
  table, for manual spot-checking
- `GET /source/:key/tables` — best-effort full table + row-count list for
  that project. **This only works if the project has a Postgres function
  named `exec_sql_readonly(query text)` exposed to its service role** —
  Supabase's REST API (PostgREST) doesn't expose `information_schema` by
  default, so a fresh project won't have this until one is added. Without
  it, this endpoint returns a 501 explaining exactly that, plus a pointer to
  `/source/:key/raw` as the fallback. (The full table-by-table audit across
  all legacy projects was already done manually via direct SQL access
  during initial discovery — this endpoint is for repeating that check
  later without needing that access again.)

## Deploying

Set as a Vercel project pointed at this repo; `vercel.json` is already
configured. Set all the env vars from `.env.example` in the Vercel project
settings.

## Safety

- Every database connection is read-only in intent — nothing in this
  codebase issues an `insert`, `update`, or `delete`.
- Requires a bearer token on every route except `/health` — refuses to boot
  the check if `RECONCILE_API_TOKEN` isn't set, rather than running open.
- A source with missing credentials is skipped, never a hard error.

## API boundaries

The Express entry point exposes a health check, source inventory and table inspection, and a reconciliation report. [lib/sources.js](lib/sources.js) defines which legacy projects and tables the reader knows about. [lib/normalize.js](lib/normalize.js) and [lib/reconcile.js](lib/reconcile.js) normalize and compare the returned rows.

Use `GET /health` to check the HTTP process. Source and reconciliation requests require the configured bearer token and only work for sources with usable environment configuration. This API reports differences for review. Applying any reconciliation is a separate operation.
