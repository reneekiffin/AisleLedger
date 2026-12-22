import Dexie from 'dexie'
import { db, WEDDING_TABLES } from '../db/db'

/**
 * Account syncing.
 *
 * The app stays local-first: every screen still reads and writes IndexedDB
 * through db/repo.js and never waits on the network. This module sits beside
 * that and reconciles the device with the signed-in person's copy on the
 * server, so the same planner shows up on their phone and their laptop.
 *
 * How it decides what changed, without touching repo.js at all:
 *
 *   For every record the server has agreed on, we keep a "shadow" — a copy of
 *   that agreed version. Comparing a record with its shadow tells us:
 *
 *     record differs from shadow   -> edited here, not sent yet
 *     shadow but no record         -> deleted here, not sent yet
 *     record but no shadow         -> created here, not sent yet
 *
 *   When the server sends a change for a record that also has unsent edits,
 *   the shadow is the common ancestor, so the two are merged field by field:
 *   a field only one side touched keeps that side's value. Only when both
 *   sides changed the same field does the more recent edit win.
 *
 * The remote is injected (see remote.js) so the whole engine can be tested
 * against an in-memory stand-in — tests/sync.test.mjs does exactly that.
 */

export const SYNC_TABLES = ['weddings', ...WEDDING_TABLES]

const PULL_PAGE = 500
const PUSH_BATCH = 100
/** Re-read this far behind the cursor once per session, in case a write that
 *  was stamped earlier landed on the server after we had already read past it. */
const OVERLAP_MS = 60_000

/**
 * Records that never leave the device. Moodboard photos are stored as large
 * data URLs; syncing them would fill a free database quickly, so the colours
 * and fonts sync and the photos stay where they were added.
 */
export function isLocalOnly(tbl, row) {
  return tbl === 'moodboard' && row?.kind === 'image'
}

// ------------------------------------------------------------------ helpers

/** Drop anything JSON can't carry, so a record compares equal to its own round trip. */
const normalise = (value) => JSON.parse(JSON.stringify(value))

export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const keys = Object.keys(value).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`
}

const same = (a, b) => stableStringify(a) === stableStringify(b)
const shadowKey = (tbl, id) => `${tbl}:${id}`

/**
 * Three-way merge of one record.
 * @param base    the last version both sides agreed on (may be undefined)
 * @param local   this device's version
 * @param remote  the server's version
 */
export function mergeRecords(base, local, remote) {
  if (!base) {
    // No common ancestor (first sign-in on a device that already had data).
    // Fall back to whole-record recency where we can tell, else keep local.
    return newer(remote, local) ? remote : local
  }
  const remoteIsNewer = newer(remote, local)
  const out = {}
  const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)])
  for (const key of keys) {
    const localChanged = !same(local[key], base[key])
    const remoteChanged = !same(remote[key], base[key])
    let pick
    if (localChanged && remoteChanged) pick = remoteIsNewer ? remote : local
    else if (remoteChanged) pick = remote
    else pick = local
    if (key in pick && pick[key] !== undefined) out[key] = pick[key]
  }
  // Whichever way the fields fell, the merged record is at least as recent as
  // the newest side.
  if (local.updatedAt || remote.updatedAt) {
    out.updatedAt = [local.updatedAt, remote.updatedAt].filter(Boolean).sort().pop()
  }
  return out
}

/** True when `a` carries a later `updatedAt` than `b`. Unknown -> false. */
function newer(a, b) {
  if (!a?.updatedAt || !b?.updatedAt) return false
  return String(a.updatedAt) > String(b.updatedAt)
}

export async function getSyncState(key, fallback = null) {
  const row = await db.syncState.get(key)
  return row ? row.value : fallback
}

export async function setSyncState(key, value) {
  await db.syncState.put({ key, value })
}

const allSyncStores = () => [...SYNC_TABLES.map((t) => db[t]), db.syncShadow, db.syncState, db.meta]

/** Remove every wedding from this device (not from the account). */
export async function wipeLocalData() {
  await db.transaction('rw', allSyncStores(), async () => {
    await Promise.all(SYNC_TABLES.map((t) => db[t].clear()))
    await db.syncShadow.clear()
    await db.syncState.clear()
    await db.meta.delete('activeWeddingId')
  })
}

/** True when the device holds planner data that has never been tied to an account. */
export async function hasLocalData() {
  return (await db.weddings.count()) > 0
}

/** True when the device holds something that is never uploaded (moodboard photos). */
export async function hasDeviceOnlyData() {
  return (await db.moodboard.filter((item) => isLocalOnly('moodboard', item)).count()) > 0
}

// ------------------------------------------------------------------- engine

/**
 * @param {object}   options
 * @param {object}   options.remote     { pull(cursor, limit), push(rows) }
 * @param {string}   options.userId     the signed-in account
 * @param {Function} [options.onStatus] called with { phase, lastSyncedAt, error }
 */
export function createSyncEngine({ remote, userId, onStatus = () => {} }) {
  let running = null
  let rerun = false
  let stopped = false
  let overlapDone = false
  let fullScanNeeded = true
  const dirtyTables = new Set()
  let debounce = null
  let interval = null
  let status = { phase: 'idle', lastSyncedAt: null, error: null }

  const emit = (patch) => {
    status = { ...status, ...patch }
    onStatus(status)
  }

  /**
   * Make sure the data on this device belongs to this account.
   *
   *   same account as last time   -> carry on where we left off
   *   never signed in here before -> keep what's on the device; it gets merged
   *                                  into the account on the first sync
   *   a different account         -> clear the device first, so one person's
   *                                  planner can never be uploaded into
   *                                  someone else's account
   */
  async function prepare() {
    const previous = await getSyncState('userId')
    if (previous === userId) return { adopted: false, switched: false }
    const switched = Boolean(previous)
    if (switched) await wipeLocalData()
    else {
      await db.syncShadow.clear()
      await db.syncState.clear()
    }
    await setSyncState('userId', userId)
    return { adopted: !switched && (await hasLocalData()), switched }
  }

  // -------------------------------------------------------------- pull

  /** @returns how many records on this device actually changed */
  async function applyPage(rows) {
    if (!rows.length) return 0
    let applied = 0
    const tables = [...new Set(rows.map((r) => r.tbl))].filter((t) => SYNC_TABLES.includes(t))
    if (!tables.length) return 0

    await db.transaction('rw', [...tables.map((t) => db[t]), db.syncShadow], async () => {
      for (const row of rows) {
        if (!SYNC_TABLES.includes(row.tbl)) continue
        const table = db[row.tbl]
        const key = shadowKey(row.tbl, row.id)
        const [local, shadow] = await Promise.all([table.get(row.id), db.syncShadow.get(key)])
        const base = shadow?.data
        const localClean = local ? Boolean(base) && same(normalise(local), base) : !base

        if (row.deleted) {
          if (!local) {
            // Already gone here too.
            if (shadow) await db.syncShadow.delete(key)
          } else if (localClean) {
            await table.delete(row.id)
            await db.syncShadow.delete(key)
            applied += 1
          } else {
            // Deleted elsewhere but edited here since: the edit is the more
            // deliberate act, so keep it. Dropping the shadow marks the record
            // as new, and the next push restores it on the server.
            if (shadow) await db.syncShadow.delete(key)
          }
          continue
        }

        const incoming = row.data
        if (!incoming || typeof incoming !== 'object') continue

        if (!local) {
          if (base && same(incoming, base)) {
            // Deleted here, unchanged there: the delete stands and will be pushed.
            continue
          }
          // New from another device — or changed there after we deleted it, in
          // which case the change wins and the record comes back.
          await table.put(incoming)
          await db.syncShadow.put({ key, tbl: row.tbl, id: row.id, data: incoming })
          applied += 1
          continue
        }

        const mine = normalise(local)
        if (same(mine, incoming)) {
          if (!base || !same(base, incoming)) {
            await db.syncShadow.put({ key, tbl: row.tbl, id: row.id, data: incoming })
          }
          continue
        }
        if (localClean) {
          await table.put(incoming)
          await db.syncShadow.put({ key, tbl: row.tbl, id: row.id, data: incoming })
          applied += 1
          continue
        }
        if (base && same(base, incoming)) {
          // The server is just echoing the version we already knew about.
          continue
        }
        // Edited on both sides.
        const merged = mergeRecords(base, mine, incoming)
        await table.put(merged)
        await db.syncShadow.put({ key, tbl: row.tbl, id: row.id, data: incoming })
        applied += 1
      }
    })
    return applied
  }

  async function pullAll() {
    let cursor = await getSyncState('cursor')
    if (cursor && !overlapDone) {
      const behind = new Date(new Date(cursor.ts).getTime() - OVERLAP_MS)
      if (!Number.isNaN(behind.getTime())) cursor = { ts: behind.toISOString(), tbl: null, id: null }
    }
    let pulled = 0
    for (;;) {
      const rows = await remote.pull(cursor, PULL_PAGE)
      if (!rows?.length) break
      pulled += await applyPage(rows)
      const last = rows[rows.length - 1]
      cursor = { ts: last.updated_at, tbl: last.tbl, id: last.id }
      await setSyncState('cursor', cursor)
      if (rows.length < PULL_PAGE) break
    }
    overlapDone = true
    return pulled
  }

  // -------------------------------------------------------------- push

  async function collectChanges(tables) {
    const changes = []
    for (const tbl of tables) {
      const [records, shadows] = await Promise.all([
        db[tbl].toArray(),
        db.syncShadow.where('tbl').equals(tbl).toArray(),
      ])
      const shadowById = new Map(shadows.map((s) => [s.id, s]))
      const seen = new Set()
      for (const record of records) {
        if (isLocalOnly(tbl, record)) continue
        seen.add(record.id)
        const data = normalise(record)
        const shadow = shadowById.get(record.id)
        if (!shadow || !same(shadow.data, data)) changes.push({ tbl, id: record.id, data, deleted: false })
      }
      for (const shadow of shadows) {
        if (!seen.has(shadow.id)) changes.push({ tbl, id: shadow.id, data: null, deleted: true })
      }
    }
    return changes
  }

  async function pushAll() {
    const tables = fullScanNeeded ? SYNC_TABLES : SYNC_TABLES.filter((t) => dirtyTables.has(t))
    // Cleared before the scan: anything edited while we are busy re-marks its
    // table and is picked up on the next pass.
    for (const t of tables) dirtyTables.delete(t)
    let changes
    try {
      changes = await collectChanges(tables)
      for (let i = 0; i < changes.length; i += PUSH_BATCH) {
        const batch = changes.slice(i, i + PUSH_BATCH)
        await remote.push(batch)
        await db.transaction('rw', db.syncShadow, async () => {
          for (const change of batch) {
            const key = shadowKey(change.tbl, change.id)
            if (change.deleted) await db.syncShadow.delete(key)
            else await db.syncShadow.put({ key, tbl: change.tbl, id: change.id, data: change.data })
          }
        })
      }
    } catch (error) {
      // Nothing is lost — the shadows still say what is unsent. Just make sure
      // the next attempt looks at these tables again.
      for (const t of tables) dirtyTables.add(t)
      throw error
    }
    fullScanNeeded = false
    return changes.length
  }

  // ------------------------------------------------------------ control

  async function runOnce() {
    emit({ phase: 'syncing', error: null })
    try {
      const pulled = await pullAll()
      const pushed = await pushAll()
      emit({ phase: 'idle', lastSyncedAt: new Date().toISOString(), error: null })
      return { pulled, pushed }
    } catch (error) {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      emit({ phase: offline ? 'offline' : 'error', error })
      throw error
    }
  }

  /**
   * Sync now. Calls made while a sync is running fold into one follow-up run.
   *
   * A direct call checks every store for unsent edits. The background runs
   * triggered by an edit pass `full: false` and only look at the stores Dexie
   * reported as touched, which keeps typing cheap.
   */
  function sync({ full = true } = {}) {
    if (stopped) return Promise.resolve(null)
    if (full) fullScanNeeded = true
    if (running) {
      rerun = true
      return running
    }
    running = (async () => {
      try {
        let result = await runOnce()
        while (rerun && !stopped) {
          rerun = false
          result = await runOnce()
        }
        return result
      } finally {
        rerun = false
        running = null
      }
    })()
    return running
  }

  const schedule = (delay = 1500, full = false) => {
    if (stopped) return
    clearTimeout(debounce)
    debounce = setTimeout(() => sync({ full }).catch(() => {}), delay)
  }

  /** Dexie tells us which stores a transaction touched, from any tab. */
  const onMutated = (parts) => {
    let relevant = false
    for (const part of Object.keys(parts ?? {})) {
      // idb://<database>/<store>/<index>
      const segments = part.split('/')
      if (segments[2] !== db.name) continue
      const tbl = segments[3]
      if (SYNC_TABLES.includes(tbl)) {
        dirtyTables.add(tbl)
        relevant = true
      }
    }
    if (relevant) schedule()
  }

  const onOnline = () => schedule(200, true)
  const onVisible = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') schedule(200, true)
  }

  /** Begin watching for edits and keeping the two copies in step. */
  function start() {
    stopped = false
    let ticks = 0
    Dexie.on('storagemutated', onMutated)
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline)
      window.addEventListener('focus', onVisible)
      document.addEventListener('visibilitychange', onVisible)
    }
    // Picks up edits made on another device while this one sits open, and
    // retries after a failed attempt.
    interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      ticks += 1
      // Mostly a cheap "anything new from my other device?"; every so often a
      // full check, in case an edit notification was ever missed.
      sync({ full: ticks % 10 === 0 }).catch(() => {})
    }, 45_000)
  }

  function stop() {
    stopped = true
    clearTimeout(debounce)
    clearInterval(interval)
    Dexie.on.storagemutated.unsubscribe(onMutated)
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }

  return {
    prepare,
    sync,
    start,
    stop,
    /** For tests and for "is everything sent?" checks before signing out. */
    pendingChanges: () => collectChanges(SYNC_TABLES),
    getStatus: () => status,
  }
}
