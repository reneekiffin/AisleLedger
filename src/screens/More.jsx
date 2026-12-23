import { Link } from 'react-router-dom'
import { useWedding } from '../state/WeddingProvider'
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

const PHASE_TWO = [
  { icon: GuestListIcon, to: '/guests', title: 'Guest list', body: 'Import from another app, RSVPs, meals and parties' },
  { icon: HeartIcon, to: '/party', title: 'Wedding party', body: 'Who stands with you, and where to buy their outfits' },
  { icon: ChecklistIcon, to: '/checklist', title: '12-month checklist', body: 'Auto-built from your wedding date' },
  { icon: SeatingIcon, to: '/seating', title: 'Seating chart', body: 'Tables, capacity and who sits where' },
  { icon: ClockIcon, to: '/timeline', title: 'Wedding-day timeline', body: 'Hour by hour on the day' },
  { icon: PinIcon, to: '/details', title: 'Day details & guest message', body: 'Venues, map pins, arrival times and a text to send guests' },
  { icon: SwatchIcon, to: '/moodboard', title: 'Moodboard', body: 'Colours, fonts and inspiration' },
]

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
        <div className="card divide-y divide-line overflow-hidden p-0">
          {PHASE_TWO.map((item) => (
            <LinkRow key={item.to} {...item} />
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
