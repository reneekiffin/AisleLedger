import { formatLongDate } from './dates'

/**
 * The practical details guests keep asking for, kept on the wedding record as
 * `dayDetails`, and the plain-text message built from them.
 */

export const EMPTY_DAY_DETAILS = Object.freeze({
  ceremonyName: '',
  ceremonyAddress: '',
  ceremonyMapLink: '',
  ceremonyArriveBy: '',
  ceremonyTime: '',
  receptionSamePlace: false,
  receptionName: '',
  receptionAddress: '',
  receptionMapLink: '',
  receptionArriveBy: '',
  receptionTime: '',
  pickupName: '',
  pickupAddress: '',
  pickupMapLink: '',
  pickupTime: '',
  transport: '',
  parking: '',
  contactName: '',
  contactRole: '',
  contactPhone: '',
  notes: '',
})

export const dayDetailsOf = (wedding) => ({ ...EMPTY_DAY_DETAILS, ...(wedding?.dayDetails ?? {}) })

/** '14:30' -> '2:30 PM' (or the reader's own 24-hour style where that's the norm). */
export function formatClock(time) {
  if (!time) return ''
  const [hours, minutes] = String(time).split(':').map(Number)
  if (Number.isNaN(hours)) return ''
  const at = new Date(2000, 0, 1, hours, minutes || 0)
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(at)
}

/** Where the reception is, following the "same place" switch. */
export function receptionPlace(details) {
  return details.receptionSamePlace
    ? { name: details.ceremonyName, address: details.ceremonyAddress, mapLink: details.ceremonyMapLink }
    : { name: details.receptionName, address: details.receptionAddress, mapLink: details.receptionMapLink }
}

/** True for a pasted link we're willing to send to guests. */
export function isWebLink(value) {
  try {
    return new URL(String(value || '').trim()).protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * The map link for a place.
 *
 * A pin link pasted from Google Maps wins, because it points at the exact
 * spot (the right entrance, the marquee in the field) rather than wherever a
 * search for the address happens to land. Without one, fall back to a Google
 * Maps search for the name and address, which is right for most venues.
 */
export function mapLinkFor({ name, address, mapLink }) {
  if (isWebLink(mapLink)) return String(mapLink).trim()
  const query = [name, address].map((part) => String(part || '').trim()).filter(Boolean).join(', ')
  if (!query) return ''
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

/** The best single address for a calendar event. */
export function mainLocation(details) {
  return [details.ceremonyName, details.ceremonyAddress].filter(Boolean).join(', ')
}

const place = (name, address) => [name, address].map((part) => String(part || '').trim()).filter(Boolean)

/** Which parts have anything to say, so empty switches can be hidden. */
export function availableSections(details, entries) {
  const reception = receptionPlace(details)
  return {
    ceremony: Boolean(details.ceremonyName || details.ceremonyAddress || details.ceremonyTime),
    reception: Boolean(reception.name || reception.address || details.receptionTime),
    schedule: entries.some((e) => e.time && e.title),
    transport: Boolean(
      details.transport.trim() || details.parking.trim() || details.pickupName.trim() ||
        details.pickupAddress.trim() || details.pickupTime,
    ),
    contact: Boolean(details.contactName.trim() || details.contactPhone.trim()),
    notes: Boolean(details.notes.trim()),
  }
}

/**
 * @param {object} wedding
 * @param {Array}  entries  timeline moments [{ time, title }]
 * @param {object} include  { ceremony, reception, schedule, transport, contact, notes }
 */
export function buildGuestMessage(wedding, entries, include) {
  const details = dayDetailsOf(wedding)
  const has = availableSections(details, entries)
  const blocks = []

  const heading = [`${wedding?.coupleNames || 'Our'} wedding`.trim()]
  if (wedding?.weddingDate) heading.push(formatLongDate(wedding.weddingDate))
  blocks.push(heading.join('\n'))

  /** "Ceremony: 4:00 PM (please arrive by 3:30 PM)" */
  const titled = (label, time, arriveBy) => {
    const start = time ? `${label}: ${formatClock(time)}` : label
    return arriveBy ? `${start} (please arrive by ${formatClock(arriveBy)})` : start
  }
  const withMap = (spot) => {
    const link = mapLinkFor(spot)
    return [...place(spot.name, spot.address), ...(link ? [`Map: ${link}`] : [])]
  }

  if (include.ceremony && has.ceremony) {
    const spot = { name: details.ceremonyName, address: details.ceremonyAddress, mapLink: details.ceremonyMapLink }
    blocks.push([titled('Ceremony', details.ceremonyTime, details.ceremonyArriveBy), ...withMap(spot)].join('\n'))
  }

  if (include.reception && has.reception) {
    const where = details.receptionSamePlace && include.ceremony && has.ceremony
      ? ['Same place as the ceremony']
      : withMap(receptionPlace(details))
    blocks.push([titled('Reception', details.receptionTime, details.receptionArriveBy), ...where].join('\n'))
  }

  if (include.schedule && has.schedule) {
    const lines = entries
      .filter((e) => e.time && e.title)
      .slice()
      .sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0))
      .map((e) => `${formatClock(e.time)}  ${e.title}`)
    blocks.push(['Schedule', ...lines].join('\n'))
  }

  if (include.transport && has.transport) {
    const lines = ['Getting there']
    const pickup = { name: details.pickupName, address: details.pickupAddress, mapLink: details.pickupMapLink }
    if (pickup.name.trim() || pickup.address.trim() || details.pickupTime) {
      lines.push(details.pickupTime ? `Pick up: be there by ${formatClock(details.pickupTime)}` : 'Pick up')
      lines.push(...withMap(pickup))
    }
    if (details.transport.trim()) lines.push(details.transport.trim())
    if (details.parking.trim()) lines.push(`Parking: ${details.parking.trim()}`)
    blocks.push(lines.join('\n'))
  }

  if (include.contact && has.contact) {
    // Who guests should ring on the day, so it isn't the couple.
    const who = [details.contactName.trim(), details.contactRole.trim() ? `(${details.contactRole.trim()})` : '']
      .filter(Boolean)
      .join(' ')
    const line = [who, details.contactPhone.trim()].filter(Boolean).join(': ')
    blocks.push(['Questions on the day?', `Call or text ${line}`].join('\n'))
  }

  if (include.notes && has.notes) blocks.push(['Good to know', details.notes.trim()].join('\n'))

  return blocks.join('\n\n')
}

/** Opens the phone's Messages app with the text filled in and no recipient. */
export function smsLink(body) {
  // `?&body=` is the one spelling both iOS and Android accept.
  return `sms:?&body=${encodeURIComponent(body)}`
}
