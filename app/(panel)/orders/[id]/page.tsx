"use client"

import { use, useState } from 'react'
import Link from 'next/link'
import { Check, CheckCircle2, Download, MapPin, MessageCircle, Phone, Store, Truck, XCircle } from 'lucide-react'
import { Badge, Btn, Card, Field, Notice, PageHeader, input, send, tsh, when, useAdmin } from '@/components/kit'
import { useIsOwner } from '@/components/role'
import { payBadge, stageBadge } from '@/components/order-stage'

const SHOP_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://honiccompanystore.com').replace(/\/$/, '')

type Addr = Record<string, string | undefined>
type Detail = {
  order: {
    id: string; order_number: string; reference_id: string; created_at: string; total_amount: number; payment_status: string; payment_method: string | null; payment_timestamp: string | null; status: string; delivery_option: string; pickup_id: string | null; tracking_number: string | null; failure_reason: string | null; notes: string | null; promotion_code: string | null; shipping_address: Addr; billing_address: Addr; user_id: string | null
    refund_status: 'due' | 'paid' | null; refund_amount: number | null; refund_reference: string | null; refunded_at: string | null
    import_freight_mode: 'air' | 'sea' | null; import_freight_tzs: number | null; import_freight_status: 'included' | 'pending_quote' | 'quoted' | 'paid' | null; import_freight_quote_tzs: number | null; import_freight_reference: string | null
    import_freight_details: { chargeable?: number; unit?: string; rateUsd?: number; usd?: number; usdTzs?: number; measured?: number; unmeasured?: number; quoteNote?: string | null } | null
  }
  items: { id: string; product_id: number; product_name: string; variant_name: string | null; quantity: number; price: number; total_price: number }[]
  confirmed: { id: string; status: string; confirmed_at: string } | null
  confirmedItems: { id: string; product_name: string; quantity: number; status: string; tracking_number: string | null }[]
  history: { status: string; description: string | null; created_at: string }[]
  messages: { kind: string; channel: string; sent_at: string }[]
  accountEmail: string | null
  whatsapp: { updates_opt_in: boolean; marketing_opt_in: boolean } | null
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data, error, reload } = useAdmin<Detail>(`/api/orders/${id}`)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [tracking, setTracking] = useState('')
  const [reason, setReason] = useState('')
  const [showCancel, setShowCancel] = useState(false)
  const isOwner = useIsOwner()
  const [refundRef, setRefundRef] = useState('')
  const [refundAmount, setRefundAmount] = useState('')
  const [freightAmount, setFreightAmount] = useState('')
  const [freightNote, setFreightNote] = useState('')
  const [freightRef, setFreightRef] = useState('')

  const act = async (key: string, body: Record<string, unknown>, ok: string) => {
    setBusy(key); setMsg(null)
    try { const r = await send<{ refundNeeded?: boolean }>(`/api/orders/${id}`, 'POST', body); setMsg({ tone: 'ok', text: ok + (r.refundNeeded ? ' A refund is now due: send it, then record it in the Refund box.' : '') }); setShowCancel(false); await reload() }
    catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }) } finally { setBusy(null) }
  }

  if (error) return <Notice tone="error">{error}</Notice>
  if (!data) return <div className="h-96 animate-pulse rounded-2xl bg-white" />
  const o = data.order
  const a = o.shipping_address || {}
  const pickup = o.delivery_option === 'pickup'
  const paid = o.payment_status === 'paid'
  const cancelled = o.status === 'cancelled'
  const subtotal = data.items.reduce((s, i) => s + Number(i.total_price || 0), 0)
  const st = data.confirmed?.status || o.status
  const phone = String(a.phone || '').replace(/\D/g, '')
  const waPhone = phone.startsWith('255') ? phone : phone ? `255${phone.replace(/^0/, '')}` : ''
  const last = pickup ? 'picked_up' : 'delivered'
  const steps = [['Placed', true], ['Paid', paid], ['Confirmed', !!data.confirmed], [pickup ? 'Ready' : 'Shipped', [last, 'shipped', 'ready_for_pickup'].includes(st)], [pickup ? 'Picked up' : 'Delivered', st === last]] as const
  const at = steps.findIndex(([, done]) => !done)
  const ref = String(o.reference_id || '').replace(/[^A-Za-z0-9]/g, '').toLowerCase()

  return (
    <>
      <PageHeader back={{ href: '/orders', label: 'Orders' }} title={o.order_number} text={<span className="flex flex-wrap items-center gap-2">{payBadge({ paymentStatus: o.payment_status, refund: o.refund_status })}{(paid || cancelled) && stageBadge({ paymentStatus: o.payment_status, status: cancelled ? 'cancelled' : st, confirmed: !!data.confirmed })}<span>{when(o.created_at)}</span></span>}>
        {paid && ref && <a href={`${SHOP_URL}/api/orders/invoice/${ref}`} target="_blank" rel="noopener noreferrer"><Btn><Download className="h-4 w-4" /> Invoice PDF</Btn></a>}
      </PageHeader>
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          {/* where it is, and the one thing to do next */}
          {!cancelled && (
            <Card>
              <ol className="isolate mb-5 grid grid-cols-5">
                {steps.map(([label, done], i) => (
                  <li key={label} aria-current={i === at ? 'step' : undefined} className="relative flex flex-col items-center gap-1.5 text-center">
                    {i > 0 && <span className={`absolute right-1/2 top-3.5 h-0.5 w-full ${done ? 'bg-emerald-500' : 'bg-slate-200'}`} />}
                    <span className={`relative z-10 grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${done ? 'bg-emerald-500 text-white' : i === at ? 'bg-orange-500 text-white ring-4 ring-orange-100' : 'bg-slate-200 text-slate-500'}`}>{done ? <Check className="h-4 w-4" /> : i + 1}</span>
                    <span className={`text-[11px] sm:text-xs ${i === at ? 'font-bold text-slate-900' : 'text-slate-500'}`}>{label}</span>
                  </li>
                ))}
              </ol>
              <div className="rounded-xl bg-slate-50 p-4">
              {!paid ? (
                <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">Not paid{o.failure_reason ? ` (${o.failure_reason.toLowerCase()})` : ''}. Customer paying in the shop, with cash or another way? Move the order to the counter.</p><Link href={`/counter?order=${o.id}`}><Btn variant="primary"><Store className="h-4 w-4" /> Pay at counter</Btn></Link></div>
              )
                : !data.confirmed ? (
                  <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">Check that everything is in stock, then confirm.</p><Btn variant="primary" busy={busy === 'confirm'} onClick={() => act('confirm', { action: 'confirm' }, 'Order confirmed.')}><CheckCircle2 className="h-4 w-4" /> Confirm order</Btn></div>
                ) : st === 'confirmed' ? (
                  pickup ? (
                    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">When it is at the store, mark it ready. The customer gets the pickup message.</p><Btn variant="primary" busy={busy === 'ready'} onClick={() => act('ready', { action: 'status', status: 'ready_for_pickup' }, 'Marked ready for pickup. The customer is notified.')}><Store className="h-4 w-4" /> Ready for pickup</Btn></div>
                  ) : (
                    <div className="flex flex-wrap items-end gap-3">
                      <Field label="Tracking / parcel number (optional)" className="min-w-[200px] flex-1"><input value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={80} className={input} /></Field>
                      <Btn variant="primary" busy={busy === 'ship'} onClick={() => act('ship', { action: 'status', status: 'shipped', tracking: tracking || undefined }, 'Marked shipped. The customer is notified.')}><Truck className="h-4 w-4" /> Mark shipped</Btn>
                    </div>
                  )
                ) : st === 'shipped' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">On the way. Mark delivered when the customer has it.</p><Btn variant="primary" busy={busy === 'delivered'} onClick={() => act('delivered', { action: 'status', status: 'delivered' }, 'Marked delivered. The customer is asked to confirm.')}><CheckCircle2 className="h-4 w-4" /> Delivered</Btn></div>
                ) : st === 'ready_for_pickup' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">Waiting at the store (pickup ID <b className="font-mono">{o.pickup_id}</b>). Check their ID and pickup ID.</p><Btn variant="primary" busy={busy === 'picked'} onClick={() => act('picked', { action: 'status', status: 'picked_up' }, 'Marked picked up.')}><CheckCircle2 className="h-4 w-4" /> Picked up</Btn></div>
                ) : <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Completed.</p>}
              </div>
              {paid && ['pending_quote', 'quoted'].includes(o.import_freight_status || '') && (
                <a href="#shipping" className="mt-3 block rounded-xl bg-orange-50 px-4 py-2.5 text-sm font-semibold text-orange-800 hover:bg-orange-100">{o.import_freight_status === 'quoted' ? `Collect ${tsh(o.import_freight_quote_tzs)} for shipping from China before handing it over` : 'Shipping from China has no price yet. Set it when the parcel is weighed'} ↓</a>
              )}
            </Card>
          )}
          {cancelled && <Notice tone="error">Cancelled{o.failure_reason ? `: ${o.failure_reason}` : ''}.</Notice>}
          {cancelled && !paid && (
            <Card><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">The customer came to pay after all? Paying at the counter opens this order again.</p><Link href={`/counter?order=${o.id}`}><Btn variant="primary"><Store className="h-4 w-4" /> Pay at counter</Btn></Link></div></Card>
          )}
          {cancelled && paid && !isOwner && o.refund_status !== 'paid' && <Notice tone="info">A refund of {tsh(o.refund_amount ?? o.total_amount)} is due. An owner sends it and records it.</Notice>}
          {cancelled && paid && isOwner && (
            <Card title="Refund">
              {o.refund_status === 'paid' ? (
                <p className="flex items-start gap-2 text-sm text-emerald-700"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /><span>Refunded <b className="tabular-nums">{tsh(o.refund_amount)}</b> on {when(o.refunded_at)} · transaction <span className="font-mono">{o.refund_reference}</span></span></p>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-slate-600">Send <b className="tabular-nums">{tsh(o.refund_amount ?? o.total_amount)}</b> to the customer&apos;s mobile money number{a.phone ? <> (<span className="font-mono">{a.phone}</span>)</> : null}, then record it here.</p>
                  <div className="grid gap-3 sm:grid-cols-[1fr_160px_auto] sm:items-end">
                    <Field label="Transaction ID of the refund"><input value={refundRef} onChange={(e) => setRefundRef(e.target.value)} maxLength={80} placeholder="e.g. QK12ABC345" className={`${input} font-mono`} /></Field>
                    <Field label="Amount (TSh)"><input inputMode="numeric" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value.replace(/\D/g, ''))} placeholder={String(Math.round(Number(o.refund_amount ?? o.total_amount)))} className={`${input} tabular-nums`} /></Field>
                    <Btn variant="primary" busy={busy === 'refund'} disabled={refundRef.trim().length < 4} onClick={() => act('refund', { action: 'refund', reference: refundRef.trim(), amount: refundAmount ? Number(refundAmount) : undefined }, 'Refund recorded.')}><CheckCircle2 className="h-4 w-4" /> Record refund</Btn>
                  </div>
                </div>
              )}
            </Card>
          )}

          <Card title={`Items (${data.items.length})`} pad={false}>
            <ul className="divide-y divide-slate-100">
              {data.items.map((i) => {
                const ci = data.confirmedItems.find((c) => c.product_name === i.product_name)
                return (
                  <li key={i.id} className="flex items-start gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1"><Link href={`/products/${i.product_id}`} className="font-semibold hover:text-orange-600">{i.product_name}</Link>{i.variant_name && i.variant_name !== 'Default' && <span className="block text-xs text-slate-500">{i.variant_name}</span>}<span className="block text-xs text-slate-500">{i.quantity} × {tsh(i.price)}{ci?.tracking_number ? ` · tracking ${ci.tracking_number}` : ''}</span></div>
                    {ci && <Badge tone={ci.status === 'confirmed' ? 'violet' : ci.status === 'cancelled' ? 'red' : 'green'}>{ci.status.replace('_', ' ')}</Badge>}
                    <span className="whitespace-nowrap font-semibold tabular-nums">{tsh(i.total_price)}</span>
                  </li>
                )
              })}
            </ul>
            {o.total_amount != null && ( // staff get no amounts (lib/hide-money.ts)
            <dl className="space-y-1.5 border-t border-slate-100 px-5 py-4 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">Items</dt><dd className="tabular-nums">{tsh(subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">{pickup ? 'Pickup / mobile money minimum' : 'Delivery'}</dt><dd className="tabular-nums">{tsh(Math.max(0, Number(o.total_amount) - subtotal))}</dd></div>
              {o.promotion_code && <div className="flex justify-between"><dt className="text-slate-500">Coupon</dt><dd className="font-mono">{o.promotion_code}</dd></div>}
              <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-black"><dt>Total</dt><dd className="tabular-nums">{tsh(o.total_amount)}</dd></div>
            </dl>
            )}
          </Card>

          {o.import_freight_status && (
            <div id="shipping" className="scroll-mt-20"><Card title={`Shipping from China · ${o.import_freight_mode === 'sea' ? 'Sea' : 'Air'}`}>
              {(() => {
                const d = o.import_freight_details || {}
                const priced = d.measured ? <p className="text-sm text-slate-600">In the order total: <b className="tabular-nums">{tsh(o.import_freight_tzs)}</b> for {d.measured} item{d.measured === 1 ? '' : 's'} ({d.chargeable} {d.unit} at ${d.rateUsd}/{d.unit}, TSh {Number(d.usdTzs || 0).toLocaleString('en-US')}/US$).</p> : null
                if (o.import_freight_status === 'included') return <>{priced}<p className="mt-1 flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Fully paid with the order.</p></>
                if (o.import_freight_status === 'paid') return <>{priced}<p className="mt-1 flex items-start gap-2 text-sm text-emerald-700"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /><span>Shipping after weighing: <b className="tabular-nums">{tsh(o.import_freight_quote_tzs)}</b> paid · <span className="font-mono">{o.import_freight_reference}</span></span></p></>
                return (
                  <div className="space-y-3">
                    {priced}
                    <Notice tone="info">{d.unmeasured || 'Some'} item{d.unmeasured === 1 ? '' : 's'} had no size or weight. Weigh the parcel when it arrives and set the price here. The customer pays it on delivery or pickup.</Notice>
                    {o.import_freight_status === 'quoted' && <p className="text-sm">Price set: <b className="tabular-nums">{tsh(o.import_freight_quote_tzs)}</b>{d.quoteNote ? ` · ${d.quoteNote}` : ''}. Waiting for payment.</p>}
                    <div className="grid gap-3 sm:grid-cols-[150px_1fr_auto] sm:items-end">
                      <Field label="Shipping price (TSh)"><input inputMode="numeric" value={freightAmount} onChange={(e) => setFreightAmount(e.target.value.replace(/\D/g, ''))} className={`${input} tabular-nums`} placeholder={o.import_freight_quote_tzs ? String(Math.round(o.import_freight_quote_tzs)) : ''} /></Field>
                      <Field label="Note (weight / size measured)"><input value={freightNote} maxLength={300} onChange={(e) => setFreightNote(e.target.value)} className={input} placeholder="e.g. 2.4 kg, 30×20×15 cm" /></Field>
                      <Btn variant={o.import_freight_status === 'quoted' ? 'secondary' : 'primary'} busy={busy === 'fquote'} disabled={!freightAmount} onClick={() => act('fquote', { action: 'freight_quote', amount: Number(freightAmount), note: freightNote || undefined }, 'Shipping price saved. Tell the customer the amount.')}>{o.import_freight_status === 'quoted' ? 'Change price' : 'Set price'}</Btn>
                    </div>
                    {o.import_freight_status === 'quoted' && (
                      <div className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-[1fr_auto] sm:items-end">
                        <Field label="Paid: transaction ID or receipt number"><input value={freightRef} maxLength={80} onChange={(e) => setFreightRef(e.target.value)} className={input} /></Field>
                        <Btn variant="primary" busy={busy === 'fpaid'} disabled={freightRef.trim().length < 2} onClick={() => act('fpaid', { action: 'freight_paid', reference: freightRef.trim() }, 'Shipping payment recorded.')}>Record payment</Btn>
                      </div>
                    )}
                  </div>
                )
              })()}
            </Card></div>
          )}
          <Card title="Timeline">
            <ol className="space-y-3 text-sm">
              <li className="flex gap-3"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-slate-300" /><span><b>Placed</b> <span className="text-slate-500">{when(o.created_at)}</span></span></li>
              {o.payment_timestamp && <li className="flex gap-3"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" /><span><b>Paid</b> <span className="text-slate-500">{when(o.payment_timestamp)}</span></span></li>}
              {data.history.map((h, i) => <li key={i} className="flex gap-3"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-orange-400" /><span><b className="capitalize">{h.status.replace(/_/g, ' ')}</b> <span className="text-slate-500">{when(h.created_at)}</span>{h.description && <span className="block text-xs text-slate-500">{h.description}</span>}</span></li>)}
            </ol>
            {data.messages.length > 0 && <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">Messages sent: {data.messages.map((m) => `${m.kind.replace(/_/g, ' ')} (${m.channel})`).join(', ')}</p>}
          </Card>
        </div>

        <aside className="space-y-5">
          <Card title="Payment" action={payBadge({ paymentStatus: o.payment_status, refund: o.refund_status })}>
            <p className="text-2xl font-black tabular-nums">{tsh(o.total_amount)}</p>
            <p className="mt-1 text-sm text-slate-600">{paid ? `${({ shop_cash: 'Cash at the shop', shop_mobile_money: 'Mobile money at the shop', shop_bank: 'Bank, at the shop' } as Record<string, string>)[o.payment_method || ''] || 'Mobile money'}${o.payment_timestamp ? ` · ${when(o.payment_timestamp)}` : ''}` : 'No money received.'}</p>
            <p className="mt-1 break-all font-mono text-[11px] text-slate-400">{o.reference_id}</p>
          </Card>
          <Card title="Customer">
            <p className="font-semibold">{a.fullName || '—'}</p>
            {a.phone && <p className="mt-1 text-sm text-slate-600">{a.phone}</p>}
            {(data.accountEmail || a.email) && <p className="mt-1 break-all text-sm text-slate-600">{data.accountEmail || a.email}</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {o.user_id ? <Link href={`/customers/${o.user_id}`}><Badge tone="blue">Account</Badge></Link> : <Badge>Guest</Badge>}
              {data.whatsapp?.updates_opt_in && <Badge tone="green">WhatsApp updates</Badge>}
            </div>
            {waPhone && (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <a href={`tel:+${waPhone}`}><Btn className="w-full"><Phone className="h-4 w-4" /> Call</Btn></a>
                <a href={`https://wa.me/${waPhone}?text=${encodeURIComponent(`Habari ${String(a.fullName || '').split(' ')[0]}, kuhusu oda yako ${o.order_number}: `)}`} target="_blank" rel="noopener noreferrer"><Btn className="w-full"><MessageCircle className="h-4 w-4" /> WhatsApp</Btn></a>
              </div>
            )}
          </Card>
          <Card title={pickup ? 'Store pickup' : 'Delivery address'}>
            {pickup ? <p className="text-sm">Pickup ID <b className="font-mono">{o.pickup_id}</b></p> : (
              <p className="flex gap-2 text-sm text-slate-700"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><span>{[a.address1 || a.address, a.streetName, a.ward, a.district, a.city, a.region].filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i).join(', ') || '—'}</span></p>
            )}
            {o.tracking_number && <p className="mt-2 text-sm">Tracking <b className="font-mono">{o.tracking_number}</b></p>}
            {o.notes && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">“{o.notes}”</p>}
          </Card>
          {!cancelled && st !== last && (
            <Card title={showCancel ? 'Cancel order' : undefined}>
              {!showCancel ? <Btn variant="danger" className="w-full" onClick={() => setShowCancel(true)}><XCircle className="h-4 w-4" /> Cancel this order…</Btn> : (
                <div className="space-y-3">
                  <Field label="Reason (the customer sees it)"><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} className={input} /></Field>
                  {paid && <p className="text-xs text-amber-700">This order is paid. Cancelling tells the customer a refund is coming; send it to their mobile money number.</p>}
                  <div className="flex gap-2"><Btn variant="danger" busy={busy === 'cancel'} disabled={reason.trim().length < 3} onClick={() => act('cancel', { action: 'cancel', reason }, 'Order cancelled. The customer was emailed.')}>Cancel order</Btn><Btn variant="ghost" onClick={() => setShowCancel(false)}>Keep it</Btn></div>
                </div>
              )}
            </Card>
          )}
        </aside>
      </div>
    </>
  )
}
