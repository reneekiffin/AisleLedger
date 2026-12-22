/**
 * The server side of syncing, as the sync engine sees it: read the changes
 * after a point in the feed, and write a batch of changes.
 *
 * Kept this small on purpose — it is the only place that knows the server is
 * Supabase, and the engine is tested against a stand-in with the same shape.
 */
export function createSupabaseRemote(supabase, userId) {
  return {
    /** @returns rows of { tbl, id, data, deleted, updated_at }, oldest first */
    async pull(cursor, limit) {
      const { data, error } = await supabase.rpc('pull_changes', {
        p_since: cursor?.ts ?? null,
        p_tbl: cursor?.tbl ?? null,
        p_id: cursor?.id ?? null,
        p_limit: limit,
      })
      if (error) throw error
      return data ?? []
    },

    async push(rows) {
      const { error } = await supabase.from('planner_rows').upsert(
        rows.map((row) => ({
          user_id: userId,
          tbl: row.tbl,
          id: row.id,
          data: row.deleted ? {} : row.data,
          deleted: Boolean(row.deleted),
        })),
        { onConflict: 'user_id,tbl,id' },
      )
      if (error) throw error
    },
  }
}
