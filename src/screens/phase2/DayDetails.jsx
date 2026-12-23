import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useWedding, useWeddingTable } from '../../state/WeddingProvider'
import { useAutosaveField } from '../../hooks/useAutosave'
import { Screen } from '../../components/Screen'
import { Card, SectionHeader } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Sheet } from '../../components/ui/Sheet'
import { TextArea, TextField, Toggle } from '../../components/ui/Field'
import { ChevronIcon } from '../../components/nav/Icons'
import { listTimeline, updateWedding } from '../../db/repo'
import { formatLongDate } from '../../lib/dates'
import {
  availableSections,
  buildGuestMessage,
  dayDetailsOf,
  formatClock,
  isWebLink,
  mapLinkFor,
  smsLink,
} from '../../lib/guestMessage'

/**
 * The practical details of the day in one place — where the ceremony and
 * reception are, when they start, how to get there — and a ready-to-send text
 * for guests built from them.
 */
export default function DayDetails() {
  const { wedding, weddingId } = useWedding()
  const entries = useWeddingTable(listTimeline) ?? []
  const [messaging, setMessaging] = useState(false)

  const stored = useMemo(() => dayDetailsOf(wedding), [wedding])
  const [details, setDetails] = useAutosaveField(stored, (value) =>
    updateWedding(weddingId, { dayDetails: value }),
  )
  const set = (key) => (eventOrValue) =>
    setDetails({ ...details, [key]: eventOrValue?.target ? eventOrValue.target.value : eventOrValue })

  if (!wedding) return null

  // What the message would be built from right now, including unsaved typing.
  const draft = { ...wedding, dayDetails: details }
  const has = availableSections(details, entries)
  const anything = has.ceremony || has.reception || has.transport || has.contact || has.notes || has.schedule
  const moments = entries.filter((e) => e.time && e.title).slice().sort((a, b) => (a.time < b.time ? -1 : 1))

  return (
    <Screen
      title="Day details"
      eyebrow={wedding.weddingDate ? formatLongDate(wedding.weddingDate) : undefined}
      back="/more"
    >
      <p className="text-sm text-muted">
        Everything guests ask about, in one place. Fill in what you know, then turn it into a text
        message to send them.
      </p>

      <section className="mt-6">
        <SectionHeader title="Ceremony" />
        <Card className="space-y-5">
          <PlaceFields prefix="ceremony" details={details} set={set} namePlaceholder="St Mary's Church" />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Guests arrive by"
              type="time"
              value={details.ceremonyArriveBy}
              onChange={set('ceremonyArriveBy')}
            />
            <TextField
              label="Ceremony starts"
              type="time"
              value={details.ceremonyTime}
              onChange={set('ceremonyTime')}
            />
          </div>
        </Card>
      </section>

      <section className="mt-7">
        <SectionHeader title="Reception" />
        <Card className="space-y-5">
          <Toggle
            label="Same place as the ceremony"
            checked={details.receptionSamePlace}
            onChange={set('receptionSamePlace')}
          />
          {!details.receptionSamePlace && (
            <PlaceFields prefix="reception" details={details} set={set} namePlaceholder="The Grand Hall" />
          )}
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Guests arrive by"
              type="time"
              value={details.receptionArriveBy}
              onChange={set('receptionArriveBy')}
            />
            <TextField
              label="Reception starts"
              type="time"
              value={details.receptionTime}
              onChange={set('receptionTime')}
            />
          </div>
        </Card>
      </section>

      <section className="mt-7">
        <SectionHeader title="Timeline of the day" hint={moments.length ? `${moments.length} moments` : undefined} />
        <Link to="/timeline" className="card flex items-center gap-3 p-4 focus-ring active:bg-sunken">
          <div className="min-w-0 flex-1">
            {moments.length === 0 ? (
              <p className="text-sm text-muted">Nothing planned yet. Build the running order hour by hour.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {moments.slice(0, 5).map((moment) => (
                  <li key={moment.id} className="flex gap-3">
                    <span className="w-20 shrink-0 tabular-nums text-muted">{formatClock(moment.time)}</span>
                    <span className="min-w-0 truncate">{moment.title}</span>
                  </li>
                ))}
                {moments.length > 5 && <li className="text-muted">and {moments.length - 5} more</li>}
              </ul>
            )}
          </div>
          <ChevronIcon width={18} height={18} className="shrink-0 text-muted" />
        </Link>
      </section>

      <section className="mt-7">
        <SectionHeader title="Getting there" hint="A shuttle or meeting point, if there is one" />
        <Card className="space-y-5">
          <PlaceFields
            prefix="pickup"
            details={details}
            set={set}
            nameLabel="Pick-up point"
            namePlaceholder="Riverside Hotel lobby"
          />
          <TextField
            label="Be at the pick-up point by"
            type="time"
            value={details.pickupTime}
            onChange={set('pickupTime')}
          />
          <TextArea
            label="Transport"
            rows={3}
            placeholder="A shuttle leaves the Riverside Hotel at 3:15 PM and returns at 11 PM."
            value={details.transport}
            onChange={set('transport')}
          />
          <TextField
            label="Parking"
            placeholder="Free parking behind the venue"
            value={details.parking}
            onChange={set('parking')}
          />
        </Card>
      </section>

      <section className="mt-7">
        <SectionHeader title="Day-of contact" hint="Who guests should call, so it isn't you" />
        <Card className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Name"
              placeholder="Maya"
              autoCapitalize="words"
              value={details.contactName}
              onChange={set('contactName')}
            />
            <TextField
              label="Who they are"
              placeholder="Maid of honour"
              value={details.contactRole}
              onChange={set('contactRole')}
            />
          </div>
          <TextField
            label="Phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="(954) 555 0123"
            value={details.contactPhone}
            onChange={set('contactPhone')}
            hint="A planner, coordinator, or someone in the wedding party works well."
          />
        </Card>
      </section>

      <section className="mt-7">
        <SectionHeader title="Good to know" />
        <Card>
          <TextArea
            label="Anything else"
            rows={3}
            placeholder="Dress code, where to stay, who to call on the day…"
            value={details.notes}
            onChange={set('notes')}
          />
        </Card>
      </section>

      <div className="mt-7">
        <Button full size="lg" disabled={!anything} onClick={() => setMessaging(true)}>
          Create a message for guests
        </Button>
        {!anything && (
          <p className="mt-2 text-center text-sm text-muted">Add a venue, a time or a note first.</p>
        )}
      </div>

      <GuestMessageSheet
        open={messaging}
        onClose={() => setMessaging(false)}
        wedding={draft}
        entries={entries}
        has={has}
      />
    </Screen>
  )
}

/**
 * Name, address and map pin for one place. The pin is optional: without it
 * the map link is a search for the name and address, which the "Check the map"
 * link lets you test before sending it to anyone.
 */
function PlaceFields({ prefix, details, set, namePlaceholder, nameLabel = 'Venue name' }) {
  const name = details[`${prefix}Name`]
  const address = details[`${prefix}Address`]
  const pin = details[`${prefix}MapLink`]
  const link = mapLinkFor({ name, address, mapLink: pin })
  const pinInvalid = Boolean(pin.trim()) && !isWebLink(pin)
  return (
    <>
      <TextField
        label={nameLabel}
        placeholder={namePlaceholder}
        autoCapitalize="words"
        value={name}
        onChange={set(`${prefix}Name`)}
      />
      <TextField label="Address" autoComplete="off" value={address} onChange={set(`${prefix}Address`)} />
      <TextField
        label="Google Maps pin (optional)"
        type="url"
        inputMode="url"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="https://maps.app.goo.gl/…"
        value={pin}
        onChange={set(`${prefix}MapLink`)}
        error={pinInvalid ? 'That needs to be a link starting with https://' : undefined}
        hint="In Google Maps, find the exact spot, tap Share, copy the link and paste it here. Guests who tap it land on that pin."
      />
      {link && (
        <a
          href={link}
          target="_blank"
          rel="noreferrer"
          className="tap inline-flex items-center text-sm font-medium text-primary-deep underline underline-offset-2 focus-ring"
        >
          {isWebLink(pin) ? 'Check the pin on the map' : 'Check where the address lands on the map'}
        </a>
      )}
    </>
  )
}

const SECTIONS = [
  ['ceremony', 'Ceremony'],
  ['reception', 'Reception'],
  ['schedule', 'Timeline of the day'],
  ['transport', 'Getting there'],
  ['contact', 'Day-of contact'],
  ['notes', 'Good to know'],
]

function GuestMessageSheet({ open, onClose, wedding, entries, has }) {
  // The timeline often holds private moments (hair and makeup, vendor arrivals),
  // so it starts switched off and is something you opt in to.
  const defaults = { ceremony: true, reception: true, schedule: false, transport: true, contact: true, notes: true }
  const [include, setInclude] = useState(defaults)
  const [text, setText] = useState('')
  const [edited, setEdited] = useState(false)
  const [seeded, setSeeded] = useState(false)
  const [status, setStatus] = useState('')

  const suggested = useMemo(() => buildGuestMessage(wedding, entries, include), [wedding, entries, include])

  if (open && !seeded) {
    setSeeded(true)
    setInclude(defaults)
    setEdited(false)
    setStatus('')
  }
  if (!open && seeded) setSeeded(false)

  // Follow the switches until the person starts typing their own wording.
  useEffect(() => {
    if (open && !edited) setText(suggested)
  }, [open, edited, suggested])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('Copied. Paste it into any message.')
    } catch {
      setStatus("Couldn't copy on this device. Select the text and copy it by hand.")
    }
  }

  const share = async () => {
    try {
      await navigator.share({ text })
    } catch (err) {
      if (err?.name !== 'AbortError') setStatus("Couldn't open the share menu on this device.")
    }
  }

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Message for guests"
      description="Choose what to include, tweak the wording, then send it."
      footer={
        <div className="space-y-2.5 pb-1">
          {text.trim() ? (
            <Button as="a" href={smsLink(text)} full>
              Send as a text message
            </Button>
          ) : (
            <Button full disabled>
              Send as a text message
            </Button>
          )}
          <div className="flex gap-2.5">
            {canShare && (
              <Button full variant="secondary" disabled={!text.trim()} onClick={share}>
                Share
              </Button>
            )}
            <Button full variant="secondary" disabled={!text.trim()} onClick={copy}>
              Copy
            </Button>
          </div>
          {status && (
            <p role="status" className="text-center text-sm text-muted">
              {status}
            </p>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {SECTIONS.filter(([key]) => has[key]).map(([key, label]) => (
          <Toggle
            key={key}
            label={label}
            description={key === 'schedule' ? 'Every moment on your timeline. Delete any that are just for you.' : undefined}
            checked={include[key]}
            onChange={(next) => {
              setInclude((current) => ({ ...current, [key]: next }))
              setEdited(false)
            }}
          />
        ))}

        <TextArea
          label="Your message"
          rows={12}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setEdited(true)
          }}
          hint={`${text.length} characters${edited ? '. Changing a switch above rebuilds the message.' : ''}`}
        />
      </div>
    </Sheet>
  )
}
