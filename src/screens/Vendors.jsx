/*
 * Vendors no longer have a screen of their own: they live inside their
 * category on the Budget screen, so there is one place to look. What's left
 * here are the pieces other screens share.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Pill } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Sheet } from '../components/ui/Sheet'
import { CurrencyField, SelectField, TextField } from '../components/ui/Field'
import { ChevronIcon } from '../components/nav/Icons'
import { formatMoney, parseMoney } from '../lib/money'
import { vendorContract } from '../lib/calc'

export function VendorSheet({ open, onClose, categories, currency, defaultCategoryId, onSubmit }) {
  const [form, setForm] = useState({ name: '', categoryId: '', quoteAmount: '', status: 'considering' })
  const [seeded, setSeeded] = useState(false)

  if (open && !seeded) {
    setSeeded(true)
    setForm({
      name: '',
      categoryId: defaultCategoryId ?? categories[0]?.id ?? '',
      quoteAmount: '',
      status: 'considering',
    })
  }
  if (!open && seeded) setSeeded(false)

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="New vendor"
      description="Contact details and notes come next, on the vendor's own screen."
      footer={
        <div className="pb-1">
          <Button
            full
            disabled={!form.name.trim()}
            onClick={() => {
              onSubmit({
                ...form,
                quoteAmount: parseMoney(form.quoteAmount),
                // Booking straight away adopts the quote as the contract price.
                contractPrice: form.status === 'booked' ? parseMoney(form.quoteAmount) : 0,
              })
              onClose()
            }}
          >
            Add vendor
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <TextField
          label="Vendor name"
          placeholder="Wildflower Studio"
          autoCapitalize="words"
          value={form.name}
          onChange={(e) => set('name', e.target.value)}
        />
        <SelectField
          label="Category"
          value={form.categoryId}
          onChange={(e) => set('categoryId', e.target.value)}
        >
          <option value="">Uncategorised</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <CurrencyField
          label="Quote"
          currency={currency}
          value={form.quoteAmount}
          onChange={(value) => set('quoteAmount', value)}
          hint="What they've quoted you, before you commit"
        />
        <SelectField label="Status" value={form.status} onChange={(e) => set('status', e.target.value)}>
          <option value="considering">Considering</option>
          <option value="booked">Booked</option>
        </SelectField>
      </div>
    </Sheet>
  )
}

export function VendorRow({ vendor, paid, currency }) {
  const contract = vendorContract(vendor)
  return (
    <Link
      to={`/vendors/${vendor.id}`}
      className="card flex items-center gap-3 p-3.5 transition-colors focus-ring active:bg-sunken"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{vendor.name}</p>
        <p className="mt-0.5 text-sm text-muted">
          {vendor.status === 'booked'
            ? `${formatMoney(contract, currency)} contract · ${formatMoney(paid, currency)} paid`
            : `${formatMoney(vendor.quoteAmount, currency)} quoted`}
        </p>
      </div>
      <Pill tone={vendor.status === 'booked' ? 'booked' : 'considering'}>
        {vendor.status === 'booked' ? 'Booked' : 'Considering'}
      </Pill>
      <ChevronIcon width={18} height={18} className="shrink-0 text-muted" />
    </Link>
  )
}
