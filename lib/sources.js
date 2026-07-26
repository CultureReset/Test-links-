// ─── Legacy Supabase source registry ─────────────────────────────────────────
// One entry per legacy project. Deliberately does NOT include "dealorship" —
// confirmed to hold nothing of value for this reconciliation.
//
// Each source needs its own URL/KEY pair as env vars (see .env.example).
// A source with no env vars set is simply reported as "not configured" —
// never an error, since not every deployment needs every source connected.

const { createClient } = require('@supabase/supabase-js');

const SOURCE_DEFS = {
  gcr: {
    label: 'gulf coast radar',
    urlEnv: 'LEGACY_GCR_URL', keyEnv: 'LEGACY_GCR_KEY',
    table: 'entity', nameCol: 'name', placeCol: null,
    select: 'id, name, entity_subtype',
  },
  launchgcr: {
    label: 'launch gcr',
    urlEnv: 'LEGACY_LAUNCHGCR_URL', keyEnv: 'LEGACY_LAUNCHGCR_KEY',
    table: 'entity', nameCol: 'name', placeCol: null,
    select: 'id, name, entity_subtype',
  },
  gcrbiz: {
    label: "CultureReset's Project (gcr_businesses)",
    urlEnv: 'LEGACY_CULTURERESET_URL', keyEnv: 'LEGACY_CULTURERESET_KEY',
    table: 'gcr_businesses', nameCol: 'name', placeCol: 'place_id',
    select: 'id, name, place_id, category, description, menu, photos, events, has_happy_hour',
  },
  profiles: {
    label: 'profiles (businesses)',
    urlEnv: 'LEGACY_PROFILES_URL', keyEnv: 'LEGACY_PROFILES_KEY',
    table: 'businesses', nameCol: 'name', placeCol: null,
    select: 'site_id, name, type, gcr_category, gcr_description, gcr_tags',
    // Real tenants and dev/test rows are mixed in this project — excluded
    // before any matching/reporting so junk never pollutes the counts.
    excludeNamePattern: /^(agent test business|test biz|test pizza shop|cybercheck platform)$/i,
  },
};

function destinationClient() {
  const url = (process.env.GCR_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const key = (process.env.GCR_SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_KEY || '').trim();
  if (!url || !key) throw new Error('Missing GCR_SUPABASE_URL / GCR_SUPABASE_SERVICE_KEY (destination — cyber check).');
  return createClient(url, key);
}

// Returns { key, cfg, client } for every source that has both env vars set.
// Sources missing credentials are returned separately so callers can report
// "not configured" instead of silently omitting them.
function configuredSources(only) {
  const ready = [], notConfigured = [];
  for (const [key, cfg] of Object.entries(SOURCE_DEFS)) {
    if (only && only.length && !only.includes(key)) continue;
    const url = (process.env[cfg.urlEnv] || '').trim();
    const svcKey = (process.env[cfg.keyEnv] || '').trim();
    if (!url || !svcKey) { notConfigured.push({ key, label: cfg.label, missing: `${cfg.urlEnv}/${cfg.keyEnv}` }); continue; }
    ready.push({ key, cfg, client: createClient(url, svcKey) });
  }
  return { ready, notConfigured };
}

module.exports = { SOURCE_DEFS, destinationClient, configuredSources };
