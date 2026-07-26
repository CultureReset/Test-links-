// ─── Core reconciliation logic ───────────────────────────────────────────────
// READ-ONLY. Nothing in this file writes to any database, ever. It only
// answers: "for every row in every legacy source, does it already exist in
// cyber check, and what content does it carry?"

const { fetchAll } = require('./fetchAll');
const { normName, hasContent } = require('./normalize');
const { destinationClient, configuredSources } = require('./sources');

async function loadDestinationIndex() {
  const dest = destinationClient();
  const entities = await fetchAll(dest, 'entity', 'slug, name, google_place_id');
  const byPlaceId = new Map();
  const byName = new Map();
  for (const e of entities) {
    if (e.google_place_id) byPlaceId.set(e.google_place_id, e.slug);
    const k = normName(e.name);
    if (!k) continue;
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(e.slug);
  }
  return { entityCount: entities.length, byPlaceId, byName };
}

async function reconcileOneSource(key, cfg, client, destIndex) {
  const id = cfg.identity;
  let rows = await fetchAll(client, id.table, id.select);

  let excludedJunk = 0;
  if (id.excludeNamePattern) {
    const before = rows.length;
    rows = rows.filter(r => !id.excludeNamePattern.test((r[id.nameCol] || '').trim()));
    excludedJunk = before - rows.length;
  }

  const counts = { by_place_id: 0, by_name_single: 0, by_name_ambiguous: 0, no_match: 0 };
  const noMatchSample = [], ambiguousSample = [];
  const contentFields = {};

  for (const row of rows) {
    let matchType = null;

    if (id.placeCol && row[id.placeCol] && destIndex.byPlaceId.has(row[id.placeCol])) {
      matchType = 'place_id';
    } else {
      const candidates = destIndex.byName.get(normName(row[id.nameCol])) || [];
      if (candidates.length === 1) matchType = 'name_single';
      else if (candidates.length > 1) matchType = 'name_ambiguous';
    }

    if (matchType === 'place_id') counts.by_place_id++;
    else if (matchType === 'name_single') counts.by_name_single++;
    else if (matchType === 'name_ambiguous') { counts.by_name_ambiguous++; if (ambiguousSample.length < 10) ambiguousSample.push(row[id.nameCol]); }
    else { counts.no_match++; if (noMatchSample.length < 10) noMatchSample.push(row[id.nameCol]); }

    for (const field of Object.keys(row)) {
      if ([id.nameCol, id.placeCol, 'id', 'site_id', 'entity_slug'].includes(field)) continue;
      if (!contentFields[field]) contentFields[field] = 0;
      if (hasContent(row[field])) contentFields[field]++;
    }
  }

  return {
    label: cfg.label,
    identity_table: id.table,
    other_tables_available: (cfg.tables || []).filter(t => t !== id.table),
    total_rows: rows.length,
    excluded_as_junk: excludedJunk,
    matched_by_place_id: counts.by_place_id,
    matched_by_name: counts.by_name_single,
    ambiguous_name_matches: counts.by_name_ambiguous,
    no_match: counts.no_match,
    no_match_sample: noMatchSample,
    ambiguous_sample: ambiguousSample,
    content_field_counts: contentFields,
  };
}

// only: optional array of source keys to restrict to (e.g. ['gcrbiz'])
async function reconcileAll(only) {
  const destIndex = await loadDestinationIndex();
  const { ready, notConfigured } = configuredSources(only);

  const sources = {};
  for (const nc of notConfigured) sources[nc.key] = { label: nc.label, skipped: true, reason: `${nc.missing} not set` };

  for (const { key, cfg, client } of ready) {
    try {
      sources[key] = await reconcileOneSource(key, cfg, client, destIndex);
    } catch (err) {
      sources[key] = { label: cfg.label, error: err.message };
    }
  }

  return {
    generated_note: 'read-only reconciliation, no writes performed',
    destination_entity_count: destIndex.entityCount,
    sources,
  };
}

module.exports = { reconcileAll, loadDestinationIndex, reconcileOneSource };
