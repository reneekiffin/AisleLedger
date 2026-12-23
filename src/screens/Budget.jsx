import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useWedding } from '../state/WeddingProvider'
import { useTrackedAction } from '../hooks/useAutosave'
import { Screen } from '../components/Screen'
import { Card, EmptyState, Pill, SectionHeader, StatTile } from '../components/ui/Card'
import { DualProgress, ProgressBar } from '../components/ui/ProgressBar'
import { Button } from '../components/ui/Button'
import { Sheet, ConfirmSheet } from '../components/ui/Sheet'
import { CurrencyField, TextField, Toggle } from '../components/ui/Field'
import { ChevronIcon, PlusIcon } from '../components/nav/Icons'
import { categoryIcon } from '../components/nav/PlanIcons'
import { COLOUR_SLOTS, categoryColour } from '../lib/categoryColour'
import { formatMoney, parseMoney } from '../lib/money'
import { addCategory, addVendor, chooseVendor, deleteCategory, updateCategory, updateWedding } from '../db/repo'
import { paymentsByVendor, vendorContract } from '../lib/calc'
import { VendorSheet } from './Vendors'

function CategoryEditor({ open, onClose, category, currency, guestCount, onSubmit, onDelete, onHide }) {
  const editing = !!category
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [rate, setRate] = useState('')
  const [isPerHead, setIsPerHead] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [seeded, setSeeded] = useState(null)

  // Re-seed the form whenever the sheet opens on a different category.
  const key = category?.id ?? '__new'
  if (open && seeded !== key) {
    setSeeded(key)
    setName(category?.name ?? '')
    setAmount(category ? String(category.budgetAmount) : '')
    setRate(category?.perHeadRate ? String(category.perHeadRate) : '')
    setIsPerHead(!!category?.isPerHead)
  }
  if (!open && seeded !== null) setSeeded(null)

  const derivedAmount = isPerHead && rate !== '' ? Math.round(parseMoney(rate) * guestCount) : parseMoney(amount)

  const submit = () => {
    onSubmit({
      name,
      isPerHead,
      // For per-head categories the rate is the source of truth; the repo
      // derives the budget from it.
      ...(isPerHead ? { perHeadRate: parseMoney(rate) } : { budgetAmount: parseMoney(amount) }),
    })
    onClose()
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={editing ? 'Edit category' : 'New category'}
        footer={
          <div className="flex gap-3 pb-1">
            {editing && (
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
            )}
            {editing && onHide && (
              <Button
                variant="secondary"
                onClick={() => {
                  onHide()
                  onClose()
                }}
              >
                Hide
              </Button>
            )}
            <Button full disabled={!name.trim()} onClick={submit}>
              {editing ? 'Save changes' : 'Add category'}
            </Button>
          </div>
        }
      >
        <div className="space-y-5">
          <TextField
            label="Category name"
            placeholder="Photography"
            autoCapitalize="words"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <Toggle
            label="Priced per guest"
            description={`Budget = rate × ${guestCount} guests, recalculated whenever the headcount changes`}
            checked={isPerHead}
            onChange={setIsPerHead}
          />

          {isPerHead ? (
            <>
              <CurrencyField
                label="Rate per guest"
                currency={currency}
                value={rate}
                onChange={setRate}
                suffix="a head"
              />
              <p className="rounded-xl bg-sunken px-4 py-3 text-sm text-muted">
                Budget for {guestCount} guests:{' '}
                <strong className="font-medium text-ink">{formatMoney(derivedAmount, currency)}</strong>
              </p>
            </>
          ) : (
            <CurrencyField label="Budget" currency={currency} value={amount} onChange={setAmount} />
          )}
        </div>
      </Sheet>

      <ConfirmSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          onDelete()
          onClose()
        }}
        title={`Delete ${category?.name}?`}
        body="Vendors in this category are kept — they just become uncategorised. Payments are untouched."
      />
    </>
  )
}

function GuestCountSheet({ open, onClose, wedding, currency, perHeadCount, onSave }) {
  const [value, setValue] = useState(String(wedding?.guestCount ?? ''))
  const [seeded, setSeeded] = useState(false)

  if (open && !seeded) {
    setSeeded(true)
    setValue(String(wedding?.guestCount ?? ''))
  }
  if (!open && seeded) setSeeded(false)

  const next = Number(value) || 0

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Guest count"
      description={`${perHeadCount} ${perHeadCount === 1 ? 'category is' : 'categories are'} priced per head`}
      footer={
        <div className="pb-1">
          <Button
            full
            onClick={() => {
              onSave(next)
              onClose()
            }}
          >
            Update headcount
          </Button>
        </div>
      }
    >
      <TextField
        label="Guests"
        inputMode="numeric"
        enterKeyHint="done"
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/[^0-9]/g, ''))}
      />
      <p className="mt-4 text-sm text-muted">
        Per-head budgets keep their rate and re-price to the new headcount. Everything else stays put.
      </p>
      {wedding?.targetBudget > 0 && next > 0 && (
        <p className="mt-3 rounded-xl bg-sunken px-4 py-3 text-sm text-muted">
          {formatMoney(Math.round(wedding.targetBudget / next), currency)} a guest across the whole budget.
        </p>
      )}
    </Sheet>
  )
}

const OPEN_KEY = 'wedding-edit:budget-open'

/**
 * "Where the budget goes": one bar, split by how much each category is
 * allocated, with the legend directly underneath so no colour stands alone.
 */
function AllocationBar({ rollups, currency }) {
  const total = rollups.reduce((sum, r) => sum + (r.category.hidden ? 0 : Math.max(r.budget, 0)), 0)
  if (total <= 0) return null

  const named = []
  let otherAmount = 0
  let otherCount = 0
  rollups.forEach((rollup, index) => {
    if (rollup.budget <= 0 || rollup.category.hidden) return
    if (rollup.category.id && index < COLOUR_SLOTS) {
      named.push({ key: rollup.category.id, name: rollup.category.name, amount: rollup.budget, colour: categoryColour(rollup.category, index) })
    } else {
      otherAmount += rollup.budget
      otherCount += 1
    }
  })
  const parts = otherAmount > 0
    ? [...named, { key: '__other', name: otherCount === 1 ? 'Other' : `${otherCount} others`, amount: otherAmount, colour: 'var(--cat-other)' }]
    : named
  const pct = (amount) => (amount / total) * 100
  const label = (amount) => {
    const value = pct(amount)
    return value > 0 && value < 1 ? '<1%' : `${Math.round(value)}%`
  }

  return (
    <Card className="mb-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="eyebrow">Where the budget goes</p>
        <p className="text-sm tabular-nums text-muted">{formatMoney(total, currency)} allocated</p>
      </div>

      <div
        className="mt-3 flex h-4 w-full gap-[2px] overflow-hidden rounded-full"
        role="img"
        aria-label={`Budget split: ${parts.map((p) => `${p.name} ${label(p.amount)}`).join(', ')}`}
      >
        {parts.map((part) => (
          <div
            key={part.key}
            title={`${part.name}: ${formatMoney(part.amount, currency)} (${label(part.amount)})`}
            className="h-full min-w-[3px]"
            style={{ width: `${pct(part.amount)}%`, background: part.colour }}
          />
        ))}
      </div>

      <ul className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-1.5">
        {parts.map((part) => (
          <li key={part.key} className="flex min-w-0 items-center gap-2 text-sm">
            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: part.colour }} />
            <span className="min-w-0 flex-1 truncate">{part.name}</span>
            <span className="shrink-0 tabular-nums text-muted">{label(part.amount)}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/**
 * One category's vendors, in the order the decision happens:
 * quotes side by side, pick one, then watch its payments.
 *
 *   considering  ->  quote, how it sits against the budget, a Choose button
 *   booked       ->  contract price and how much of it is paid
 */
function CategoryVendors({ rollup, currency, paidMap, onChoose }) {
  const budget = rollup.budget
  const ordered = rollup.vendors.slice().sort((a, b) => {
    if (a.status !== b.status) return a.status === 'booked' ? -1 : 1
    return (a.quoteAmount || Infinity) - (b.quoteAmount || Infinity)
  })
  const open = ordered.filter((v) => v.status !== 'booked')
  const quotes = open.map((v) => v.quoteAmount).filter((q) => q > 0)
  const lowest = quotes.length > 1 ? Math.min(...quotes) : 0
  const anyBooked = ordered.some((v) => v.status === 'booked')

  // Deliberately quiet. The category's own numbers (contract, paid, left) are
  // the headline of the card; this list is the detail beneath them, so it has
  // no box, no tint and no bars of its own: just names, a line of status, and
  // the one action each vendor needs.
  return (
    <>
      <ul className="mt-1 divide-y divide-line">
        {ordered.map((vendor) => {
          const booked = vendor.status === 'booked'
          const quote = vendor.quoteAmount || 0
          const contract = vendorContract(vendor)
          const paid = paidMap.get(vendor.id) || 0
          const diff = quote - budget
          return (
            <li key={vendor.id} className="flex items-center gap-3 py-2.5">
              <Link to={`/vendors/${vendor.id}`} className="min-w-0 flex-1 rounded-lg focus-ring">
                <span className="block truncate text-[15px] font-medium leading-snug">{vendor.name}</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-muted">
                  {booked ? (
                    <>
                      <span className="font-medium text-primary-deep">Chosen</span>
                      {' · '}
                      {formatMoney(paid, currency)} paid of {formatMoney(contract, currency)}
                    </>
                  ) : quote > 0 ? (
                    <>
                      {formatMoney(quote, currency)} quote
                      {lowest > 0 && quote === lowest ? ' · lowest' : ''}
                      {budget > 0 && diff !== 0 && (
                        <span className={diff > 0 ? 'text-warn' : ''}>
                          {' · '}
                          {diff > 0
                            ? `${formatMoney(diff, currency)} over`
                            : `${formatMoney(-diff, currency)} under`}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="underline underline-offset-2">Add their quote</span>
                  )}
                </span>
              </Link>
              {booked ? (
                <Link
                  to={`/vendors/${vendor.id}`}
                  className="tap flex shrink-0 items-center rounded-lg text-[13px] text-muted focus-ring"
                >
                  Payments <ChevronIcon width={16} height={16} />
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={quote <= 0 && !vendor.contractPrice}
                  aria-label={`Choose ${vendor.name}`}
                  onClick={() => onChoose(vendor.id)}
                  className="tap shrink-0 rounded-lg border border-line px-3 text-[13px] font-medium text-primary-deep focus-ring active:bg-sunken disabled:opacity-45"
                >
                  Choose
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {!anyBooked && open.length > 0 && (
        <p className="mt-1 text-xs text-muted">Choosing one books them at their quoted price.</p>
      )}
    </>
  )
}

export default function Budget() {
  const { wedding, weddingId, currency, allRollups, totals, categories, payments } = useWedding()
  const track = useTrackedAction()
  const [editing, setEditing] = useState(null) // category | '__new' | null
  const [guestSheet, setGuestSheet] = useState(false)
  const [addingVendor, setAddingVendor] = useState(null) // { categoryId } | null
  const paidMap = useMemo(() => paymentsByVendor(payments), [payments])

  // Which categories are open. Remembered for the visit, so coming back from a
  // vendor's page lands you where you were instead of on a wall of closed cards.
  const [openIds, setOpenIds] = useState(() => {
    try {
      return new Set(JSON.parse(sessionStorage.getItem(OPEN_KEY) || '[]'))
    } catch {
      return new Set()
    }
  })
  useEffect(() => {
    try {
      sessionStorage.setItem(OPEN_KEY, JSON.stringify([...openIds]))
    } catch {
      /* private mode: it just won't be remembered */
    }
  }, [openIds])
  const toggle = (key) =>
    setOpenIds((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const perHeadCount = useMemo(() => categories.filter((c) => c.isPerHead).length, [categories])
  const overBudget = allRollups.filter((r) => r.overBudget && !r.category.hidden)
  const hiddenRollups = allRollups.filter((r) => r.category.hidden)
  const [showHidden, setShowHidden] = useState(false)

  if (!wedding) return null

  const editorOpen = editing !== null
  const editingCategory = editing === '__new' ? null : editing

  return (
    <Screen
      title="Budget"
      eyebrow={wedding.coupleNames}
      action={
        <button
          type="button"
          onClick={() => setEditing('__new')}
          aria-label="Add category"
          className="tap flex items-center justify-center gap-1.5 rounded-full bg-primary pl-3 pr-4 text-sm font-medium text-white focus-ring max-[359px]:px-0"
        >
          <PlusIcon width={18} height={18} />
          {/* The words, not just a plus: nobody should have to guess what it adds. */}
          <span className="max-[359px]:sr-only">Add category</span>
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <StatTile
          label="Allocated"
          value={formatMoney(totals.allocated, currency)}
          sub={
            totals.unallocated >= 0
              ? `${formatMoney(totals.unallocated, currency)} unallocated`
              : `${formatMoney(-totals.unallocated, currency)} over target`
          }
          tone={totals.unallocated < 0 ? 'warn' : 'default'}
        />
        <StatTile
          label="Contracted"
          value={formatMoney(totals.contract, currency)}
          sub={`${formatMoney(totals.paid, currency)} paid`}
          tone={totals.overTarget ? 'warn' : 'default'}
        />
      </div>

      <button
        type="button"
        onClick={() => setGuestSheet(true)}
        className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-left shadow-card focus-ring"
      >
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Guest count</p>
          <p className="mt-1 font-serif text-xl tabular-nums">{wedding.guestCount}</p>
        </div>
        <p className="max-w-[10rem] text-right text-xs text-muted">
          Drives {perHeadCount} per-head {perHeadCount === 1 ? 'category' : 'categories'}
        </p>
        <ChevronIcon width={18} height={18} className="shrink-0 text-muted" />
      </button>

      {overBudget.length > 0 && (
        <div className="mt-3 rounded-2xl border border-warn/30 bg-warn-soft px-4 py-3">
          <p className="text-sm font-medium text-warn">
            {overBudget.length} {overBudget.length === 1 ? 'category is' : 'categories are'} over budget
          </p>
          <p className="mt-0.5 text-sm text-warn/80">
            {overBudget.map((r) => r.category.name).join(', ')}
          </p>
        </div>
      )}

      <section className="mt-7">
        <SectionHeader
          title="Categories and vendors"
          hint="Tap a category for its numbers and its vendors"
          action={
            allRollups.length > 0 ? (
              <Button size="sm" variant="soft" onClick={() => setAddingVendor({ categoryId: '' })}>
                Add vendor
              </Button>
            ) : null
          }
        />

        {allRollups.length === 0 ? (
          <EmptyState
            title="No categories yet"
            body="Categories are how the budget gets divided up — venue, catering, flowers, and so on."
            action={<Button onClick={() => setEditing('__new')}>Add your first category</Button>}
          />
        ) : (
          <>
          <AllocationBar rollups={allRollups} currency={currency} />
          <ul className="space-y-3">
            {allRollups.map((rollup, index) => {
              const { category } = rollup
              // Hidden ones are listed at the bottom instead. The index still
              // comes from the full list, so hiding one never recolours the rest.
              if (category.hidden) return null
              const colour = categoryColour(category, index)
              // Share of the whole wedding budget, so "20%" means the same thing
              // whether one category has a number on it or all of them do.
              const whole = totals.targetBudget > 0 ? totals.targetBudget : totals.allocated
              const share = whole > 0 ? (rollup.budget / whole) * 100 : 0
              const Icon = categoryIcon(category.name)
              const key = category.id ?? '__none'
              const open = openIds.has(key)
              const panelId = `category-panel-${key}`
              // A category nobody has put a number on yet. It can still hold
              // vendors and contracts; it just has nothing to be over or under.
              const unset = rollup.budget <= 0 && Boolean(category.id)
              return (
                <li key={category.id ?? '__none'}>
                  <Card
                    className={`relative overflow-hidden pl-5 ${rollup.overBudget ? 'border-warn/40 bg-warn-soft/30' : ''}`}
                  >
                    {/* The category's colour, as a spine down the card's edge. */}
                    <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5" style={{ background: colour }} />

                    <button
                      type="button"
                      onClick={() => toggle(key)}
                      aria-expanded={open}
                      aria-controls={panelId}
                      className="flex w-full items-start gap-3 rounded-lg text-left focus-ring"
                    >
                      {/* Tinted with the category colour; the icon itself stays in ink. */}
                      <span
                        aria-hidden="true"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink"
                        style={{ background: `color-mix(in srgb, ${colour} 20%, transparent)` }}
                      >
                        <Icon width={21} height={21} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-serif text-lg leading-snug">{category.name}</h3>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          {category.isPerHead && (
                            <Pill tone="considering">
                              {category.perHeadRate > 0
                                ? `${formatMoney(category.perHeadRate, currency)} a head`
                                : 'Per guest'}
                            </Pill>
                          )}
                          {rollup.overBudget && <Pill tone="warn">Over budget</Pill>}
                          <span className="text-sm text-muted">
                            {rollup.vendors.length === 0
                              ? 'No vendors yet'
                              : `${rollup.bookedCount} booked${rollup.consideringCount > 0 ? ` · ${rollup.consideringCount} considering` : ''}`}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        {unset ? (
                          <>
                            <p className="font-serif text-xl leading-none text-muted">No budget</p>
                            <p className="mt-1.5 text-xs text-muted">Tap to set one</p>
                          </>
                        ) : (
                          <>
                            <p className="font-serif text-2xl leading-none tabular-nums">
                              {formatMoney(rollup.budget, currency)}
                            </p>
                            <p className="mt-1.5 text-xs text-muted">
                              {share > 0 && share < 1 ? '<1' : Math.round(share)}% of budget
                            </p>
                          </>
                        )}
                      </div>
                      <ChevronIcon
                        width={18}
                        height={18}
                        className={`mt-1 shrink-0 text-muted transition-transform ${open ? '-rotate-90' : 'rotate-90'}`}
                      />
                    </button>

                    {!open && (
                      <div className="mt-3">
                        <ProgressBar
                          value={unset ? 0 : rollup.pctOfBudgetUsed}
                          tone={rollup.overBudget ? 'warn' : 'primary'}
                          colour={rollup.overBudget ? undefined : colour}
                          label={`Percent of the ${category.name} budget used`}
                        />
                      </div>
                    )}

                    {open && (
                      <div id={panelId}>
                    <dl className="mt-3.5 grid grid-cols-3 gap-2 rounded-xl bg-sunken px-3 py-2.5">
                      <div>
                        <dt className="text-[11px] uppercase tracking-wide text-muted">Contract</dt>
                        <dd
                          className={`mt-0.5 font-medium tabular-nums ${rollup.overBudget ? 'text-warn' : ''}`}
                        >
                          {formatMoney(rollup.contract, currency)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] uppercase tracking-wide text-muted">Paid</dt>
                        <dd className="mt-0.5 font-medium tabular-nums">{formatMoney(rollup.paid, currency)}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] uppercase tracking-wide text-muted">
                          {unset ? 'Budget' : rollup.variance >= 0 ? 'Left' : 'Over by'}
                        </dt>
                        <dd
                          className={`mt-0.5 font-medium tabular-nums ${
                            !unset && rollup.variance < 0 ? 'text-warn' : ''
                          }`}
                        >
                          {unset ? 'Not set' : formatMoney(Math.abs(rollup.variance), currency)}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-3.5">
                      <DualProgress
                        paidPct={rollup.pctOfContractPaid}
                        usedPct={unset ? 0 : rollup.pctOfBudgetUsed}
                        over={rollup.overBudget}
                        colour={colour}
                      />
                    </div>


                        {category.id && (
                          <div className="mt-1.5 text-right">
                            <button
                              type="button"
                              onClick={() => setEditing(category)}
                              className="tap rounded-lg text-[13px] text-muted underline underline-offset-2 focus-ring"
                            >
                              {unset ? 'Set this budget' : 'Edit this budget'}
                            </button>
                            <span aria-hidden="true" className="px-1.5 text-[13px] text-muted">·</span>
                            <button
                              type="button"
                              onClick={() => track(() => updateCategory(category.id, { hidden: true }))}
                              className="tap rounded-lg text-[13px] text-muted underline underline-offset-2 focus-ring"
                            >
                              Hide category
                            </button>
                          </div>
                        )}

                        <div className="mt-1 border-t border-line pt-3">
                          <p className="text-[13px] text-muted">
                            {rollup.vendors.length === 0
                              ? 'No vendors yet. Add the ones you are considering, with their quotes.'
                              : `${rollup.vendors.length} ${rollup.vendors.length === 1 ? 'vendor' : 'vendors'}`}
                          </p>

                          {rollup.vendors.length > 0 && (
                            <CategoryVendors
                              rollup={rollup}
                              currency={currency}
                              paidMap={paidMap}
                              onChoose={(vendorId) => track(() => chooseVendor(vendorId))}
                            />
                          )}

                          {/* The next thing to do in any category, so it gets the
                              full width and the solid colour. */}
                          <Button
                            full
                            className="mt-3"
                            onClick={() => setAddingVendor({ categoryId: category.id ?? '' })}
                          >
                            <PlusIcon width={18} height={18} />
                            Add vendor
                          </Button>
                        </div>
                      </div>
                    )}
                  </Card>
                </li>
              )
            })}
          </ul>

          {hiddenRollups.length > 0 && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setShowHidden((v) => !v)}
                aria-expanded={showHidden}
                className="tap flex w-full items-center justify-between rounded-xl border border-dashed border-line px-4 text-sm text-muted focus-ring"
              >
                <span>
                  {hiddenRollups.length} hidden {hiddenRollups.length === 1 ? 'category' : 'categories'}
                </span>
                <span className="font-medium text-primary-deep">{showHidden ? 'Close' : 'Show'}</span>
              </button>
              {showHidden && (
                <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-surface">
                  {hiddenRollups.map((rollup) => (
                    <li key={rollup.category.id} className="flex items-center gap-3 px-4 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{rollup.category.name}</p>
                        {(rollup.vendors.length > 0 || rollup.budget > 0) && (
                          <p className="text-[13px] text-muted">
                            {[
                              rollup.budget > 0 ? `${formatMoney(rollup.budget, currency)} budget, not counted` : '',
                              rollup.contract > 0
                                ? `${formatMoney(rollup.contract, currency)} contracted, still counted`
                                : rollup.vendors.length > 0
                                  ? `${rollup.vendors.length} ${rollup.vendors.length === 1 ? 'vendor' : 'vendors'}`
                                  : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="soft"
                        aria-label={`Unhide ${rollup.category.name}`}
                        onClick={() => track(() => updateCategory(rollup.category.id, { hidden: false }))}
                      >
                        Unhide
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          </>
        )}
      </section>

      <Card className="mt-6">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <span className="eyebrow">Target budget</span>
          <span className="text-sm tabular-nums">
            {formatMoney(totals.contract, currency)} / {formatMoney(totals.targetBudget, currency)}
          </span>
        </div>
        <ProgressBar
          value={totals.pctCommitted}
          tone={totals.overTarget ? 'warn' : 'primary'}
          label="Percent of the target budget committed"
        />
      </Card>

      <VendorSheet
        open={Boolean(addingVendor)}
        onClose={() => setAddingVendor(null)}
        categories={categories}
        currency={currency}
        defaultCategoryId={addingVendor?.categoryId}
        onSubmit={(vendor) => {
          // Open the category it landed in, so the new vendor is in view.
          setOpenIds((current) => new Set(current).add(vendor.categoryId || '__none'))
          return track(() => addVendor(weddingId, vendor))
        }}
      />

      <CategoryEditor
        open={editorOpen}
        onClose={() => setEditing(null)}
        category={editingCategory}
        currency={currency}
        guestCount={wedding.guestCount}
        onSubmit={(values) =>
          track(() =>
            editingCategory
              ? updateCategory(editingCategory.id, values)
              : addCategory(weddingId, {
                  ...values,
                  budgetAmount: values.budgetAmount ?? (values.perHeadRate ?? 0) * wedding.guestCount,
                }),
          )
        }
        onDelete={() => editingCategory && track(() => deleteCategory(editingCategory.id))}
        onHide={() => editingCategory && track(() => updateCategory(editingCategory.id, { hidden: true }))}
      />

      <GuestCountSheet
        open={guestSheet}
        onClose={() => setGuestSheet(false)}
        wedding={wedding}
        currency={currency}
        perHeadCount={perHeadCount}
        onSave={(count) => track(() => updateWedding(weddingId, { guestCount: count }))}
      />
    </Screen>
  )
}
