import { RingsIcon } from './Icons'

/*
 * Line icons for the planning sections and the budget categories. Same 24px
 * grid and stroke as nav/Icons.jsx, drawn inline so they work offline and take
 * their colour from the theme.
 */
const base = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
}

const icon = (children) => (p) => (
  <svg {...base} {...p}>
    {children}
  </svg>
)

// ------------------------------------------------------------- sections

export const GuestListIcon = icon(
  <>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <circle cx="4.5" cy="6" r="1.2" />
    <circle cx="4.5" cy="12" r="1.2" />
    <circle cx="4.5" cy="18" r="1.2" />
  </>,
)

export const HeartIcon = icon(
  <path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />,
)

export const ChecklistIcon = icon(
  <>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <path d="m8.5 12.2 2.4 2.4 4.6-5" />
  </>,
)

export const SeatingIcon = icon(
  <>
    <circle cx="12" cy="12" r="4" />
    <circle cx="12" cy="4.3" r="1.3" />
    <circle cx="19.7" cy="12" r="1.3" />
    <circle cx="12" cy="19.7" r="1.3" />
    <circle cx="4.3" cy="12" r="1.3" />
  </>,
)

export const ClockIcon = icon(
  <>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 7.5V12l3 2" />
  </>,
)

export const SwatchIcon = icon(
  <>
    <rect x="4" y="4" width="7" height="7" rx="1.5" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" />
    <circle cx="16.5" cy="16.5" r="3.5" />
  </>,
)

export const PinIcon = icon(
  <>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
    <circle cx="12" cy="10" r="2.4" />
  </>,
)

export const PencilIcon = icon(<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />)

export const FlagIcon = icon(<path d="M6 21V4M6 4.5h11l-2 3.5 2 3.5H6" />)

export const HandshakeIcon = icon(
  <>
    <rect x="5" y="4" width="14" height="16" rx="2.5" />
    <path d="M8.5 9h7M8.5 12.5h7M8.5 16h4" />
  </>,
)

export const WalletIcon = icon(
  <>
    <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H17v3" />
    <rect x="4" y="8" width="16" height="11" rx="2.5" />
    <circle cx="16" cy="13.5" r="1.2" />
  </>,
)

export const CoinsIcon = icon(
  <>
    <ellipse cx="12" cy="7" rx="7" ry="3" />
    <path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" />
  </>,
)

export const AccountIcon = icon(
  <>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20a7 7 0 0 1 14 0" />
  </>,
)

export const SlidersIcon = icon(
  <>
    <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
    <circle cx="16" cy="7" r="2.2" />
    <circle cx="8" cy="17" r="2.2" />
  </>,
)

export const PhoneIcon = icon(
  <>
    <rect x="7" y="3" width="10" height="18" rx="2.5" />
    <path d="M11 17.5h2" />
  </>,
)

export const DownloadIcon = icon(<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />)

export const LockIcon = icon(
  <>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </>,
)

export const ShieldIcon = icon(
  <>
    <path d="M12 3.5 19 6v5c0 4.3-2.8 7.6-7 9.5-4.2-1.9-7-5.2-7-9.5V6z" />
    <path d="m9 12 2.2 2.2 3.8-4.2" />
  </>,
)

// ----------------------------------------------------------- categories

const ForkKnifeIcon = icon(
  <>
    <path d="M5 3v4.5a2 2 0 0 0 4 0V3M7 3v18" />
    <path d="M17 21v-7h-3c0-5 1-8.5 3-11z" />
  </>,
)

const VenueIcon = icon(
  <>
    <path d="M4 20V10.5L12 4l8 6.5V20z" />
    <path d="M10 20v-4.5a2 2 0 0 1 4 0V20" />
  </>,
)

const CameraIcon = icon(
  <>
    <rect x="3" y="7" width="18" height="13" rx="2.5" />
    <path d="m8.5 7 1.3-3h4.4l1.3 3" />
    <circle cx="12" cy="13.5" r="3.4" />
  </>,
)

const VideoIcon = icon(
  <>
    <rect x="3" y="7" width="12" height="10" rx="2" />
    <path d="m15 11 6-3.5v9L15 13z" />
  </>,
)

const FlowerIcon = icon(
  <>
    <path d="M12 13c-3 0-5-2.2-5-5.2V4l2.5 2L12 3.5 14.5 6 17 4v3.8c0 3-2 5.2-5 5.2z" />
    <path d="M12 13v8M12 18.5c-2 0-3.6-1-4.5-2.7M12 18.5c2 0 3.6-1 4.5-2.7" />
  </>,
)

const MusicIcon = icon(
  <>
    <path d="M9 18V6l10-2v12" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="16.5" cy="16" r="2.5" />
  </>,
)

const HangerIcon = icon(
  <>
    <path d="M12 9V7.6a2 2 0 1 0-2-2" />
    <path d="M12 9 20.3 15a1.1 1.1 0 0 1-.6 2H4.3a1.1 1.1 0 0 1-.6-2z" />
  </>,
)

const CakeIcon = icon(
  <>
    <path d="M5 20v-6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6M3.5 20h17" />
    <path d="M8 12V9.5A1.5 1.5 0 0 1 9.5 8h5A1.5 1.5 0 0 1 16 9.5V12M12 8V5" />
  </>,
)

const EnvelopeIcon = icon(
  <>
    <rect x="3" y="6" width="18" height="13" rx="2.5" />
    <path d="m3.8 8 8.2 6 8.2-6" />
  </>,
)

const GiftIcon = icon(
  <>
    <rect x="4.5" y="10.5" width="15" height="9.5" rx="1.5" />
    <path d="M3.5 7.5h17v3h-17zM12 7.5V20" />
    <path d="M12 7.5C10.5 4.5 7 4 7 5.8S9.5 7.5 12 7.5zm0 0c1.5-3 5-3.5 5-1.7S14.5 7.5 12 7.5z" />
  </>,
)

const CarIcon = icon(
  <>
    <path d="M3.5 17v-4.2l2-5.3h13l2 5.3V17z" />
    <path d="M6 17v2M18 17v2M4.5 12.5h15" />
    <circle cx="7.5" cy="14.7" r=".9" />
    <circle cx="16.5" cy="14.7" r=".9" />
  </>,
)

const ChairIcon = icon(<path d="M7 4v9h10V4M7 8.5h10M7 13v7M17 13v7M5.5 13h13" />)

const DocumentIcon = icon(
  <>
    <path d="M7 3.5h8l4 4V20.5H7z" />
    <path d="M15 3.5v4h4M10 12.5h6M10 16.5h6" />
  </>,
)

const BedIcon = icon(<path d="M3.5 18v-6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v6M3.5 15h17M6.5 10V7.5a1.5 1.5 0 0 1 1.5-1.5h8a1.5 1.5 0 0 1 1.5 1.5V10M3.5 18v1.5M20.5 18v1.5" />)

const PlaneIcon = icon(<path d="m3.5 12.5 17-8-6 16-3-6.5z" />)

const TagIcon = icon(
  <>
    <path d="M4 12.5V5a1 1 0 0 1 1-1h7.5l7.5 7.5-8.5 8.5z" />
    <circle cx="8.5" cy="8.5" r="1.3" />
  </>,
)

/**
 * Matched on words in the category's name, first hit wins, so renamed and
 * hand-made categories ("Florist", "DJ + band", "Hair & makeup") still get a
 * sensible picture. Anything unrecognised gets the tag.
 */
const CATEGORY_ICONS = [
  [/photo/, CameraIcon],
  [/video|film|cinema/, VideoIcon],
  [/cater|food|bar\b|drink|dinner|meal|rehearsal/, ForkKnifeIcon],
  [/cake|dessert|sweet|bak/, CakeIcon],
  [/venue|ceremony site|reception|hall|church/, VenueIcon],
  [/flower|flor|decor|styl/, FlowerIcon],
  [/music|entertain|dj|band|danc/, MusicIcon],
  [/attire|beauty|dress|suit|tux|hair|make-?up|gown/, HangerIcon],
  [/ring|jewel/, RingsIcon],
  [/station|invit|paper|print|sign/, EnvelopeIcon],
  [/favou?r|gift/, GiftIcon],
  [/transport|car\b|limo|shuttle|bus\b/, CarIcon],
  [/rental|hire|chair|tent|linen|furniture/, ChairIcon],
  [/officiant|licen[cs]e|legal|celebrant|insurance|planner|coordinat/, DocumentIcon],
  [/hotel|accommodation|lodging|room/, BedIcon],
  [/honeymoon|travel|flight/, PlaneIcon],
]

export function categoryIcon(name) {
  const text = String(name || '').toLowerCase()
  for (const [pattern, Icon] of CATEGORY_ICONS) if (pattern.test(text)) return Icon
  return TagIcon
}
