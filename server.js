const express = require('express');
const { reconcileAll } = require('./lib/reconcile');
const { fetchAll } = require('./lib/fetchAll');
const { configuredSources, SOURCE_DEFS } = require('./lib/sources');

const app = express();

// Simple shared-secret auth — this API can read business descriptions and
// content across every legacy project, so it isn't left open. Set
// RECONCILE_API_TOKEN and pass it as `Authorization: Bearer <token>`.
app.use((req, res, next) => {
  if (req.path === '/health') return next();
  const token = process.env.RECONCILE_API_TOKEN;
  if (!token) return res.status(503).json({ error: 'RECONCILE_API_TOKEN not set — refusing to run rather than allow an unprotected endpoint.' });
  const header = req.headers.authorization || '';
  if (header !== `Bearer ${token}`) return res.status(401).json({ error: 'Invalid or missing Authorization bearer token.' });
  next();
});

app.get('/health', (req, res) => res.json({ ok: true }));

// GET /sources — which legacy projects are wired up vs. missing env vars.
// Never touches a database — pure env-var introspection.
app.get('/sources', (req, res) => {
  const { ready, notConfigured } = configuredSources();
  res.json({
    configured: ready.map(r => ({ key: r.key, label: r.cfg.label })),
    not_configured: notConfigured,
  });
});

// GET /source/:key/tables — every table in that legacy project with a row
// count, regardless of what it's named. This is the "don't miss anything"
// endpoint: it does not assume the table is called "entity" or anything else.
app.get('/source/:key/tables', async (req, res) => {
  const { key } = req.params;
  const { ready } = configuredSources([key]);
  const found = ready.find(r => r.key === key);
  if (!found) return res.status(404).json({ error: `Source "${key}" not found or not configured. See GET /sources.` });

  try {
    const { data, error } = await found.client.rpc('exec_sql_readonly', {
      query: `select table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) c from public.%I', table_name), false, true, '')))[1]::text::int as rows
              from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by rows desc nulls last`,
    });
    if (error) throw error;
    res.json({ source: key, label: found.cfg.label, tables: data });
  } catch (err) {
    // Most Supabase projects don't have a generic SQL-exec RPC exposed to the
    // API — that's expected, not a bug. Tell the caller plainly instead of a
    // raw stack trace, and point at the one table this API already knows how
    // to read directly.
    res.status(501).json({
      error: 'This project has no exec_sql_readonly RPC exposed, so a full table list isn\'t available over the API.',
      detail: err.message,
      fallback: `Use GET /source/${key}/raw to read the one table this API is configured for (${found.cfg.table}), or query the project directly via the Supabase SQL editor / MCP for a full table census.`,
    });
  }
});

// GET /source/:key/raw?limit=50 — raw rows from that source's configured
// business table, for manual inspection. Read-only, paginated internally.
app.get('/source/:key/raw', async (req, res) => {
  const { key } = req.params;
  const { ready } = configuredSources([key]);
  const found = ready.find(r => r.key === key);
  if (!found) return res.status(404).json({ error: `Source "${key}" not found or not configured. See GET /sources.` });

  const limit = Math.min(parseInt(req.query.limit, 10) || 50, 1000);
  try {
    const rows = await fetchAll(found.client, found.cfg.table, found.cfg.select);
    res.json({ source: key, label: found.cfg.label, table: found.cfg.table, total: rows.length, rows: rows.slice(0, limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /reconcile?only=gcrbiz,profiles — the main endpoint. Matches every row
// in every configured legacy source against cyber check by google_place_id
// first, normalized name second. Read-only.
app.get('/reconcile', async (req, res) => {
  const only = req.query.only ? String(req.query.only).split(',').map(s => s.trim()).filter(Boolean) : null;
  try {
    const report = await reconcileAll(only);
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => console.log(`gcr-data-reconciliation listening on :${PORT}`));
}

module.exports = app;
