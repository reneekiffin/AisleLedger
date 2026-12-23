import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useWedding } from '../state/WeddingProvider'
import { useTrackedAction } from '../hooks/useAutosave'
import { Screen } from '../components/Screen'
import { Card, EmptyState, Pill, SectionHeader, StatTile } from '../components/ui/Card'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Donut } from '../components/ui/Donut'
import { Button } from '../components/ui/Button'
import { InstallBanner } from '../components/InstallBanner'
import { BackupReminder } from '../components/BackupReminder'
import { ChevronIcon } from '../components/nav/Icons'
import { ChecklistIcon, CoinsIcon, FlagIcon, HandshakeIcon, PencilIcon, WalletIcon } from '../components/nav/PlanIcons'
import { categoryColour } from '../lib/categoryColour'
import { Sheet } from '../components/ui/Sheet'
import { TextField } from '../components/ui/Field'
import { updateWedding } from '../db/repo'
import { formatMoney } from '../lib/money'
import { countdown, formatLongDate, monthDiff, relativeDays, todayISO } from '../lib/dates'
import { upcomingInstallments } from '../lib/calc'
import { markInstallmentPaid } from '../db/repo'
import { syncReminders } from '../lib/notifications'

/**
 * The date at the top of the home screen, and the quickest way to change it:
 * the whole card opens a small sheet for the date and the names. Moving the
 * date re-flows the checklist and the countdown straight away.
 */
function Countdown({ wedding, weddingId }) {
  const track = useTrackedAction()
  const [editing, setEditing] = useState(false)
  const value = countdown(wedding.weddingDate)

  const units = value
    ? [
        { label: value.years === 1 ? 'year' : 'years', n: value.years },
        { label: value.months === 1 ? 'month' : 'months', n: value.months },
        { label: value.days === 1 ? 'day' : 'days', n: value.days },
      ].filter((u, i) => u.n > 0 || i === 2)
    : []

  return (
    <>
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label="Change the wedding date"
        className="card relative block w-full overflow-hidden p-5 text-center focus-ring active:opacity-95"
        style={{
          // A soft wash of the theme's two colours, so the first thing on the
          // screen isn't another white card.
          background:
            'linear-gradient(135deg, rgb(var(--c-primary-soft)) 0%, rgb(var(--c-accent-soft)) 100%)',
        }}
      >
        <p className="eyebrow">{wedding.coupleNames}</p>
        {!value ? (
          <p className="mt-2 font-serif text-2xl">Set your wedding date</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">{formatLongDate(wedding.weddingDate)}</p>
            {value.past ? (
              <p className="mt-3 font-serif text-2xl">Congratulations. The day has been and gone ♥</p>
            ) : value.isToday ? (
              <p className="mt-3 font-serif text-3xl">Today's the day ♥</p>
            ) : (
              <div className="mt-3 flex items-end justify-center gap-6">
                {units.map((u) => (
                  <div key={u.label}>
                    <p className="font-serif text-5xl leading-none tabular-nums text-primary-deep">{u.n}</p>
                    <p className="mt-1.5 text-xs text-muted">{u.label}</p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-surface/80 px-3.5 py-1.5 text-sm font-medium text-primary-deep">
          <PencilIcon width={15} height={15} />
          {value ? 'Change date' : 'Add date'}
        </span>
      </button>

      <WeddingDaySheet
        open={editing}
        onClose={() => setEditing(false)}
        wedding={wedding}
        onSave={(changes) => track(() => updateWedding(weddingId, changes))}
      />
    </>
  )
}

function WeddingDaySheet({ open, onClose, wedding, onSave }) {
  const [date, setDate] = useState('')
  const [names, setNames] = useState('')
  const [seeded, setSeeded] = useState(false)

  if (open && !seeded) {
    setSeeded(true)
    setDate(wedding.weddingDate || '')
    setNames(wedding.coupleNames || '')
  }
  if (!open && seeded) setSeeded(false)

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Your wedding day"
      description="Changing the date moves your checklist and countdown with it."
      footer={
        <div className="pb-1">
          <Button
            full
            disabled={!names.trim()}
            onClick={() => {
              onSave({ weddingDate: date, coupleNames: names.trim() })
              onClose()
            }}
          >
            Save
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <TextField label="Wedding date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <TextField
          label="Couple names"
          autoCapitalize="words"
          value={names}
          onChange={(e) => setNames(e.target.value)}
        />
      </div>
    </Sheet>
  )
}

export default function Dashboard() {
  const { wedding, weddingId, currency, allRollups, totals, schedule, vendors, tasks } = useWedding()
  const track = useTrackedAction()

  const upcoming = useMemo(
    () => upcomingInstallments(schedule, vendors, { days: 30 }),
    [schedule, vendors],
  )

  const thisMonthTasks = useMemo(() => {
    if (!wedding?.weddingDate) return []
    // dueMonthOffset is months relative to the wedding, so "this month" is the
    // offset that lands on the current calendar month.
    const offsetNow = -(monthDiff(todayISO(), wedding.weddingDate) ?? 0)
    return tasks.filter((t) => t.dueMonthOffset === offsetNow)
  }, [tasks, wedding?.weddingDate])

  const donutData = useMemo(
    () =>
      allRollups
        .filter((r) => r.contract > 0)
        // Same colour each category wears on the Budget screen. The index is
        // its place in the full list, not in this filtered one.
        .map((r) => ({
          id: r.category.id ?? '__none',
          name: r.category.name,
          value: r.contract,
          colour: categoryColour(r.category, allRollups.indexOf(r)),
        })),
    [allRollups],
  )

  // Catch-up reminders: anything now inside the 3-day window fires on launch.
  useEffect(() => {
    if (schedule.length) syncReminders(schedule, vendors, currency)
  }, [schedule, vendors, currency])

  if (!wedding) return null

  const openTasks = thisMonthTasks.filter((t) => !t.done)

  return (
    <Screen title="Dashboard" eyebrow="The Wedding Edit">
      <InstallBanner />
      <BackupReminder />

      <Countdown wedding={wedding} weddingId={weddingId} />

      {tasks.length > 0 && (
        <Link to="/checklist" className="card mt-3 flex items-center gap-3 p-4 focus-ring active:bg-sunken">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink"
            style={{ background: 'color-mix(in srgb, var(--cat-6) 20%, transparent)' }}
          >
            <ChecklistIcon width={21} height={21} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">Checklist</span>
              <span className="text-sm tabular-nums text-muted">
                {tasks.filter((t) => t.done).length} of {tasks.length} done
              </span>
            </div>
            <ProgressBar
              className="mt-2"
              value={(tasks.filter((t) => t.done).length / tasks.length) * 100}
              colour="var(--cat-6)"
              label="Checklist progress"
            />
          </div>
          <ChevronIcon width={18} height={18} className="shrink-0 text-muted" />
        </Link>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <StatTile
          label="Target budget"
          value={formatMoney(totals.targetBudget, currency)}
          accent="var(--cat-1)"
          icon={FlagIcon}
        />
        <StatTile
          label="Contract price"
          value={formatMoney(totals.contract, currency)}
          sub={`${Math.round(totals.pctCommitted)}% of target committed`}
          tone={totals.overTarget ? 'warn' : 'default'}
          accent="var(--cat-7)"
          icon={HandshakeIcon}
        />
        <StatTile
          label="Total paid"
          value={formatMoney(totals.paid, currency)}
          sub={`${formatMoney(totals.outstanding, currency)} still owed`}
          accent="var(--cat-6)"
          icon={WalletIcon}
        />
        <StatTile
          label={totals.leftToSpend < 0 ? 'Over target' : 'Left to spend'}
          value={formatMoney(Math.abs(totals.leftToSpend), currency)}
          sub={totals.leftToSpend < 0 ? 'Contracts exceed the target' : 'Uncommitted budget'}
          tone={totals.leftToSpend < 0 ? 'warn' : 'default'}
          accent="var(--cat-4)"
          icon={CoinsIcon}
        />
      </div>

      <Card className="mt-3">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <span className="eyebrow">Paid against contracts</span>
          <span className="text-sm tabular-nums">{Math.round(totals.pctPaid)}%</span>
        </div>
        <ProgressBar value={totals.pctPaid} colour="var(--cat-6)" label="Percent of contracted spend paid" />
      </Card>

      <section className="mt-7">
        <SectionHeader
          title="Where the money's going"
          hint="Contract prices for booked vendors"
          action={
            <Link to="/budget" className="tap flex items-center text-sm font-medium text-primary-deep focus-ring rounded-lg">
              Budget <ChevronIcon width={18} height={18} />
            </Link>
          }
        />
        <Card>
          <Donut data={donutData} currency={currency} centreLabel="Committed" />
        </Card>
      </section>

      <section className="mt-7">
        <SectionHeader
          title="Due in the next 30 days"
          action={
            upcoming.length > 0 && (
              <Link to="/payments" className="tap flex items-center text-sm font-medium text-primary-deep focus-ring rounded-lg">
                All <ChevronIcon width={18} height={18} />
              </Link>
            )
          }
        />
        {upcoming.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">
              Nothing due in the next month. Add installments on the Payments screen to see them here.
            </p>
          </Card>
        ) : (
          <ul className="space-y-2.5">
            {upcoming.slice(0, 5).map((row) => (
              <li key={row.id}>
                <Card className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{row.vendor?.name ?? 'Vendor'}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      {row.label} · {relativeDays(row.dueDate)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="tabular-nums">{formatMoney(row.amount, currency)}</p>
                    {row.daysAway < 0 && (
                      <Pill tone="warn" className="mt-1">
                        Overdue
                      </Pill>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => track(() => markInstallmentPaid(row.id))}
                  >
                    Paid
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-7">
        <SectionHeader
          title="This month"
          action={
            <Link to="/checklist" className="tap flex items-center text-sm font-medium text-primary-deep focus-ring rounded-lg">
              Checklist <ChevronIcon width={18} height={18} />
            </Link>
          }
        />
        {thisMonthTasks.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">Nothing scheduled for this month.</p>
          </Card>
        ) : (
          <Card>
            <p className="text-sm text-muted">
              {openTasks.length === 0
                ? `All ${thisMonthTasks.length} done for this month.`
                : `${openTasks.length} of ${thisMonthTasks.length} still to do.`}
            </p>
            <ul className="mt-3 space-y-2">
              {thisMonthTasks.slice(0, 4).map((task) => (
                <li key={task.id} className="flex items-start gap-2.5 text-sm">
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                      task.done ? 'bg-primary' : 'bg-accent'
                    }`}
                  />
                  <span className={task.done ? 'text-muted line-through' : ''}>{task.title}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      {vendors.length === 0 && (
        <div className="mt-7">
          <EmptyState
            title="No vendors yet"
            body="Add the venue, the photographer, whoever you're talking to — quotes and contracts flow into these numbers."
            action={
              <Button as={Link} to="/budget">
                Add your first vendor
              </Button>
            }
          />
        </div>
      )}
    </Screen>
  )
}
