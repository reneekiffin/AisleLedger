import { useMemo, useState } from 'react'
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
import { formatMoney, parseMoney } from '../lib/money'
import { addCategory, deleteCategory, updateCategory, updateWedding } from '../db/repo'

function CategoryEditor({ open, onClose, category, currency, guestCount, onSubmit, onDelete }) {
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

/** How many categories get a colour of their own before the rest share one. */
const COLOUR_SLOTS = 8

/**
 * A category's colour follows the category (its place in the list), never how
 * big its budget happens to be, so re-pricing something doesn't repaint it.
 */
function categoryColour(category, index) {
  return category.id && index < COLOUR_SLOTS ? `var(--cat-${index + 1})` : 'var(--cat-other)'
}

/**
 * "Where the budget goes": one bar, split by how much each category is
 * allocated, with the legend directly underneath so no colour stands alone.
 */
function AllocationBar({ rollups, currency }) {
  const total = rollups.reduce((sum, r) => sum + Math.max(r.budget, 0), 0)
  if (total <= 0) return null

  const named = []
  let otherAmount = 0
  let otherCount = 0
  rollups.forEach((rollup, index) => {
    if (rollup.budget <= 0) return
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

export default function Budget() {
  const { wedding, weddingId, currency, allRollups, totals, categories } = useWedding()
  const track = useTrackedAction()
  const [editing, setEditing] = useState(null) // category | '__new' | null
  const [guestSheet, setGuestSheet] = useState(false)

  const perHeadCount = useMemo(() => categories.filter((c) => c.isPerHead).length, [categories])
  const overBudget = allRollups.filter((r) => r.overBudget)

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
          className="tap flex items-center justify-center rounded-full bg-primary text-white focus-ring"
        >
          <PlusIcon width={20} height={20} />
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
        <SectionHeader title="By category" hint="What each one is allocated, contracted and paid" />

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
              const colour = categoryColour(category, index)
              const share = totals.allocated > 0 ? (rollup.budget / totals.allocated) * 100 : 0
              const Icon = categoryIcon(category.name)
              return (
                <li key={category.id ?? '__none'}>
                  <Card
                    className={`relative overflow-hidden pl-5 ${rollup.overBudget ? 'border-warn/40 bg-warn-soft/30' : ''}`}
                  >
                    {/* The category's colour, as a spine down the card's edge. */}
                    <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5" style={{ background: colour }} />

                    <div className="flex items-start gap-3">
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
                              {formatMoney(category.perHeadRate ?? 0, currency)} a head
                            </Pill>
                          )}
                          {rollup.overBudget && <Pill tone="warn">Over budget</Pill>}
                          <span className="text-sm text-muted">
                            {rollup.bookedCount} booked
                            {rollup.consideringCount > 0 ? ` · ${rollup.consideringCount} considering` : ''}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-serif text-2xl leading-none tabular-nums">
                          {formatMoney(rollup.budget, currency)}
                        </p>
                        <p className="mt-1.5 text-xs text-muted">
                          {share > 0 && share < 1 ? '<1' : Math.round(share)}% of budget
                        </p>
                      </div>
                    </div>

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
                          {rollup.variance >= 0 ? 'Left' : 'Over by'}
                        </dt>
                        <dd className={`mt-0.5 font-medium tabular-nums ${rollup.variance < 0 ? 'text-warn' : ''}`}>
                          {formatMoney(Math.abs(rollup.variance), currency)}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-3.5">
                      <DualProgress
                        paidPct={rollup.pctOfContractPaid}
                        usedPct={rollup.pctOfBudgetUsed}
                        over={rollup.overBudget}
                      />
                    </div>

                    {category.id && (
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setEditing(category)}
                          className="tap rounded-lg text-sm font-medium text-primary-deep focus-ring"
                        >
                          Edit budget
                        </button>
                        <Link
                          to={`/categories/${category.id}/compare`}
                          className="tap flex items-center rounded-lg text-sm font-medium text-primary-deep focus-ring"
                        >
                          Compare vendors <ChevronIcon width={18} height={18} />
                        </Link>
                      </div>
                    )}
                  </Card>
                </li>
              )
            })}
          </ul>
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
