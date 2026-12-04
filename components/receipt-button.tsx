"use client"

/** Optional receipt: opens WhatsApp with the receipt written in, ready to send. Number optional. */
import { useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { receiptLink, type Sale } from '@/lib/shop-counter'

export function ReceiptButton({ sale }: { sale: Pick<Sale, 'no' | 'total' | 'paidVia' | 'at' | 'items'> }) {
  const [phone, setPhone] = useState('')
  return (
    <span className="flex gap-2">
      <input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07… (optional)" aria-label="Customer WhatsApp number" maxLength={20}
        className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-400" />
      <a href={receiptLink(sale, phone)} target="_blank" rel="noopener noreferrer"
        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
        <MessageCircle className="h-4 w-4" /> Receipt
      </a>
    </span>
  )
}

export const COUNTER_TABS = [{ href: '/counter', label: 'Sell', exact: true }, { href: '/counter/sales', label: 'Sales & cash' }]
