"use client"

/**
 * On the counter, for an order made in the shop: items the customer asked for that the website does not list.
 * We have it -> type the price: it becomes a hidden product with those pieces in stock, and joins the sale.
 * We don't  -> it leaves the order.
 */
import { useState } from 'react'
import { send } from '@/components/kit'

type Line = { product_id: number; name: string; price: number; quantity: number; stock: number }

export function AskedFor({ orderId, requests, disabled, onPriced, onDropped }: {
  orderId: string; requests: { text: string; quantity: number }[]; disabled: boolean
  onPriced: (index: number, line: Line) => void; onDropped: (index: number) => void
}) {
  const [open, setOpen] = useState<number | null>(null)
  const [f, setF] = useState({ name: '', price: '', quantity: '1' })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const start = (k: number) => { setOpen(k); setMsg(null); setF({ name: requests[k].text, price: '', quantity: String(requests[k].quantity) }) }
  const price = async (k: number) => {
    const p = Number(f.price.replace(/\D/g, '')), q = Number(f.quantity.replace(/\D/g, ''))
    if (f.name.trim().length < 2 || !p || !q) { setMsg('Type the name, the price and how many.'); return }
    setBusy(true); setMsg(null)
    try {
      const r = await send<{ line: Line }>(`/api/store-orders/${orderId}/item`, 'POST', { index: k, name: f.name.trim(), price: p, quantity: q })
      setOpen(null); onPriced(k, r.line)
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save') } finally { setBusy(false) }
  }
  const drop = async (k: number) => {
    if (!window.confirm(`Remove "${requests[k].text}"? Do this when the shop does not have it.`)) return
    setBusy(true); setMsg(null)
    try { await send(`/api/store-orders/${orderId}`, 'PATCH', { action: 'drop', index: k }); onDropped(k) } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save') } finally { setBusy(false) }
  }

  const field = 'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm outline-none focus:border-orange-400'
  return (
    <div className="rounded-xl bg-amber-50 p-2.5 ring-1 ring-inset ring-amber-200">
      <p className="text-xs font-bold text-amber-900">Asked for, not on the website: price it or remove it</p>
      <ul className="mt-1.5 space-y-2">
        {requests.map((r, k) => (
          <li key={`${k}-${r.text}`} className="text-sm">
            <div className="flex items-start gap-2">
              <span className="min-w-0 flex-1 font-medium">{r.quantity} × {r.text}</span>
              {open !== k && <>
                <button type="button" disabled={disabled || busy} onClick={() => start(k)} className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-50">We have it</button>
                <button type="button" disabled={disabled || busy} onClick={() => drop(k)} className="shrink-0 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-amber-100 disabled:opacity-50">Remove</button>
              </>}
            </div>
            {open === k && (
              <div className="mt-2 space-y-2 rounded-lg bg-white p-2.5">
                <label className="block text-xs font-semibold text-slate-600">Product name
                  <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={200} className={field} /></label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs font-semibold text-slate-600">Price each (TSh)
                    <input inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value.replace(/\D/g, '').slice(0, 9) })} autoFocus className={field} /></label>
                  <label className="block text-xs font-semibold text-slate-600">How many
                    <input inputMode="numeric" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value.replace(/\D/g, '').slice(0, 2) })} className={field} /></label>
                </div>
                <p className="text-xs text-slate-500">Saved as a new product, hidden from the website, with these pieces in stock. Complete it later in Products.</p>
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => price(k)} className="rounded-lg bg-orange-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Add to the sale'}</button>
                  <button type="button" disabled={busy} onClick={() => setOpen(null)} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {msg && <p className="mt-1.5 text-xs font-semibold text-red-600" role="alert">{msg}</p>}
    </div>
  )
}
