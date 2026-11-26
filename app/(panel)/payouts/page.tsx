"use client"

/** Seller payouts: what Honic owes each seller from completed orders, and recording payments sent. */
import { useState } from 'react'
import { Banknote, Wallet } from 'lucide-react'
import { Badge, Btn, Card, Drawer, Empty, Field, Notice, PageHeader, Stat, Table, input, send, td, tsh, when, useAdmin } from '@/components/kit'

type Account = { account_type: string | null; account_name: string | null; account_number: string | null; bank_name: string | null; mobile_provider: string | null; mobile_number: string | null; is_verified: boolean | null } | null
type Row = { id: string; name: string; phone: string | null; plan: string | null; commissionRate: number; gross: number; commission: number; net: number; paid: number; due: number; items: number; lastPaidAt: string | null; account: Account }
type Detail = Row & { history: { id: string; amount: number; method: string; reference: string; note: string | null; paid_at: string }[]; sales: { order: string; product: string; quantity: number; total: number; completedAt: string }[] }

const accountText = (a: Account) => !a ? null : a.mobile_number ? `${a.mobile_provider || 'Mobile money'} ${a.mobile_number}${a.account_name ? ` (${a.account_name})` : ''}` : a.account_number ? `${a.bank_name || 'Bank'} ${a.account_number}${a.account_name ? ` (${a.account_name})` : ''}` : null

function SellerPayout({ id, onClose, onPaid }: { id: string | null; onClose: () => void; onPaid: () => void }) {
  const { data, reload } = useAdmin<{ seller: Detail }>(id ? `/api/payouts?seller=${id}` : null)
  const s = data?.seller
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('M-Pesa')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const pay = async () => {
    if (!s) return
    const value = Number(amount || s.due)
    if (!confirm(`Record that ${tsh(value)} was sent to ${s.name}?`)) return
    setBusy(true); setMsg(null)
    try {
      await send('/api/payouts', 'POST', { supplier_id: s.id, amount: value, method, reference: reference.trim(), note: note.trim() || null })
      setMsg({ tone: 'ok', text: 'Payout recorded.' }); setAmount(''); setReference(''); setNote(''); reload(); onPaid()
    } catch (e) { setMsg({ tone: 'error', text: e instanceof Error ? e.message : 'Failed' }) } finally { setBusy(false) }
  }
  return (
    <Drawer open={!!id} onClose={onClose} title={s ? `Payout · ${s.name}` : 'Payout'}>
      {!s ? <div className="h-64 animate-pulse rounded-xl bg-slate-50" /> : (
        <div className="space-y-5">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-xs text-slate-500">Sales (completed)</dt><dd className="font-semibold tabular-nums">{tsh(s.gross)}</dd></div>
            <div><dt className="text-xs text-slate-500">Commission {s.commissionRate}%{s.plan ? ` (${s.plan})` : ''}</dt><dd className="font-semibold tabular-nums">−{tsh(s.commission)}</dd></div>
            <div><dt className="text-xs text-slate-500">Already paid</dt><dd className="font-semibold tabular-nums">{tsh(s.paid)}</dd></div>
            <div><dt className="text-xs text-slate-500">Owed now</dt><dd className="text-lg font-black tabular-nums text-emerald-700">{tsh(s.due)}</dd></div>
          </dl>
          <div className="rounded-xl bg-slate-50 p-3 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Pay to</p>
            <p className="mt-1 font-medium">{accountText(s.account) || <span className="text-amber-700">No payout account saved. Ask the seller to add one in their dashboard{s.phone ? ` or confirm on ${s.phone}` : ''}.</span>}</p>
            {s.account && !s.account.is_verified && <p className="mt-1 text-xs text-amber-700">Not verified yet: confirm the number with the seller before sending.</p>}
          </div>
          {s.due > 0 && (
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <p className="text-sm font-semibold">Record a payout you sent</p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Amount (TSh)"><input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder={String(s.due)} className={`${input} tabular-nums`} /></Field>
                <Field label="Paid with"><select value={method} onChange={(e) => setMethod(e.target.value)} className={input}>{['M-Pesa', 'Tigo Pesa / Mixx', 'Airtel Money', 'HaloPesa', 'Bank transfer', 'Cash'].map((m) => <option key={m}>{m}</option>)}</select></Field>
              </div>
              <Field label="Transaction ID"><input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} className={`${input} font-mono`} /></Field>
              <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. sales up to 30 Nov" className={input} /></Field>
              <Btn variant="primary" busy={busy} disabled={reference.trim().length < 4} onClick={pay} className="w-full"><Banknote className="h-4 w-4" /> Record payout of {tsh(Number(amount || s.due))}</Btn>
            </div>
          )}
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <div>
            <p className="mb-2 text-sm font-semibold">Payouts sent</p>
            {s.history.length === 0 ? <p className="text-sm text-slate-500">None yet.</p> : (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
                {s.history.map((h) => <li key={h.id} className="flex justify-between gap-3 px-3 py-2"><span><b className="tabular-nums">{tsh(h.amount)}</b> · {h.method}<span className="block font-mono text-xs text-slate-500">{h.reference}{h.note ? ` · ${h.note}` : ''}</span></span><span className="text-xs text-slate-500">{when(h.paid_at, false)}</span></li>)}
              </ul>
            )}
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold">Completed sales ({s.sales.length})</p>
            <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 text-sm">
              {s.sales.map((x, i) => <li key={i} className="flex justify-between gap-3 px-3 py-2"><span className="min-w-0"><span className="line-clamp-1">{x.product}</span><span className="block text-xs text-slate-500">{x.order} · {x.quantity} pc</span></span><span className="tabular-nums">{tsh(x.total)}</span></li>)}
              {s.sales.length === 0 && <li className="px-3 py-2 text-slate-500">No completed sales yet.</li>}
            </ul>
          </div>
        </div>
      )}
    </Drawer>
  )
}

export default function PayoutsPage() {
  const { data, loading, reload } = useAdmin<{ sellers: Row[]; totals: { due: number; paid: number } }>('/api/payouts')
  const [open, setOpen] = useState<string | null>(null)
  const sellers = data?.sellers || []
  return (
    <>
      <PageHeader title="Seller payouts" text="Sellers earn from orders their customers have received (delivered or picked up), minus their plan's commission. Send the money, then record it here." />
      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        <Stat label="Owed to sellers now" tone="orange" icon={<Wallet className="h-5 w-5" />} value={data ? tsh(data.totals.due) : '—'} />
        <Stat label="Paid out so far" tone="emerald" icon={<Banknote className="h-5 w-5" />} value={data ? tsh(data.totals.paid) : '—'} />
      </div>
      <Card pad={false}>
        <ul className="divide-y divide-slate-100 md:hidden">
          {loading && !data && <li className="h-40 animate-pulse bg-slate-50" />}
          {data && sellers.length === 0 && <li><Empty>No sellers yet.</Empty></li>}
          {sellers.map((s) => (
            <li key={s.id}><button type="button" onClick={() => setOpen(s.id)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left active:bg-slate-50">
              <span className="min-w-0"><span className="block truncate font-semibold">{s.name}</span><span className="block text-xs text-slate-500">{tsh(s.gross)} sales · {s.commissionRate}% · paid {tsh(s.paid)}</span></span>
              {s.due > 0 ? <Badge tone="orange">{tsh(s.due)}</Badge> : <Badge tone="green">Settled</Badge>}
            </button></li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table head={['Seller', 'Sales', 'Commission', 'Paid', 'Owed', 'Pay to', '']} loading={loading && !data} empty={data && sellers.length === 0 ? <Empty>No sellers yet.</Empty> : null}>
            {sellers.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className={td}><b>{s.name}</b><span className="block text-xs text-slate-500">{s.plan || 'No plan'} · {s.items} item{s.items === 1 ? '' : 's'}{s.lastPaidAt ? ` · last paid ${when(s.lastPaidAt, false)}` : ''}</span></td>
                <td className={`${td} tabular-nums`}>{tsh(s.gross)}</td>
                <td className={`${td} tabular-nums text-slate-600`}>{tsh(s.commission)} <span className="text-xs">({s.commissionRate}%)</span></td>
                <td className={`${td} tabular-nums text-slate-600`}>{tsh(s.paid)}</td>
                <td className={`${td} font-bold tabular-nums ${s.due > 0 ? 'text-orange-700' : 'text-emerald-700'}`}>{s.due > 0 ? tsh(s.due) : 'Settled'}</td>
                <td className={`${td} max-w-[220px] text-xs text-slate-600`}>{accountText(s.account) || <span className="text-amber-700">No account</span>}</td>
                <td className={`${td} text-right`}><Btn small variant={s.due > 0 ? 'primary' : 'secondary'} onClick={() => setOpen(s.id)}>{s.due > 0 ? 'Pay' : 'View'}</Btn></td>
              </tr>
            ))}
          </Table>
        </div>
      </Card>
      <SellerPayout id={open} onClose={() => setOpen(null)} onPaid={reload} />
    </>
  )
}
