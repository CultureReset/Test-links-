// ─── Legacy Supabase source registry ─────────────────────────────────────────
// One entry per legacy project. Deliberately does NOT include "dealorship" —
// confirmed to hold nothing of value for this reconciliation.
//
// Each source needs its own URL/KEY pair as env vars (see .env.example).
// A source with no env vars set is simply reported as "not configured" —
// never an error, since not every deployment needs every source connected.
//
// `identity` describes the ONE table used for /reconcile matching (the
// business/entity table — the only one it's meaningful to match by name or
// place_id). `tables` lists EVERY table in that project confirmed to hold
// data during the initial manual audit (information_schema census, not a
// guess) — each one gets a real GET /source/:key/table/:name/raw endpoint via
// server.js, not just the identity table. Row counts are last-known from
// that audit, not live — Supabase's REST API doesn't expose row counts
// without reading the table, which /source/:key/table/:name/raw does live.

const { createClient } = require('@supabase/supabase-js');

const SOURCE_DEFS = {
  gcr: {
    label: 'gulf coast radar',
    urlEnv: 'LEGACY_GCR_URL', keyEnv: 'LEGACY_GCR_KEY',
    identity: { table: 'entity', nameCol: 'name', placeCol: null, select: 'id, name, entity_subtype' },
    tables: [
      'entity', 'entity_photos', 'entity_tags', 'entity_hours', 'entity_events',
      'entity_qna', 'entity_sections', 'entity_specials', 'entity_features',
      'entity_perfect_for', 'menu_items', 'menu_sections', 'drink_items',
      'drink_sections', 'happy_hour_items', 'happy_hour_sections',
      'business_highlights', 'business_media', 'customers',
      'tripswipe_business_settings', 'gcr_faqs', 'gcr_page_views', 'page_views',
      'section_bullets', 'section_cards', 'section_groups', 'section_hours',
      'section_items', 'section_location', 'section_photos', 'section_reviews',
      'section_rich_text', 'notifications', 'sms_log', 'sms_campaigns',
      'staff', 'requirements', 'pricing_items', 'policies', 'locations',
      'meeting_points', 'fleet_items', 'addons', 'site_pages', 'seo_meta_tags',
      'update_links', 'messaging_settings', 'ai_settings',
    ],
  },
  launchgcr: {
    label: 'launch gcr',
    urlEnv: 'LEGACY_LAUNCHGCR_URL', keyEnv: 'LEGACY_LAUNCHGCR_KEY',
    identity: { table: 'entity', nameCol: 'name', placeCol: null, select: 'id, name, entity_subtype' },
    tables: [
      'entity', 'entity_tags', 'entity_sections', 'entity_events', 'entity_photos',
      'entity_menu_items', 'entity_specials', 'entity_happy_hours', 'entity_features',
      'entity_perfect_for', 'section_items', 'section_bullets', 'section_groups',
      'gcr_menu_items', 'menu_sections', 'drink_sections', 'points_config',
    ],
  },
  gcrbiz: {
    label: "CultureReset's Project (gcr_businesses)",
    urlEnv: 'LEGACY_CULTURERESET_URL', keyEnv: 'LEGACY_CULTURERESET_KEY',
    identity: {
      table: 'gcr_businesses', nameCol: 'name', placeCol: 'place_id',
      select: 'id, name, place_id, category, description, menu, photos, events, has_happy_hour',
    },
    tables: [
      'gcr_businesses', 'products', 'phone_calls', 'scraper_logs',
      'admin_settings', 'usage_records', 'admin_activity_log', 'users',
      'notification_templates', 'businesses', 'unified_leads', 'activities',
      'contacts', 'tasks', 'profile_analytics',
    ],
  },
  profiles: {
    label: 'profiles (businesses)',
    urlEnv: 'LEGACY_PROFILES_URL', keyEnv: 'LEGACY_PROFILES_KEY',
    identity: {
      table: 'businesses', nameCol: 'name', placeCol: null,
      select: 'site_id, name, type, gcr_category, gcr_description, gcr_tags',
      // Real tenants and dev/test rows are mixed in this project — excluded
      // before any matching/reporting so junk never pollutes the counts.
      excludeNamePattern: /^(agent test business|test biz|test pizza shop|cybercheck platform)$/i,
    },
    tables: [
      'businesses', 'page_views', 'menu_items', 'page_events', 'reviews',
      'site_content', 'tourist_saves', 'events', 'specials', 'sms_log',
      'business_highlights', 'media', 'services', 'notifications',
      'module_manifest', 'gcr_menu_items', 'bookings', 'customers',
      'business_media', 'users', 'apps', 'waivers', 'fleet_types',
      'tourist_setup_questions', 'connections', 'site_apps', 'fleet_items',
      'sms_campaigns', 'rental_pricing', 'site_pages', 'rental_addons',
      'faqs', 'menu_subcategories', 'sales_leads', 'tourist_profiles',
      'messages', 'platform_config', 'rental_time_slots', 'tourist_groups',
      'site_data_store', 'staff', 'locations', 'tourist_group_members',
      'tourist_itineraries', 'tourist_group_invites', 'app_settings',
      'menu_categories', 'seo_meta_tags', 'coupons', 'robots_config',
      'availability_blocks', 'conversions', 'rental_group_rates',
      'platform_settings', 'blackout_dates', 'sitemap_config', 'messaging_settings',
    ],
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
