"use client"

/** Shop sales of one day: totals by payment, closing the day (cash count), receipts, and cancelling (owners). */
import { Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Banknote, Landmark, Smartphone, Wallet } from 'lucide-react'
import { Badge, Btn, Card, Empty, Field, Notice, PageHeader, Stat, input, send, tsh, useAdmin } from '@/components/kit'
import { useIsOwner } from '@/components/role'
import { CounterTabs } from '@/components/counter-tabs'
import { ReceiptButton } from '@/components/receipt-button'
import { COUNTER_PAID, tzDay, type Sale } from '@/lib/shop-counter'

type Res = {
  day: string; sales: Sale[]; totals: { all: number; cash: number; mobile_money: number; bank: number; phone: number }
  count: { expected: number; counted: number; note: string | null; updated_at: string } | null
}
const difference = (n: number) => (n === 0 ? 'matches the cash sales' : `${tsh(Math.abs(n))} ${n < 0 ? 'missing' : 'too much'}`)

export default function CounterSalesPage() {
  return <Suspense fallback={null}><SalesInner /></Suspense>
}

function SalesInner() {
  const owner = useIsOwner()
  const today = tzDay()
  const asked = useSearchParams().get('day')
  const [day, setDay] = useState(owner ? asked || today : today) // staff: today only
  const { data, error, loading, reload } = useAdmin<Res>(`/api/shop-sales?day=${day}`)
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const t = data?.totals
  const c = data?.count

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null)
    try { await send('/api/shop-sales/cash-count', 'POST', { counted: Number(counted), note }); setCounted(''); setNote(''); reload() }
    catch (err) { setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not save' }) } finally { setBusy(false) }
  }
  const cancel = async (s: Sale) => {
    const reason = window.prompt(`Cancel sale S-${s.no} (${tsh(s.total)})? Its pieces go back to stock. Why?`)
    if (!reason) return
    try { await send(`/api/shop-sales/${s.id}`, 'DELETE', { reason }); setMsg({ tone: 'ok', text: `S-${s.no} cancelled. Its pieces are back in stock.` }); reload() }
    catch (err) { setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not cancel' }) }
  }

  return (
    <>
      <PageHeader title="Shop sales" text={owner ? 'What was sold in the shop, and the cash that should be in the drawer.' : 'Today: what was sold in the shop, and the cash that should be in the drawer.'}>
        {owner && <input type="date" value={day} max={today} onChange={(e) => { setDay(e.target.value || today); setMsg(null) }} aria-label="Day" className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold" />}
      </PageHeader>
      <CounterTabs />
      {error && <Notice tone="error">{error}</Notice>}
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sold" value={t ? tsh(t.all) : '…'} icon={<Wallet className="h-5 w-5" />} tone="emerald" />
        <Stat label="Cash" value={t ? tsh(t.cash) : '…'} icon={<Banknote className="h-5 w-5" />} />
        <Stat label="Mobile money" value={t ? tsh(t.mobile_money + t.phone) : '…'} hint={t?.phone ? `${tsh(t.phone)} by phone request` : undefined} icon={<Smartphone className="h-5 w-5" />} />
        <Stat label="Bank" value={t ? tsh(t.bank) : '…'} icon={<Landmark className="h-5 w-5" />} />
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card title="Sales" pad={false}>
          {loading && !data ? <div className="h-40 animate-pulse" /> : !data?.sales.length ? <Empty>No shop sales on this day.</Empty> : (
            <ul className="divide-y divide-slate-100">
              {data.sales.map((s) => (
                <li key={s.id} className={`px-5 py-3 ${s.voided ? 'opacity-60' : ''}`}>
                  <div className="flex items-start gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">S-{s.no} <Badge tone="slate">{COUNTER_PAID[s.paidVia]}</Badge></span>
                      <span className="block text-sm text-slate-700">{s.items.map((i) => `${i.quantity} × ${i.name}${i.variant ? ` (${i.variant})` : ''}`).join(', ')}</span>
                      <span className="block text-xs text-slate-500">{new Date(s.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Dar_es_Salaam' })}{s.by ? ` · ${s.by}` : ''}</span>
                      {s.voided && <span className="block text-xs text-red-600">Cancelled: {s.voidReason}</span>}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className={`block text-sm font-bold tabular-nums ${s.voided ? 'line-through' : ''}`}>{tsh(s.total)}</span>
                      {!s.voided && <button type="button" onClick={() => setReceipt(receipt === s.id ? null : s.id)} className="py-1 text-xs font-semibold text-emerald-700 hover:underline">Receipt</button>}
                      {owner && !s.voided && <button type="button" onClick={() => cancel(s)} className="ml-3 py-1 text-xs text-slate-500 hover:text-red-600">Cancel</button>}
                    </span>
                  </div>
                  {receipt === s.id && <div className="mt-2 max-w-sm"><ReceiptButton sale={s} /></div>}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Close the day">
          {c && t && (
            <div className="mb-4 rounded-xl bg-slate-50 p-3 text-sm">
              <p>Counted <b className="tabular-nums">{tsh(c.counted)}</b>: <b className={Number(c.counted) === Number(c.expected) ? 'text-emerald-700' : 'text-red-600'}>{difference(Number(c.counted) - Number(c.expected))}</b></p>
              {c.note && <p className="text-slate-600">{c.note}</p>}
              {Number(c.expected) !== t.cash && <p className="mt-1 text-orange-700">Cash sales changed after this count (now {tsh(t.cash)}).{day === today ? ' Count again.' : ''}</p>}
            </div>
          )}
          {day === today ? (
            <form onSubmit={save} className="space-y-3">
              <Field label="Cash in the drawer (TSh)" hint="Leave out the change you started the day with.">
                <input inputMode="numeric" required value={counted ? Number(counted).toLocaleString('en-US') : ''} onChange={(e) => setCounted(e.target.value.replace(/\D/g, '').slice(0, 9))} className={`${input} font-bold tabular-nums`} />
              </Field>
              <Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Optional" className={input} /></Field>
              <Btn type="submit" variant="primary" busy={busy} disabled={busy} className="w-full justify-center">{c ? 'Count again' : 'Save count'}</Btn>
            </form>
          ) : !c && <p className="text-sm text-slate-500">The cash was not counted on this day.</p>}
        </Card>
      </div>
    </>
  )
}
