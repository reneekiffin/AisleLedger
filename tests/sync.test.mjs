// The sync engine, exercised against an in-memory IndexedDB and a stand-in
// for the server. A "second device" is simulated by writing to the stand-in
// directly, the way another phone's push would.
import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { db } from '../src/db/db'
import * as repo from '../src/db/repo'
import { createSyncEngine, getSyncState, mergeRecords, SYNC_TABLES } from '../src/cloud/sync'

/** One account's rows on the "server", with a strictly increasing clock. */
function fakeServer() {
  const accounts = new Map()
  let tick = Date.parse('2026-12-22T12:00:00Z')
  const rowsFor = (user) => {
    if (!accounts.has(user)) accounts.set(user, new Map())
    return accounts.get(user)
  }
  const server = {
    online: true,
    pushes: 0,
    /** Advance the clock, as if time passed between sessions. */
    wait(ms) {
      tick += ms
    },
    write(user, tbl, id, data, deleted = false) {
      tick += 10
      rowsFor(user).set(`${tbl}:${id}`, {
        tbl, id, data: deleted ? {} : JSON.parse(JSON.stringify(data)), deleted,
        updated_at: new Date(tick).toISOString(),
      })
    },
    read(user, tbl, id) {
      return rowsFor(user).get(`${tbl}:${id}`)
    },
    live(user, tbl) {
      return [...rowsFor(user).values()].filter((r) => r.tbl === tbl && !r.deleted)
    },
    remote(user) {
      return {
        async pull(cursor, limit) {
          if (!server.online) throw new Error('offline')
          return [...rowsFor(user).values()]
            .filter((r) => !cursor || compare([r.updated_at, r.tbl, r.id], [cursor.ts, cursor.tbl ?? '', cursor.id ?? '']) > 0)
            .sort((a, b) => compare([a.updated_at, a.tbl, a.id], [b.updated_at, b.tbl, b.id]))
            .slice(0, limit)
            .map((r) => JSON.parse(JSON.stringify(r)))
        },
        async push(rows) {
          if (!server.online) throw new Error('offline')
          server.pushes += 1
          for (const r of rows) server.write(user, r.tbl, r.id, r.data, r.deleted)
        },
      }
    },
  }
  return server
}

function compare(a, b) {
  for (let i = 0; i < a.length; i += 1) {
    const x = i === 0 ? Date.parse(a[i]) : a[i]
    const y = i === 0 ? Date.parse(b[i]) : b[i]
    if (x < y) return -1
    if (x > y) return 1
  }
  return 0
}

const engineFor = (server, userId) => createSyncEngine({ remote: server.remote(userId), userId })

async function freshDevice() {
  await Promise.all(db.tables.map((t) => t.clear()))
}

const DETAILS = { coupleNames: 'Ana & Ben', weddingDate: '2027-10-09', targetBudget: 30000, guestCount: 100 }

beforeEach(freshDevice)

test('first sync uploads everything on the device, then goes quiet', async () => {
  const server = fakeServer()
  const weddingId = await repo.createWedding(DETAILS)
  const engine = engineFor(server, 'ana')
  await engine.prepare()
  const result = await engine.sync()

  expect(result.pushed).toBeGreaterThan(20) // wedding + categories + checklist
  expect(server.read('ana', 'weddings', weddingId).data.coupleNames).toBe('Ana & Ben')
  expect(server.live('ana', 'tasks').length).toBe(await db.tasks.count())

  const again = await engine.sync()
  expect(again).toEqual({ pulled: 0, pushed: 0 })
  expect(await engine.pendingChanges()).toEqual([])
})

test('a new device receives the whole planner', async () => {
  const server = fakeServer()
  const weddingId = await repo.createWedding(DETAILS)
  await repo.addVendor(weddingId, { name: 'Bloom Florals', quote: 1800 })
  const phone = engineFor(server, 'ana')
  await phone.prepare()
  await phone.sync()
  const counts = {}
  for (const t of SYNC_TABLES) counts[t] = await db[t].count()

  await freshDevice() // the laptop
  const laptop = engineFor(server, 'ana')
  await laptop.prepare()
  await laptop.sync()

  for (const t of SYNC_TABLES) expect(await db[t].count(), t).toBe(counts[t])
  expect((await db.vendors.toArray())[0].name).toBe('Bloom Florals')
  expect(await laptop.pendingChanges()).toEqual([])
})

test('edits, additions and deletions made here reach the server', async () => {
  const server = fakeServer()
  const weddingId = await repo.createWedding(DETAILS)
  const keep = await repo.addVendor(weddingId, { name: 'Keep', quote: 100 })
  const drop = await repo.addVendor(weddingId, { name: 'Drop', quote: 200 })
  const engine = engineFor(server, 'ana')
  await engine.prepare()
  await engine.sync()

  await repo.updateVendor(keep, { name: 'Kept & renamed' })
  await repo.deleteVendor(drop)
  const guest = await repo.addGuest(weddingId, { name: 'Cara' })
  await engine.sync()

  expect(server.read('ana', 'vendors', keep).data.name).toBe('Kept & renamed')
  expect(server.read('ana', 'vendors', drop).deleted).toBe(true)
  expect(server.read('ana', 'guests', guest).data.name).toBe('Cara')
  expect(await engine.pendingChanges()).toEqual([])
})

test('changes from another device arrive here, including deletions', async () => {
  const server = fakeServer()
  const weddingId = await repo.createWedding(DETAILS)
  const vendorId = await repo.addVendor(weddingId, { name: 'Venue', quote: 9000 })
  const goneId = await repo.addVendor(weddingId, { name: 'Gone', quote: 1 })
  const engine = engineFor(server, 'ana')
  await engine.prepare()
  await engine.sync()

  const venue = server.read('ana', 'vendors', vendorId).data
  server.write('ana', 'vendors', vendorId, { ...venue, quote: 9500 })
  server.write('ana', 'vendors', goneId, null, true)
  server.write('ana', 'guests', 'g-other', { id: 'g-other', weddingId, name: 'Dee', party: '', rsvp: 'pending' })
  const result = await engine.sync()

  expect(result.pushed).toBe(0)
  expect((await db.vendors.get(vendorId)).quote).toBe(9500)
  expect(await db.vendors.get(goneId)).toBeUndefined()
  expect((await db.guests.get('g-other')).name).toBe('Dee')
})

test('edits to different fields of the same record on two devices both survive', async () => {
  const server = fakeServer()
  const weddingId = await repo.createWedding(DETAILS)
  const vendorId = await repo.addVendor(weddingId, { name: 'Venue', quote: 9000, notes: '' })
  const engine = engineFor(server, 'ana')
  await engine.prepare()
  await engine.sync()

  // The other device changes the quote; this one changes the notes, offline.
  const theirs = server.read('ana', 'vendors', vendorId).data
  server.write('ana', 'vendors', vendorId, { ...theirs, quote: 9900 })
  await repo.updateVendor(vendorId, { notes: 'Ask about parking' })
  await engine.sync()

  const merged = await db.vendors.get(vendorId)
  expect(merged.quote).toBe(9900)
  expect(merged.notes).toBe('Ask about parking')
  expect(server.read('ana', 'vendors', vendorId).data).toMatchObject({ quote: 9900, notes: 'Ask about parking' })
})

test('same field edited on both devices: the later edit wins', () => {
  const base = { id: 'w', coupleNames: 'A', guestCount: 80, updatedAt: '2026-01-01T00:00:00.000Z' }
  const local = { ...base, guestCount: 90, updatedAt: '2026-01-02T00:00:00.000Z' }
  const remote = { ...base, guestCount: 120, coupleNames: 'A & B', updatedAt: '2026-01-03T00:00:00.000Z' }
  expect(mergeRecords(base, local, remote)).toEqual({
    id: 'w', coupleNames: 'A & B', guestCount: 120, updatedAt: '2026-01-03T00:00:00.000Z',
  })
  expect(mergeRecords(base, { ...local, updatedAt: '2026-01-04T00:00:00.000Z' }, remote).guestCount).toBe(90)
})

test('a record deleted elsewhere but edited here is kept and restored', async () => {
  const server = fakeServer()
  const weddingId = await repo.createWedding(DETAILS)
  const vendorId = await repo.addVendor(weddingId, { name: 'DJ', quote: 900 })
  const engine = engineFor(server, 'ana')
  await engine.prepare()
  await engine.sync()

  server.write('ana', 'vendors', vendorId, null, true)
  await repo.updateVendor(vendorId, { quote: 950 })
  await engine.sync()

  expect((await db.vendors.get(vendorId)).quote).toBe(950)
  expect(server.read('ana', 'vendors', vendorId)).toMatchObject({ deleted: false, data: { quote: 950 } })
})

test('working offline loses nothing; it all goes up once back online', async () => {
  const server = fakeServer()
  const weddingId = await repo.createWedding(DETAILS)
  const engine = engineFor(server, 'ana')
  await engine.prepare()
  await engine.sync()

  server.online = false
  const vendorId = await repo.addVendor(weddingId, { name: 'Cake', quote: 600 })
  await expect(engine.sync()).rejects.toThrow('offline')
  await repo.updateVendor(vendorId, { quote: 650 })
  await expect(engine.sync()).rejects.toThrow('offline')
  expect(server.read('ana', 'vendors', vendorId)).toBeUndefined()

  server.online = true
  await engine.sync()
  expect(server.read('ana', 'vendors', vendorId).data.quote).toBe(650)
  expect(await engine.pendingChanges()).toEqual([])
})

test('moodboard photos stay on the device; colours sync', async () => {
  const server = fakeServer()
  const weddingId = await repo.createWedding(DETAILS)
  await repo.addMoodboardItem(weddingId, { kind: 'colour', value: '#7C8B72', label: 'Sage' })
  await repo.addMoodboardItem(weddingId, { kind: 'image', value: 'data:image/jpeg;base64,AAAA', label: 'a.jpg' })
  const engine = engineFor(server, 'ana')
  await engine.prepare()
  await engine.sync()

  const sent = server.live('ana', 'moodboard')
  expect(sent.length).toBe(1)
  expect(sent[0].data.kind).toBe('colour')
  expect(await db.moodboard.count()).toBe(2)
  // And a later sync must not read the unsent photo as something to delete.
  expect(await engine.sync()).toEqual({ pulled: 0, pushed: 0 })
})

test("a different person signing in on the same device never inherits the first person's planner", async () => {
  const server = fakeServer()
  await repo.createWedding(DETAILS)
  const ana = engineFor(server, 'ana')
  await ana.prepare()
  await ana.sync()

  const bea = engineFor(server, 'bea')
  expect(await bea.prepare()).toMatchObject({ switched: true })
  expect(await db.weddings.count()).toBe(0)
  await bea.sync()
  expect(server.live('bea', 'weddings')).toEqual([])
  expect(server.live('ana', 'weddings').length).toBe(1) // untouched on the server

  // And Ana gets hers back when she signs in again.
  const anaAgain = engineFor(server, 'ana')
  await anaAgain.prepare()
  await anaAgain.sync()
  expect((await db.weddings.toArray())[0].coupleNames).toBe('Ana & Ben')
})

test('a planner started before accounts existed is adopted into the account', async () => {
  const server = fakeServer()
  server.write('ana', 'weddings', 'w-cloud', {
    id: 'w-cloud', coupleNames: 'From the laptop', updatedAt: '2026-12-01T00:00:00.000Z',
  })
  const localId = await repo.createWedding(DETAILS)
  const engine = engineFor(server, 'ana')
  expect(await engine.prepare()).toMatchObject({ adopted: true, switched: false })
  await engine.sync()

  expect((await db.weddings.toArray()).map((w) => w.id).sort()).toEqual([localId, 'w-cloud'].sort())
  expect(server.live('ana', 'weddings').length).toBe(2)
  expect(await getSyncState('userId')).toBe('ana')
})

test('restoring a backup with "replace" deletes the old planner from the account too', async () => {
  const server = fakeServer()
  const oldId = await repo.createWedding(DETAILS)
  const engine = engineFor(server, 'ana')
  await engine.prepare()
  await engine.sync()

  const { restoreBackup } = await import('../src/db/backup')
  await restoreBackup({ weddings: [{ id: 'w-new', coupleNames: 'Restored', updatedAt: '2026-12-20T00:00:00.000Z' }] }, 'replace')
  await engine.sync()

  expect(server.read('ana', 'weddings', oldId).deleted).toBe(true)
  expect(server.live('ana', 'weddings').map((r) => r.id)).toEqual(['w-new'])
  expect(server.live('ana', 'tasks')).toEqual([])
})

test('a large planner pages through the feed completely', async () => {
  const server = fakeServer()
  for (let i = 0; i < 1234; i += 1) {
    server.write('ana', 'guests', `g${i}`, { id: `g${i}`, weddingId: 'w', name: `Guest ${i}` })
  }
  const engine = engineFor(server, 'ana')
  await engine.prepare()
  const result = await engine.sync()
  expect(result.pulled).toBe(1234)
  expect(await db.guests.count()).toBe(1234)
  expect(result.pushed).toBe(0)
})

test('watching for edits: a change made in the app is sent without being asked', async () => {
  const server = fakeServer()
  const weddingId = await repo.createWedding(DETAILS)
  const engine = engineFor(server, 'ana')
  await engine.prepare()
  await engine.sync()
  engine.start()
  try {
    const before = server.pushes
    const id = await repo.addGuest(weddingId, { name: 'Eve' })
    await expect.poll(() => server.read('ana', 'guests', id)?.data?.name, { timeout: 8000 }).toBe('Eve')
    expect(server.pushes).toBeGreaterThan(before)
  } finally {
    engine.stop()
  }
})
