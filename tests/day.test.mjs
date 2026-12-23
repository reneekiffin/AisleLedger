import { expect, test } from 'vitest'
import { buildGuestMessage, mapLinkFor, smsLink } from '../src/lib/guestMessage'
import { googleCalendarDayUrl, googleCalendarMomentUrls, googleCalendarUrl } from '../src/lib/ics'

const clock = (t) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, ...t.split(':').map(Number)))
const wedding = {
  coupleNames: 'Ana & Ben',
  weddingDate: '2027-10-09',
  dayDetails: {
    ceremonyName: "St Mary's Church", ceremonyAddress: '12 High St, Fort Lauderdale',
    ceremonyMapLink: 'https://maps.app.goo.gl/abc123', ceremonyArriveBy: '15:30', ceremonyTime: '16:00',
    receptionName: 'The Grand Hall', receptionAddress: '5 Ocean Dr', receptionTime: '18:00',
    pickupName: 'Riverside Hotel lobby', pickupTime: '15:00', parking: 'Free behind the venue',
    contactName: 'Maya', contactRole: 'maid of honour', contactPhone: '954 555 0123',
    notes: 'Dress code: cocktail',
  },
}
const entries = [
  { id: 'b', time: '16:00', title: 'Ceremony', note: '' },
  { id: 'a', time: '09:00', title: 'Hair & makeup', note: 'Bridal suite' },
  { id: 'c', time: '18:00', title: 'Dinner', note: '' },
]
const all = { ceremony: true, reception: true, schedule: true, transport: true, contact: true, notes: true }

test('guest message carries places, arrival times and map links', () => {
  const text = buildGuestMessage(wedding, entries, all)
  expect(text).toContain('Ana & Ben wedding')
  expect(text).toContain(`Ceremony: ${clock('16:00')} (please arrive by ${clock('15:30')})`)
  expect(text).toContain('Map: https://maps.app.goo.gl/abc123') // the pasted pin, untouched
  expect(text).toContain('Map: https://www.google.com/maps/search/?api=1&query=The%20Grand%20Hall%2C%205%20Ocean%20Dr')
  expect(text).toContain(`Pick up: be there by ${clock('15:00')}`)
  expect(text).toContain('Parking: Free behind the venue')
  expect(text).toContain('Dress code: cocktail')
  expect(text).toContain('Questions on the day?\nCall or text Maya (maid of honour): 954 555 0123')
  // schedule is in time order
  expect(text.indexOf('Hair & makeup')).toBeLessThan(text.indexOf('Dinner'))
})

test('switching a section off leaves it out, and empty sections never appear', () => {
  const text = buildGuestMessage(wedding, entries, { ...all, schedule: false, notes: false })
  expect(text).not.toContain('Schedule')
  expect(text).not.toContain('Hair & makeup')
  expect(text).not.toContain('Good to know')
  const bare = buildGuestMessage({ coupleNames: 'A & B', weddingDate: '2027-10-09' }, [], all)
  expect(bare.split('\n').length).toBe(2)
})

test('same place for the reception is said once, not repeated', () => {
  const same = { ...wedding, dayDetails: { ...wedding.dayDetails, receptionSamePlace: true } }
  const text = buildGuestMessage(same, [], all)
  expect(text).toContain('Same place as the ceremony')
  expect(text.match(/maps\.app\.goo\.gl/g).length).toBe(1)
})

test('map links: a pasted pin wins; junk is ignored; nothing in, nothing out', () => {
  expect(mapLinkFor({ name: 'X', address: 'Y', mapLink: 'https://maps.app.goo.gl/z' })).toBe('https://maps.app.goo.gl/z')
  expect(mapLinkFor({ name: 'X', address: 'Y', mapLink: 'javascript:alert(1)' })).toContain('google.com/maps/search')
  expect(mapLinkFor({ name: '', address: '', mapLink: '' })).toBe('')
})

test('text message link encodes the whole message', () => {
  expect(smsLink('Hi & bye\nline 2')).toBe('sms:?&body=Hi%20%26%20bye%0Aline%202')
})

test('Google Calendar links', () => {
  const one = new URL(googleCalendarUrl({ title: 'Ceremony', date: '2027-10-09', time: '16:00', endTime: '18:00', location: 'Church' }))
  expect(one.origin + one.pathname).toBe('https://calendar.google.com/calendar/render')
  expect(one.searchParams.get('dates')).toBe('20271009T160000/20271009T180000')
  expect(one.searchParams.get('location')).toBe('Church')

  const moments = googleCalendarMomentUrls(wedding, entries)
  expect(moments.map((m) => m.title)).toEqual(['Hair & makeup', 'Ceremony', 'Dinner'])
  expect(new URL(moments[0].url).searchParams.get('dates')).toBe('20271009T090000/20271009T160000')
  expect(new URL(moments[2].url).searchParams.get('dates')).toBe('20271009T180000/20271009T190000')

  const day = new URL(googleCalendarDayUrl(wedding, entries, { formatTime: clock }))
  expect(day.searchParams.get('dates')).toBe('20271009T090000/20271009T190000')
  expect(day.searchParams.get('details')).toContain('Hair & makeup (Bridal suite)')
  expect(googleCalendarDayUrl({ coupleNames: 'x' }, entries)).toBeNull()
})
