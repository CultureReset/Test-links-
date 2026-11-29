# gcr-data-reconciliation

> **Where this fits:** a one-off, read-only data tool from July 2026 for deciding which legacy Gulf Coast Radar records are worth importing into the live `cyber check` database that `gcr-api-clean` serves. It is an operator utility, not something a business owner or the Ghost box uses. (Repo name: `Test-links-`.)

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
- `GET /source/:key/tables` — live row counts for every table this API knows holds data in that project (listed in `lib/sources.js`: 46 for gulf coast radar, 16 for launch gcr, 15 for CultureReset's Project, 55 for profiles).
- `GET /source/:key/table/:table/raw?limit=50` — raw rows from any of those tables, for manual spot-checking. The table name is checked against the known list before any query runs, so it cannot read an arbitrary table.

`/reconcile` still matches only each source's one identity table; the other tables are per-row detail you browse with `raw`. (The older `/source/:key/raw` route and the `exec_sql_readonly` requirement are gone.)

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
