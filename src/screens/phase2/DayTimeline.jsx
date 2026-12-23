import { useMemo, useState } from 'react'
import { useWedding, useWeddingTable } from '../../state/WeddingProvider'
import { useTrackedAction } from '../../hooks/useAutosave'
import { Screen } from '../../components/Screen'
import { Card, EmptyState, SectionHeader } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Sheet } from '../../components/ui/Sheet'
import { TextArea, TextField } from '../../components/ui/Field'
import { PlusIcon } from '../../components/nav/Icons'
import {
  addTimelineEntry,
  deleteTimelineEntry,
  listTimeline,
  seedDayTimeline,
  updateTimelineEntry,
} from '../../db/repo'
import { Link } from 'react-router-dom'
import { buildTimelineIcs, googleCalendarDayUrl, googleCalendarMomentUrls } from '../../lib/ics'
import { dayDetailsOf, formatClock, mainLocation } from '../../lib/guestMessage'
import { shareTextFile } from '../../lib/share'
import { buildTimelineShare, encodeShare, isTooLong, shareLink, shareUrl } from '../../lib/sharelink'
import { formatLongDate } from '../../lib/dates'

export default function DayTimeline() {
  const { wedding, weddingId } = useWedding()
  const entries = useWeddingTable(listTimeline) ?? []
  const track = useTrackedAction()
  const [adding, setAdding] = useState(false)
  const [note, setNote] = useState('')
  const [googling, setGoogling] = useState(false)

  const addToCalendar = async () => {
    try {
      const ics = buildTimelineIcs(wedding, entries)
      const slug = (wedding?.coupleNames || 'wedding')
        .replace(/[^\w]+/g, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase()
      const outcome = await shareTextFile(ics, `${slug || 'wedding'}-day.ics`, 'text/calendar')
      if (outcome !== 'cancelled') {
        setNote('Calendar file ready — open it to add the day to your calendar.')
      }
    } catch (err) {
      setNote(err.message)
    }
  }

  const sharePlan = async () => {
    const fragment = await encodeShare(buildTimelineShare(wedding, entries))
    const url = shareUrl(fragment)
    if (isTooLong(url)) {
      setNote('This timeline is too long to fit in a link. Export the calendar file instead.')
      return
    }
    const outcome = await shareLink(url, `${wedding?.coupleNames ?? 'Our'} wedding day`)
    if (outcome === 'copied') setNote('Link copied — paste it to whoever needs it.')
    else if (outcome === 'failed') setNote("Couldn't share the link on this device.")
  }

  const ordered = useMemo(
    () => entries.slice().sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0)),
    [entries],
  )

  return (
    <Screen
      title="Wedding day"
      eyebrow={wedding?.weddingDate ? formatLongDate(wedding.weddingDate) : undefined}
      back="/more"
      action={
        <button
          type="button"
          onClick={() => setAdding(true)}
          aria-label="Add moment"
          className="tap flex items-center justify-center gap-1.5 rounded-full bg-primary pl-3 pr-4 text-sm font-medium text-white focus-ring max-[359px]:px-0"
        >
          <PlusIcon width={18} height={18} />
          {/* The words, not just a plus: nobody should have to guess what it adds. */}
          <span className="max-[359px]:sr-only">Add moment</span>
        </button>
      }
    >
      {ordered.length === 0 ? (
        <EmptyState
          title="Plan the day hour by hour"
          body="Start from a typical running order and change the times to suit you, or build it from scratch."
          action={
            <div className="flex flex-col gap-2.5">
              <Button onClick={() => track(() => seedDayTimeline(weddingId))}>
                Start from a typical day
              </Button>
              <Button variant="secondary" onClick={() => setAdding(true)}>
                Add the first moment myself
              </Button>
            </div>
          }
        />
      ) : (
        <ol className="relative space-y-3 border-l border-line pl-6">
          {ordered.map((entry) => (
            <li key={entry.id} className="relative">
              <span
                aria-hidden="true"
                className="absolute -left-[27px] top-4 h-2.5 w-2.5 rounded-full border-2 border-canvas bg-primary"
              />
              <Card className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <label className="inline-flex">
                    <span className="sr-only">Time for {entry.title}</span>
                    <input
                      type="time"
                      value={entry.time}
                      onChange={(e) =>
                        track(() => updateTimelineEntry(entry.id, { time: e.target.value }))
                      }
                      className="tap rounded-lg border border-line bg-surface px-2 py-1 font-serif text-lg tabular-nums text-primary-deep focus-ring"
                    />
                  </label>
                  <p className="mt-1.5 font-medium">{entry.title}</p>
                  {entry.note && <p className="mt-1 text-sm text-muted">{entry.note}</p>}
                </div>
                <button
                  type="button"
                  aria-label={`Delete ${entry.title}`}
                  onClick={() => track(() => deleteTimelineEntry(entry.id))}
                  className="tap shrink-0 rounded-lg text-muted focus-ring"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </Card>
            </li>
          ))}
        </ol>
      )}

      {ordered.length > 0 && (
        <section className="mt-7">
          <SectionHeader title="Share the day" hint="For the party, the vendors, anyone" />
          <div className="flex flex-col gap-2.5">
            <Button full variant="secondary" onClick={() => setGoogling(true)}>
              Add to Google Calendar
            </Button>
            <Button full variant="secondary" onClick={addToCalendar}>
              Download calendar file (.ics)
            </Button>
            <Button full variant="secondary" onClick={sharePlan}>
              Share as a link
            </Button>
          </div>
          {note && <p className="mt-2 text-center text-sm text-muted">{note}</p>}
          <p className="mt-3 text-center text-xs leading-relaxed text-muted">
            The calendar file adds every moment as an event and works with Apple Calendar, Outlook
            and Google Calendar. The link carries a read-only copy
            inside it — nothing is uploaded, but anyone with the link can open it.
          </p>
        </section>
      )}

      {ordered.length > 0 && (
        <Link
          to="/details"
          className="card mt-5 flex items-center gap-3 p-4 focus-ring active:bg-sunken"
        >
          <div className="min-w-0 flex-1">
            <p className="font-medium">Day details and guest message</p>
            <p className="mt-0.5 text-sm text-muted">
              Venues, map pins and arrival times, ready to text to guests
            </p>
          </div>
          <span aria-hidden="true" className="text-muted">›</span>
        </Link>
      )}

      <GoogleCalendarSheet
        open={googling}
        onClose={() => setGoogling(false)}
        wedding={wedding}
        entries={ordered}
        onDownload={addToCalendar}
      />

      <AddMomentSheet
        open={adding}
        onClose={() => setAdding(false)}
        onSubmit={(values) => track(() => addTimelineEntry(weddingId, values))}
      />
    </Screen>
  )
}

function AddMomentSheet({ open, onClose, onSubmit }) {
  const [form, setForm] = useState({ time: '14:00', title: '', note: '' })
  const [seeded, setSeeded] = useState(false)

  if (open && !seeded) {
    setSeeded(true)
    setForm({ time: '14:00', title: '', note: '' })
  }
  if (!open && seeded) setSeeded(false)

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add a moment"
      footer={
        <div className="pb-1">
          <Button
            full
            disabled={!form.title.trim()}
            onClick={() => {
              onSubmit(form)
              onClose()
            }}
          >
            Add to the timeline
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <TextField label="Time" type="time" value={form.time} onChange={(e) => set('time', e.target.value)} />
        <TextField
          label="What's happening"
          placeholder="Ceremony"
          autoCapitalize="sentences"
          value={form.title}
          onChange={(e) => set('title', e.target.value)}
        />
        <TextArea
          label="Note (optional)"
          rows={3}
          placeholder="Who needs to be where"
          value={form.note}
          onChange={(e) => set('note', e.target.value)}
        />
      </div>
    </Sheet>
  )
}

/**
 * Google Calendar can only be handed one event per link, so this offers both
 * useful shapes: the whole day as a single event (one tap), or the moments one
 * at a time. The .ics file remains the way to add everything as separate
 * events in one go.
 */
function GoogleCalendarSheet({ open, onClose, wedding, entries, onDownload }) {
  const location = mainLocation(dayDetailsOf(wedding))
  const hasDate = Boolean(wedding?.weddingDate)
  const dayUrl = hasDate ? googleCalendarDayUrl(wedding, entries, { location, formatTime: formatClock }) : null
  const moments = hasDate ? googleCalendarMomentUrls(wedding, entries, { location }) : []

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add to Google Calendar"
      description="Each link opens Google Calendar with the event filled in. Press Save there."
    >
      {!hasDate ? (
        <p className="text-sm text-muted">Add your wedding date in Settings first, so the events have a day to land on.</p>
      ) : (
        <div className="space-y-5 pb-2">
          <div>
            <Button as="a" href={dayUrl} target="_blank" rel="noreferrer" full>
              Add the whole day as one event
            </Button>
            <p className="mt-2 text-sm text-muted">
              One event from the first moment to the last, with the full running order in its notes.
            </p>
          </div>

          <div>
            <p className="eyebrow mb-2">Or add moments one at a time</p>
            <ul className="card divide-y divide-line overflow-hidden p-0">
              {moments.map((moment) => (
                <li key={moment.id}>
                  <a
                    href={moment.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-3 px-4 py-3 focus-ring active:bg-sunken"
                  >
                    <span className="w-20 shrink-0 tabular-nums text-muted">{formatClock(moment.time)}</span>
                    <span className="min-w-0 flex-1 truncate">{moment.title}</span>
                    <span className="shrink-0 text-sm font-medium text-primary-deep">Add</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-sm text-muted">
              Want every moment as its own event in one go? Download the calendar file, then in Google
              Calendar on a computer choose Settings, Import and export, and pick the file.
            </p>
            <Button className="mt-2.5" variant="secondary" full onClick={onDownload}>
              Download calendar file (.ics)
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  )
}
