import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useWedding, useWeddingTable } from '../../state/WeddingProvider'
import { useTrackedAction } from '../../hooks/useAutosave'
import { Screen } from '../../components/Screen'
import { Card, EmptyState, SectionHeader, StatTile } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Sheet } from '../../components/ui/Sheet'
import { SelectField, TextField } from '../../components/ui/Field'
import { PlusIcon } from '../../components/nav/Icons'
import { addGuest, deleteGuest, importGuests, listGuests, listTables, updateGuest } from '../../db/repo'
import { GuestImportSheet } from '../../components/GuestImportSheet'
import { guestsToCsv } from '../../lib/csv'
import { shareTextFile } from '../../lib/share'

const RSVP = [
  { value: 'pending', label: 'Pending' },
  { value: 'yes', label: 'Coming' },
  { value: 'no', label: 'Declined' },
  { value: 'maybe', label: 'Maybe' },
]

/** Add a guest, or — when `guest` is passed — edit that guest's details. */
function GuestSheet({ open, onClose, onSubmit, parties, tables = [], seatCounts = new Map(), guest = null }) {
  const blank = { name: '', party: '', rsvp: 'pending', mealChoice: '', tableId: '' }
  const [form, setForm] = useState(blank)
  const [seeded, setSeeded] = useState(false)
  const editing = Boolean(guest)

  if (open && !seeded) {
    setSeeded(true)
    setForm(
      guest
        ? {
            name: guest.name || '',
            party: guest.party || '',
            rsvp: guest.rsvp || 'pending',
            mealChoice: guest.mealChoice || '',
            tableId: guest.tableId || '',
          }
        : blank,
    )
  }
  if (!open && seeded) setSeeded(false)

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? 'Edit guest' : 'Add a guest'}
      footer={
        <div className="pb-1">
          <Button
            full
            disabled={!form.name.trim()}
            onClick={() => {
              onSubmit({ ...form, name: form.name.trim(), party: form.party.trim(), tableId: form.tableId || null })
              onClose()
            }}
          >
            {editing ? 'Save changes' : 'Add guest'}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <TextField
          label="Name"
          autoCapitalize="words"
          value={form.name}
          onChange={(e) => set('name', e.target.value)}
        />
        <TextField
          label="Party"
          placeholder="The Alvarez family"
          list="party-suggestions"
          autoCapitalize="words"
          value={form.party}
          onChange={(e) => set('party', e.target.value)}
          hint="Group people who are invited and seated together"
        />
        <datalist id="party-suggestions">
          {parties.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <SelectField label="RSVP" value={form.rsvp} onChange={(e) => set('rsvp', e.target.value)}>
          {RSVP.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Meal choice"
          placeholder="Vegetarian"
          value={form.mealChoice}
          onChange={(e) => set('mealChoice', e.target.value)}
        />
        {tables.length > 0 && (
          <SelectField label="Table" value={form.tableId} onChange={(e) => set('tableId', e.target.value)}>
            <option value="">Not seated yet</option>
            {tables.map((table) => (
              <option key={table.id} value={table.id}>
                {table.name} ({seatCounts.get(table.id) ?? 0} of {table.capacity} seated)
              </option>
            ))}
          </SelectField>
        )}
      </div>
    </Sheet>
  )
}

export default function Guests() {
  const { wedding, weddingId } = useWedding()
  const guests = useWeddingTable(listGuests) ?? []
  const tables = useWeddingTable(listTables) ?? []
  const track = useTrackedAction()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(null)
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState('')

  const exportCsv = async () => {
    const tablesById = new Map(tables.map((t) => [t.id, t]))
    const slug = (wedding?.coupleNames || 'guest-list')
      .replace(/[^\w]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase()
    const outcome = await shareTextFile(
      guestsToCsv(guests, tablesById),
      `${slug || 'guest-list'}-guests.csv`,
      'text/csv',
    )
    if (outcome !== 'cancelled') setResult(`Exported ${guests.length} guests.`)
  }

  const parties = useMemo(
    () => [...new Set(guests.map((g) => g.party).filter(Boolean))].sort(),
    [guests],
  )

  const grouped = useMemo(() => {
    const groups = new Map()
    for (const guest of guests) {
      const key = guest.party || 'No party'
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(guest)
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [guests])

  // Seating at a glance. Guests who declined don't need a seat, so they are
  // left out — the same rule the Seating screen uses, so the numbers agree.
  const seating = useMemo(() => {
    const sorted = tables.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    const known = new Set(sorted.map((t) => t.id))
    const perTable = new Map(sorted.map((t) => [t.id, 0]))
    let seated = 0
    let left = 0
    for (const guest of guests) {
      if (guest.rsvp === 'no') continue
      if (guest.tableId && known.has(guest.tableId)) {
        perTable.set(guest.tableId, perTable.get(guest.tableId) + 1)
        seated += 1
      } else left += 1
    }
    return { sorted, perTable, seated, left, names: new Map(sorted.map((t) => [t.id, t.name])) }
  }, [guests, tables])

  const counts = useMemo(
    () => ({
      yes: guests.filter((g) => g.rsvp === 'yes').length,
      pending: guests.filter((g) => g.rsvp === 'pending').length,
      maybe: guests.filter((g) => g.rsvp === 'maybe').length,
      no: guests.filter((g) => g.rsvp === 'no').length,
      noParty: guests.filter((g) => !g.party).length,
    }),
    [guests],
  )

  return (
    <Screen
      title="Guest list"
      back="/more"
      action={
        <button
          type="button"
          onClick={() => setAdding(true)}
          aria-label="Add guest"
          className="tap flex items-center justify-center gap-1.5 rounded-full bg-primary pl-3 pr-4 text-sm font-medium text-white focus-ring max-[359px]:px-0"
        >
          <PlusIcon width={18} height={18} />
          {/* The words, not just a plus: nobody should have to guess what it adds. */}
          <span className="max-[359px]:sr-only">Add guest</span>
        </button>
      }
    >
      {/* The headline: how many people, in total. */}
      <Card className="flex items-end justify-between gap-4 bg-primary-soft/40">
        <div>
          <p className="eyebrow">Total guests</p>
          <p className="mt-1 font-serif text-5xl leading-none tabular-nums">{guests.length}</p>
        </div>
        <p className="pb-1 text-right text-sm text-muted">
          {parties.length > 0
            ? `in ${parties.length} ${parties.length === 1 ? 'party' : 'parties'}${
                counts.noParty ? ` and ${counts.noParty} on their own` : ''
              }`
            : guests.length === 1
              ? 'person invited'
              : 'people invited'}
        </p>
      </Card>

      <div className="mt-3 grid grid-cols-2 gap-3 min-[430px]:grid-cols-4">
        <StatTile label="Coming" value={counts.yes} tone="primary" />
        <StatTile label="Awaiting" value={counts.pending} tone="muted" />
        <StatTile label="Maybe" value={counts.maybe} tone="muted" />
        <StatTile label="Declined" value={counts.no} tone="muted" />
      </div>

      <div className="mt-3 flex gap-3">
        <Button full variant="secondary" onClick={() => setImporting(true)}>
          Import list
        </Button>
        <Button full variant="secondary" disabled={!guests.length} onClick={exportCsv}>
          Export CSV
        </Button>
      </div>
      {result && <p className="mt-2 text-center text-sm text-muted">{result}</p>}

      {guests.length > 0 && (
        <Card className="mt-4">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">Tables</p>
              <p className="mt-0.5 text-sm text-muted">
                {seating.sorted.length === 0
                  ? 'No tables yet. Add them to start seating guests.'
                  : `${seating.seated} seated · ${seating.left} left to seat`}
              </p>
            </div>
            <Link
              to="/seating"
              className="tap shrink-0 rounded-xl bg-primary-soft px-3.5 py-2 text-sm font-medium text-primary-deep focus-ring"
            >
              {seating.sorted.length === 0 ? 'Add tables' : 'Organise'}
            </Link>
          </div>
          {seating.sorted.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
              {seating.sorted.map((table) => (
                <li key={table.id} className="rounded-full bg-sunken px-3 py-1.5 text-sm">
                  {table.name}{' '}
                  <span className="tabular-nums text-muted">
                    {seating.perTable.get(table.id)}/{table.capacity}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {guests.length === 0 ? (
        <div className="mt-7">
          <EmptyState
            title="No guests yet"
            body="Already have a list in The Knot, Zola or a spreadsheet? Import it. Otherwise add people as you invite them — parties keep families and couples together for seating."
            action={
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button onClick={() => setImporting(true)}>Import a guest list</Button>
                <Button variant="secondary" onClick={() => setAdding(true)}>
                  Add one by hand
                </Button>
              </div>
            }
          />
        </div>
      ) : (
        <div className="mt-7 space-y-6">
          {grouped.map(([party, members]) => (
            <section key={party}>
              <SectionHeader title={party} hint={`${members.length} ${members.length === 1 ? 'guest' : 'guests'}`} />
              <ul className="space-y-2.5">
                {members.map((guest) => (
                  <li key={guest.id}>
                    <Card className="flex items-center gap-3">
                      {/* The name is the way in to editing: tap it to change the
                          name, party or meal choice. */}
                      <button
                        type="button"
                        onClick={() => setEditing(guest)}
                        aria-label={`Edit ${guest.name}`}
                        className="min-w-0 flex-1 rounded-lg text-left focus-ring"
                      >
                        <p className="truncate font-medium">{guest.name}</p>
                        <p className="mt-0.5 truncate text-sm text-muted">
                          {guest.mealChoice ? `${guest.mealChoice} · ` : ''}
                          {seating.names.has(guest.tableId) ? `${seating.names.get(guest.tableId)} · ` : ''}
                          <span className="underline underline-offset-2">Edit</span>
                        </p>
                      </button>
                      <select
                        aria-label={`RSVP for ${guest.name}`}
                        value={guest.rsvp}
                        onChange={(e) => track(() => updateGuest(guest.id, { rsvp: e.target.value }))}
                        className="tap rounded-lg border border-line bg-surface px-2 py-1.5 text-sm focus-ring"
                      >
                        {RSVP.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label={`Remove ${guest.name}`}
                        onClick={() => track(() => deleteGuest(guest.id))}
                        className="tap shrink-0 rounded-lg text-muted focus-ring"
                      >
                        <span aria-hidden="true">×</span>
                      </button>
                    </Card>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <GuestImportSheet
        open={importing}
        onClose={() => setImporting(false)}
        onImport={async (records, options) => {
          const outcome = await track(() => importGuests(weddingId, records, options))
          setResult(
            `Imported ${outcome.imported} guests` +
              (outcome.duplicates ? `, skipped ${outcome.duplicates} already on the list` : '') +
              (outcome.tablesCreated ? `, created ${outcome.tablesCreated} tables` : '') +
              '.',
          )
        }}
      />

      <GuestSheet
        open={adding}
        onClose={() => setAdding(false)}
        parties={parties}
        tables={seating.sorted}
        seatCounts={seating.perTable}
        onSubmit={(guest) => track(() => addGuest(weddingId, guest))}
      />

      <GuestSheet
        open={Boolean(editing)}
        guest={editing}
        onClose={() => setEditing(null)}
        parties={parties}
        tables={seating.sorted}
        seatCounts={seating.perTable}
        onSubmit={(changes) => {
          const id = editing?.id
          if (id) track(() => updateGuest(id, changes))
        }}
      />
    </Screen>
  )
}
