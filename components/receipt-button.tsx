"use client"

/**
 * Optional receipt after a shop sale. Send: our WhatsApp number sends it to the customer (API, template).
 * Open WhatsApp: opens WhatsApp on this device with the receipt written in, for when sending is not possible.
 */
import { useState } from 'react'
import { MessageCircle, Send } from 'lucide-react'
import { send } from '@/components/kit'
import { receiptLink, type Sale } from '@/lib/shop-counter'

const valid = (raw: string) => {
  const d = raw.replace(/\D/g, '')
  return /^[67]\d{8}$/.test(d.startsWith('255') ? d.slice(3) : d.startsWith('0') ? d.slice(1) : d)
}

export function ReceiptButton({ sale }: { sale: Pick<Sale, 'no' | 'total' | 'paidVia' | 'at' | 'items'> }) {
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const ok = valid(phone)

  const sendIt = async () => {
    if (!ok || busy) return
    setBusy(true); setMsg(null)
    try {
      await send('/api/shop-sales/receipt', 'POST', { no: sale.no, phone })
      setMsg({ ok: true, text: `Receipt S-${sale.no} sent to ${phone.trim()} on WhatsApp.` })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not send' })
    } finally { setBusy(false) }
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input inputMode="tel" value={phone} onChange={(e) => { setPhone(e.target.value); setMsg(null) }} onKeyDown={(e) => e.key === 'Enter' && sendIt()}
          placeholder="Customer WhatsApp 07…" aria-label="Customer WhatsApp number" maxLength={20}
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-400" />
        <button type="button" onClick={sendIt} disabled={!ok || busy}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
          <Send className="h-4 w-4" /> {busy ? 'Sending…' : 'Send receipt'}
        </button>
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {msg && <span className={msg.ok ? 'font-semibold text-emerald-700' : 'font-semibold text-red-600'} role="status">{msg.text}</span>}
        <a href={receiptLink(sale, phone)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-emerald-700">
          <MessageCircle className="h-3.5 w-3.5" /> Open WhatsApp instead
        </a>
      </p>
    </div>
  )
}
