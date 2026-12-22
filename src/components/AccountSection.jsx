import { useState } from 'react'
import { useCloud } from '../cloud/CloudProvider'
import { Card } from './ui/Card'
import { Button } from './ui/Button'
import { ConfirmSheet } from './ui/Sheet'

function syncLine(sync) {
  if (sync.phase === 'syncing') return 'Saving to your account…'
  if (sync.phase === 'offline') return "You're offline. Changes are kept on this device and sent when you're back."
  if (sync.phase === 'error') return "Couldn't reach your account just now. Changes are kept on this device and will be sent."
  if (sync.lastSyncedAt) {
    const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(
      new Date(sync.lastSyncedAt),
    )
    return `Everything is saved to your account. Last checked ${time}.`
  }
  return 'Connecting to your account…'
}

/** Settings → Account. Only rendered when accounts are switched on. */
export function AccountSection() {
  const { email, sync, syncNow, signOut, deleteAccount } = useCloud()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (work) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(err?.message || 'That did not go through. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Card className="space-y-4">
        <div>
          <p className="text-sm text-muted">Signed in as</p>
          <p className="break-all font-medium">{email}</p>
        </div>

        <div className="rounded-xl bg-sunken px-4 py-3">
          <p className="text-sm" role="status" aria-live="polite">
            {syncLine(sync)}
          </p>
        </div>

        <p className="text-sm leading-relaxed text-muted">
          Sign in with this same email on another phone, tablet or computer and your planner will be
          there. It also keeps working without a connection.
        </p>

        <div className="flex gap-3">
          <Button full variant="secondary" disabled={busy} onClick={() => run(() => syncNow())}>
            Sync now
          </Button>
          <Button
            full
            variant="secondary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await signOut()
              })
            }
          >
            Sign out
          </Button>
        </div>

        {error && <p className="text-sm text-warn">{error}</p>}

        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirmDelete(true)}
          className="text-sm text-warn underline underline-offset-2 focus-ring disabled:opacity-45"
        >
          Delete my account and everything in it
        </button>
      </Card>

      <ConfirmSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => run(deleteAccount)}
        title="Delete your account?"
        body="Your sign in and every wedding, vendor, payment, guest and task saved in your account are permanently deleted, on this device and everywhere else. This can't be undone. Export a copy first if you might want it."
        confirmLabel="Delete everything"
      />
    </>
  )
}
