// Same normalizer used by gcr-api-clean's import-legacy-menus.js, kept
// identical on purpose — a name that matches for the menu importer should
// match here too.
function normName(s) {
  return (s || '')
    .toLowerCase()
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/\s*&\s*/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(llc|inc|co|the)\b/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function hasContent(v) {
  if (v == null) return false;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'string') return v.trim().length > 3;
  if (typeof v === 'boolean') return v === true;
  return true;
}

module.exports = { normName, hasContent };
