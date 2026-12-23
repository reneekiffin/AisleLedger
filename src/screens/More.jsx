import { Link } from 'react-router-dom'
import { useWedding, useWeddingTable } from '../state/WeddingProvider'
import { listGuests, listMoodboard, listParty, listTables, listTasks, listTimeline } from '../db/repo'
import { availableSections, dayDetailsOf } from '../lib/guestMessage'
import { useCloud } from '../cloud/CloudProvider'
import { Screen } from '../components/Screen'
import { Card } from '../components/ui/Card'
import { ChevronIcon, RingsIcon } from '../components/nav/Icons'
import {
  AccountIcon,
  ChecklistIcon,
  ClockIcon,
  DownloadIcon,
  GuestListIcon,
  HeartIcon,
  LockIcon,
  PhoneIcon,
  PinIcon,
  SeatingIcon,
  ShieldIcon,
  SlidersIcon,
  SwatchIcon,
} from '../components/nav/PlanIcons'
import { useInstallPrompt } from '../hooks/useInstallPrompt'
import { formatMoney } from '../lib/money'
import { countdown } from '../lib/dates'

/*
 * The planning tools, as tiles. Each has its own colour and icon so they can
 * be told apart at a glance, and a live line underneath saying where that
 * part of the plan stands, so the screen doubles as a progress check.
 */
const PLANNING = [
  { key: 'guests', icon: GuestListIcon, colour: 1, to: '/guests', title: 'Guest list' },
  { key: 'seating', icon: SeatingIcon, colour: 3, to: '/seating', title: 'Seating chart' },
  { key: 'checklist', icon: ChecklistIcon, colour: 6, to: '/checklist', title: 'Checklist' },
  { key: 'timeline', icon: ClockIcon, colour: 7, to: '/timeline', title: 'Day timeline' },
  { key: 'details', icon: PinIcon, colour: 2, to: '/details', title: 'Day details & guest message' },
  { key: 'party', icon: HeartIcon, colour: 5, to: '/party', title: 'Wedding party' },
  { key: 'moodboard', icon: SwatchIcon, colour: 4, to: '/moodboard', title: 'Moodboard' },
]

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** One short, current line per planning tool. */
function usePlanningStatus(wedding) {
  const guests = useWeddingTable(listGuests) ?? []
  const tables = useWeddingTable(listTables) ?? []
  const tasks = useWeddingTable(listTasks) ?? []
  const moments = useWeddingTable(listTimeline) ?? []
  const party = useWeddingTable(listParty) ?? []
  const mood = useWeddingTable(listMoodboard) ?? []

  const attending = guests.filter((g) => g.rsvp !== 'no')
  const tableIds = new Set(tables.map((t) => t.id))
  const seated = attending.filter((g) => g.tableId && tableIds.has(g.tableId)).length
  const coming = guests.filter((g) => g.rsvp === 'yes').length
  const done = tasks.filter((t) => t.done).length
  const has = availableSections(dayDetailsOf(wedding), [])
  const filled = [has.ceremony, has.reception, has.transport].filter(Boolean).length

  return {
    guests: guests.length ? `${guests.length} invited · ${coming} coming` : 'Add or import guests',
    seating: !tables.length
      ? 'Add your tables'
      : `${count(tables.length, 'table')} · ${attending.length - seated} left to seat`,
    checklist: tasks.length ? `${done} of ${tasks.length} done` : 'Built from your date',
    timeline: moments.length ? count(moments.length, 'moment') : 'Plan the day by the hour',
    details: filled ? `${filled} of 3 sections filled in` : 'Venues, map pins, a text for guests',
    party: party.length ? count(party.length, 'person', 'people') : 'Who stands with you',
    moodboard: mood.length ? count(mood.length, 'item') : 'Colours, fonts, photos',
  }
}

function PlanningTile({ item, status, wide }) {
  const Icon = item.icon
  const colour = `var(--cat-${item.colour})`
  return (
    <Link
      to={item.to}
      className={`card relative flex gap-3 overflow-hidden p-4 transition-colors focus-ring active:bg-sunken ${
        wide ? 'col-span-2 flex-row items-center' : 'flex-col'
      }`}
    >
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ background: colour }} />
      <span
        aria-hidden="true"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink"
        style={{ background: `color-mix(in srgb, ${colour} 20%, transparent)` }}
      >
        <Icon width={23} height={23} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium leading-snug">{item.title}</span>
        <span className="mt-1 block text-sm leading-snug text-muted">{status}</span>
      </span>
      {wide && <ChevronIcon width={18} height={18} className="shrink-0 text-muted" />}
    </Link>
  )
}

const APP = [
  { icon: DownloadIcon, to: '/settings#backups', title: 'Back up your data', body: 'Export a copy, or restore one onto a new phone' },
  { icon: SlidersIcon, to: '/settings', title: 'Settings', body: 'Wedding details, theme, reminders' },
  { icon: PhoneIcon, to: '/install', title: 'Install on your phone', body: 'Add The Wedding Edit to your home screen' },
  { icon: LockIcon, to: '/privacy', title: 'Privacy', body: 'What we collect (nothing)' },
]

/** The same list once accounts are on: backups become a side door, not the main one. */
const APP_WITH_ACCOUNT = [
  { icon: AccountIcon, to: '/settings#account', title: 'Your account', body: 'Sign out, syncing, delete your account' },
  { icon: SlidersIcon, to: '/settings', title: 'Settings', body: 'Wedding details, theme, reminders' },
  { icon: PhoneIcon, to: '/install', title: 'Install on your phone', body: 'Add The Wedding Edit to your home screen' },
  { icon: DownloadIcon, to: '/settings#backups', title: 'Export a copy', body: 'Download everything as a file' },
  { icon: LockIcon, to: '/privacy', title: 'Privacy', body: 'What is stored, and where' },
]

function LinkRow({ to, title, body, icon: Icon }) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 px-4 py-3.5 transition-colors focus-ring active:bg-sunken"
    >
      {Icon && (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-deep">
          <Icon width={21} height={21} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        <p className="mt-0.5 text-sm text-muted">{body}</p>
      </div>
      <ChevronIcon width={18} height={18} className="shrink-0 text-muted" />
    </Link>
  )
}

export default function More() {
  const { wedding, currency, totals, weddings } = useWedding()
  const { installed } = useInstallPrompt()
  const cloud = useCloud()
  const appLinks = cloud.enabled ? APP_WITH_ACCOUNT : APP
  const days = countdown(wedding?.weddingDate)
  const planning = usePlanningStatus(wedding)

  return (
    <Screen title="More">
      <Card className="flex items-center gap-3 bg-primary-soft/40">
        <RingsIcon width={30} height={30} className="shrink-0 text-primary-deep" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{wedding?.coupleNames}</p>
          <p className="mt-0.5 text-sm text-muted">
            {days && !days.past ? `${days.totalDays} days to go · ` : ''}
            {formatMoney(totals.contract, currency)} of {formatMoney(totals.targetBudget, currency)}
          </p>
        </div>
      </Card>

      {weddings.length > 1 && (
        <p className="mt-2 px-1 text-sm text-muted">
          {weddings.length} weddings {cloud.enabled ? 'in your account' : 'on this device'} — switch between
          them in Settings.
        </p>
      )}

      <section className="mt-7">
        <h2 className="mb-2.5 px-1 text-sm font-medium text-muted">Planning</h2>
        <div className="grid grid-cols-2 gap-3">
          {PLANNING.map((item, index) => (
            <PlanningTile
              key={item.to}
              item={item}
              status={planning[item.key]}
              wide={PLANNING.length % 2 === 1 && index === PLANNING.length - 1}
            />
          ))}
        </div>
      </section>

      <section className="mt-7">
        <h2 className="mb-2.5 px-1 text-sm font-medium text-muted">App</h2>
        <div className="card divide-y divide-line overflow-hidden p-0">
          {appLinks.filter((item) => item.to !== '/install' || !installed).map((item) => (
            <LinkRow key={item.to} {...item} />
          ))}
        </div>
      </section>

      {cloud.enabled && cloud.isAdmin && (
        <section className="mt-7">
          <h2 className="mb-2.5 px-1 text-sm font-medium text-muted">Owner</h2>
          <div className="card divide-y divide-line overflow-hidden p-0">
            <LinkRow icon={ShieldIcon} to="/admin" title="Who has access" body="Invite people, approve requests, remove access" />
          </div>
        </section>
      )}

      <p className="mt-8 text-center text-xs text-muted">
        {cloud.enabled ? `The Wedding Edit · signed in as ${cloud.email}` : 'The Wedding Edit · everything stays on this device'}
      </p>
    </Screen>
  )
}
