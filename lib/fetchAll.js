// Paginated read — Supabase caps a single request at 1000 rows regardless of
// what's asked for, so anything that might exceed that has to page through.
async function fetchAll(client, table, select) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client.from(table).select(select).range(from, from + 999);
    if (error) throw new Error(`${table} read failed: ${error.message}`);
    if (!data?.length) break;
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows;
}

module.exports = { fetchAll };
