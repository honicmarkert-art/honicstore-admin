"use client"

/**
 * Waiting at the counter: orders customers made on their own phone inside the shop (QR code -> /store).
 * Not paid: open it here and take the money like any sale. Paid by phone: hand the goods over.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, QrCode, Smartphone } from 'lucide-react'
import { send, tsh, useAdmin } from '@/components/kit'

type StoreOrder = {
  id: string; code: string; name: string; at: string; total: number
  state: 'unpaid' | 'paid'
  items: { name: string; option: string | null; quantity: number }[]
  asked: number
}

const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`
}

export function StoreQueue({ openId }: { openId: string | null }) {
  const { data, reload } = useAdmin<{ orders: StoreOrder[] }>('/api/store-orders')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => { // every 15 s, only while the counter screen is in front (a hidden tab costs server time for nothing)
    const t = setInterval(() => { if (document.visibilityState === 'visible') reload() }, 15_000)
    const back = () => { if (document.visibilityState === 'visible') reload() }
    document.addEventListener('visibilitychange', back)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back) }
  }, [reload])
  useEffect(() => { reload() }, [openId, reload]) // after a sale the list changes

  const act = async (o: StoreOrder, action: 'handed' | 'remove') => {
    const ask = action === 'handed' ? `Give ${o.code} its items now?` : `Remove ${o.code}? Do this only if the customer left without paying.`
    if (!window.confirm(ask)) return
    setBusy(o.id); setMsg(null)
    try { await send(`/api/store-orders/${o.id}`, 'PATCH', { action }); reload() } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not save') } finally { setBusy(null) }
  }

  const orders = data?.orders || []
  return (
    <section aria-labelledby="queue-title" className="mb-5 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="queue-title" className="flex items-center gap-2 text-sm font-bold">
          <Smartphone className="h-4 w-4 text-orange-600" /> Waiting at the counter
          {orders.length > 0 && <span className="rounded-full bg-orange-600 px-2 py-0.5 text-xs text-white">{orders.length}</span>}
        </h2>
        <Link href="/counter/qr" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-orange-600"><QrCode className="h-3.5 w-3.5" /> QR poster</Link>
      </div>
      {!orders.length ? (
        <p className="mt-1 text-sm text-slate-500">Customers who scan the QR code in the shop and send an order show up here.</p>
      ) : (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {orders.map((o) => (
            <li key={o.id} className={`rounded-xl p-3 ring-1 ring-inset ${o.id === openId ? 'bg-orange-50 ring-orange-300' : o.state === 'paid' ? 'bg-emerald-50 ring-emerald-200' : 'bg-slate-50 ring-slate-200'}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0"><span className="text-lg font-black">{o.code}</span>{o.name && <span className="ml-1.5 text-sm font-semibold text-slate-600">{o.name}</span>}</p>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${o.state === 'paid' ? 'bg-emerald-600 text-white' : 'bg-amber-100 text-amber-800'}`}>{o.state === 'paid' ? 'Paid by phone' : 'Not paid'}</span>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-slate-600">{o.items.map((i) => `${i.quantity} × ${i.name}${i.option ? ` (${i.option})` : ''}`).join(', ')}</p>
              <p className="mt-1 text-xs text-slate-500"><b className="text-sm text-slate-900">{tsh(o.total)}</b>{o.asked > 0 && <span className="font-semibold text-amber-700"> + {o.asked} to price</span>} · {ago(o.at)}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {o.state === 'paid' ? (
                  <button type="button" disabled={busy === o.id} onClick={() => act(o, 'handed')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"><CheckCircle2 className="h-3.5 w-3.5" /> Handed over</button>
                ) : (
                  <>
                    {o.id !== openId && <Link href={`/counter?order=${o.id}`} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800">Open to sell</Link>}
                    <button type="button" disabled={busy === o.id} onClick={() => act(o, 'remove')} className="rounded-lg px-2 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-200 disabled:opacity-50">Left without paying</button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {msg && <p className="mt-2 text-sm font-semibold text-red-600" role="alert">{msg}</p>}
    </section>
  )
}
