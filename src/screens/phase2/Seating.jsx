import { useMemo, useState } from 'react'
import { useWedding, useWeddingTable } from '../../state/WeddingProvider'
import { useTrackedAction } from '../../hooks/useAutosave'
import { Screen } from '../../components/Screen'
import { Card, EmptyState, Pill, StatTile } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Sheet } from '../../components/ui/Sheet'
import { TextField } from '../../components/ui/Field'
import { PlusIcon } from '../../components/nav/Icons'
import {
  addGuest,
  addTable,
  addTables,
  deleteTable,
  listGuests,
  listTables,
  updateGuest,
  updateTable,
} from '../../db/repo'

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

export default function Seating() {
  const { weddingId } = useWedding()
  const tables = useWeddingTable(listTables) ?? []
  const guests = useWeddingTable(listGuests) ?? []
  const track = useTrackedAction()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(null) // table being renamed / resized
  const [assigning, setAssigning] = useState(null) // table being filled
  const [placing, setPlacing] = useState(null) // guest being given a table

  // Guests who declined don't need a seat, so they're left out of every count.
  const attending = useMemo(() => guests.filter((g) => g.rsvp !== 'no'), [guests])
  const unseated = useMemo(() => attending.filter((g) => !g.tableId), [attending])
  const byTable = useMemo(() => {
    const map = new Map()
    for (const guest of attending) {
      if (!guest.tableId) continue
      if (!map.has(guest.tableId)) map.set(guest.tableId, [])
      map.get(guest.tableId).push(guest)
    }
    return map
  }, [attending])

  const seatedCount = attending.length - unseated.length
  const totalSeats = tables.reduce((sum, table) => sum + (Number(table.capacity) || 0), 0)
  const seatsShort = Math.max(attending.length - totalSeats, 0)

  return (
    <Screen
      title="Seating"
      back="/more"
      action={
        <button
          type="button"
          onClick={() => setAdding(true)}
          aria-label="Add tables"
          className="tap flex items-center justify-center gap-1.5 rounded-full bg-primary pl-3 pr-4 text-sm font-medium text-white focus-ring max-[359px]:px-0"
        >
          <PlusIcon width={18} height={18} />
          {/* The words, not just a plus: nobody should have to guess what it adds. */}
          <span className="max-[359px]:sr-only">Add table</span>
        </button>
      }
    >
      {tables.length === 0 ? (
        <EmptyState
          title="No tables yet"
          body="Add your tables (Table 1, Table 2, Table 3 and so on), then put names on them. You don't need a guest list first: type a name at a table and it's added for you. You'll see how many are at each table and how many are still left to seat."
          action={<Button onClick={() => setAdding(true)}>Add tables</Button>}
        />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <StatTile label="Tables" value={tables.length} />
            <StatTile label="Seated" value={seatedCount} tone="primary" />
            <StatTile label="Left to seat" value={unseated.length} tone={unseated.length ? 'muted' : 'primary'} />
          </div>

          <p className="mt-3 text-center text-sm text-muted">
            {plural(totalSeats, 'seat')} across {plural(tables.length, 'table')} for{' '}
            {plural(attending.length, 'guest')}
            {seatsShort > 0 ? `. You need ${plural(seatsShort, 'more seat')}.` : '.'}
          </p>

          {unseated.length > 0 ? (
            // Everyone still without a table, by name. Tap one to seat them.
            <Card className="mt-4 bg-accent-soft/50">
              <p className="font-medium">
                {plural(unseated.length, 'guest')} not seated yet
              </p>
              <p className="mt-0.5 text-sm text-muted">Tap a name to choose their table.</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {unseated.map((guest) => (
                  <li key={guest.id}>
                    <button
                      type="button"
                      onClick={() => setPlacing(guest)}
                      aria-label={`Seat ${guest.name}`}
                      className="tap rounded-full border border-line bg-surface px-3.5 py-1.5 text-[15px] font-medium focus-ring active:bg-sunken"
                    >
                      {guest.name}
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            attending.length > 0 && (
              <Card className="mt-4 bg-primary-soft">
                <p className="text-sm font-medium text-primary-deep">Everyone has a seat.</p>
              </Card>
            )
          )}

          <ul className="mt-5 space-y-3">
            {tables
              .slice()
              .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
              .map((table) => {
                const seated = byTable.get(table.id) ?? []
                const capacity = Number(table.capacity) || 0
                const left = capacity - seated.length
                return (
                  <li key={table.id}>
                    <Card>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setEditing(table)}
                          aria-label={`Edit ${table.name}`}
                          className="min-w-0 flex-1 rounded-lg text-left focus-ring"
                        >
                          <h3 className="truncate text-xl">{table.name}</h3>
                          <p className="mt-0.5 text-sm text-muted">
                            {seated.length} of {capacity} seated ·{' '}
                            {left > 0 ? `${left} left` : left === 0 ? 'no seats left' : `${-left} over`} ·{' '}
                            <span className="underline underline-offset-2">Edit</span>
                          </p>
                        </button>
                        {left === 0 && <Pill tone="booked">Full</Pill>}
                        {left < 0 && <Pill tone="warn">Over</Pill>}
                        <button
                          type="button"
                          aria-label={`Delete ${table.name}`}
                          onClick={() => track(() => deleteTable(table.id))}
                          className="tap shrink-0 rounded-lg px-1 text-sm text-muted focus-ring"
                        >
                          Delete table
                        </button>
                      </div>

                      {seated.length > 0 && (
                        // One guest per line, name first and largest. The seat
                        // number and party sit quietly beside it, and taking
                        // someone off the table is its own button, well away
                        // from the name.
                        <ol className="mt-3 divide-y divide-line border-t border-line">
                          {seated.map((guest, seat) => (
                            <li key={guest.id} className="flex items-center gap-3 py-2.5">
                              <span
                                aria-hidden="true"
                                className="w-5 shrink-0 text-right text-sm tabular-nums text-muted"
                              >
                                {seat + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="break-words text-[17px] font-medium leading-snug">{guest.name}</p>
                                {guest.party && <p className="truncate text-sm text-muted">{guest.party}</p>}
                              </div>
                              <button
                                type="button"
                                onClick={() => track(() => updateGuest(guest.id, { tableId: null }))}
                                aria-label={`Remove ${guest.name} from ${table.name}`}
                                className="tap shrink-0 rounded-lg px-2 text-sm text-muted focus-ring"
                              >
                                Remove
                              </button>
                            </li>
                          ))}
                        </ol>
                      )}

                      {/* Type a name straight onto the table. It works with no
                          guest list at all: the person is added to the list
                          and seated here in one go. */}
                      <QuickSeat
                        tableName={table.name}
                        onAdd={(name) => track(() => addGuest(weddingId, { name, tableId: table.id }))}
                      />

                      {unseated.length > 0 && (
                        <Button variant="soft" full className="mt-2.5" onClick={() => setAssigning(table)}>
                          Pick from guest list ({unseated.length} left)
                        </Button>
                      )}
                    </Card>
                  </li>
                )
              })}
          </ul>
        </>
      )}

      <AddTablesSheet
        open={adding}
        onClose={() => setAdding(false)}
        onSubmit={({ count, name, capacity }) =>
          track(() =>
            count === 1 && name.trim()
              ? addTable(weddingId, { name, capacity })
              : addTables(weddingId, count, capacity),
          )
        }
      />

      <EditTableSheet
        table={editing}
        onClose={() => setEditing(null)}
        onSubmit={(changes) => {
          const id = editing?.id
          if (id) track(() => updateTable(id, changes))
        }}
      />

      <Sheet
        open={!!placing}
        onClose={() => setPlacing(null)}
        title={`Where should ${placing?.name ?? 'they'} sit?`}
        description={placing?.party ? `Party: ${placing.party}` : undefined}
      >
        <ul className="space-y-2 pb-2">
          {tables
            .slice()
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
            .map((table) => {
              const here = byTable.get(table.id) ?? []
              const left = (Number(table.capacity) || 0) - here.length
              // Who they would be sitting with, so a family ends up together.
              const withParty = placing?.party ? here.filter((g) => g.party === placing.party).length : 0
              return (
                <li key={table.id}>
                  <button
                    type="button"
                    onClick={() => {
                      const id = placing.id
                      setPlacing(null)
                      track(() => updateGuest(id, { tableId: table.id }))
                    }}
                    className="card flex w-full items-center gap-3 p-3.5 text-left focus-ring active:bg-sunken"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{table.name}</span>
                      <span className="block text-sm text-muted">
                        {here.length} of {table.capacity} seated
                        {withParty > 0 ? ` · ${withParty} from their party` : ''}
                      </span>
                    </span>
                    {left <= 0 ? <Pill tone="warn">Full</Pill> : <Pill>{left} left</Pill>}
                  </button>
                </li>
              )
            })}
        </ul>
      </Sheet>

      <Sheet
        open={!!assigning}
        onClose={() => setAssigning(null)}
        title={`Seat at ${assigning?.name ?? ''}`}
        description={
          assigning
            ? `${(byTable.get(assigning.id) ?? []).length} of ${assigning.capacity} seated · ${plural(unseated.length, 'guest')} left to seat`
            : ''
        }
      >
        <ul className="space-y-2">
          {unseated.map((guest) => (
            <li key={guest.id}>
              <button
                type="button"
                onClick={() => track(() => updateGuest(guest.id, { tableId: assigning.id }))}
                className="card flex w-full items-center gap-3 p-3 text-left focus-ring active:bg-sunken"
              >
                <span className="min-w-0 flex-1 truncate">{guest.name}</span>
                {guest.party && <span className="shrink-0 text-sm text-muted">{guest.party}</span>}
              </button>
            </li>
          ))}
        </ul>
        {unseated.length === 0 && <p className="text-sm text-muted">Everyone is seated.</p>}
      </Sheet>
    </Screen>
  )
}

/** A name field on the table card itself. Enter or Add seats them. */
function QuickSeat({ tableName, onAdd }) {
  const [name, setName] = useState('')
  const submit = (event) => {
    event.preventDefault()
    const clean = name.trim()
    if (!clean) return
    onAdd(clean)
    setName('') // ready for the next name without leaving the keyboard
  }
  return (
    <form onSubmit={submit} className="mt-3 flex gap-2">
      <input
        className="field min-w-0 flex-1"
        placeholder="Guest name"
        aria-label={`Add a name to ${tableName}`}
        autoCapitalize="words"
        autoComplete="off"
        enterKeyHint="done"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <Button type="submit" variant="secondary" disabled={!name.trim()}>
        Add to table
      </Button>
    </form>
  )
}

const digits = (value) => value.replace(/[^0-9]/g, '')

function AddTablesSheet({ open, onClose, onSubmit }) {
  const [count, setCount] = useState('1')
  const [name, setName] = useState('')
  const [capacity, setCapacity] = useState('8')
  const [seeded, setSeeded] = useState(false)

  if (open && !seeded) {
    setSeeded(true)
    setCount('1')
    setName('')
    setCapacity('8')
  }
  if (!open && seeded) setSeeded(false)

  const howMany = Math.min(Math.max(Number(count) || 0, 0), 60)

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add tables"
      footer={
        <div className="pb-1">
          <Button
            full
            disabled={howMany < 1}
            onClick={() => {
              onSubmit({ count: howMany, name, capacity: Number(capacity) || 8 })
              onClose()
            }}
          >
            {howMany > 1 ? `Add ${howMany} tables` : 'Add table'}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <TextField
          label="How many tables"
          inputMode="numeric"
          value={count}
          onChange={(e) => setCount(digits(e.target.value))}
          hint="They're numbered for you: Table 1, Table 2, Table 3…"
        />
        <TextField
          label="Seats at each table"
          inputMode="numeric"
          value={capacity}
          onChange={(e) => setCapacity(digits(e.target.value))}
        />
        {howMany === 1 && (
          <TextField
            label="Name (optional)"
            placeholder="Top table"
            autoCapitalize="words"
            value={name}
            onChange={(e) => setName(e.target.value)}
            hint="Leave blank to use the next table number"
          />
        )}
      </div>
    </Sheet>
  )
}

function EditTableSheet({ table, onClose, onSubmit }) {
  const [name, setName] = useState('')
  const [capacity, setCapacity] = useState('8')
  const [seededFor, setSeededFor] = useState(null)

  if (table && seededFor !== table.id) {
    setSeededFor(table.id)
    setName(table.name || '')
    setCapacity(String(table.capacity ?? 8))
  }
  if (!table && seededFor) setSeededFor(null)

  return (
    <Sheet
      open={Boolean(table)}
      onClose={onClose}
      title="Edit table"
      footer={
        <div className="pb-1">
          <Button
            full
            disabled={!name.trim()}
            onClick={() => {
              onSubmit({ name: name.trim(), capacity: Number(capacity) || 8 })
              onClose()
            }}
          >
            Save changes
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <TextField
          label="Name"
          autoCapitalize="words"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          label="Seats"
          inputMode="numeric"
          value={capacity}
          onChange={(e) => setCapacity(digits(e.target.value))}
        />
      </div>
    </Sheet>
  )
}
