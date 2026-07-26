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

// GET /sources — which legacy projects are wired up vs. missing env vars,
// plus every table connected for each (not just the identity table).
app.get('/sources', (req, res) => {
  const { ready, notConfigured } = configuredSources();
  res.json({
    configured: ready.map(r => ({
      key: r.key,
      label: r.cfg.label,
      identity_table: r.cfg.identity.table,
      tables: r.cfg.tables,
    })),
    not_configured: notConfigured.map(nc => ({ ...nc, tables: SOURCE_DEFS[nc.key]?.tables || [] })),
  });
});

// GET /source/:key/tables — the known table list for that project (from the
// manual audit at build time) with a LIVE row count for each, fetched right
// now. This is the "every table connected" endpoint — every table listed
// here has a real, working GET /source/:key/table/:name/raw next to it.
app.get('/source/:key/tables', async (req, res) => {
  const { key } = req.params;
  const { ready } = configuredSources([key]);
  const found = ready.find(r => r.key === key);
  if (!found) return res.status(404).json({ error: `Source "${key}" not found or not configured. See GET /sources.` });

  const results = [];
  for (const table of found.cfg.tables) {
    try {
      const { count, error } = await found.client.from(table).select('*', { count: 'exact', head: true });
      if (error) throw error;
      results.push({ table, live_row_count: count });
    } catch (err) {
      results.push({ table, error: err.message });
    }
  }
  res.json({ source: key, label: found.cfg.label, identity_table: found.cfg.identity.table, tables: results });
});

// GET /source/:key/table/:table/raw?limit=50 — raw rows from ANY table in
// that source's connected list (not just the identity table). Rejects any
// table name not in the known list, since select('*') on an arbitrary
// caller-supplied table name would otherwise let a request read anything
// in the project regardless of what this API was meant to expose.
app.get('/source/:key/table/:table/raw', async (req, res) => {
  const { key, table } = req.params;
  const { ready } = configuredSources([key]);
  const found = ready.find(r => r.key === key);
  if (!found) return res.status(404).json({ error: `Source "${key}" not found or not configured. See GET /sources.` });
  if (!found.cfg.tables.includes(table)) {
    return res.status(404).json({ error: `"${table}" isn't in this source's connected table list.`, available: found.cfg.tables });
  }

  const limit = Math.min(parseInt(req.query.limit, 10) || 50, 1000);
  try {
    const rows = await fetchAll(found.client, table, '*');
    res.json({ source: key, label: found.cfg.label, table, total: rows.length, rows: rows.slice(0, limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /reconcile?only=gcrbiz,profiles — matches every row in each source's
// IDENTITY table (the one business/entity table it makes sense to match by
// name or place_id) against cyber check. The other connected tables
// (photos, tags, menus, etc.) aren't matched here — they're per-row detail
// tied to the identity table by its own key, browsable via /table/:name/raw.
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
