"use client"

/** Answer "Make an offer" requests. Accept / counter creates a one-time code (48 h) and sends it on WhatsApp. */
import { useState } from 'react'
import Link from 'next/link'
import { Check, MessageCircle, RefreshCw, X } from 'lucide-react'
import { Badge, Btn, Card, Empty, PageHeader, Tabs, input, send, tsh, ago, useAdmin } from '@/components/kit'

type Offer = {
  id: string; ref: string; product_id: number; product_name: string; list_price: number; offer_price: number; quantity: number
  name: string | null; phone: string | null; region: string | null; note: string | null; status: 'new' | 'accepted' | 'countered' | 'declined'
  agreed_price: number | null; coupon_code: string | null; created_at: string
}
type R = { code?: string; whatsapp?: string; error?: string; sentByApi?: boolean }

export default function OffersPage() {
  const [tab, setTab] = useState<'new' | 'all'>('new')
  const { data, loading, reload, setData } = useAdmin<{ offers: Offer[] }>(`/api/offers?status=${tab}`)
  const [busy, setBusy] = useState<string | null>(null)
  const [counter, setCounter] = useState<Record<string, string>>({})
  const [result, setResult] = useState<Record<string, R>>({})

  const decide = async (o: Offer, action: 'accept' | 'counter' | 'decline') => {
    const price = action === 'counter' ? Number(counter[o.id] || 0) : undefined
    if (action === 'counter' && !(price && price > 0 && price < o.list_price)) { setResult((r) => ({ ...r, [o.id]: { error: `Enter a counter price below ${tsh(o.list_price)}.` } })); return }
    setBusy(o.id + action)
    try {
      const d = await send<{ code?: string; whatsapp: string; sentByApi?: boolean }>(`/api/offers/${o.id}`, 'POST', { action, price })
      setResult((r) => ({ ...r, [o.id]: d }))
      if (!d.sentByApi && d.whatsapp) window.open(d.whatsapp, '_blank', 'noopener,noreferrer')
      setData((x) => x ? { offers: x.offers.map((y) => (y.id === o.id ? { ...y, status: action === 'decline' ? 'declined' : action === 'accept' ? 'accepted' : 'countered', coupon_code: d.code || null, agreed_price: action === 'accept' ? o.offer_price : price || null } : y)) } : x)
    } catch (e) { setResult((r) => ({ ...r, [o.id]: { error: e instanceof Error ? e.message : 'Failed' } })) } finally { setBusy(null) }
  }

  return (
    <>
      <PageHeader title="Price offers" text="Customers ask for a better price on WhatsApp. Accept or counter to send a one-time code (valid 48 h); they pay the agreed price at checkout.">
        <Btn onClick={reload}><RefreshCw className="h-4 w-4" /> Refresh</Btn>
      </PageHeader>
      <div className="mb-4"><Tabs value={tab} onChange={setTab} items={[{ id: 'new', label: 'Waiting for reply' }, { id: 'all', label: 'All offers' }]} /></div>
      {loading && !data ? <div className="h-40 animate-pulse rounded-2xl bg-white" />
        : !data?.offers.length ? <Card><Empty>{tab === 'new' ? 'No offers waiting.' : 'No offers yet.'}</Empty></Card>
          : (
            <ul className="space-y-3">
              {data.offers.map((o) => {
                const off = Math.round((1 - o.offer_price / o.list_price) * 100)
                const r = result[o.id]
                return (
                  <li key={o.id}>
                    <Card>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link href={`/products/${o.product_id}`} className="line-clamp-2 font-bold hover:text-orange-600">{o.product_name}</Link>
                          <p className="text-xs text-slate-500">{o.ref} · {ago(o.created_at)}{o.region ? ` · ${o.region}` : ''}</p>
                        </div>
                        <Badge tone={o.status === 'new' ? 'orange' : o.status === 'declined' ? 'slate' : 'green'}>{o.status === 'new' ? 'Waiting' : o.status}</Badge>
                      </div>
                      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                        <div><dt className="text-xs text-slate-500">Quantity</dt><dd className="font-bold">{o.quantity}</dd></div>
                        <div><dt className="text-xs text-slate-500">Shop price</dt><dd className="font-bold tabular-nums">{tsh(o.list_price)}</dd></div>
                        <div><dt className="text-xs text-slate-500">Offer</dt><dd className="font-bold tabular-nums text-orange-700">{tsh(o.offer_price)} <span className="text-xs">(−{off}%)</span></dd></div>
                        <div><dt className="text-xs text-slate-500">Customer</dt><dd>{o.phone ? <a href={`https://wa.me/${o.phone}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-700 hover:underline">{o.name || 'Customer'}</a> : <span className="font-semibold" title="Sent from their WhatsApp: find the chat with this ref">{o.name || 'Customer'} <span className="text-xs font-normal text-slate-500">(WhatsApp chat)</span></span>}</dd></div>
                      </dl>
                      {o.note && <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">“{o.note}”</p>}
                      {o.coupon_code && <p className="mt-3 text-sm">Code <span className="font-mono font-bold">{o.coupon_code}</span>{o.agreed_price ? ` · agreed ${tsh(o.agreed_price)} each` : ''}</p>}
                      {o.status === 'new' && (
                        <div className="mt-4 flex flex-wrap items-center gap-2">
                          <Btn variant="primary" busy={busy === o.id + 'accept'} disabled={!!busy} onClick={() => decide(o, 'accept')}><Check className="h-4 w-4" /> Accept {tsh(o.offer_price)}</Btn>
                          <span className="flex items-center gap-2">
                            <input inputMode="numeric" aria-label="Counter price" placeholder="Counter price" value={counter[o.id] || ''} onChange={(e) => setCounter((c) => ({ ...c, [o.id]: e.target.value.replace(/\D/g, '') }))} className={`${input} w-36`} />
                            <Btn busy={busy === o.id + 'counter'} disabled={!!busy} onClick={() => decide(o, 'counter')}>Counter</Btn>
                          </span>
                          <Btn variant="ghost" busy={busy === o.id + 'decline'} disabled={!!busy} onClick={() => decide(o, 'decline')}><X className="h-4 w-4" /> Decline</Btn>
                        </div>
                      )}
                      {r?.error && <p role="alert" className="mt-3 text-sm text-red-600">{r.error}</p>}
                      {r?.sentByApi && <p className="mt-3 text-sm font-semibold text-emerald-700">✓ Sent to the customer on WhatsApp automatically.</p>}
                      {r?.whatsapp && !r.sentByApi && <a href={r.whatsapp} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"><MessageCircle className="h-4 w-4" /> Send the reply on WhatsApp</a>}
                    </Card>
                  </li>
                )
              })}
            </ul>
          )}
    </>
  )
}
