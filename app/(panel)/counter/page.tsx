"use client"

/**
 * Shop counter (staff and owners): sell to a customer in the shop. Takes the pieces from the same stock
 * the website sells from. Receipt is optional, after the sale. /counter?order=ID opens an unpaid online order here.
 */
import { Suspense, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { CheckCircle2, Globe, Minus, Package, Plus, Search, Smartphone, Trash2, X } from 'lucide-react'
import { Btn, Card, Empty, Notice, PageHeader, input, send, tsh, useAdmin } from '@/components/kit'
import { CounterTabs } from '@/components/counter-tabs'
import { ReceiptButton } from '@/components/receipt-button'
import { StoreQueue } from '@/components/store-queue'
import { AskedFor } from '@/components/asked-for'
import { COUNTER_PAID, mobileMoney, type CounterPaid, type Sale } from '@/lib/shop-counter'

type Option = { id: number; name: string; price: number; stock: number }
type Product = { id: number; name: string; sku: string | null; image: string | null; price: number; stock: number; options: Option[] }
type Line = { key: string; product_id: number; variant_id: number | null; name: string; variant: string | null; listPrice: number; price: number; quantity: number; stock: number }
/** the online order being paid here; number is empty for an order made by a phone request */
type Order = { id: string; number: string; customer: string; phone: string; extra: number; takeNow: boolean; store?: string | null; requests?: { text: string; quantity: number }[] }
type Done = Pick<Sale, 'no' | 'total' | 'paidVia' | 'at' | 'items'>

export default function CounterPage() {
  return <Suspense fallback={null}><Counter /></Suspense>
}

function Counter() {
  const router = useRouter()
  const openOrder = useSearchParams().get('order')
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const { data, error, loading, reload } = useAdmin<{ products: Product[] }>(`/api/shop-sales/products?q=${encodeURIComponent(term)}`)
  const [choosing, setChoosing] = useState<number | null>(null) // product whose options are open
  const [cart, setCart] = useState<Line[]>([])
  const [paid, setPaid] = useState<CounterPaid>('cash')
  const [order, setOrder] = useState<Order | null>(null)
  const [phone, setPhone] = useState('')
  const [waiting, setWaiting] = useState<string | null>(null) // order whose phone request is not answered yet
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const saleId = useRef<string | null>(null) // kept while retrying the same cart, so it is never sold twice

  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 250); return () => clearTimeout(t) }, [q])

  // an online order sent here from its page
  useEffect(() => {
    if (!openOrder) return
    let live = true
    fetch(`/api/shop-sales/order/${openOrder}`, { cache: 'no-store' }).then(async (r) => {
      const d = await r.json()
      if (!live) return
      if (!r.ok) { setFail(d.error || 'Could not open the order'); return }
      const { lines, ...o } = d as Order & { lines: Line[] }
      saleId.current = null; setDone(null); setCart(lines); setOrder(o); setPhone(o.phone)
    }).catch(() => live && setFail('Could not open the order'))
    return () => { live = false }
  }, [openOrder])

  const change = (next: (c: Line[]) => Line[]) => {
    if (busy || waiting) return // the sale being saved must match what is on screen
    const c = next(cart)
    saleId.current = null; setFail(null); setDone(null); setCart(c)
    if (!c.length && !order?.number) setOrder(null) // next customer
  }
  const edit = (key: string, patch: Partial<Line>) => change((c) => c.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const add = (p: Product, o?: Option) => {
    if (p.options.length && !o) { setChoosing(choosing === p.id ? null : p.id); return }
    const key = `${p.id}-${o?.id ?? 0}`
    change((c) => c.some((l) => l.key === key)
      ? c.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l))
      : [...c, { key, product_id: p.id, variant_id: o?.id ?? null, name: p.name, variant: o?.name ?? null, listPrice: o?.price ?? p.price, price: o?.price ?? p.price, quantity: 1, stock: o?.stock ?? p.stock }])
    setChoosing(null)
  }
  const extra = !order ? 0 : order.takeNow ? Math.min(0, order.extra) : order.extra // no delivery fee when they take it now
  const total = cart.reduce((n, l) => n + l.price * l.quantity, 0) + extra
  const network = mobileMoney(phone)
  const pieces = cart.reduce((n, l) => n + l.quantity, 0)

  const items = () => cart.map(({ product_id, variant_id, quantity, price }) => ({ product_id, variant_id, quantity, price }))
  const finish = (no: number, sum: number) => {
    setDone({ no, total: sum, paidVia: paid, at: new Date().toISOString(), items: cart.map(({ name, variant, quantity, price }) => ({ name, variant, quantity, price })) })
    closeOrder(); reload()
  }
  const closeOrder = () => {
    setCart([]); setPaid('cash'); setQ(''); setPhone(''); setOrder(null); setWaiting(null); setFail(null); saleId.current = null
    if (openOrder) router.replace('/counter')
  }
  // the payment webhook marks the order paid; this only watches for it
  const answered = useRef<(r: { status: string; reason?: string; no?: number; total?: number }) => void>(() => {})
  useEffect(() => {
    answered.current = (r) => {
      if (r.status === 'paid') { if (r.no) finish(r.no, r.total || 0); else { closeOrder(); setFail('Paid. Finish this order on the Orders page.') } }
      if (r.status === 'failed') { setWaiting(null); setFail(`Not paid: ${r.reason || 'the customer did not approve it'}. Send it again or take the money another way.`) }
    }
  })
  useEffect(() => {
    if (!waiting) return
    let live = true
    const t = setInterval(() => { fetch(`/api/shop-sales/request/${waiting}`, { cache: 'no-store' }).then((r) => r.json()).then((r) => { if (live) answered.current(r) }).catch(() => null) }, 4000)
    return () => { live = false; clearInterval(t) }
  }, [waiting])
  const unpriced = order?.requests?.length ? `First price or remove what the customer asked for: ${order.requests.map((r) => r.text).join(', ')}.` : null
  const request = async () => {
    if (unpriced) { setFail(unpriced); return }
    setBusy(true); setFail(null)
    const id = order?.id ?? crypto.randomUUID()
    const o = order ?? { id, number: '', customer: '', phone, extra: 0, takeNow: true }
    try {
      await send('/api/shop-sales/request', 'POST', { order_id: id, items: items(), extra, take_now: o.takeNow, phone: phone.replace(/[\s-]/g, ''), name: o.customer })
      setWaiting(id)
      setOrder(o) // paying another way afterwards closes this same order
    } catch (e) { setFail(e instanceof Error ? e.message : 'Could not send the request. Try again.') } finally { setBusy(false) }
  }

  const sell = async () => {
    if (unpriced) { setFail(unpriced); return }
    setBusy(true); setFail(null)
    saleId.current ??= crypto.randomUUID()
    const post = (allow_short: boolean) => send<{ no?: number; total?: number; short?: string }>('/api/shop-sales', 'POST', {
      id: saleId.current, paid_via: paid, allow_short,
      items: items(), ...(order ? { order_id: order.id, extra, take_now: order.takeNow } : {}),
    })
    try {
      let r = await post(false)
      if (r.short) {
        if (!window.confirm(`${r.short}.\n\nIf the pieces are in your hand, the count is wrong. Sell anyway?`)) return
        r = await post(true)
      }
      if (!r.no) throw new Error('Could not save the sale. Try again.')
      finish(r.no, r.total || 0)
    } catch (e) { setFail(e instanceof Error ? e.message : 'Could not save the sale. Try again.') } finally { setBusy(false) }
  }

  return (
    <>
      <PageHeader title="Shop counter" text="Sell to a customer in the shop. The pieces come off the same stock the website sells from.">
        <Link href="/orders"><Btn><Globe className="h-4 w-4" /> Customer ordered online</Btn></Link>
      </PageHeader>
      <CounterTabs />
      <StoreQueue openId={order?.id ?? null} />
      <div className="grid items-start gap-5 pb-20 lg:grid-cols-[minmax(0,1fr)_380px] lg:pb-0">
        <div className="min-w-0">
          <label className="relative mb-3 block">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or code" aria-label="Search product" className={`${input} pl-10`} autoComplete="off" />
          </label>
          {error && <Notice tone="error">{error}</Notice>}
          {loading && !data ? <div className="h-64 animate-pulse rounded-2xl bg-white" /> : !data?.products.length ? <Empty>No product found.</Empty> : (
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
              {data.products.map((p) => (
                <li key={p.id} className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-2">
                  <button type="button" onClick={() => add(p)} aria-expanded={p.options.length ? choosing === p.id : undefined} className="block w-full text-left">
                    {p.image
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={p.image} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-xl bg-slate-50 object-contain" />
                      : <span className="grid aspect-[4/3] w-full place-items-center rounded-xl bg-slate-100 text-slate-400"><Package className="h-6 w-6" /></span>}
                    <span className="mt-1.5 line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-5">{p.name}</span>
                    <span className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className="text-sm font-bold tabular-nums">{tsh(p.price)}</span>
                      <span className={`text-xs ${p.stock > 5 ? 'text-slate-500' : 'font-semibold text-orange-600'}`}>{p.stock} left</span>
                    </span>
                  </button>
                  {choosing === p.id && (
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      {p.options.map((o) => <button key={o.id} type="button" onClick={() => add(p, o)} className="rounded-lg bg-orange-50 px-2 py-1.5 text-left text-xs font-semibold text-orange-800 ring-1 ring-inset ring-orange-200 hover:bg-orange-100">{o.name} <span className="font-normal">{tsh(o.price)} · {o.stock} left</span></button>)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div id="sale" className="min-w-0 scroll-mt-20 space-y-3 lg:sticky lg:top-20">
          {done && (
            <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4" role="status">
              <p className="flex items-center gap-2 font-bold text-emerald-900"><CheckCircle2 className="h-5 w-5" /> Sold S-{done.no} · {tsh(done.total)}</p>
              <ReceiptButton key={done.no} sale={done} />
            </div>
          )}
          <Card title={pieces ? `This sale · ${pieces} piece${pieces === 1 ? '' : 's'}` : 'This sale'}>
            {order?.number && (
              <div className="mb-3 space-y-2 rounded-xl bg-orange-50 p-3 text-sm">
                <div className="flex items-start gap-2"><span className="min-w-0 flex-1"><b>{order.store ? `In-shop order ${order.store}` : `Online order ${order.number}`}</b><span className="block text-slate-600">{[order.customer, order.phone].filter(Boolean).join(' · ')}</span></span>
                  <button type="button" disabled={busy || !!waiting} onClick={closeOrder} aria-label="Close this order" className="rounded-lg p-1 text-slate-500 hover:bg-orange-100"><X className="h-4 w-4" /></button></div>
                {!!order.requests?.length && (
                  <AskedFor orderId={order.id} requests={order.requests} disabled={busy || !!waiting}
                    onPriced={(index, line) => { saleId.current = null; setOrder({ ...order, requests: order.requests!.filter((_, i) => i !== index) }); setCart((c) => [...c, { key: `${line.product_id}-0`, product_id: line.product_id, variant_id: null, name: line.name, variant: null, listPrice: line.price, price: line.price, quantity: line.quantity, stock: line.stock }]) }}
                    onDropped={(index) => setOrder({ ...order, requests: order.requests!.filter((_, i) => i !== index) })} />
                )}
                <label className="flex items-center gap-2"><input type="checkbox" checked={order.takeNow} disabled={busy || !!waiting} onChange={(e) => { saleId.current = null; setOrder({ ...order, takeNow: e.target.checked }) }} className="h-4 w-4 accent-orange-500" />Customer takes it now</label>
              </div>
            )}
            {!cart.length ? <p className="py-4 text-center text-sm text-slate-500">Tap a product to add it.</p> : (
              <ul className="divide-y divide-slate-100">
                {cart.map((l) => (
                  <li key={l.key} className="py-3 first:pt-0">
                    <div className="flex items-start gap-2">
                      <span className="min-w-0 flex-1 text-sm font-medium">{l.name}{l.variant && <span className="text-slate-500"> · {l.variant}</span>}</span>
                      <button type="button" onClick={() => change((c) => c.filter((x) => x.key !== l.key))} aria-label={`Remove ${l.name}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="flex shrink-0 items-center rounded-xl ring-1 ring-inset ring-slate-200">
                        <button type="button" onClick={() => edit(l.key, { quantity: Math.max(1, l.quantity - 1) })} aria-label="One less" className="p-2.5"><Minus className="h-3.5 w-3.5" /></button>
                        <input inputMode="numeric" value={l.quantity || ''} onChange={(e) => edit(l.key, { quantity: Number(e.target.value.replace(/\D/g, '').slice(0, 5)) })} onBlur={() => { if (!l.quantity) edit(l.key, { quantity: 1 }) }} aria-label="Pieces" className="w-10 bg-transparent text-center text-sm font-semibold outline-none" />
                        <button type="button" onClick={() => edit(l.key, { quantity: l.quantity + 1 })} aria-label="One more" className="p-2.5"><Plus className="h-3.5 w-3.5" /></button>
                      </span>
                      <span className="text-slate-400">×</span>
                      <input inputMode="numeric" value={l.price.toLocaleString('en-US')} onChange={(e) => edit(l.key, { price: Number(e.target.value.replace(/\D/g, '').slice(0, 9)) })} aria-label="Price each" className="w-full min-w-0 rounded-xl border border-slate-200 px-2.5 py-2 text-right text-sm font-semibold tabular-nums outline-none focus:border-orange-400" />
                    </div>
                    {l.quantity > l.stock && <p className="mt-1 text-xs font-semibold text-orange-700">Stock count says {l.stock}.</p>}
                    {l.price !== l.listPrice && <p className="mt-1 text-xs text-slate-500">Shop price {tsh(l.listPrice)}</p>}
                  </li>
                ))}
              </ul>
            )}
            {extra !== 0 && <div className="mt-3 flex justify-between text-sm text-slate-600"><span>{extra > 0 ? 'Delivery and other charges' : 'Discount'}</span><span className="tabular-nums">{tsh(extra)}</span></div>}
            <div className="mt-3 flex items-baseline justify-between border-t border-slate-200 pt-3"><span className="text-sm text-slate-600">Total</span><span className="text-2xl font-black tabular-nums">{tsh(total)}</span></div>
            <div className="mt-3 grid grid-cols-2 gap-1.5" role="group" aria-label="Paid with">
              {(Object.keys(COUNTER_PAID) as CounterPaid[]).map((k) => (
                <button key={k} type="button" aria-pressed={paid === k} disabled={busy || !!waiting} onClick={() => { saleId.current = null; setPaid(k) }}
                  className={`rounded-xl px-1 py-2.5 text-xs font-semibold ${paid === k ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{COUNTER_PAID[k]}</button>
              ))}
            </div>
            {paid === 'phone' && <input inputMode="tel" value={phone} disabled={busy || !!waiting} onChange={(e) => setPhone(e.target.value)} placeholder="Customer's mobile money number" aria-label="Customer's mobile money number" maxLength={16} className={`${input} mt-3`} />}
            {paid === 'phone' && network && !waiting && <p className="mt-1.5 text-sm text-slate-600" aria-live="polite">Provider: <b className="text-slate-900">{network}</b></p>}
            {waiting ? (
              <div className="mt-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-900" role="status">
                <p className="flex items-center gap-2 font-semibold"><Smartphone className="h-4 w-4 shrink-0 animate-pulse" /> Waiting for the customer to approve {network ? `with ${network}` : 'on their phone'}</p>
                <button type="button" onClick={() => setWaiting(null)} className="mt-2 font-semibold underline">Stop waiting</button>
              </div>
            ) : <Btn variant="primary" busy={busy} disabled={busy || !cart.length || total < 0 || cart.some((l) => !l.quantity) || (paid === 'phone' && !phone.trim())} onClick={paid === 'phone' ? request : sell} className="mt-3 w-full justify-center py-3.5 text-base">{paid === 'phone' ? 'Send payment request' : 'Sell'}</Btn>}
            {fail && <div className="mt-3"><Notice tone="error">{fail}</Notice></div>}
          </Card>
        </div>
      </div>
      {!!cart.length && (
        <a href="#sale" className="fixed inset-x-3 bottom-3 z-20 flex items-center justify-between rounded-2xl bg-slate-900 px-5 py-3.5 font-bold text-white shadow-lg lg:hidden">
          <span>{pieces} piece{pieces === 1 ? '' : 's'}</span><span className="tabular-nums">{tsh(total)} →</span>
        </a>
      )}
    </>
  )
}
