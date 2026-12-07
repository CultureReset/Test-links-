# Test-links- (gcr-data-reconciliation)

**What it is.** A small standalone Node/Express API (package name `gcr-data-reconciliation`, 1.0.0) built to compare the data in several old Gulf Coast Radar (GCR) Supabase projects with the live CyberCheck `entity` table. The repo is named "Test-links-" but contains nothing about links.

**What it does.** For each configured legacy Supabase project it reads the business/identity table and tries to match every row to the live `entity` table, first by Google place id (where the source has one) and then by a normalized business name. It reports how many rows matched, how many did not, which fields carry real content, and lets you browse raw rows. The code never inserts, updates or deletes.

**Status.** Working small tool, committed in two commits on 2026-07-26 and untouched since. I did not run it (it needs live Supabase credentials).

## Where it fits

It sits next to the GCR and CyberCheck repos (for example `gcr-api-clean`, whose `import-legacy-menus.js` it says it shares a name normalizer with). It is a one-time data-cleanup helper for moving legacy GCR data into the live CyberCheck database. It does not touch Ghost, approvals, SMS or Paperclip.

## How it works

1. `server.js` (Express) adds a bearer-token check on every route except `/health`. If `RECONCILE_API_TOKEN` is unset it answers 503 and refuses to serve.
2. `lib/sources.js` holds `SOURCE_DEFS`: four legacy projects, each with a URL/key env pair, one "identity" table (the table used for matching) and the list of tables found in a manual audit. Sources without both env vars are reported as "not configured". `destinationClient()` builds the client for the live CyberCheck database.
3. `GET /reconcile` calls `lib/reconcile.js` `reconcileAll`: it loads every live `entity` row (slug, name, `google_place_id`) into two indexes, then for each source reads the identity table (`lib/fetchAll.js` pages 1,000 rows at a time) and counts matches by place id, by unique name, by ambiguous name, and no match. It also counts non-empty values per column (`lib/normalize.js` `hasContent`). Names are normalized by `normName` (lowercase, punctuation stripped, "llc", "inc", "co", "the" removed).
4. `GET /source/:key/tables` returns live row counts for the known tables. `GET /source/:key/table/:table/raw?limit=N` returns raw rows, but only for tables on that source's known list (max 1,000 rows).

| Source key | Project | Identity table | Matched by |
|---|---|---|---|
| `gcr` | gulf coast radar | `entity` | name |
| `launchgcr` | launch gcr | `entity` | name |
| `gcrbiz` | "CultureReset's Project" | `gcr_businesses` | place_id, then name |
| `profiles` | profiles | `businesses` | name (test rows like "Test Biz" are excluded) |

A fifth project, "dealorship", is deliberately left out (code comment: it holds nothing of value).

## What's inside

| Path | Contents |
|---|---|
| `server.js` | Express app, auth middleware, 5 routes: `/health`, `/sources`, `/reconcile`, `/source/:key/tables`, `/source/:key/table/:table/raw` |
| `lib/sources.js` | source registry (about 45, 17, 15 and 55 known tables per source) and Supabase client setup |
| `lib/reconcile.js` | matching and reporting |
| `lib/normalize.js`, `lib/fetchAll.js` | name normalizer and paged reader |
| `vercel.json` | deploys `server.js` with `@vercel/node`, all routes to it |
| `.env.example` | variable names only |
| `package.json` | dependencies `express`, `@supabase/supabase-js`; scripts `start` and `dev` both run `node server.js` |

## Run / deploy

```bash
npm install
cp .env.example .env     # fill in the pairs you want
npm start                # port from PORT, default 3000
```

Env var names: `GCR_SUPABASE_URL`, `GCR_SUPABASE_SERVICE_KEY` (the older names `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` also work), `RECONCILE_API_TOKEN`, `LEGACY_GCR_URL`/`LEGACY_GCR_KEY`, `LEGACY_LAUNCHGCR_URL`/`LEGACY_LAUNCHGCR_KEY`, `LEGACY_CULTURERESET_URL`/`LEGACY_CULTURERESET_KEY`, `LEGACY_PROFILES_URL`/`LEGACY_PROFILES_KEY`, `PORT`. Call with `Authorization: Bearer <RECONCILE_API_TOKEN>`. Deploy as a Vercel project. There are no tests.

## Last month

No commits since 2026-11-07. The full history is two commits on 2026-07-26: the read-only reconciliation API for legacy GCR Supabase projects, then "wire up every populated table per source, not just the identity table". Other remote branches (not read): `claude/repo-code-analysis-y4n1k7`, `docs/product-readme`, `docs/repository-readme-overview`.

## Gaps and risks

- The old README said `/source/:key/tables` needs a Postgres function `exec_sql_readonly`. The code no longer does that; it counts rows on a hard-coded table list. This README follows the code.
- The table lists are hard-coded from a one-time audit and can go stale.
- Uses service-role Supabase keys and exposes raw business data behind one shared bearer token (compared with plain string equality). No rate limiting.
- `/raw` fetches the whole table before slicing to `limit`, which is slow on large tables.
- No tests. No secrets committed; `.env.example` holds names only.
