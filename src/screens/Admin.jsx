import { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useCloud } from '../cloud/CloudProvider'
import { Screen } from '../components/Screen'
import { Card, EmptyState, Pill, SectionHeader } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { TextField } from '../components/ui/Field'
import { Sheet } from '../components/ui/Sheet'
import { formatDate } from '../lib/dates'

/**
 * The owner's invitation list: who can open the planner, who has asked to, and the
 * controls to let someone in or take them off. Everything here goes through
 * owner-only functions on the server, so reaching this screen without being
 * the owner shows nothing and can change nothing.
 */

const day = (iso) => (iso ? formatDate(String(iso).slice(0, 10)) : '')

export default function Admin() {
  const { enabled, isAdmin, admin, email: myEmail } = useCloud()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [removing, setRemoving] = useState(null)
  const [note, setNote] = useState('')

  const load = useCallback(async () => {
    try {
      setData(await admin.overview())
      setError('')
    } catch (err) {
      setError(err?.message || "Couldn't load the list.")
    }
  }, [admin])

  useEffect(() => {
    if (enabled && isAdmin) load()
  }, [enabled, isAdmin, load])

  if (!enabled || !isAdmin) return <Navigate to="/" replace />

  const act = async (work, done) => {
    setBusy(true)
    setError('')
    setNote('')
    try {
      await work()
      if (done) setNote(done)
      await load()
    } catch (err) {
      setError(err?.message || 'That did not go through. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim())
  const people = data?.people ?? []
  const requests = data?.requests ?? []

  return (
    <Screen title="Who has access" eyebrow="Owner" back="/more" tabBar={false}>
      {error && (
        <p role="alert" className="mb-4 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          {error}
        </p>
      )}
      {note && (
        <p role="status" className="mb-4 rounded-xl bg-primary-soft px-4 py-3 text-sm text-primary-deep">
          {note}
        </p>
      )}

      <section>
        <SectionHeader title="Invite someone" hint="They can sign in as soon as you add them." />
        <Card>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (!emailOk) return
              const added = email.trim().toLowerCase()
              act(async () => {
                await admin.approve(added, name)
                setEmail('')
                setName('')
              }, `${added} can now sign in.`)
            }}
          >
            <TextField
              label="Their email"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="bride@example.com"
              hint="Use the address they'll sign in with. For Google sign in, that's their Google email."
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <TextField
              label="Name (optional)"
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Button type="submit" full disabled={busy || !emailOk}>
              Invite
            </Button>
          </form>
        </Card>
      </section>

      <section className="mt-7">
        <SectionHeader
          title="Requests"
          hint={requests.length ? 'People who signed in and asked to be let in.' : undefined}
        />
        {data && requests.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">No one is waiting.</p>
          </Card>
        ) : (
          <div className="card divide-y divide-line overflow-hidden p-0">
            {requests.map((request) => (
              <div key={request.user_id} className="px-4 py-3.5">
                <p className="font-medium">{request.name || request.email}</p>
                <p className="mt-0.5 break-all text-sm text-muted">
                  {request.email} · asked {day(request.created_at)}
                </p>
                {request.message && <p className="mt-1.5 text-sm">{request.message}</p>}
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      act(() => admin.approve(request.email, request.name), `${request.email} can now sign in.`)
                    }
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => act(() => admin.dismiss(request.user_id))}
                  >
                    Ignore
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mt-7">
        <SectionHeader title="On the list" hint={people.length ? `${people.length} invited` : undefined} />
        {data && people.length === 0 ? (
          <EmptyState title="Nobody invited yet" body="Add an email above and they'll be able to sign in." />
        ) : (
          <div className="card divide-y divide-line overflow-hidden p-0">
            {people.map((person) => (
              <div key={person.email} className="flex items-start gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{person.name || person.email}</p>
                  {person.name && <p className="break-all text-sm text-muted">{person.email}</p>}
                  <p className="mt-0.5 text-sm text-muted">
                    Invited {day(person.added_at)}
                    {person.last_sign_in_at ? ` · last signed in ${day(person.last_sign_in_at)}` : ''}
                  </p>
                  <div className="mt-1.5">
                    {person.has_signed_in ? (
                      <Pill tone="good">{person.weddings > 0 ? 'Using it' : 'Signed in'}</Pill>
                    ) : (
                      <Pill>Hasn't signed in yet</Pill>
                    )}
                  </div>
                </div>
                <Button size="sm" variant="danger" disabled={busy} onClick={() => setRemoving(person)}>
                  Remove
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="mt-8 text-center text-xs text-muted">
        Signed in as {myEmail}. Owners always have access:{' '}
        {(data?.owners ?? []).join(', ') || '…'}
      </p>

      <Sheet
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title={`Remove ${removing?.name || removing?.email || ''}?`}
        description="They lose access straight away, on every device."
      >
        <div className="space-y-2.5 pb-2">
          <Button
            variant="secondary"
            full
            disabled={busy}
            onClick={() => {
              const target = removing
              setRemoving(null)
              act(() => admin.remove(target.email, false), `${target.email} was removed. Their planner is kept in case you invite them back.`)
            }}
          >
            Remove access, keep their planner
          </Button>
          <Button
            variant="danger"
            full
            disabled={busy}
            onClick={() => {
              const target = removing
              setRemoving(null)
              act(() => admin.remove(target.email, true), `${target.email} was removed and their planner deleted.`)
            }}
          >
            Remove access and delete their planner
          </Button>
          <Button variant="ghost" full onClick={() => setRemoving(null)}>
            Cancel
          </Button>
        </div>
      </Sheet>
    </Screen>
  )
}
