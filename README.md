# Test-links-

A small read-only API (package name `gcr-data-reconciliation`) that compares the old Gulf Coast Radar databases with the live one. The repo name does not describe it: it does not test links.

## What it is

An on-demand report tool. It connects to each legacy Supabase project, matches their business rows against the live `entity` table in the "cyber check" database, and reports what already exists, what is missing, and which fields carry real content. The idea is to look at the report first, then import only what is worth keeping with a small insert-only importer elsewhere. Nothing in `server.js` or `lib/` writes to a database.

## How it works

- `server.js` (Express 4, exports `app`, listens on `PORT` or 3000 when run directly). `vercel.json` deploys it as a Vercel Node function.
- Every route except `/health` needs `Authorization: Bearer <token>`; if `RECONCILE_API_TOKEN` is unset the API answers 503.
- Routes: `/health`, `/sources`, `/source/:key/tables`, `/source/:key/table/:table/raw`, `/reconcile` (with `?only=` to pick sources). The old README mentions `/source/:key/raw`, which the code no longer has.
- `lib/sources.js` defines the sources from environment variables: `gcr` (gulf coast radar), `launchgcr`, `gcrbiz` (`gcr_businesses` table) and `profiles` (`businesses` table), plus the live destination. A source with no variables is reported as "not configured".
- `lib/reconcile.js` matches by Google place id first and normalized name second (`lib/normalize.js`); `lib/fetchAll.js` pages through rows.
- `/source/:key/tables` needs an `exec_sql_readonly` SQL function on the source project.

## Run it

```sh
npm install
cp .env.example .env     # fill in the pairs you want connected
npm start                # http://localhost:3000
curl -H "Authorization: Bearer $RECONCILE_API_TOKEN" localhost:3000/reconcile
```

Environment variable names (see `.env.example`): `GCR_SUPABASE_URL`, `GCR_SUPABASE_SERVICE_KEY`, `RECONCILE_API_TOKEN`, `LEGACY_GCR_URL`, `LEGACY_GCR_KEY`, `LEGACY_LAUNCHGCR_URL`, `LEGACY_LAUNCHGCR_KEY`, `LEGACY_CULTURERESET_URL`, `LEGACY_CULTURERESET_KEY`, `LEGACY_PROFILES_URL`, `LEGACY_PROFILES_KEY`, and optionally `PORT`. Not run here.

## Status

In use as a small, complete one-purpose data-migration helper, badly named; `gcr-data-reconciliation` would describe it better.

## Where it fits

```mermaid
flowchart LR
  U[Operator with bearer token] --> R[Test-links- server.js<br/>/reconcile]
  R -->|read only| L1[(Legacy: gulf coast radar)]
  R -->|read only| L2[(Legacy: launch gcr)]
  R -->|read only| L3[(Legacy: gcr_businesses, profiles)]
  R -->|read only| LIVE[(Live: cyber check entity table)]
  R --> REP[Match report]
  REP -.-> API[gcr-api-clean import-legacy-menus.js pattern]
```

## Related repos

- `gcr-api-clean`: the live API; this tool exists so it need not depend on the legacy databases, and follows the pattern of its `import-legacy-menus.js`.
- `live-gcr-` and `cybercheck-links-`: still point at the legacy projects this tool reads.
